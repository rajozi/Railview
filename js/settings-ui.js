// Einstellungen als Vollbild-Overlay. Alles wird nur auf diesem iPad gespeichert.
import { OFFSET_LABELS, DEFAULT_SETTINGS } from './config.js';
import { getModels, saveModel, deleteModel, modelLines, modelFor, photoUrl, shrinkImage, loadUnknownTrains, clearUnknownTrains, exportBackup, importBackup } from './store.js';
import { html, raw } from './ui.js';
import { diagnostics } from './api.js';

const el = document.getElementById('settings');
let ctx = null;
let editing = null; // Modell-ID, die gerade bearbeitet wird ('new' für neu)
let draft = {}; // Vorbelegung für ein neues Modell (z. B. Linie aus den Live-Daten)

export function openSettings(options) {
  ctx = options;
  editing = null;
  el.hidden = false;
  render();
}

function close() {
  el.hidden = true;
  el.innerHTML = '';
  ctx.onClose();
}

function field(label, name, value, attrs = '') {
  return html`<label class="field"><span>${label}</span><input name="${name}" value="${value ?? ''}" ${raw(attrs)}></label>`;
}

function numField(label, name, value, min, max, unit) {
  return html`<label class="field num"><span>${label}</span><span class="numwrap"><input name="${name}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${value}"><em>${unit}</em></span></label>`;
}

function modelEditor(m) {
  const url = photoUrl(m);
  return html`<form class="model-edit" data-id="${m.id || 'new'}">
    <div class="model-edit-photo">
      ${url ? html`<img src="${url}" alt="">` : html`<div class="photo-empty">Kein Foto</div>`}
      <label class="btn small">Foto wählen<input type="file" name="photo" accept="image/*" hidden></label>
    </div>
    <div class="grid2">
      ${field('Name', 'name', m.name)}
      ${field('Linien (mit Komma)', 'lines', m.lines)}
      ${field('Bauart', 'kind', m.kind)}
      ${field('Betreiber', 'operator', m.operator)}
      ${field('Höchstgeschw. (km/h)', 'vmax', m.vmax)}
      ${field('Strom', 'power', m.power)}
    </div>
    ${field('Notiz', 'note', m.note)}
    <div class="row-actions">
      <button type="submit" class="btn primary">Speichern</button>
      <button type="button" class="btn" data-act="cancel">Abbrechen</button>
      ${m.id ? html`<button type="button" class="btn danger" data-act="delete">Löschen</button>` : ''}
    </div>
  </form>`;
}

const fmtTime = (ms) => new Date(ms).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// Gespeicherte Beobachtungen je Fall: zeigt, dass die Kalibrierung wirklich gespeichert ist.
function calibStatus(s) {
  const obs = s.calibObs || {};
  return html`<div class="calib-status">
    <h3>Gespeicherte Beobachtungen</h3>
    ${Object.keys(OFFSET_LABELS).map((k) => {
      const list = obs[k] || [];
      const def = DEFAULT_SETTINGS.offsets[k];
      return html`<div class="calib-row">
        <span>${OFFSET_LABELS[k]}</span>
        <b>${s.offsets[k]} s</b>
        <span class="muted small">${list.length
          ? `${list.length} Beobachtung${list.length === 1 ? '' : 'en'}: ${list.join(', ')} s · Startwert ${def} s`
          : `noch keine Beobachtung · Startwert ${def} s`}</span>
        ${Object.keys(s.lineOffsets || {}).filter((lk) => lk.startsWith(`${k}|`)).map((lk) => html`<span class="muted small line-calib">${lk.split('|')[1]}: <b>${s.lineOffsets[lk]} s</b> (${(obs[lk] || []).length}× beobachtet)</span>`)}
      </div>`;
    })}
    <button class="btn small" data-act="reset-calib">Kalibrierung zurücksetzen</button>
  </div>`;
}

function unknownTrains() {
  const list = loadUnknownTrains();
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const today = list.filter((x) => x >= d0.getTime()).length;
  return html`<section class="card">
    <h2>Unbekannte Züge</h2>
    <p class="muted small">Mit „Zug am Fenster“ notiert, als kein Zug im Fahrplan erwartet war – vermutlich Güter- oder Sonderzüge. Heute: ${today}, insgesamt: ${list.length}.</p>
    ${list.length ? html`<ul class="unknown-list">${list.slice(-12).reverse().map((ms) => html`<li>${fmtTime(ms)}</li>`)}</ul>
      <button class="btn small" data-act="clear-unknown">Liste leeren</button>` : html`<p class="muted">Noch keine notiert.</p>`}
  </section>`;
}

