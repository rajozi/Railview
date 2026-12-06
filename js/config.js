// Feste Konfiguration: Stationen, Streckengeometrie, Voreinstellungen.

export const STATIONS = {
  sued: { id: 'sued', name: 'Trier Süd', eva: '8005905' },
  hbf: { id: 'hbf', name: 'Trier Hbf', eva: '8000134' },
  // EVA laut OpenStreetMap (uic_ref); wird beim Start über /station geprüft.
  karthaus: { id: 'karthaus', name: 'Karthaus', eva: '8000402' },
};

// Bahnhöfe "hinter" dem Fenster (Richtung Konz/Saarbrücken/Luxemburg/Perl).
// Ein Zug, der von Trier Hbf direkt zu einem dieser Halte fährt, kommt am Fenster vorbei.
const SOUTH_KEYS = [
  'karthaus', 'konz', 'kreuzkonz', 'igel', 'wasserbillig', 'luxembourg', 'luxemburg',
  'saarburg', 'perl', 'nittel', 'wellen', 'temmels', 'oberbillig', 'wasserliesch',
  'kanzem', 'wiltingen', 'serrig', 'mettlach', 'besseringen', 'merzig', 'beckingen',
  'dillingen', 'saarlouis', 'völklingen', 'saarbrücken', 'homburg', 'kaiserslautern',
  'mannheim', 'metz', 'thionville', 'apach', 'mertert', 'betzdorf',
];

export function norm(name) {
  return String(name || '').toLowerCase().replace(/[\s().\-]/g, '');
}

export function isSouth(name) {
  const n = norm(name);
  return SOUTH_KEYS.some((k) => n.startsWith(k));
}

// ---------- Logisches Streckenmodell (kein maßstäblicher Gleisplan) ----------
// Trier Hbf ── Trier Süd ── FENSTER ── Abzweig ─┬─ Ast „Saar“: Karthaus · Konz · Saarburg · Perl · Saarbrücken
//                                                └─ Ast „Lux“:  Kreuz Konz · Igel · Wasserbillig · Luxembourg
// Die Trierer Weststrecke (Ehrang – Pfalzel – Trier West – Karthaus) umgeht das Fenster.
// Eine Fahrt kommt nur am Fenster vorbei, wenn sie Trier Süd berührt, oder Trier Hbf UND
// einen Halt hinter dem Abzweig – und dabei keinen Halt der Weststrecke.
// Zuordnung der Äste: Annahme, vor Ort zu prüfen.
const WEST_KEYS = ['trierwest', 'triereuren', 'trierzewen', 'trierpfalzel', 'pfalzel', 'trierhafenstraße', 'hafenstraße', 'trierehrangort', 'ehrangort'];
const LUX_KEYS = ['kreuzkonz', 'igel', 'wasserbillig', 'luxembourg', 'luxemburg', 'mertert', 'betzdorf'];

export function isWest(name) {
  const n = norm(name);
  return WEST_KEYS.some((k) => n.startsWith(k));
}

// 'lux' oder 'saar' – welcher Ast hinter dem Abzweig
export function branchOf(names) {
  return names.some((x) => LUX_KEYS.some((k) => norm(x).startsWith(k))) ? 'lux' : 'saar';
}

// Positionen auf dem Streckenband in Prozent (nicht maßstäblich).
// Links Trier Süd, rechts der Abzweig – so wie aus dem Fenster gesehen.
export const STRIP = { hbf: 6, sued: 28, window: 46, junction: 60, b1: 78, b2: 94 };

// Halte auf den beiden Ästen hinter dem Abzweig (Positionen b1, b2)
export const BRANCHES = {
  saar: { label: 'Richtung Saar / Perl', stations: ['Karthaus', 'Konz'] },
  lux: { label: 'Richtung Luxemburg', stations: ['Kreuz Konz', 'Igel'] },
};

export const TRACK_INFO = 'Moselstrecke 3010 · zweigleisig · max. 110 km/h';

export const DEFAULT_SETTINGS = {
  dbClientId: '',
  dbApiKey: '',
  luxKey: '',
  demo: false,
  before: 3, // Minuten vor der Vorbeifahrt
  after: 3, // Minuten nach der Vorbeifahrt
  lockSec: 30, // so viele Sekunden vor/nach der Vorbeifahrt bleibt der Viewer auf diesem Zug
  rotateTrainsSec: 8, // Wechsel zwischen mehreren Zügen im Fenster
  rotateIdleSec: 20, // Wechsel der Ruhe-Screens
  // Versatz Fenster ↔ Fahrplanzeit in Sekunden (wird durch Kalibrierung angepasst)
  offsets: {
    southStop: 50, // nach Abfahrt Trier Süd
    northStop: 50, // vor Ankunft Trier Süd
    southThrough: 150, // nach Abfahrt Trier Hbf (Zug hält nicht in Trier Süd)
    northThrough: 150, // vor Ankunft Trier Hbf
  },
};

