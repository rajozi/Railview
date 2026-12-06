// Demo-Daten ohne API-Schlüssel: ein 15-Minuten-Szenario, das sich wiederholt.
// Enthält einen einzelnen Zug, zwei Züge im Fenster (Wechsel) und eine Zugbegegnung.
import { finishRecord } from './api.js';

const S = 1000;
const CYCLE = 15 * 60 * S;

const HOMBURG = ['Karthaus', 'Saarburg (Bz Trier)', 'Merzig (Saar)', 'Saarlouis Hbf', 'Völklingen', 'Saarbrücken Hbf', 'St Ingbert', 'Homburg (Saar) Hbf'];
const PERL_N = ['Perl', 'Nittel', 'Wasserliesch', 'Konz Mitte', 'Karthaus'];
const SCENARIO = [
  { at: 90, cat: 'RE', line: '11', num: '5136', dir: 'south', stop: true, delay: 2, before: ['Koblenz Hbf', 'Bullay (DB)', 'Wittlich Hbf', 'Trier Hbf'], after: ['Kreuz Konz', 'Igel', 'Luxembourg'] },
  { at: 240, cat: 'RB', line: '82', num: '12163', dir: 'north', stop: true, delay: 4, before: PERL_N, after: ['Trier Hbf'] },
  { at: 330, cat: 'RB', line: '71', num: '12565', dir: 'south', stop: true, delay: 0, before: ['Trier Hbf'], after: HOMBURG },
  { at: 480, cat: 'RE', line: '1', num: '4128', dir: 'south', stop: false, delay: 1, before: ['Koblenz Hbf', 'Cochem (Mosel)', 'Wittlich Hbf'], after: ['Konz', 'Saarburg (Bz Trier)', 'Merzig (Saar)', 'Saarbrücken Hbf', 'Kaiserslautern Hbf', 'Mannheim Hbf'] },
  { at: 498, cat: 'RB', line: '71', num: '12562', dir: 'north', stop: true, delay: 0, before: ['Homburg (Saar) Hbf', 'Saarbrücken Hbf', 'Merzig (Saar)', 'Saarburg (Bz Trier)', 'Karthaus'], after: ['Trier Hbf', 'Pfalzel', 'Trier Hafenstraße'] },
];
// Weitere Züge an Trier Hbf, die nicht am Fenster vorbeikommen (nur für die Tafel).
const HBF_OTHERS = [
  { at: 150, cat: 'RE', line: '12', num: '32418', after: ['Kordel', 'Gerolstein', 'Euskirchen', 'Köln Messe/Deutz'], platform: '11' },
  { at: 420, cat: 'RB', line: '81', num: '12201', after: ['Trier Hafenstraße', 'Schweich (DB)', 'Wittlich Hbf', 'Bullay (DB)', 'Koblenz Hbf'], platform: '10' },
  { at: 690, cat: 'RE', line: '11', num: '5115', after: ['Wittlich Hbf', 'Bullay (DB)', 'Koblenz Hbf'], platform: '4' },
];

function ev(time, delay, platform, route, line) {
  return { pt: time - delay * 60 * S, ct: delay ? time : null, pp: platform, cp: '', line, path: route, cpath: null, cs: '', hidden: false };
}

let t0 = null;
// Nur zum Testen: ?demo=1&at=469 springt 469 s in den Ablauf (z. B. für eine Zugbegegnung).
const AT = Number(new URLSearchParams(location.search).get('at')) || 0;

export function demoRecords(now, offsets) {
  if (t0 === null) t0 = now - AT * S;
  const out = { sued: [], hbf: [], karthaus: [] };
  const k0 = Math.floor((now - t0) / CYCLE);
  for (let k = k0 - 1; k <= k0 + 4; k++) {
    const base = t0 + k * CYCLE;
    SCENARIO.forEach((z, i) => {
      const key = `demo${k}-${i}`;
      const P = base + z.at * S;
      const d = z.delay;
      const mk = (station, ar, dp) => finishRecord({ id: key, key, cat: z.cat, num: z.num, ar, dp }, station);
      if (z.dir === 'south' && z.stop) {
        const depSued = P - offsets.southStop * S;
        const arrSued = depSued - 60 * S;
        const depHbf = arrSued - 180 * S;
        out.sued.push(mk('Trier Süd', ev(arrSued, d, '1', z.before, z.line), ev(depSued, d, '1', z.after, z.line)));
        const hbfArr = z.before.length > 1 ? ev(depHbf - 300 * S, d, '3', z.before.slice(0, -1), z.line) : null;
        out.hbf.push(mk('Trier Hbf', hbfArr, ev(depHbf, d, '3', ['Trier Süd', ...z.after], z.line)));
        if (z.after[0] === 'Karthaus') {
          out.karthaus.push(mk('Karthaus', ev(P + 190 * S, d, '1', [...z.before, 'Trier Süd'], z.line), ev(P + 220 * S, d, '1', z.after.slice(1), z.line)));
        }
      } else if (z.dir === 'north' && z.stop) {
        const arrSued = P + offsets.northStop * S;
        const depSued = arrSued + 60 * S;
        out.sued.push(mk('Trier Süd', ev(arrSued, d, '2', z.before, z.line), ev(depSued, d, '2', z.after, z.line)));
        out.hbf.push(mk('Trier Hbf', ev(depSued + 180 * S, d, '2', [...z.before, 'Trier Süd'], z.line), z.after.length > 1 ? ev(depSued + 300 * S, d, '2', z.after.slice(1), z.line) : null));
        if (z.before[z.before.length - 1] === 'Karthaus') {
          out.karthaus.push(mk('Karthaus', ev(P - 220 * S, d, '2', z.before.slice(0, -1), z.line), ev(P - 190 * S, d, '2', ['Trier Süd', 'Trier Hbf'], z.line)));
        }
      } else if (z.dir === 'south') {
        const depHbf = P - offsets.southThrough * S;
        out.hbf.push(mk('Trier Hbf', ev(depHbf - 240 * S, d, '1', z.before, z.line), ev(depHbf, d, '1', z.after, z.line)));
      }
    });
    HBF_OTHERS.forEach((z, i) => {
      const key = `demo${k}-o${i}`;
      out.hbf.push(finishRecord({ id: key, key, cat: z.cat, num: z.num, ar: null, dp: ev(base + z.at * S, 0, z.platform, z.after, z.line) }, 'Trier Hbf'));
    });
  }
  return out;
}

export function demoLuxembourg(now) {
  const m = 60 * S;
  const start = Math.ceil(now / (5 * m)) * 5 * m;
  const rows = [
    [0, 'RE 11', 'RE', 'Koblenz Hbf', '13', 0],
    [2, 'RE', 'RE', 'Troisvierges', '7', 0],
    [4, 'TER', 'TER', 'Metz-Ville', '10', 5],
    [6, 'RB', 'RB', 'Esch-sur-Alzette', '11', 0],
    [9, 'IC', 'IC', 'Bruxelles-Midi', '4', 0],
    [13, 'RB', 'RB', 'Kleinbettingen', '5', 0],
    [16, 'RB', 'RB', 'Wasserbillig', '12', 0],
    [30, 'RE', 'RE', 'Ettelbruck', '8', 0],
  ];
  return rows.map(([min, label, cat, dest, platform, delay]) => ({
    label, cat, dest, platform, delay, pt: start + min * m, time: start + (min + delay) * m, cancelled: false, isTrain: true,
  }));
}