const hm = (ms) => (ms ? new Date(ms).toTimeString().slice(0, 5) : '–');

function diagnosis() {
  const names = Object.keys(diagnostics);
  return html`<section class="card">
    <h2>Diagnose DB-Abruf</h2>
    <p class="muted small">Je Bahnhof: geklappte Abrufe (von allen Zeitfenstern), gelieferte Ankünfte/Abfahrten, aussortierte Busse.</p>
    ${names.length ? names.map((n) => {
      const d = diagnostics[n];
      return html`<div class="calib-row"><span>${n}</span><b>${d.ok}/${d.windows} ok</b>
        <span class="muted small win-diag">${(d.perWindow || []).map((w) => `${w.kind === 'dp' ? 'ab' : 'an'} ${hm(w.start)}: ${w.failed ? 'Fehler' : `${w.n}${w.n ? ` (${hm(w.first)}–${hm(w.last)})` : ''}`}`).join(' · ')}</span>
        <span class="muted small">${d.entries.ar} Ankünfte · ${d.entries.dp} Abfahrten · ${d.entries.skipped} aussortiert${d.stale ? ` · ${d.stale} aus älteren Daten` : ''}${d.empty ? ` · ${d.empty} ohne Antwort` : ''} · ${new Date(d.at).toTimeString().slice(0, 8)}${d.error ? ` · Fehler: ${d.error}` : ''}</span></div>`;
    }) : html`<p class="muted">Noch kein Live-Abruf (Demo oder kein Schlüssel).</p>`}
    ${names.length ? html`<button class="btn small" data-act="share-raw">Rohdaten an Entwickler schicken</button>` : ''}
  </section>`;
}

// Linien, die am Fenster vorbeikommen, aber noch kein Modell haben – mit einem Tipp anlegen.
function missingLines() {
  const lines = (ctx.lines || []).filter((l) => !modelFor(l)).sort();
  if (!lines.length) return '';
  return html`<div class="missing-lines"><span class="muted small">Linien am Fenster ohne Modell:</span>
    ${lines.map((l) => html`<button class="btn small" data-act="new-line" data-line="${l}">+ ${l}</button>`)}</div>`;
}

function backupSection() {
  return html`<section class="card">
    <h2>Sicherung</h2>
    <p class="muted small">Speichert Einstellungen, Kalibrierung, unbekannte Züge und alle Zugmodelle mit Fotos in einer Datei (z. B. in iCloud Drive). Mit „Wiederherstellen“ auf diesem oder einem anderen Gerät zurückholen.</p>
    <label class="check"><input type="checkbox" name="withKeys" id="backup-keys"> API-Schlüssel mitsichern (Datei dann nicht weitergeben)</label>
    <div class="row-actions">
      <button class="btn primary" data-act="export">Sichern</button>
      <label class="btn">Wiederherstellen<input type="file" name="restore" accept="application/json,.json" hidden></label>
    </div>
    <p class="muted small backup-msg"></p>
  </section>`;
}

// Rohantworten der Bahn (ohne Schlüssel – die stehen nur in den Anfragen) als Datei teilen.
async function shareRaw() {
  const out = { app: 'railview-diagnose', created: new Date().toISOString(), stations: diagnostics };
  const name = `railview-diagnose-${new Date().toISOString().slice(0, 16).replace(':', '')}.json`;
  const file = new File([JSON.stringify(out)], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Railview-Diagnose' });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click(); }
  } catch { /* abgebrochen */ }
}

