// Railview – Start, Datenabruf im Takt, Screen-Auswahl und Sekundentakt.
import { STATIONS, DEFAULT_SETTINGS } from './config.js';
import { logUnknownTrain, loadSettings, saveSettings, loadStationCache, saveStationCache, initModels } from './store.js';
import { fetchStation, fetchLuxembourg, lookupEva } from './api.js';
import { computePasses, pickViewer } from './trains.js';
import { demoRecords, demoLuxembourg } from './demo.js';
import { renderApp, computeBinds, applyBinds, layoutKey, IDLE_SCREENS, html } from './ui.js';
import { openSettings } from './settings-ui.js';

const params = new URLSearchParams(location.search);
const forceDemo = params.get('demo') === '1';
const speed = forceDemo ? Math.max(1, Number(params.get('speed')) || 1) : 1;
const startReal = Date.now();
const startVirtual = params.get('start') ? new Date(params.get('start')).getTime() || startReal : startReal;
const now = () => startVirtual + (Date.now() - startReal) * speed;

const root = document.getElementById('app');
const toastEl = document.getElementById('toast');

const app = {
  settings: loadSettings(),
  records: { sued: [], hbf: [], karthaus: [] },
  lux: { enabled: false, departures: [], error: '' },
  passes: [],
  dataVersion: 0,
  lastOk: 0,
  stationOk: {}, // Bahnhof-ID → Zeitpunkt des letzten vollständig geklappten Abrufs
  error: '',
  stations: { ...STATIONS },
  stationsChecked: false,
  lastKey: '',
  taps: {}, // journeyKey → Zeitpunkt des Tippens auf „Zug am Fenster“
};

function recompute() {
  const cut = Date.now() - 60 * 60 * 1000;
  for (const k of Object.keys(app.taps)) if (app.taps[k] < cut) delete app.taps[k];
  app.passes = computePasses(app.records, app.settings, app.taps);
}

const isDemo = () => forceDemo || app.settings.demo;
const hasKeys = () => !!(app.settings.dbClientId && app.settings.dbApiKey);

// ---------- Daten ----------

async function checkStations() {
  if (app.stationsChecked) return;
  app.stationsChecked = true;
  const cache = loadStationCache();
  for (const id of Object.keys(app.stations)) {
    const st = app.stations[id];
    if (cache[st.name]) { app.stations[id] = { ...st, eva: cache[st.name] }; continue; }
    try {
      const eva = await lookupEva(st.name, app.settings);
      if (eva) { cache[st.name] = eva; app.stations[id] = { ...st, eva }; }
    } catch { /* Standardwert behalten */ }
  }
  saveStationCache(cache);
}

let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    if (isDemo()) {
      app.records = demoRecords(now(), app.settings.offsets);
      app.lux = { enabled: true, departures: demoLuxembourg(now()), error: '' };
      app.lastOk = Date.now();
      app.error = '';
    } else if (hasKeys()) {
      await checkStations();
      const ids = ['sued', 'hbf', 'karthaus'];
      const results = await Promise.allSettled(ids.map((id) => fetchStation(app.stations[id], app.settings, now())));
      const errors = [];
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') { app.records[ids[i]] = r.value; app.stationOk[ids[i]] = Date.now(); }
        else errors.push(`${app.stations[ids[i]].name}: ${r.reason?.message || r.reason}`);
      });
      app.error = errors.length === ids.length ? errors[0] : errors.length ? `teilweise: ${errors[0]}` : '';
      if (errors.length < ids.length) app.lastOk = Date.now();
      if (app.settings.luxKey) {
        try {
          app.lux = { enabled: true, departures: await fetchLuxembourg(app.settings), error: '' };
        } catch (e) {
          app.lux = { ...app.lux, enabled: true, error: e.message };
        }
      } else {
        app.lux = { enabled: false, departures: [], error: '' };
      }
    }
    recompute();
    app.dataVersion++;
  } catch (e) {
    app.error = e.message || String(e);
  } finally {
    refreshing = false;
  }
}

function scheduleRefresh() {
  const interval = isDemo() ? 10 * 1000 : 60 * 1000;
  setTimeout(async () => {
    // Im Hintergrund nicht abrufen; beim Zurückkommen holt visibilitychange sofort neu.
    if (!document.hidden) await refresh();
    scheduleRefresh();
  }, interval);
}

// ---------- Ansicht ----------

