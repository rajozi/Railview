// Darstellung: erzeugt HTML für die Screens und aktualisiert laufende Werte (Countdown, Position) pro Sekunde.
import { STRIP, BRANCHES, TRACK_INFO, lineColor } from './config.js';
import { matchLuxPass } from './api.js';
import { stripPosition, trainState } from './trains.js';
import { modelFor, photoUrl } from './store.js';

const S = 1000;

// ---------- kleine Helfer ----------

class Raw { constructor(s) { this.s = s; } }
export const raw = (s) => new Raw(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(fmt).join('') : v === false || v == null ? '' : esc(v));
export function html(strings, ...vals) {
  return raw(strings.reduce((out, s, i) => out + s + (i < vals.length ? fmt(vals[i]) : ''), ''));
}

const pad = (n) => String(n).padStart(2, '0');
export const hhmm = (t) => { const d = new Date(t); return `${d.getHours()}:${pad(d.getMinutes())}`; };
const hhmmss = (t) => { const d = new Date(t); return `${d.getHours()}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const mss = (sec) => `${Math.floor(sec / 60)}:${pad(Math.floor(sec % 60))}`;
const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTHS = ['Jan', 'Feb', 'März', 'Apr', 'Mai', 'Juni', 'Juli', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

const ICON = {
  logo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 3 4 21M17 3l3 18M6.2 8h11.6M5.5 13h13M4.8 18h14.4"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
  house: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M3 11 12 4l9 7v9H3z"/><path d="M9 20v-6h6v6"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
};

const TRAIN_SVG = `<svg viewBox="0 0 240 90" fill="none" aria-hidden="true" class="train-svg">
<path d="M8 22 Q10 10 24 10 H204 Q226 10 234 36 V70 H8 Z" fill="#2A3442" stroke="#5B6878" stroke-width="1.5"/>
<g fill="#7CC8FF" opacity=".5"><rect x="28" y="20" width="22" height="12" rx="3"/><rect x="56" y="20" width="22" height="12" rx="3"/><rect x="84" y="20" width="22" height="12" rx="3"/><rect x="136" y="20" width="22" height="12" rx="3"/><rect x="164" y="20" width="22" height="12" rx="3"/><rect x="28" y="42" width="22" height="12" rx="3"/><rect x="56" y="42" width="22" height="12" rx="3"/><rect x="84" y="42" width="22" height="12" rx="3"/><rect x="136" y="42" width="22" height="12" rx="3"/><rect x="164" y="42" width="22" height="12" rx="3"/></g>
<rect x="112" y="38" width="16" height="30" rx="2" fill="#1C2430" stroke="#5B6878"/>
<g fill="#0B0E12" stroke="#5B6878" stroke-width="1.5"><circle cx="36" cy="74" r="6"/><circle cx="56" cy="74" r="6"/><circle cx="180" cy="74" r="6"/><circle cx="200" cy="74" r="6"/></g>
<path d="M0 82 H240" stroke="#3A4656" stroke-width="2"/></svg>`;

function badge(label, cat, extra = '') {
  return html`<span class="badge ${extra}" style="background:${lineColor(label, cat)}">${label}</span>`;
}

// Drei Zustände: Echtzeit pünktlich · Echtzeit verspätet · keine Echtzeit („nur Fahrplan“).
// Ohne Echtzeit wissen wir nicht, ob der Zug pünktlich ist – also nicht „pünktlich“ behaupten.
export function delayState(ev) {
  if (ev.cancelled) return { text: 'fällt aus', cls: 'bad' };
  if (ev.delay > 0) return { text: `+${ev.delay} min`, cls: 'bad' };
  if (ev.rt === false || ev.realtime === false) return { text: 'nur Fahrplan', cls: 'plan' };
  return { text: 'pünktlich', cls: 'ok' };
}

function delayChip(t) {
  const d = delayState(t);
  return html`<span class="chip chip-${d.cls}">${d.text}</span>`;
}

function dirLabel(t) {
  return t.dir === 'south'
    ? html`<span class="dir">stadtauswärts <i class="ico">${raw(ICON.right)}</i></span>`
    : html`<span class="dir"><i class="ico">${raw(ICON.left)}</i> stadteinwärts</span>`;
}

// Ehrlicher Countdown: Die DB liefert nur ganze Minuten, die Vorbeifahrt ist daher
// nie sekundengenau. Rund um die erwartete Zeit steht „Jetzt“, sonst 10-s-Schritte;
// ohne Echtzeit nur Minuten nach Fahrplan; bei alten Daten ein Hinweis.
const NOW_BAND = 30; // Sekunden vor/nach der berechneten Zeit

// Phase der Vorbeifahrt: kommt / jetzt / vorbei – bestimmt Farbe und Aussehen aus der Ferne.
export function phaseOf(t, now) {
  const s = Math.round((t.pass - now) / S);
  return Math.abs(s) <= NOW_BAND ? 'now' : s < 0 ? 'past' : 'come';
}

function countdownParts(t, now, stale = false) {
  const s = Math.round((t.pass - now) / S);
  const warn = stale ? ' · Prognose unsicher' : '';
  const phase = phaseOf(t, now);
  if (phase === 'now') return { phase, label: `Jetzt erwartet${warn}`, pre: '', value: 'Jetzt', unsure: stale };
  if (phase === 'past') return { phase, label: t.tapped ? 'Bestätigt vorbei vor' : `Vorbei (geschätzt) vor etwa${warn}`, pre: 'vor', value: mss(Math.round(-s / 10) * 10), unsure: stale };
  if (!t.realtime) return { phase, label: `Nach Fahrplan, keine Echtzeit${warn}`, pre: 'in', value: `${Math.max(1, Math.round(s / 60))} min`, unsure: true };
  return { phase, label: `Am Fenster in etwa${warn}`, pre: 'in', value: mss(Math.round(s / 10) * 10), unsure: stale };
}

const PHASE_CHIP = { come: 'Zug kommt', now: 'Zug am Fenster', past: 'Zug ist vorbei' };

function inMin(t, now) {
  const m = Math.round((t.pass - now) / 60000);
  if (m <= 0) return 'jetzt';
  return `in ${m} min`;
}

// ---------- Kopfzeile ----------

function header(vm, chip, dots) {
  return html`<header class="top">
    <div class="brand"><i class="ico logo">${raw(ICON.logo)}</i><span class="brand-name">Railview</span>
      <span class="chip ${chip.cls}">${chip.text}</span>
      ${dots ? html`<span class="dots">${dots.map((on) => html`<span class="${on ? 'on' : ''}"></span>`)}</span>` : ''}
    </div>
    <div class="meta">
      <span class="status ${vm.status.cls}"><i></i><span data-b="status">${vm.status.text}</span></span>
      <span class="date" data-b="date"></span>
      <span class="clock" data-b="clock"></span>
      ${vm.screen !== 'viewer' && vm.screen !== 'setup' ? html`<button class="tap-btn small" data-action="tap">Zug am Fenster</button>` : ''}
      <button class="icon-btn" data-action="settings" aria-label="Einstellungen öffnen"><i class="ico">${raw(ICON.settings)}</i></button>
    </div>
  </header>`;
}

// ---------- Streckenband ----------

// Höhen im Streckenband (rem): zwei Gleise bis zum Abzweig, dann zwei Äste.
const Y = { south: 3.1, north: 4.1, main: 3.6, saar: 1.9, lux: 6.2 };

// Pin-Position: links/rechts entlang der Strecke, oben/unten je nach Gleis bzw. Ast
export function pinPlace(t, now) {
  const x = stripPosition(t, now);
  const track = t.dir === 'south' ? Y.south : Y.north;
  const branchY = Y[t.branch] ?? Y.saar;
  const j0 = STRIP.junction - 1, j1 = STRIP.junction + 6;
  const k = x <= j0 ? 0 : x >= j1 ? 1 : (x - j0) / (j1 - j0);
  return { l: x, tp: track + (branchY - track) * k - 0.7 };
}

function stationMark(name, x, y, above, lift = 1.75) {
  return html`<div class="st-dot" style="left:${x}%;top:${y - 0.375}rem"></div>
    <div class="st-name" style="left:${x}%;top:${above ? y - lift : y + 0.6}rem">${name}</div>`;
}

function trackStrip(trains, now) {
  return html`<section class="card track">
    <div class="track-head"><span>Position (berechnet) · <span data-b="state-${trains[0].key}">${trainState(trains[0], now)}</span></span><span>${TRACK_INFO} · schematisch</span></div>
    <div class="strip">
      <svg class="lines" viewBox="0 0 100 80" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 31 H${STRIP.junction - 1} L${STRIP.junction + 6} 19 H100 M0 41 H${STRIP.junction - 1} L${STRIP.junction + 6} 62 H100 M${STRIP.junction - 1} 31 L${STRIP.junction + 6} 62 M${STRIP.junction - 1} 41 L${STRIP.junction + 6} 19" />
      </svg>
      ${stationMark('Trier Hbf', STRIP.hbf, Y.main, true, 2.75)}
      ${stationMark('Trier Süd', STRIP.sued, Y.main, true, 2.75)}
      ${stationMark(BRANCHES.saar.stations[0], STRIP.b1, Y.saar, true)}
      ${stationMark(BRANCHES.saar.stations[1] + ' · Saar', STRIP.b2, Y.saar, true)}
      ${stationMark(BRANCHES.lux.stations[0], STRIP.b1, Y.lux, false)}
      ${stationMark(BRANCHES.lux.stations[1] + ' · Lux', STRIP.b2, Y.lux, false)}
      <div class="junction-name" style="left:${STRIP.junction + 2}%">Abzweig</div>
      <div class="win-mark" style="left:${STRIP.window}%"><b></b><span><i class="ico">${raw(ICON.house)}</i>Fenster</span></div>
      ${trains.map((t) => {
        const pl = pinPlace(t, now);
        return html`<div class="train-pin ${t.dir}" data-bl="pos-${t.key}" style="left:${pl.l.toFixed(2)}%;top:${pl.tp.toFixed(2)}rem;background:${lineColor(t.label, t.cat)}">
        ${t.dir === 'north' ? raw(`<i class="ico">${ICON.left}</i>`) : ''}${t.label}${t.dir === 'south' ? raw(`<i class="ico">${ICON.right}</i>`) : ''}</div>`;
      })}
    </div>
  </section>`;
}

// ---------- Zug-Viewer ----------

function photoBlock(t, small = false) {
  const m = modelFor(t.label);
  const url = photoUrl(m);
  return html`<div class="photo ${small ? 'small' : ''}">${url ? html`<img src="${url}" alt="${m.name}">` : raw(TRAIN_SVG)}</div>`;
}

function techCard(t) {
  const m = modelFor(t.label);
  const rows = [
    ['Modell', m ? m.name : 'noch nicht zugeordnet'],
    ['Bauart', m?.kind || '–'],
    ['Betreiber', m?.operator || '–'],
    ['Höchstgeschw.', m?.vmax ? `${m.vmax} km/h` : '–'],
    ['Tempo am Fenster', raw(`≈ ${t.speed} km/h <span class="muted">geschätzt</span>`)],
  ];
  return html`<div class="card tech"><h2>Fahrzeug &amp; Fahrt</h2>
    ${rows.map(([k, v]) => html`<div class="row"><span class="muted">${k}</span><span>${v}</span></div>`)}
  </div>`;
}

function routeCard(t, now) {
  return html`<div class="card route"><h2>Verlauf</h2>
    ${t.route.map((x) => {
      const past = x.time && x.time < now - 30 * S && !x.window;
      const cls = x.window ? 'win' : past ? 'past' : x.end ? 'end' : '';
      return html`<div class="stop ${cls}">
        <span class="dot"></span>
        <span class="name">${x.viaAbove && x.via ? html`<span class="via-sub">über ${x.via}</span>` : ''}${x.name}${x.via && !x.viaAbove ? html`<span class="via-sub">über ${x.via}</span>` : ''}</span>
        <span class="time">${x.time ? (x.window ? '≈ ' : '') + hhmm(x.time) : ''}</span>
        <span class="delay">${x.cancelled ? 'fällt aus' : x.delay > 0 ? '+' + x.delay : ''}</span>
      </div>`;
    })}
  </div>`;
}

function nextChips(vm, exclude) {
  const list = vm.passes.filter((t) => t.pass > vm.now && !exclude.includes(t.key) && !t.cancelled).slice(0, 3);
  if (!list.length) return '';
  return html`<footer class="next"><span class="muted">Danach</span>
    ${list.map((t) => html`<div class="mini">${badge(t.label, t.cat, 'sm')}<span>${t.dest}</span><span class="muted">≈ ${hhmm(t.pass)}</span></div>`)}
    <button class="tap-btn" data-action="tap">Zug am Fenster</button>
  </footer>`;
}

function viewerSingle(vm, sel) {
  const t = sel.trains[0];
  const cd = countdownParts(t, vm.now, vm.stale);
  const multi = sel.all.length > 1;
  const pill = multi
    ? html`<span class="chip chip-soft">${sel.locked ? 'gleich am Fenster' : `Zug ${sel.index + 1} von ${sel.all.length}`}</span>`
    : '';
  const destSize = t.dest.length <= 11 ? 'xl' : t.dest.length <= 16 ? 'l' : 'm';
  return html`<main class="screen viewer far phase-${cd.phase}">
    <section class="hero">
      <div class="hero-main">
        <div class="hero-line">${badge(t.label, t.cat, 'xl')}<span class="dir-big">${t.dir === 'south' ? raw(ICON.right) : raw(ICON.left)}</span></div>
        <h1 class="dest ${destSize}">${t.dest}</h1>
        <div class="hero-small">
          <span>Zug ${t.num}</span>${dirLabel(t)}${pill}
          <span>${t.viaText}</span>
          ${delayChip(t)}${t.stopping ? html`<span class="chip">Trier Süd ${t.dir === 'south' ? 'ab' : 'an'} ${hhmm((t.dir === 'south' ? t.at.sued.dp : t.at.sued.ar).time)}</span>` : html`<span class="chip">ohne Halt in Trier Süd</span>`}${t.platform ? html`<span class="chip">Gleis ${t.platform}</span>` : ''}
        </div>
      </div>
      <div class="card countdown">
        <div class="cd-label" data-b="cdl-${t.key}">${cd.label}</div>
        <div class="cd"><span class="cd-pre" data-b="cdp-${t.key}">${cd.pre}</span><span data-b="cd-${t.key}">${cd.value}</span></div>
        <div class="cd-sub">am Fenster ≈ ${hhmm(t.pass)} Uhr</div>
      </div>
    </section>
    ${trackStrip(sel.all.length > 1 ? [t, ...sel.all.filter((x) => x.key !== t.key)] : [t], vm.now)}
    <section class="details">
      <div class="card photo-card">${photoBlock(t)}<div><div class="model-name">${modelFor(t.label)?.name || t.label}</div><div class="muted small">${modelFor(t.label) && photoUrl(modelFor(t.label)) ? '' : 'Foto in den Einstellungen hinterlegen'}</div></div></div>
      ${techCard(t)}
      ${routeCard(t, vm.now)}
    </section>
    ${nextChips(vm, sel.all.map((x) => x.key))}
  </main>`;
}

function viewerMeet(vm, sel) {
  return html`<main class="screen viewer meet">
    <div class="meet-title"><i class="ico">${raw(ICON.left)}</i>Zugbegegnung am Fenster<i class="ico">${raw(ICON.right)}</i></div>
    <section class="halves">
      ${sel.trains.map((t) => {
        const cd = countdownParts(t, vm.now, vm.stale);
        return html`<div class="card half ${t.dir} phase-${cd.phase}">
          <div class="hero-meta">${badge(t.label, t.cat, 'lg')}<span>Zug ${t.num}</span>${dirLabel(t)}</div>
          <h1>${t.dest}</h1>
          <div class="sub">${t.viaText}</div>
          <div class="half-row">
            <div><div class="cd-label" data-b="cdl-${t.key}">${cd.label}</div><div class="cd"><span class="cd-pre" data-b="cdp-${t.key}">${cd.pre}</span><span data-b="cd-${t.key}">${cd.value}</span></div></div>
            ${photoBlock(t, true)}
          </div>
          <div class="chips">${delayChip(t)}<span class="chip">${modelFor(t.label)?.name || 'Modell nicht zugeordnet'}</span></div>
        </div>`;
      })}
    </section>
    ${trackStrip(sel.trains, vm.now)}
    ${nextChips(vm, sel.all.map((x) => x.key))}
  </main>`;
}

// ---------- Ruhe-Screens ----------

function idleNext(vm) {
  const upcoming = vm.passes.filter((t) => t.pass > vm.now - 30 * S && t.pass < vm.now + 90 * 60 * S);
  const first = upcoming.find((t) => !t.cancelled);
  if (!first) {
    return html`<main class="screen idle"><div class="card empty"><h1>Gerade keine Züge in Sicht</h1><p class="muted">${vm.hasData ? 'In den nächsten 90 Minuten ist kein Zug am Fenster geplant.' : 'Noch keine Daten – siehe Status oben rechts.'}</p></div></main>`;
  }
  const rest = upcoming.filter((t) => t !== first).slice(0, 7);
  return html`<main class="screen idle next-screen">
    <h1 class="screen-title">Als Nächstes am Fenster</h1>
    <section class="card next-hero">
      <div>
        <div class="hero-meta">${badge(first.label, first.cat, 'lg')}<span>Zug ${first.num}</span>${dirLabel(first)}</div>
        <h2>${first.dest}</h2>
        <div class="sub">${first.viaText}</div>
      </div>
      <div class="next-when"><div class="cd" data-b="in-${first.key}">${inMin(first, vm.now)}</div><div class="muted">am Fenster ≈ ${hhmm(first.pass)} ${first.delay > 0 ? `· +${first.delay} min` : ''}</div></div>
    </section>
    <section class="card list">
      ${rest.map((t) => html`<div class="lrow ${t.cancelled ? 'cancel' : ''}">
        <span class="ltime">≈ ${hhmm(t.pass)}</span>
        <span class="lin" data-b="in-${t.key}">${inMin(t, vm.now)}</span>
        ${badge(t.label, t.cat)}
        <span class="ldest">${t.dest}<span class="muted small">${t.stopping ? '' : ' · ohne Halt'}</span></span>
        ${dirLabel(t)}
        ${delayChip(t)}
      </div>`)}
    </section>
  </main>`;
}

function boardRows(records, passMap, now, limit = 8, horizonMin = 0) {
  return (records || [])
    .filter((r) => r.dp && r.dp.time >= now - 60 * S && (!horizonMin || r.dp.time <= now + horizonMin * 60 * S))
    .sort((a, b) => (a.dp.pt ?? a.dp.time) - (b.dp.pt ?? b.dp.time))
    .slice(0, limit)
    .map((r) => {
      const route = r.dp.route;
      const p = passMap.get(r.key);
      return {
        time: hhmm(r.dp.pt ?? r.dp.time),
        state: delayState(r.dp).text,
        bad: delayState(r.dp).cls === 'bad',
        label: r.label,
        cat: r.cat,
        dest: route[route.length - 1] || '',
        via: route.slice(0, -1).slice(0, 3).join(' · '),
        platform: r.dp.platform,
        win: p ? (p.pass < now - 30 * S ? 'vorbei' : hhmm(p.pass)) : '',
        soon: p && p.pass >= now - 30 * S && p.pass < now + 15 * 60 * S,
        passes: !!p,
      };
    });
}

function board(name, sub, rows, foot, dimOthers = false) {
  return html`<div class="card board ${dimOthers ? 'dim-others' : ''}">
    <div class="board-head"><h2>${name}</h2><span class="muted small">${sub}</span></div>
    <div class="bcols"><span class="c-time">Ab</span><span class="c-line">Linie</span><span class="c-dest">Ziel</span><span class="c-pl">Gl.</span><span class="c-win">Fenster</span></div>
    <div class="brows">${rows.length ? rows.map((r) => html`<div class="brow ${r.passes ? 'passes' : 'other'}">
      <div class="c-time"><div class="btime">${r.time}</div><div class="bstate ${r.bad ? 'bad' : 'ok'}">${r.state}</div></div>
      <span class="c-line">${badge(r.label, r.cat)}</span>
      <div class="c-dest"><div class="bdest">${r.dest}</div><div class="bvia">${r.via}</div></div>
      <span class="c-pl">${r.platform}</span>
      <span class="c-win ${r.soon ? 'soon' : ''}">${r.passes ? html`<i class="ico">${raw(ICON.house)}</i>${r.win}` : '–'}</span>
    </div>`) : html`<div class="muted empty-board">Keine Abfahrten in den Daten.</div>`}</div>
    ${foot ? html`<div class="muted small bfoot">${foot}</div>` : ''}
  </div>`;
}

function idleNear(vm) {
  const passMap = new Map(vm.passes.map((t) => [t.key, t]));
  return html`<main class="screen idle boards">
    ${board('Trier Süd', '600 m nördlich · alle Züge kommen am Fenster vorbei', boardRows(vm.records.sued, passMap, vm.now), '')}
    ${board('Karthaus', 'südlich · Halt nur für RB', boardRows(vm.records.karthaus, passMap, vm.now), 'RE 11, RE 1 und IC fahren hier ohne Halt durch.')}
  </main>`;
}

function luxBoard(vm) {
  if (!vm.lux.enabled) {
    return html`<div class="card board"><div class="board-head"><h2>Luxembourg</h2><span class="muted small">Gare Centrale</span></div>
      </div>`; // bewusst leer, bis ein mobiliteit.lu-Schlüssel eingetragen ist (Hinweis steht in LIESMICH)
  }
  const rows = (vm.lux.departures || [])
    .filter((d) => d.time >= vm.now - 60 * S && d.time <= vm.now + 120 * 60 * S)
    .sort((a, b) => (a.pt ?? a.time) - (b.pt ?? b.time))
    .slice(0, 20)
    .map((d) => {
      // Fensterzeit: deutsche Prognose, sobald vorhanden; sonst grob Abfahrt + 42 min („≈“).
      // Züge Richtung Wittlich nur mit Prognose: Sie können über die Weststrecke fahren.
      const match = d.cancelled ? null : matchLuxPass(d, vm.passes);
      const guess = !match && !d.cancelled && /trier|koblenz/i.test(d.dest) && !/trier.?west/i.test(d.dest);
      const st = delayState(d);
      return {
        time: hhmm(d.pt ?? d.time), state: st.text, bad: st.cls === 'bad',
        label: d.label, cat: d.cat, dest: d.dest, via: '', platform: d.platform,
        win: match ? hhmm(match.pass) : guess ? '≈ ' + hhmm(d.time + 42 * 60 * S) : '',
        passes: !!match || guess, soon: false,
      };
    });
  return board('Luxembourg', vm.lux.error || 'Gare Centrale · nächste 2 Stunden', rows, '', true);
}

function idleHubs(vm) {
  const passMap = new Map(vm.passes.map((t) => [t.key, t]));
  return html`<main class="screen idle boards">
    ${board('Trier Hbf', 'alle Richtungen · nächste 2 Stunden', boardRows(vm.records.hbf, passMap, vm.now, 20, 120), 'Hell mit Haus-Symbol: kommt am Fenster vorbei. Abgeschwächt: fährt in eine andere Richtung.', true)}
    ${luxBoard(vm)}
  </main>`;
}

function setupScreen() {
  return html`<main class="screen setup">
    <div class="card setup-card">
      <h1>Willkommen bei Railview</h1>
      <p>Für Live-Daten braucht es einen kostenlosen Zugang zur DB-Schnittstelle OpenBoards:</p>
      <ol>
        <li>Auf <b>developers.deutschebahn.com</b> (DB API Marketplace) registrieren.</li>
        <li>Eine Anwendung anlegen und die API <b>„OpenBoards“</b> abonnieren (kostenloser Plan, nicht RIS::Boards).</li>
        <li>Client-ID und API-Key unter <b>Einstellungen → Zugang</b> eintragen.</li>
      </ol>
      <div class="setup-actions">
        <button class="btn primary" data-action="settings">Einstellungen öffnen</button>
        <button class="btn" data-action="demo">Demo ansehen</button>
      </div>
    </div>
  </main>`;
}

// ---------- Gesamtseite ----------

export const IDLE_SCREENS = ['next', 'near', 'hubs'];

export function layoutKey(vm) {
  if (vm.screen === 'viewer') {
    const s = vm.viewer;
    return `v:${s.mode}:${s.trains.map((t) => `${t.key}/${phaseOf(t, vm.now)}`).join(',')}:${s.locked ? 1 : 0}:${s.all.length}:${vm.dataVersion}`;
  }
  return `i:${vm.screen}:${vm.dataVersion}:${vm.status.cls}`;
}

export function renderApp(vm) {
  if (vm.screen === 'setup') return html`${header(vm, { cls: 'chip-soft', text: 'Einrichtung' })}${setupScreen()}`;
  if (vm.screen === 'viewer') {
    const s = vm.viewer;
    const ph = phaseOf(s.trains[0], vm.now);
    const chip = s.mode === 'meet' ? { cls: 'chip-accent', text: 'Zugbegegnung' } : { cls: ph === 'past' ? 'chip-soft' : 'chip-accent', text: PHASE_CHIP[ph] };
    return html`${header(vm, chip)}${s.mode === 'meet' ? viewerMeet(vm, s) : viewerSingle(vm, s)}`;
  }
  const idx = IDLE_SCREENS.indexOf(vm.screen);
  const dots = IDLE_SCREENS.map((_, i) => i === idx);
  const titles = { next: 'Nächste Züge', near: 'Abfahrten in der Nähe', hubs: 'Große Bahnhöfe' };
  const body = vm.screen === 'near' ? idleNear(vm) : vm.screen === 'hubs' ? idleHubs(vm) : idleNext(vm);
  return html`${header(vm, { cls: 'chip-soft', text: titles[vm.screen] }, dots)}${body}`;
}

// Werte, die sich jede Sekunde ändern
export function computeBinds(vm) {
  const d = new Date(vm.now);
  const b = {
    clock: `${d.getHours()}:${pad(d.getMinutes())}`,
    date: `${DAYS[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`,
    status: vm.status.text,
  };
  for (const t of vm.passes) {
    if (t.pass < vm.now - 15 * 60 * S || t.pass > vm.now + 120 * 60 * S) continue;
    const cd = countdownParts(t, vm.now, vm.stale);
    b[`cd-${t.key}`] = cd.value;
    b[`cdl-${t.key}`] = cd.label;
    b[`cdp-${t.key}`] = cd.pre;
    b[`state-${t.key}`] = trainState(t, vm.now);
    b[`in-${t.key}`] = inMin(t, vm.now);
    b[`pos-${t.key}`] = pinPlace(t, vm.now);
  }
  return b;
}

export function applyBinds(root, binds) {
  for (const el of root.querySelectorAll('[data-b]')) {
    const v = binds[el.dataset.b];
    if (v !== undefined && el.textContent !== String(v)) el.textContent = v;
  }
  for (const el of root.querySelectorAll('[data-bl]')) {
    const v = binds[el.dataset.bl];
    if (v !== undefined) {
      el.style.left = v.l.toFixed(2) + '%';
      el.style.top = v.tp.toFixed(2) + 'rem';
    }
  }
}
