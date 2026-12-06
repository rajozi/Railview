// Aus den Stationsdaten berechnen, welche Züge wann am Fenster vorbeikommen.
import { STRIP, SPEED_ESTIMATE, isSouth, isWest, branchOf, norm } from './config.js';

const S = 1000;

// records: { sued: [...], hbf: [...], karthaus: [...] } – Ergebnis von fetchStation
// taps: { journeyKey: ms } – Zeitpunkte, an denen jemand „Zug am Fenster“ getippt hat.
// Sie ersetzen die Schätzung für genau diesen Zug.
export function computePasses(records, settings, taps = {}) {
  const off = settings.offsets;
  // Versatz je Linie (z. B. „southStop|RE 11“), sonst der allgemeine Wert der Richtung.
  const offFor = (kind, r) => settings.lineOffsets?.[`${kind}|${r.label}`] ?? off[kind];
  const passes = new Map();
  const byKey = (list) => new Map((list || []).map((r) => [r.key, r]));
  const sued = byKey(records.sued);
  const hbf = byKey(records.hbf);
  const karthaus = byKey(records.karthaus);

  // Die Reihenfolge der Halte ist bei OpenBoards nicht verlässlich (sortiert nach Anzeige-Priorität).
  // Deshalb nur Mengen prüfen: Welche Abschnitte berührt die Fahrt vor bzw. nach dieser Station?
  const touches = (list, fn) => (list || []).some(fn);
  const allNames = (r) => [...(r.ar?.route || []), ...(r.dp?.route || [])];

  // 1) Züge mit Halt in Trier Süd – kommen immer am Fenster vorbei
  for (const r of records.sued || []) {
    let p = null;
    if (r.dp && touches(r.dp.route, isSouth)) {
      p = { dir: 'south', kind: 'southStop', stopping: true, pass: r.dp.time + offFor('southStop', r) * S, offset: offFor('southStop', r), ev: r.dp };
    } else if (r.ar && touches(r.ar.route, isSouth)) {
      p = { dir: 'north', kind: 'northStop', stopping: true, pass: r.ar.time - offFor('northStop', r) * S, offset: offFor('northStop', r), ev: r.ar };
    } else if (r.dp && !touches(r.dp.route, (x) => norm(x) === norm('Trier Hbf'))) {
      p = { dir: 'south', kind: 'southStop', stopping: true, pass: r.dp.time + offFor('southStop', r) * S, offset: offFor('southStop', r), ev: r.dp };
    } else if (r.ar) {
      p = { dir: 'north', kind: 'northStop', stopping: true, pass: r.ar.time - offFor('northStop', r) * S, offset: offFor('northStop', r), ev: r.ar };
    }
    if (p) passes.set(r.key, build(r, p, { sued: r, hbf: hbf.get(r.key), karthaus: karthaus.get(r.key) }));
  }

  // 2) Züge ohne Halt in Trier Süd – über Trier Hbf erkannt.
  //    Bedingung: Halt hinter dem Abzweig auf der passenden Seite, kein Halt der Weststrecke.
  for (const r of records.hbf || []) {
    if (passes.has(r.key) || sued.has(r.key)) continue;
    // Weststrecke nur im Abschnitt prüfen, der am Fenster vorbeiführen würde
    // (Abfahrt Richtung Süden bzw. Ankunft aus dem Süden), nicht im ganzen Zuglauf.
    let p = null;
    if (r.dp && touches(r.dp.route, isSouth) && !touches(r.dp.route, isWest)) {
      p = { dir: 'south', kind: 'southThrough', stopping: false, pass: r.dp.time + offFor('southThrough', r) * S, offset: offFor('southThrough', r), ev: r.dp };
    } else if (r.ar && touches(r.ar.route, isSouth) && !touches(r.ar.route, isWest) && !touches(r.dp?.route, isSouth)) {
      p = { dir: 'north', kind: 'northThrough', stopping: false, pass: r.ar.time - offFor('northThrough', r) * S, offset: offFor('northThrough', r), ev: r.ar };
    }
    if (p) passes.set(r.key, build(r, p, { sued: sued.get(r.key), hbf: r, karthaus: karthaus.get(r.key) }));
  }

  for (const t of passes.values()) {
    if (taps[t.key]) { t.estimated = t.pass; t.pass = taps[t.key]; t.tapped = true; }
  }
  return [...passes.values()].sort((a, b) => a.pass - b.pass);
}

