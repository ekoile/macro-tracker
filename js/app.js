import * as L from './logic.js';
import { loadState, saveState, normalizeState, requestPersistence } from './store.js';
import { renderLineChart } from './chart.js';

let S; // app state: { settings, entries, draft }
const main = document.getElementById('main');

// ---------- helpers ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let saveTimer;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveState(S), 250);
}
function persistNow() {
  clearTimeout(saveTimer);
  return saveState(S);
}

function toast(msg, action) {
  const t = document.getElementById('toast');
  t.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button type="button">${esc(action.label)}</button>` : '');
  t.hidden = false;
  if (action) t.querySelector('button').onclick = () => { t.hidden = true; action.run(); };
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, action ? 8000 : 2600);
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${DOW[dt.getDay()]}, ${MON[m - 1]} ${d}${y !== new Date().getFullYear() ? ', ' + y : ''}`;
}

const g = (n) => `${L.fmt1(n)} g`;
const lbs = (n) => `${L.fmt1(n)} lbs`;

function route() {
  const tab = (location.hash.replace(/^#\/?/, '') || 'calc').split('/')[0];
  return ['calc', 'history', 'settings'].includes(tab) ? tab : 'calc';
}

function icon(name) {
  const paths = {
    calc: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><rect x="8" y="6" width="8" height="4" rx="1"/><path d="M8.5 14h.01M12 14h.01M15.5 14h.01M8.5 17.5h.01M12 17.5h.01M15.5 17.5h.01"/>',
    history: '<path d="M4 19V5M4 19h16"/><path d="M7 15l4-4 3 3 5-6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
}

// ============================================================
// SCREENS
// ============================================================

function render() {
  const tab = route();
  document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  if (tab === 'history') renderHistory();
  else if (tab === 'settings') renderSettings();
  else renderCalc();
  window.scrollTo(0, 0);
}

// ---------- Calculate ----------

function renderCalc() {
  const draft = S.draft || { total: '', lbm: '' };
  const today = L.localDate();
  main.innerHTML = `
    <header class="page-head"><h1>Macro Tracker</h1></header>
    <section class="card inputs-card">
      <label class="in-row" for="in-total">
        <span>Total weight</span>
        <span class="input-wrap"><input id="in-total" class="num big-num" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" placeholder="0.0" value="${esc(draft.total)}"><em>lbs</em></span>
      </label>
      <p class="field-msg" id="msg-total" hidden></p>
      <label class="in-row" for="in-lbm">
        <span>Lean body mass</span>
        <span class="input-wrap"><input id="in-lbm" class="num big-num" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="0.0" value="${esc(draft.lbm)}"><em>lbs</em></span>
      </label>
      <p class="field-msg" id="msg-lbm" hidden></p>
    </section>

    <section class="card results" id="results" aria-live="polite"></section>

    <section class="card">
      <label class="field" for="in-date">
        <span>Date</span>
        <input id="in-date" class="date-input" type="date" value="${today}" max="${today}">
      </label>
      <button type="button" class="btn primary big block" id="save-btn" data-act="save">Save to history</button>
    </section>`;
  updateCalc();
}

// Recalculates as the user types. Results appear only when both inputs make sense.
function updateCalc() {
  const totalEl = document.getElementById('in-total');
  const lbmEl = document.getElementById('in-lbm');
  if (!totalEl) return null;
  const c = L.check(totalEl.value, lbmEl.value);

  const setMsg = (id, msg, input) => {
    const el = document.getElementById(id);
    el.textContent = msg || '';
    el.hidden = !msg;
    input.classList.toggle('bad', !!msg);
  };
  setMsg('msg-total', c.problems.total, totalEl);
  setMsg('msg-lbm', c.problems.lbm, lbmEl);

  const r = c.ok ? c.result : null;
  const val = (v) => (r ? g(v) : '—');
  let note = '';
  if (c.problems.overall) note = `<p class="field-msg">${esc(c.problems.overall)}</p>`;
  else if (c.empty) note = '<p class="muted small">Enter your total weight and lean body mass to see your numbers.</p>';
  else if (!c.ok) note = '<p class="muted small">Fix the number above to see your results.</p>';

  document.getElementById('results').innerHTML = `
    <div class="res-row"><span>Total protein</span><strong>${val(r && r.A)}</strong></div>
    <div class="res-row"><span>Total fat</span><strong>${val(r && r.B)}</strong></div>
    <div class="res-row"><span>Total carbs</span><strong>${val(r && r.D)}</strong></div>
    <div class="res-row"><span>Carb range</span><strong>${r ? `${g(r.C1)} to ${g(r.C2)}` : '—'}</strong></div>
    ${note}`;
  document.getElementById('save-btn').disabled = !c.ok;
  return c;
}

function saveEntry() {
  const c = updateCalc();
  if (!c || !c.ok) return;
  const dateEl = document.getElementById('in-date');
  const date = dateEl.value || L.localDate();
  if (!L.isDateString(date)) { toast('Pick a valid date'); return; }
  const existing = S.entries.find((e) => e.date === date);
  if (existing && !confirm(`You already have an entry for ${fmtDate(date)}. Replace it?`)) return;
  S.entries = L.upsertEntry(S.entries, L.makeEntry(date, c.total, c.lbm));
  persistNow();
  toast(`Saved for ${fmtDate(date)}`, { label: 'View', run: () => { location.hash = '#/history'; } });
}

// ---------- History ----------

const METRICS = [
  ['total', 'Weight', lbs],
  ['lbm', 'LBM', lbs],
  ['protein', 'Protein', g],
  ['fat', 'Fat', g],
  ['carbs', 'Carbs', g],
];
let chartMetric = 'total';

function renderHistory() {
  const entries = L.sortEntries(S.entries);
  if (!entries.length) {
    main.innerHTML = `
      <header class="page-head"><h1>History</h1></header>
      <section class="card"><p class="muted">No entries yet. Enter your numbers on the Calculate tab and tap <strong>Save to history</strong>.</p></section>`;
    return;
  }
  const [key, , fmt] = METRICS.find((m) => m[0] === chartMetric);
  const first = entries[0];
  const last = entries[entries.length - 1];
  const unitWord = fmt === lbs ? 'lbs' : 'g';

  const cards = entries.map((e, i) => {
    const prev = entries[i - 1];
    const ch = (k) => (prev ? `<small class="change">${L.fmtChange(e[k] - prev[k])}</small>` : '');
    return `
      <article class="card entry">
        <div class="row-between">
          <h2>${fmtDate(e.date)}</h2>
          <button type="button" class="btn small danger-ghost" data-act="delete" data-id="${esc(e.id)}">Delete</button>
        </div>
        <div class="entry-grid">
          <div><span>Total weight</span><strong>${lbs(e.total)}</strong>${ch('total')}</div>
          <div><span>Lean body mass</span><strong>${lbs(e.lbm)}</strong>${ch('lbm')}</div>
          <div><span>Total protein</span><strong>${g(e.protein)}</strong>${ch('protein')}</div>
          <div><span>Total fat</span><strong>${g(e.fat)}</strong>${ch('fat')}</div>
          <div><span>Total carbs</span><strong>${g(e.carbs)}</strong>${ch('carbs')}</div>
          <div><span>Carb range</span><strong>${g(e.carbLow)} to ${g(e.carbHigh)}</strong></div>
        </div>
        ${prev ? `<p class="muted small">Changes are since ${fmtDate(prev.date)}.</p>` : ''}
      </article>`;
  }).reverse().join('');

  main.innerHTML = `
    <header class="page-head"><h1>History</h1><p class="sub">${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}</p></header>
    <section class="card">
      <div class="segmented">${METRICS.map(([k, l]) => `<button type="button" class="${k === chartMetric ? 'on' : ''}" data-act="metric" data-k="${k}">${l}</button>`).join('')}</div>
      <div class="tiles">
        <div class="tile"><span>First</span><strong>${fmt(first[key])}</strong></div>
        <div class="tile"><span>Latest</span><strong>${fmt(last[key])}</strong></div>
        <div class="tile"><span>Change</span><strong>${L.fmtChange(last[key] - first[key])} ${unitWord}</strong></div>
      </div>
      <div class="chart-wrap" id="chart"></div>
    </section>
    ${cards}`;

  const points = entries.map((e) => ({ date: `${e.date}T12:00:00`, value: e[key] }));
  renderLineChart(document.getElementById('chart'), points, { format: (v) => L.fmt1(v) });
}

function deleteEntry(id) {
  const idx = S.entries.findIndex((e) => e.id === id);
  if (idx < 0) return;
  const [removed] = S.entries.splice(idx, 1);
  persistNow();
  render();
  toast(`Deleted ${fmtDate(removed.date)}`, {
    label: 'Undo',
    run: () => { S.entries = L.upsertEntry(S.entries, removed); persistNow(); render(); },
  });
}

// ---------- Settings ----------

function renderSettings() {
  const n = S.entries.length;
  main.innerHTML = `
    <header class="page-head"><h1>Settings</h1></header>
    <section class="card">
      <h2>Appearance</h2>
      <div class="segmented">${[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button type="button" class="${S.settings.theme === k ? 'on' : ''}" data-act="theme" data-t="${k}">${l}</button>`).join('')}</div>
    </section>
    <section class="card">
      <h2>Your data</h2>
      <p class="muted small">${n} ${n === 1 ? 'entry' : 'entries'} saved. Everything stays on this phone and works with no internet.</p>
      <div class="actions">
        <button type="button" class="btn block" data-act="csv" ${n ? '' : 'disabled'}>Export CSV (Google Sheets)</button>
        <button type="button" class="btn block" data-act="backup">Back up everything</button>
        <button type="button" class="btn block" data-act="restore">Restore from backup</button>
        <input type="file" id="restore-file" accept=".json,application/json" hidden>
      </div>
    </section>`;
}

function applyTheme() {
  const t = S.settings.theme;
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#141413' : '#f6f6f4');
}

// ---------- files ----------

async function shareFile(filename, mime, text) {
  const file = new File([text], filename, { type: mime });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function restoreBackup(file) {
  try {
    const data = L.parseBackup(await file.text());
    if (!confirm(`Restore this backup? It has ${data.entries.length} entries and replaces everything currently in the app.`)) return;
    S = normalizeState({ settings: data.settings, entries: data.entries, draft: S.draft });
    await persistNow();
    applyTheme();
    toast('Backup restored');
    render();
  } catch (e) {
    alert(e.message || 'Could not restore that file.');
  }
}

// ============================================================
// EVENTS
// ============================================================

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.disabled) return;
  switch (btn.dataset.act) {
    case 'save': saveEntry(); break;
    case 'delete': deleteEntry(btn.dataset.id); break;
    case 'metric': chartMetric = btn.dataset.k; renderHistory(); break;
    case 'theme': S.settings.theme = btn.dataset.t; applyTheme(); persist(); renderSettings(); break;
    case 'csv': shareFile(`macro-tracker-history-${L.localDate()}.csv`, 'text/csv', L.entriesToCsv(S.entries)); break;
    case 'backup': shareFile(`macro-tracker-backup-${L.localDate()}.json`, 'application/json', JSON.stringify(L.makeBackup(S), null, 1)); break;
    case 'restore': document.getElementById('restore-file').click(); break;
    default: break;
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'in-total' || e.target.id === 'in-lbm') {
    S.draft = { total: document.getElementById('in-total').value, lbm: document.getElementById('in-lbm').value };
    updateCalc();
    persist();
  }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'restore-file' && e.target.files[0]) {
    restoreBackup(e.target.files[0]);
    e.target.value = '';
  }
});

// "Next" on the keyboard moves from weight to LBM; "Done" closes the keyboard.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'in-total') { e.preventDefault(); document.getElementById('in-lbm').focus(); }
  else if (e.target.id === 'in-lbm') { e.preventDefault(); e.target.blur(); }
});

window.addEventListener('hashchange', render);
window.addEventListener('pagehide', () => persistNow());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') persistNow(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (route() === 'history' && Math.abs(window.innerWidth - lastWidth) > 40) { lastWidth = window.innerWidth; renderHistory(); }
});

// ---------- service worker (offline + updates) ----------

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // first install, nothing to update
    toast('App updated — tap Reload to use the new version', {
      label: 'Reload',
      run: () => { persistNow().then(() => location.reload()); },
    });
  });
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((e) => console.warn('SW registration failed', e));
}

// ---------- boot ----------

async function boot() {
  S = await loadState();
  // First open after saving entries: start from the latest numbers.
  if (!S.draft && S.entries.length) {
    const last = S.entries[S.entries.length - 1];
    S.draft = { total: String(L.round1(last.total)), lbm: String(L.round1(last.lbm)) };
  }
  applyTheme();
  document.getElementById('tabs').innerHTML = [['calc', 'Calculate'], ['history', 'History'], ['settings', 'Settings']]
    .map(([k, l]) => `<a href="#/${k}" data-tab="${k}">${icon(k)}<span>${l}</span></a>`).join('');
  render();
  registerSW();
  requestPersistence();
}

boot();
