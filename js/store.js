// Einstellungen (localStorage) und Zugmodelle mit Fotos (IndexedDB) – alles nur auf diesem Gerät.
import { DEFAULT_SETTINGS, SEED_MODELS, SEED_VERSION, norm } from './config.js';

// Interne Schlüssel bleiben beim alten Namen, damit gespeicherte Einstellungen und Fotos erhalten bleiben.
const SETTINGS_KEY = 'gleisblick.settings.v1';
const STATION_CACHE_KEY = 'gleisblick.stations.v1';

function safeGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* privater Modus o. ä. */ }
}

export function loadSettings() {
  let saved = {};
  try { saved = JSON.parse(safeGet(SETTINGS_KEY) || '{}'); } catch { saved = {}; }
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    offsets: { ...DEFAULT_SETTINGS.offsets, ...(saved.offsets || {}) },
  };
}

export function saveSettings(settings) {
  safeSet(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadStationCache() {
  try { return JSON.parse(safeGet(STATION_CACHE_KEY) || '{}'); } catch { return {}; }
}
export function saveStationCache(cache) {
  safeSet(STATION_CACHE_KEY, JSON.stringify(cache));
}

// ---------- Zugmodelle in IndexedDB ----------

let dbPromise = null;
function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open('gleisblick', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('models', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction('models', mode);
    const result = fn(t.objectStore('models'));
    t.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
    t.onerror = () => reject(t.error);
  }));
}

let models = [];
const photoUrls = new Map();

export async function initModels() {
  try {
    const all = await tx('readonly', (s) => s.getAll());
    models = Array.isArray(all) ? all : [];
    const seeded = Number(safeGet('gleisblick.seeded') || 0);
    if (seeded < SEED_VERSION) {
      // Startbibliothek anlegen bzw. aktualisieren: Texte aus der Liste, Fotos bleiben erhalten.
      // Linien, die schon ein eigenes Modell des Bewohners abdeckt, werden dort nicht doppelt vergeben.
      for (const seed of SEED_MODELS) {
        const existing = models.find((m) => m.id === seed.id);
        if (existing) { await saveModel({ ...existing, ...seed, photo: existing.photo }); continue; }
        const own = models.filter((m) => !String(m.id).startsWith('seed-'));
        const taken = own.some((m) => modelLines(m).some((l) => modelLines(seed).some((x) => norm(x) === norm(l))));
        if (!taken) await saveModel({ ...seed });
      }
      safeSet('gleisblick.seeded', String(SEED_VERSION));
    }
  } catch (e) {
    console.warn('IndexedDB nicht verfügbar', e);
    models = SEED_MODELS.map((m) => ({ ...m }));
  }
  refreshPhotoUrls();
  return models;
}

function refreshPhotoUrls() {
  for (const url of photoUrls.values()) URL.revokeObjectURL(url);
  photoUrls.clear();
  for (const m of models) {
    const blob = photoBlob(m);
    if (blob) photoUrls.set(m.id, URL.createObjectURL(blob));
  }
}

export function getModels() {
  return models;
}

// Fotos als ArrayBuffer speichern: Safari (v. a. Home-Bildschirm-Apps) scheitert teils an Blobs in IndexedDB.
function photoBlob(m) {
  if (m.photo instanceof Blob) return m.photo;
  if (m.photo && m.photo.buf) return new Blob([m.photo.buf], { type: m.photo.type || 'image/jpeg' });
  return null;
}

export async function saveModel(model) {
  if (!model.id) model.id = 'm-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (model.photo instanceof Blob) model.photo = { buf: await model.photo.arrayBuffer(), type: model.photo.type || 'image/jpeg' };
  await tx('readwrite', (s) => s.put(model));
  const i = models.findIndex((m) => m.id === model.id);
  if (i >= 0) models[i] = model; else models.push(model);
  refreshPhotoUrls();
  return model;
}

export async function deleteModel(id) {
  await tx('readwrite', (s) => s.delete(id));
  models = models.filter((m) => m.id !== id);
  refreshPhotoUrls();
}

export function modelLines(model) {
  return String(model.lines || '').split(',').map((s) => s.trim()).filter(Boolean);
}

// Passendes Modell zu einer Linie wie "RE 11" (Groß-/Kleinschreibung und Leerzeichen egal).
export function modelFor(label) {
  const key = norm(label);
  return models.find((m) => modelLines(m).some((l) => norm(l) === key)) || null;
}

export function photoUrl(model) {
  return model ? photoUrls.get(model.id) || null : null;
}

// Fotos vor dem Speichern verkleinern, damit IndexedDB klein bleibt.
export async function shrinkImage(file, maxSide = 1400) {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b || file), 'image/jpeg', 0.85));
  } catch {
    return file;
  }
}

// ---------- Unbekannte Züge (manuell notiert, z. B. Güterzüge) ----------
const UNKNOWN_KEY = 'gleisblick.unknown.v1';

export function loadUnknownTrains() {
  try { return JSON.parse(safeGet(UNKNOWN_KEY) || '[]'); } catch { return []; }
}

// Speichert den Zeitpunkt und gibt die Zahl der heute notierten Züge zurück.
export function logUnknownTrain(ms) {
  const list = [...loadUnknownTrains(), ms].slice(-2000);
  safeSet(UNKNOWN_KEY, JSON.stringify(list));
  const d0 = new Date(ms); d0.setHours(0, 0, 0, 0);
  return list.filter((x) => x >= d0.getTime()).length;
}

export function clearUnknownTrains() {
  safeSet(UNKNOWN_KEY, '[]');
}

// ---------- Sicherung: Einstellungen + Modelle mit Fotos als eine JSON-Datei ----------

const toB64 = (buf) => {
  let bin = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;

export async function exportBackup(settings, withKeys) {
  const s = { ...settings };
  if (!withKeys) { delete s.dbClientId; delete s.dbApiKey; delete s.luxKey; }
  const out = [];
  for (const m of models) {
    const { photo, ...rest } = m;
    const blob = photoBlob(m);
    out.push({ ...rest, photo: blob ? { type: blob.type || 'image/jpeg', b64: toB64(await blob.arrayBuffer()) } : null });
  }
  return { app: 'railview', version: 1, created: Date.now(), settings: s, unknownTrains: loadUnknownTrains(), models: out };
}

export async function importBackup(data, current) {
  // Schlüssel aus der Datei nur übernehmen, wenn sie drin sind – sonst die vorhandenen behalten.
  const keys = { dbClientId: current.dbClientId, dbApiKey: current.dbApiKey, luxKey: current.luxKey };
  const next = { ...DEFAULT_SETTINGS, ...keys, ...data.settings, offsets: { ...DEFAULT_SETTINGS.offsets, ...(data.settings?.offsets || {}) } };
  for (const k of Object.keys(keys)) if (!data.settings?.[k]) next[k] = keys[k];
  for (const m of data.models || []) {
    const photo = m.photo?.b64 ? { buf: fromB64(m.photo.b64), type: m.photo.type } : null;
    await saveModel({ ...m, photo });
  }
  if (Array.isArray(data.unknownTrains)) {
    const merged = [...new Set([...loadUnknownTrains(), ...data.unknownTrains])].sort((a, b) => a - b);
    safeSet(UNKNOWN_KEY, JSON.stringify(merged.slice(-2000)));
  }
  safeSet('gleisblick.seeded', String(SEED_VERSION));
  return next;
}