const STALE_MS = 3 * 60 * 1000;
// Wie alt sind die Daten je Bahnhof? Trier Süd ist der wichtigste Lieferant.
function staleStations() {
  if (isDemo()) return [];
  return ['sued', 'hbf', 'karthaus'].filter((id) => !app.stationOk[id] || Date.now() - app.stationOk[id] > STALE_MS);
}

function status() {
  if (isDemo()) return { cls: 'demo', text: speed > 1 ? `Demo · ${speed}× schneller` : 'Demo-Daten' };
  if (!hasKeys()) return { cls: 'err', text: 'Kein API-Schlüssel' };
  const age = app.lastOk ? Math.round((Date.now() - app.lastOk) / 1000) : null;
  const ageText = age === null ? 'noch keine Daten' : age < 90 ? `vor ${age} s` : `vor ${Math.round(age / 60)} min`;
  if (app.error) return { cls: 'err', text: `${app.error} · ${ageText}` };
  const old = staleStations();
  if (old.length && app.lastOk) {
    const id = old.includes('sued') ? 'sued' : old[0];
    const t = app.stationOk[id];
    return { cls: 'err', text: `${app.stations[id].name}: ${t ? `Daten ${Math.round((Date.now() - t) / 60000)} min alt` : 'keine Daten'}` };
  }
  return { cls: age !== null && age < 180 ? 'ok' : 'err', text: `Live · ${ageText}` };
}

function buildVm() {
  const t = now();
  const vm = {
    now: t,
    settings: app.settings,
    passes: app.passes,
    records: app.records,
    lux: app.lux,
    dataVersion: app.dataVersion,
    hasData: app.lastOk > 0,
    status: status(),
    // Prognose unsicher, wenn Trier Süd (Hauptquelle) oder alles veraltet ist.
    stale: staleStations().includes('sued') || (!isDemo() && (!app.lastOk || Date.now() - app.lastOk > STALE_MS)),
  };
  if (!isDemo() && !hasKeys()) {
    vm.screen = 'setup';
    return vm;
  }
  const viewer = pickViewer(app.passes, app.settings, t);
  const forced = params.get('screen'); // nur zum Testen, z. B. ?demo=1&screen=near
  if (forced && IDLE_SCREENS.includes(forced)) {
    vm.screen = forced;
  } else if (viewer) {
    vm.screen = 'viewer';
    vm.viewer = viewer;
  } else {
    const idx = Math.floor(Date.now() / (app.settings.rotateIdleSec * 1000)) % IDLE_SCREENS.length;
    vm.screen = IDLE_SCREENS[idx];
  }
  return vm;
}

function tick() {
  const vm = buildVm();
  const key = layoutKey(vm);
  if (key !== app.lastKey) {
    root.innerHTML = renderApp(vm).s;
    app.lastKey = key;
  }
  applyBinds(root, computeBinds(vm));
}

function rerender() {
  app.lastKey = '';
  tick();
}

// ---------- Bedienung ----------

let toastTimer = null;
function toast(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 5000);
}

// „Zug am Fenster“: Welcher Zug ist es? Bei mehreren möglichen Zügen fragen statt raten.
function calibrate() {
  const t = now();
  const cands = app.passes
    .filter((p) => !p.cancelled && !p.tapped && Math.abs(p.pass - t) <= 3 * 60 * 1000)
    .sort((a, b) => Math.abs(a.pass - t) - Math.abs(b.pass - t));
  if (!cands.length) return logUnknown(t);
  // Eindeutig: nur ein Kandidat und höchstens 90 s Abweichung.
  if (cands.length === 1 && Math.abs(cands[0].pass - t) <= 90 * 1000) return confirmTrain(cands[0], t);
  pickTrain(cands, t);
}

function logUnknown(t) {
  if (isDemo()) return toast('Demo: unbekannter Zug wird nicht gespeichert.');
  const n = logUnknownTrain(t);
  toast(`Zug ohne Fahrplandaten um ${new Date(t).toTimeString().slice(0, 5)} notiert – heute ${n}. Vermutlich Güter- oder Sonderzug.`);
}

