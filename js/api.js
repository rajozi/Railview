// Datenabruf direkt aus dem Browser:
// - DB OpenBoards-API (DB API Marketplace, offiziell, kostenlos, CORS erlaubt)
// - mobiliteit.lu-API (ATP Luxemburg, CORS erlaubt)
import { norm } from './config.js';

const LUX_BASE = 'https://cdt.hafas.de/opendata/apiserver';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Fertiger Datensatz für einen Halt eines Zuges an einer Station.
export function finishRecord(r, stationName) {
  const line = (r.dp && r.dp.line) || (r.ar && r.ar.line) || '';
  const label = line ? `${r.cat} ${line}`.replace(/^(\D+) \1/, '$1') : `${r.cat} ${r.num}`;
  const fix = (ev) => {
    if (!ev || ev.hidden) return null;
    return {
      ...ev,
      time: ev.ct ?? ev.pt,
      delay: ev.ct && ev.pt ? Math.round((ev.ct - ev.pt) / 60000) : 0,
      cancelled: ev.cs === 'c',
      platform: ev.cp || ev.pp,
      route: ev.cpath || ev.path || [],
    };
  };
  return { ...r, station: stationName, label: label.trim(), ar: fix(r.ar), dp: fix(r.dp) };
}

// ---------- Stationsdaten über DB OpenBoards ----------
// Timetables ist für neue Abos nicht mehr buchbar. OpenBoards (kostenlos, 10 Anfragen/s)
// liefert Abfahrten und Ankünfte als JSON; Aufruf per POST, CORS erlaubt (geprüft 6.12.2026).
// Feldnamen aus Fremdcode und einer aufgezeichneten Antwort übernommen – live noch zu prüfen.

const OB_BASE = 'https://apis.deutschebahn.com/db-api-marketplace/apis/open-boards/v1';
const WINDOWS = [-30, 0, 30]; // 30-min-Fenster rund um jetzt; eine Anfrage deckt ca. 30 min ab

// Alle DB-Abrufe laufen nacheinander durch eine Warteschlange: höchstens ~4 pro Sekunde
// (Limit 10/s). Nach einem 429 pausiert die Warteschlange 2 Minuten.
let queue = Promise.resolve();
let pausedUntil = 0;
const GAP_MS = 250;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function obPost(path, body, settings) {
  const job = queue.then(async () => {
    const wait = pausedUntil - Date.now();
    if (wait > 0) throw new ApiError('DB-API pausiert nach „zu viele Abrufe“', 429);
    try {
      return await obPostNow(path, body, settings);
    } finally {
      await sleep(GAP_MS);
    }
  });
  queue = job.catch(() => {});
  return job;
}