export const OFFSET_LABELS = {
  southStop: 'stadtauswärts, hält in Trier Süd (nach Abfahrt)',
  northStop: 'stadteinwärts, hält in Trier Süd (vor Ankunft)',
  southThrough: 'stadtauswärts, ohne Halt (nach Abfahrt Trier Hbf)',
  northThrough: 'stadteinwärts, ohne Halt (vor Ankunft Trier Hbf)',
};

// Eigene Linienfarben (keine Betreiberfarben).
const LINE_COLORS = {
  'RE 11': '#B9A3FF',
  'RB 71': '#7FD8C4',
  'RB 82': '#F7A8C4',
  'RE 1': '#FFC27A',
  'RB 81': '#C5D99A',
  'RB 83': '#D9B8F5',
  'RB 87': '#D9B8F5',
  'RE 12': '#9EC5F0',
  'RB 22': '#D9C49A',
};

export function lineColor(label, cat) {
  if (LINE_COLORS[label]) return LINE_COLORS[label];
  if (cat === 'IC' || cat === 'ICE' || cat === 'EC') return '#E8ECF1';
  if (cat === 'TER') return '#E0C9A8';
  return '#A8C3E0';
}

// Grobe Tempo-Schätzung am Fenster (km/h). Keine öffentliche Quelle liefert echte Werte.
export const SPEED_ESTIMATE = { stop: 85, through: 100, trackMax: 110 };

// Startwerte für Zugmodelle – bitte vor Ort prüfen und in den Einstellungen anpassen.
// Startbibliothek der Zugmodelle (Angaben vom Bewohner, Stand 6.12.2026). Fotos pflegt er selbst.
// SEED_VERSION erhöhen, wenn sich die Liste ändert: vorhandene Geräte übernehmen dann die Texte,
// behalten aber ihre Fotos.
export const SEED_VERSION = 2;
export const SEED_MODELS = [
  {
    id: 'seed-kiss',
    name: 'Stadler KISS (CFL 2300)',
    kind: 'Dreiteiliger Doppelstock-Elektrotriebzug',
    operator: 'CFL',
    vmax: '160',
    power: '15 kV AC / 16,7 Hz; 25 kV AC / 50 Hz',
    lines: 'RE 11, DB 11, RB 87, RB 83',
    note: '79,84 m · 170,1 t · 3.000 kW · 284–292 Sitzplätze · Baujahre 2013–2020',
  },
  {
    id: 'seed-coradia',
    name: 'Alstom Coradia Continental (BR 1440)',
    kind: 'Vierteiliger Niederflur-Elektrotriebzug',
    operator: 'DB Regio Mitte',
    vmax: '160',
    power: '15 kV AC / 16,7 Hz',
    lines: 'RB 70, RB 71, RB 84',
    note: '73,30 m · ca. 145 t · 2.000 kW Dauerleistung · 206 Sitzplätze · Seit 2019 im Einsatz',
  },
  {
    id: 'seed-flirt-xl',
    name: 'Stadler FLIRT 3 XL (BR 3428)',
    kind: 'Vierteiliger Niederflur-Elektrotriebzug',
    operator: 'DB Regio Mitte',
    vmax: '160',
    power: '15 kV AC / 16,7 Hz',
    lines: 'RB 81, RB 82',
    note: '245 Sitzplätze · 507 Fahrgäste Gesamtkapazität · 30 Fahrradstellplätze · Regelbetrieb seit 14.12.2025',
  },
  {
    id: 'seed-flirt',
    name: 'Stadler FLIRT 3 (BR 429.1)',
    kind: 'Fünfteiliger Niederflur-Elektrotriebzug',
    operator: 'DB Regio Mitte (SÜWEX)',
    vmax: '160',
    power: '15 kV AC / 16,7 Hz',
    lines: 'RE 1, RE 2, RE 4, RE 14',
    note: '90,80 m · 2.000 kW · 270 Sitzplätze · Seit 2014 im Einsatz',
  },
];