async function doExport(btn) {
  const msg = el.querySelector('.backup-msg');
  btn.disabled = true; btn.textContent = 'Sichert …';
  try {
    const withKeys = el.querySelector('#backup-keys')?.checked;
    const data = await exportBackup(ctx.settings, withKeys);
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const name = `railview-sicherung-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    // iPad: Teilen-Menü („In Dateien sichern“); sonst normaler Download.
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Railview-Sicherung' });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    msg.textContent = `Gesichert: ${data.models.length} Modelle${withKeys ? ', mit Schlüsseln' : ', ohne Schlüssel'}.`;
  } catch (e) {
    if (e.name !== 'AbortError') msg.textContent = `Sichern fehlgeschlagen: ${e.message}`;
  } finally {
    btn.disabled = false; btn.textContent = 'Sichern';
  }
}

async function doRestore(file) {
  const msg = el.querySelector('.backup-msg');
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'railview') throw new Error('keine Railview-Sicherung');
    if (!confirm(`Sicherung vom ${new Date(data.created).toLocaleString('de-DE')} wiederherstellen? Einstellungen werden ersetzt, Modelle ergänzt bzw. überschrieben.`)) return;
    const next = await importBackup(data, ctx.settings);
    ctx.settings = next;
    ctx.onChange(next, { refetch: true });
    render();
    el.querySelector('.backup-msg').textContent = `Wiederhergestellt: ${data.models.length} Modelle${data.settings.dbApiKey ? ', mit Schlüsseln' : ''}.`;
  } catch (e) {
    msg.textContent = `Wiederherstellen fehlgeschlagen: ${e.message}`;
  }
}

function render() {
  const s = ctx.settings;
  const models = getModels();
  el.innerHTML = html`<div class="settings-panel">
    <header class="settings-head"><h1>Einstellungen</h1><button class="btn primary" data-act="close">Fertig</button></header>
    <div class="settings-body">
      <div class="settings-col">
        <section class="card">
          <h2>Zugang</h2>
          <form data-form="access">
            ${field('DB Client-ID', 'dbClientId', s.dbClientId, 'autocomplete="off" autocapitalize="off" spellcheck="false"')}
            ${field('DB API-Key', 'dbApiKey', s.dbApiKey, 'type="password" autocomplete="off"')}
            ${field('mobiliteit.lu-Schlüssel (optional)', 'luxKey', s.luxKey, 'type="password" autocomplete="off"')}
            <label class="check"><input type="checkbox" name="demo" ${raw(s.demo ? 'checked' : '')}> Demo-Daten statt Live-Daten</label>
          </form>
          <p class="muted small">Die Schlüssel bleiben nur auf diesem iPad gespeichert.</p>
        </section>
        <section class="card">
          <h2>Anzeige</h2>
          <form data-form="display" class="grid2">
            ${numField('Zug zeigen ab … vorher', 'before', s.before, 0, 10, 'min')}
            ${numField('… bis nach der Vorbeifahrt', 'after', s.after, 0, 10, 'min')}
            ${numField('Fest auf einem Zug ±', 'lockSec', s.lockSec, 0, 120, 's')}
            ${numField('Wechsel zwischen Zügen', 'rotateTrainsSec', s.rotateTrainsSec, 3, 60, 's')}
            ${numField('Ruhe-Screens wechseln', 'rotateIdleSec', s.rotateIdleSec, 5, 300, 's')}
          </form>
        </section>
        <section class="card">
          <h2>Kalibrierung</h2>
          <p class="muted small">Versatz zwischen Fahrplanzeit und Vorbeifahrt – allgemein je Richtung und, sobald beobachtet, je Linie. Am einfachsten: Wenn ein Zug genau vor dem Fenster ist, auf „Zug am Fenster“ tippen – dann passt Railview den Wert selbst an.</p>
          <form data-form="offsets">
            ${Object.keys(OFFSET_LABELS).map((k) => numField(OFFSET_LABELS[k], k, s.offsets[k], -120, 600, 's'))}
          </form>
          <button class="btn primary wide" data-act="tap">Zug am Fenster</button>
          ${calibStatus(s)}
        </section>
        ${unknownTrains()}
        ${backupSection()}
        ${diagnosis()}
      </div>
      <div class="settings-col">
        <section class="card">
          <div class="section-head"><h2>Zugmodelle &amp; Fotos</h2><button class="btn small" data-act="new">+ Modell</button></div>
          <p class="muted small">Ein Modell gilt für die eingetragenen Linien, z. B. „RE 11“ oder „RB 71, RB 82“.</p>
          ${missingLines()}
          ${editing === 'new' ? modelEditor(draft) : ''}
          ${models.map((m) => (editing === m.id ? modelEditor(m) : html`<div class="model-row">
            <div class="thumb">${photoUrl(m) ? html`<img src="${photoUrl(m)}" alt="">` : html`<span>kein Foto</span>`}</div>
            <div class="model-text"><b>${m.name || 'Ohne Namen'}</b><span class="muted small">${modelLines(m).join(', ') || 'keine Linie'}${m.note ? ' · ' + m.note : ''}</span></div>
            <button class="btn small" data-act="edit" data-id="${m.id}">Bearbeiten</button>
          </div>`))}
          ${!models.length && editing !== 'new' ? html`<p class="muted">Noch keine Modelle.</p>` : ''}
        </section>
      </div>
    </div>
  </div>`.s;
}

function readForm(form) {
  const out = {};
  for (const input of form.querySelectorAll('input')) {
    if (input.type === 'file') continue;
    if (input.type === 'number') {
      // Ungültige Zahlen nicht speichern: auf min/max begrenzen, leer/kaputt → Feld überspringen.
      const v = Number(input.value);
      if (input.value === '' || !Number.isFinite(v)) continue;
      const min = input.min === '' ? -Infinity : Number(input.min);
      const max = input.max === '' ? Infinity : Number(input.max);
      out[input.name] = Math.min(max, Math.max(min, v));
      input.value = out[input.name];
      continue;
    }
    out[input.name] = input.type === 'checkbox' ? input.checked : input.value.trim();
  }
  return out;
}

el.addEventListener('change', async (e) => {
  if (e.target.name === 'restore' && e.target.files?.[0]) { await doRestore(e.target.files[0]); return; }
  if (e.target.name === 'withKeys') return;
  const form = e.target.closest('form[data-form]');
  if (!form) {
    // Foto im Modell-Editor
    if (e.target.name === 'photo' && e.target.files?.[0]) {
      const editForm = e.target.closest('form.model-edit');
      editForm.dataset.pending = 'busy';
      editForm._photo = await shrinkImage(e.target.files[0]);
      editForm.dataset.pending = 'done';
      const sb = editForm.querySelector('button[type="submit"]');
      if (sb) sb.textContent = 'Speichern';
      const box = editForm.querySelector('.model-edit-photo');
      const img = box.querySelector('img') || document.createElement('img');
      img.src = URL.createObjectURL(editForm._photo);
      box.querySelector('.photo-empty')?.replaceWith(img);
      if (!img.isConnected) box.prepend(img);
    }
    return;
  }
  const values = readForm(form);
  const s = ctx.settings;
  if (form.dataset.form === 'access') {
    ctx.settings = { ...s, ...values };
    ctx.onChange(ctx.settings, { refetch: true });
  } else if (form.dataset.form === 'display') {
    ctx.settings = { ...s, ...values };
    ctx.onChange(ctx.settings);
  } else if (form.dataset.form === 'offsets') {
    ctx.settings = { ...s, offsets: { ...s.offsets, ...values } };
    ctx.onChange(ctx.settings);
  }
});

el.addEventListener('submit', async (e) => {
  const form = e.target.closest('form.model-edit');
  if (!form) return;
  e.preventDefault();
  const id = form.dataset.id;
  const existing = getModels().find((m) => m.id === id) || {};
  const btn = form.querySelector('button[type="submit"]');
  if (form.dataset.pending === 'busy') {
    btn.textContent = 'Foto wird noch verkleinert …';
    return;
  }
  const model = { ...existing, ...readForm(form) };
  if (id === 'new') delete model.id;
  if (form._photo) model.photo = form._photo;
  btn.disabled = true;
  btn.textContent = 'Speichert …';
  try {
    await saveModel(model);
    editing = null;
    render();
  } catch (err) {
    btn.disabled = false;
    btn.textContent = 'Speichern';
    let msg = form.querySelector('.save-error');
    if (!msg) {
      msg = document.createElement('p');
      msg.className = 'save-error';
      form.querySelector('.row-actions').after(msg);
    }
    msg.textContent = `Speichern fehlgeschlagen: ${err?.message || err}. Bitte Screenshot an Fabian.`;
  }
});

el.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'close') close();
  else if (act === 'new') { editing = 'new'; draft = {}; render(); }
  else if (act === 'new-line') { editing = 'new'; draft = { lines: btn.dataset.line, name: '' }; render(); }
  else if (act === 'export') { doExport(btn); }
  else if (act === 'share-raw') { shareRaw(); }
  else if (act === 'edit') { editing = btn.dataset.id; render(); }
  else if (act === 'cancel') { editing = null; render(); }
  else if (act === 'delete') {
    const id = btn.closest('form').dataset.id;
    if (confirm('Dieses Modell wirklich löschen?')) {
      await deleteModel(id);
      editing = null;
      render();
    }
  } else if (act === 'tap') {
    ctx.onCalibrate();
    render();
  } else if (act === 'reset-calib') {
    if (!confirm('Kalibrierung auf die Startwerte zurücksetzen?')) return;
    ctx.settings = { ...ctx.settings, offsets: { ...DEFAULT_SETTINGS.offsets }, lineOffsets: {}, calibObs: {} };
    ctx.onChange(ctx.settings);
    render();
  } else if (act === 'clear-unknown') {
    if (!confirm('Liste der unbekannten Züge leeren?')) return;
    clearUnknownTrains();
    render();
    // Kalibrierung ändert die Versatzwerte – Formular neu zeichnen
    setTimeout(render, 50);
  }
});