function build(r, p, at) {
  const before = r.ar?.route || [];
  const after = r.dp?.route || [];
  const origin = before[0] || r.station;
  const dest = after[after.length - 1] || r.station;
  const ev = p.ev;
  const route = buildRoute(r, p, at);
  return {
    key: r.key,
    label: r.label,
    cat: r.cat,
    num: r.num,
    dir: p.dir,
    kind: p.kind,
    stopping: p.stopping,
    pass: p.pass,
    offset: p.offset,
    delay: ev.delay,
    realtime: ev.rt !== false, // Demo-Daten haben kein rt-Feld
    cancelled: ev.cancelled,
    platform: at.sued ? (p.dir === 'south' ? at.sued.dp?.platform : at.sued.ar?.platform) : '',
    origin,
    dest,
    viaText: viaText(p.dir === 'south' ? after : before, p.dir),
    route,
    branch: branchOf([...before, ...after]),
    at,
    speed: p.stopping ? SPEED_ESTIMATE.stop : SPEED_ESTIMATE.through,
  };
}

function viaText(list, dir) {
  const stops = dir === 'south' ? list.slice(0, -1) : list.slice(1);
  if (!stops.length) return '';
  const pick = dir === 'south' ? stops.slice(0, 3) : stops.slice(-3);
  return (dir === 'south' ? 'über ' : 'von ') + (dir === 'south' ? pick : [list[0], ...pick.slice(-2)]).join(' · ');
}

// Verlauf mit Fenster-Markierung und den Zeiten, die wir kennen (Trier Hbf, Trier Süd, Karthaus).
// Verlauf ehrlich aufbauen: Die „über“-Liste von OpenBoards hat keine Zeiten und keine
// verlässliche Reihenfolge. Deshalb nur Start, Ziel und die Bahnhöfe mit bekannten Zeiten
// (Trier Hbf, Trier Süd, Karthaus) in geografischer Reihenfolge zeigen; alle übrigen Halte
// als blasse Sammelzeile „über …“ auf der richtigen Seite des Fensters.
const GEO = { [norm('Trier Hbf')]: 0, [norm('Trier Süd')]: 1, [norm('Karthaus')]: 3 }; // Fenster = 2

function buildRoute(r, p, at) {
  const known = [];
  for (const rec of [at.hbf, at.sued, at.karthaus]) {
    if (!rec) continue;
    const ev = p.dir === 'south' ? rec.dp || rec.ar : rec.ar || rec.dp;
    if (ev) known.push({ name: rec.station, time: ev.time, delay: ev.delay, cancelled: ev.cancelled, geo: GEO[norm(rec.station)] });
  }
  const before = r.ar?.route || [];
  const after = r.dp?.route || [];
  const origin = before[0] || r.station;
  const dest = after[after.length - 1] || r.station;
  const isKnown = (n) => known.some((k) => norm(k.name) === norm(n)) || norm(n) in GEO;
  const vias = (list, end) => [...new Set(list.filter((n) => !isKnown(n) && norm(n) !== norm(end)))];
  const viaBefore = vias(before, origin);
  const viaAfter = vias(after, dest);

  // Nach Fahrtrichtung sortieren: stadtauswärts Hbf → Süd → Fenster → Karthaus, stadteinwärts umgekehrt.
  const dirSign = p.dir === 'south' ? 1 : -1;
  const chain = [...known, { name: 'Fenster', time: p.pass, window: true, geo: 2 }]
    .sort((a, b) => dirSign * (a.geo - b.geo));

  // „über …“ als Unterzeile an Start bzw. Ziel – spart Zeilen in der Karte.
  const items = [];
  if (!isKnown(origin)) items.push({ name: origin, end: true, via: viaBefore.join(' · ') });
  else if (viaBefore.length) chain[0] = { ...chain[0], viaAbove: viaBefore.join(' · ') };
  items.push(...chain);
  if (!isKnown(dest)) items.push({ name: dest, end: true, via: viaAfter.join(' · '), viaAbove: true });
  else if (viaAfter.length) items[items.length - 1] = { ...items[items.length - 1], via: viaAfter.join(' · ') };
  return items;
}

// Kürzen auf maxItems Einträge rund um das Fenster.
export function routeExcerpt(route, maxItems = 7) {
  const w = route.findIndex((x) => x.window);
  if (route.length <= maxItems) return route;
  let start = Math.max(0, w - 2);
  let end = Math.min(route.length, start + maxItems);
  start = Math.max(0, end - maxItems);
  const out = route.slice(start, end);
  // Start- und Zielbahnhof sichtbar halten
  if (start > 0) out[0] = { ...route[0], gap: true };
  if (end < route.length) out[out.length - 1] = { ...route[route.length - 1], gap: true };
  return out;
}