async function obPostNow(path, body, settings) {
  // Ohne Antwort nach 15 s abbrechen; das Zeitfenster nutzt dann die älteren Daten.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  let res;
  try {
    res = await fetch(OB_BASE + path, {
    signal: ctrl.signal,
    method: 'POST',
    headers: {
      'DB-Client-Id': settings.dbClientId,
      'DB-Api-Key': settings.dbApiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
  });
  } catch (e) {
    throw new ApiError(e.name === 'AbortError' ? 'DB-API antwortet nicht (Zeitüberschreitung)' : `Netzwerkfehler: ${e.message}`, 0);
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 404) return null;
  if (res.status === 429) pausedUntil = Date.now() + 2 * 60 * 1000;
  if (!res.ok) {
    const hint = res.status === 401 || res.status === 403 ? 'API-Schlüssel oder OpenBoards-Abo prüfen' : res.status === 429 ? 'zu viele Abrufe' : 'Fehler';
    throw new ApiError(`DB-API ${res.status}: ${hint}`, res.status);
  }
  return res.json();
}

function isoLocal(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00${sign}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
}

function nameMap(data) {
  const m = new Map();
  for (const sp of [...(data?.stopPlaces || []), ...(data?.stations || [])]) {
    const n = (sp.localizedNames || []).find((x) => x.language === 'deu') || (sp.localizedNames || [])[0];
    if (sp.evaNumber && n?.name && !m.has(sp.evaNumber)) m.set(sp.evaNumber, n.name);
  }
  return m;
}

const isCancelled = (e) =>
  e.canceled === true || e.cancelled === true || /^CANCEL/.test(e.timeType || '') || e.journeyInfo?.canceled === true || e.journeyInfo?.cancelled === true;

// Ein OpenBoards-Eintrag → Ereignis im Format, das finishRecord/trains.js erwarten.
function obEvent(e, names, kind) {
  const t = e.transport || {};
  const nm = (eva) => names.get(eva) || eva;
  const via = (t.via || []).map((v) => nm(v.evaNumber));
  let path;
  if (kind === 'dp') {
    const dest = t.direction?.stopPlaces?.at(-1)?.evaNumber || e.journeyInfo?.destination?.evaNumber;
    path = [...via, dest ? nm(dest) : null].filter(Boolean);
  } else {
    const orig = e.journeyInfo?.origin?.evaNumber;
    path = [orig ? nm(orig) : null, ...via].filter(Boolean);
  }
  path = path.filter((x, i) => x !== path[i - 1]);
  const pt = e.timeSchedule ? Date.parse(e.timeSchedule) : null;
  const ct = e.time ? Date.parse(e.time) : null;
  return {
    pt: pt ?? ct,
    ct: ct && pt && ct !== pt ? ct : null,
    pp: e.platformSchedule?.name || '',
    cp: e.platform?.name || '',
    line: (t.line?.name || '').replace(/^[A-Za-z]+\s*/, ''),
    path,
    cpath: null,
    cs: isCancelled(e) ? 'c' : '',
    hidden: false,
    rt: !!e.timeType && e.timeType !== 'SCHEDULE', // Echtzeitprognose vorhanden?
  };
}

const cache = new Map(); // `${eva}-${kind}-${start}` -> { at, data }

async function board(eva, kind, startMs, settings) {
  const k = `${eva}-${kind}-${startMs}`;
  const hit = cache.get(k);
  // Nur das laufende Fenster wird jede Minute neu geholt, die anderen alle 5 Minuten.
  const current = Date.now() >= startMs && Date.now() < startMs + 30 * 60 * 1000;
  const maxAge = current ? 55 * 1000 : 5 * 60 * 1000;
  if (hit && Date.now() - hit.at < maxAge) return hit.data;
  try {
    const data = await obPost(kind === 'dp' ? '/departures' : '/arrivals', {
      stopPlaceOrStation: { evaNumbers: [String(eva)] },
      timeWindow: { timeStart: isoLocal(startMs) },
      maxViaStops: 10,
      maxEntriesPerTransportType: 50,
      languages: ['deu'],
    }, settings);
    cache.set(k, { at: Date.now(), data });
    for (const [ck, v] of cache) if (Date.now() - v.at > 2 * 3600 * 1000) cache.delete(ck);
    return data;
  } catch (e) {
    // Abruf gescheitert (z. B. „zu viele Abrufe“): lieber ältere Daten zeigen als eine leere Tafel.
    if (hit) return { ...hit.data, stale: true };
    throw e;
  }
}

// Diagnose je Bahnhof: wie viele Abrufe klappten, wie viele Einträge kamen, letzter Fehler.
export const diagnostics = {};

export async function fetchStation(station, settings, now = Date.now()) {
  const slot = Math.floor(now / (30 * 60 * 1000)) * 30 * 60 * 1000; // feste Fenster → Cache greift
  const jobs = [];
  // Für Karthaus reichen die Abfahrten (nur Tafel und Zeiten).
  const kinds = station.id === 'karthaus' ? ['dp'] : ['ar', 'dp'];
  for (const kind of kinds) {
    // Abfahrtstafel Trier Hbf: zusätzlich die nächsten 2 Stunden.
    const wins = station.id === 'hbf' && kind === 'dp' ? [...WINDOWS, 60, 90, 120] : WINDOWS;
    for (const m of wins) jobs.push([kind, slot + m * 60 * 1000]);
  }
  const settled = await Promise.allSettled(jobs.map(([kind, t]) => board(station.eva, kind, t, settings).then((d) => [kind, d])));
  const results = settled.filter((x) => x.status === 'fulfilled').map((x) => x.value);
  const failed = settled.filter((x) => x.status === 'rejected');
  diagnostics[station.name] = {
    at: Date.now(),
    windows: jobs.length,
    ok: results.filter(([, d]) => d && !d.stale).length,
    stale: results.filter(([, d]) => d?.stale).length,
    empty: results.filter(([, d]) => !d).length,
    entries: { ar: 0, dp: 0, skipped: 0 },
    error: failed[0]?.reason?.message || '',
    // je Zeitfenster: Art, Start, Anzahl, früheste/späteste Zeit – zeigt, ob die Bahn Fenster kürzt
    perWindow: settled.map((x, i) => {
      const [kind, start] = jobs[i];
      const d = x.status === 'fulfilled' ? x.value[1] : null;
      const list = (d && (kind === 'dp' ? d.departures : d.arrivals)) || [];
      const times = list.map((e) => Date.parse(e.timeSchedule || e.time)).filter(Number.isFinite).sort((a, b) => a - b);
      return { kind, start, n: list.length, first: times[0] || null, last: times[times.length - 1] || null, failed: x.status !== 'fulfilled' };
    }),
    raw: results.map(([kind, d]) => ({ kind, data: d })),
  };
  if (!results.length) throw settled[0].reason; // nur wenn alles fehlschlägt
  const byKey = new Map();
  for (const [kind, data] of results) {
    if (!data) continue;
    const names = nameMap(data);
    for (const e of (kind === 'dp' ? data.departures : data.arrivals) || []) {
      const t = e.transport || {};
      if (t.replacementTransport || /BUS/i.test(t.type || '') || /^bus/i.test(t.category || '')) { diagnostics[station.name].entries.skipped++; continue; }
      diagnostics[station.name].entries[kind]++;
      const key = e.journeyId || `${t.category}-${t.journeyNumber}-${(e.timeSchedule || '').slice(0, 10)}`;
      const r = byKey.get(key) || { id: key, key, cat: t.category || '', num: String(t.journeyNumber || ''), hasTl: true, ar: null, dp: null };
      r[kind] = obEvent(e, names, kind);
      byKey.set(key, r);
    }
  }
  return [...byKey.values()].map((r) => finishRecord(r, station.name));
}

// OpenBoards hat keine Stationssuche; die Stationsnummern stehen fest in config.js.
export async function lookupEva() {
  return null;
}

// ---------- Luxemburg (mobiliteit.lu) ----------

let luxStopId = null;

async function luxGet(path, settings) {
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${LUX_BASE}${path}${sep}accessId=${encodeURIComponent(settings.luxKey)}&format=json&lang=de`);
  if (!res.ok) throw new ApiError(`Luxemburg-API ${res.status}`, res.status);
  return res.json();
}

export async function fetchLuxembourg(settings) {
  if (!luxStopId) {
    const loc = await luxGet('/location.name?input=' + encodeURIComponent('Luxembourg, Gare Centrale') + '&type=S&maxNo=5', settings);
    const list = (loc.stopLocationOrCoordLocation || []).map((x) => x.StopLocation).filter(Boolean);
    const hit = list.find((s) => /gare/i.test(s.name) && /luxembourg/i.test(s.name)) || list[0];
    if (!hit) throw new ApiError('Luxembourg Gare nicht gefunden', 404);
    luxStopId = hit.extId || hit.id;
  }
  const data = await luxGet(`/departureBoard?id=${encodeURIComponent(luxStopId)}&duration=120&maxJourneys=30`, settings);
  const deps = data.Departure || [];
  const toMs = (date, time) => (date && time ? new Date(`${date}T${time}`).getTime() : null);
  return deps
    .map((d) => {
      const prod = (Array.isArray(d.Product) ? d.Product[0] : d.Product) || {};
      const cat = (prod.catOut || '').trim();
      const line = (prod.line || prod.displayNumber || '').trim();
      const pt = toMs(d.date, d.time);
      const ct = toMs(d.rtDate || d.date, d.rtTime);
      return {
        label: (cat && line ? `${cat} ${line}` : (d.name || '').trim()) || '?',
        cat,
        dest: d.direction || '',
        time: ct ?? pt,
        pt,
        delay: ct && pt ? Math.round((ct - pt) / 60000) : 0,
        platform: d.rtTrack || d.track || '',
        cancelled: d.cancelled === true || d.reachable === false,
        isTrain: /^(RE|RB|IC|ICE|EC|TER|TGV|IR|TRN|CRE|CRB)/i.test(cat) || !!d.ProductAtStop?.catOutL?.match(/zug|train/i),
      };
    })
    .filter((d) => d.time && d.isTrain);
}