function pickTrain(cands, t) {
  const box = document.createElement('div');
  box.className = 'picker';
  const rel = (p) => {
    const s = Math.round((p.pass - t) / 1000);
    return s >= 0 ? `erwartet in ${s} s` : `erwartet vor ${-s} s`;
  };
  box.innerHTML = html`<div class="picker-card">
    <h2>Welcher Zug fährt gerade vorbei?</h2>
    ${cands.slice(0, 4).map((p, i) => html`<button class="picker-opt" data-i="${i}">
      <b>${p.label}</b><span>${p.dir === 'south' ? '' : '← '}${p.dest}${p.dir === 'south' ? ' →' : ''}</span><em>${rel(p)}</em></button>`)}
    <button class="picker-opt unknown" data-i="unknown"><b>Unbekannter Zug</b><span>z. B. Güterzug</span><em></em></button>
    <button class="btn" data-i="cancel">Abbrechen</button>
  </div>`.s;
  document.body.appendChild(box);
  const timer = setTimeout(() => box.remove(), 30 * 1000);
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b && e.target !== box) return;
    clearTimeout(timer);
    box.remove();
    if (!b || b.dataset.i === 'cancel') return;
    if (b.dataset.i === 'unknown') return logUnknown(t);
    confirmTrain(cands[Number(b.dataset.i)], t);
  });
}

// Lernstufen: wenige Beobachtungen verschieben den Wert nur vorsichtig, ab 6 gilt der eigene Median.
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const trust = (n) => (n >= 6 ? 1 : n >= 3 ? 0.6 : n >= 1 ? 0.3 : 0);
const blend = (base, list) => Math.round(base + trust(list.length) * (median(list) - base));

function confirmTrain(near, t) {
  const err = (t - near.pass) / 1000; // positiv: Zug kam später als berechnet
  // Dieser Zug ist jetzt am Fenster – Anzeige sofort umstellen statt weiterzuzählen.
  app.taps[near.key] = t;
  const when = Math.abs(err) < 5 ? 'fast genau wie berechnet' : `${Math.abs(Math.round(err))} s ${err > 0 ? 'später' : 'früher'} als berechnet`;
  if (isDemo()) {
    recompute(); app.dataVersion++; rerender();
    return toast(`${near.label}: ${when}. Demo – Kalibrierung wird nicht gespeichert.`);
  }
  // Richtung Süden wird der Versatz zur Abfahrt addiert, Richtung Norden von der Ankunft abgezogen.
  const sign = near.kind.startsWith('south') ? 1 : -1;
  const observed = Math.round(Math.max(-120, Math.min(600, near.offset + sign * err)));
  const obs = { ...(app.settings.calibObs || {}) };
  const lineKey = `${near.kind}|${near.label}`;
  obs[near.kind] = [...(obs[near.kind] || []), observed].slice(-9);
  obs[lineKey] = [...(obs[lineKey] || []), observed].slice(-9);
  const general = blend(DEFAULT_SETTINGS.offsets[near.kind], obs[near.kind]);
  app.settings.calibObs = obs;
  app.settings.offsets = { ...app.settings.offsets, [near.kind]: general };
  app.settings.lineOffsets = { ...(app.settings.lineOffsets || {}), [lineKey]: blend(general, obs[lineKey]) };
  saveSettings(app.settings);
  recompute();
  app.dataVersion++;
  rerender();
  const n = obs[lineKey].length;
  toast(`${near.label}: ${when}. Gemerkt (${n} Beobachtung${n === 1 ? '' : 'en'}${n < 6 ? ', wird vorsichtig angepasst' : ''}).`);
}

function onSettingsChange(next, { refetch } = {}) {
  app.settings = next;
  saveSettings(next);
  recompute();
  app.dataVersion++;
  if (refetch) {
    app.stationsChecked = false;
    refresh().then(rerender);
  }
  rerender();
}

root.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === 'settings') {
    openSettings({ settings: app.settings, lines: [...new Set(app.passes.map((p) => p.label))], onChange: onSettingsChange, onClose: rerender, onCalibrate: calibrate });
  } else if (action === 'demo') {
    onSettingsChange({ ...app.settings, demo: true }, { refetch: true });
  } else if (action === 'tap') {
    calibrate();
  }
});

// Bildschirm wach halten (zusätzlich in iPadOS "Automatische Sperre: Nie" einstellen)
let wakeLock = null;
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* nicht verfügbar */ }
}
document.addEventListener('pointerdown', keepAwake);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    keepAwake();
    refresh().then(rerender);
  }
});

// ---------- Start ----------

(async function start() {
  await initModels();
  tick();
  await refresh();
  rerender();
  scheduleRefresh();
  setInterval(tick, speed > 1 ? 250 : 1000);
})();

// Offline-Speicher für die App-Dateien (nur über HTTPS/localhost verfügbar, z. B. GitHub Pages).
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* ohne Offline-Speicher weiter */ });
}