// ---------- Position auf dem Streckenband ----------

function waypoints(t) {
  const P = t.pass;
  const st = t.at.sued;
  if (t.kind === 'southStop') {
    const dep = st.dp.time;
    const arr = st.ar?.time ?? dep - 60 * S;
    return [[arr - 180 * S, STRIP.hbf], [arr, STRIP.sued], [dep, STRIP.sued], [P, STRIP.window], [P + 60 * S, STRIP.junction], [P + 190 * S, STRIP.b1], [P + 290 * S, STRIP.b2]];
  }
  if (t.kind === 'northStop') {
    const arr = st.ar.time;
    const dep = st.dp?.time ?? arr + 60 * S;
    return [[P - 290 * S, STRIP.b2], [P - 190 * S, STRIP.b1], [P - 60 * S, STRIP.junction], [P, STRIP.window], [arr, STRIP.sued], [dep, STRIP.sued], [dep + 180 * S, STRIP.hbf]];
  }
  if (t.kind === 'southThrough') {
    return [[P - 150 * S, STRIP.hbf], [P - 45 * S, STRIP.sued], [P, STRIP.window], [P + 40 * S, STRIP.junction], [P + 160 * S, STRIP.b1], [P + 220 * S, STRIP.b2]];
  }
  return [[P - 220 * S, STRIP.b2], [P - 160 * S, STRIP.b1], [P - 40 * S, STRIP.junction], [P, STRIP.window], [P + 45 * S, STRIP.sued], [P + 150 * S, STRIP.hbf]];
}

export function stripPosition(t, now) {
  const w = waypoints(t);
  if (now <= w[0][0]) return w[0][1];
  for (let i = 1; i < w.length; i++) {
    if (now <= w[i][0]) {
      const [t0, p0] = w[i - 1];
      const [t1, p1] = w[i];
      return t1 === t0 ? p1 : p0 + ((now - t0) / (t1 - t0)) * (p1 - p0);
    }
  }
  return w[w.length - 1][1];
}

export function trainState(t, now) {
  const s = (t.pass - now) / S;
  if (Math.abs(s) <= 15) return 'fährt gerade vorbei';
  if (s < 0) return 'ist vorbei';
  if (t.kind === 'southStop') {
    const st = t.at.sued;
    if (now < (st.ar?.time ?? st.dp.time)) return 'fährt auf Trier Süd zu';
    if (now < st.dp.time) return 'steht in Trier Süd';
    return 'unterwegs zum Fenster';
  }
  if (t.kind === 'southThrough') return now < t.pass - 150 * S ? 'steht in Trier Hbf' : 'unterwegs zum Fenster';
  return 'unterwegs zum Fenster';
}

// ---------- Was zeigt der Viewer gerade? ----------
// Regeln:
// - Züge mit Vorbeifahrt in [jetzt − after, jetzt + before] sind "im Fenster".
// - Mehrere Züge: Wechsel alle rotateTrainsSec Sekunden.
// - Ab lockSec vor bis lockSec nach der Vorbeifahrt bleibt der Viewer auf diesem Zug.
// - Zwei oder mehr Züge gleichzeitig in diesem ±lockSec-Bereich: geteilte Ansicht (Zugbegegnung).
export function pickViewer(passes, settings, now) {
  const inWindow = passes.filter((t) => !t.cancelled && t.pass >= now - settings.after * 60 * S && t.pass <= now + settings.before * 60 * S);
  if (!inWindow.length) return null;
  const locked = inWindow.filter((t) => Math.abs(t.pass - now) <= settings.lockSec * S);
  if (locked.length >= 2) {
    const pair = locked.slice(0, 2).sort((a, b) => (a.dir === b.dir ? a.pass - b.pass : a.dir === 'south' ? -1 : 1));
    return { mode: 'meet', trains: pair, all: inWindow };
  }
  if (locked.length === 1) return { mode: 'single', trains: locked, all: inWindow, locked: true };
  const i = Math.floor(now / (settings.rotateTrainsSec * S)) % inWindow.length;
  return { mode: 'single', trains: [inWindow[i]], all: inWindow, locked: false, index: i };
}
