// Pure logic: the macro formula, input checks, number formatting, CSV and backup.
// No DOM access here, so it can be unit tested with `npm test`.

// Pounds to kilograms, exactly as the formula states (lbs divided by 2.2).
export const LBS_PER_KG = 2.2;

// The formula, step by step. Every value is kept at full precision;
// rounding only happens when a number is shown.
export function calculate(totalLbs, lbmLbs) {
  const S = 370 + 21.6 * (lbmLbs / LBS_PER_KG);
  const V = S * 1.5;
  const A = 1 * lbmLbs; // protein, grams
  const B = 0.2 * totalLbs; // fat, grams
  const X = A * 4;
  const F = B * 9;
  const W = X + F;
  const Y = V - W;
  const D = Y / 4; // carbs, grams
  const C1 = D * 0.75;
  const C2 = D * 0.8;
  return { S, V, A, B, X, F, W, Y, D, C1, C2 };
}

// Turns what the user typed into a number. Accepts "180", "180.5" and "180,5"
// (iPhones in some regions show a comma on the decimal keypad).
// Returns null for an empty field and NaN for something that is not a number.
export function parseNum(text) {
  const s = String(text ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (s === '') return null;
  if (!/^\d*\.?\d*$/.test(s) || s === '.') return NaN;
  return Number(s);
}

// Checks the two inputs and, only when they make sense, works out the macros.
// The app never shows or saves results for impossible inputs.
// Returns { ok, total, lbm, result, problems: { total?, lbm?, overall? } }.
export function check(totalText, lbmText) {
  const total = parseNum(totalText);
  const lbm = parseNum(lbmText);
  const problems = {};
  if (total !== null && !(total > 0)) problems.total = 'Enter a number above 0.';
  if (lbm !== null && !(lbm > 0)) problems.lbm = 'Enter a number above 0.';
  if (!problems.total && !problems.lbm && total !== null && lbm !== null && lbm >= total) {
    problems.lbm = 'Lean body mass must be less than total weight.';
  }
  const filled = total !== null && lbm !== null;
  if (!filled || problems.total || problems.lbm) return { ok: false, total, lbm, result: null, problems, empty: !filled };

  const result = calculate(total, lbm);
  if (!(result.D > 0)) {
    problems.overall = 'These numbers leave no room for carbs, so they can’t be right. Check both numbers.';
    return { ok: false, total, lbm, result: null, problems, empty: false };
  }
  return { ok: true, total, lbm, result, problems, empty: false };
}

// Rounds to one decimal place (adding a tiny amount so 0.05 steps round up reliably).
export function round1(n) {
  return Math.round((n + Math.sign(n) * 1e-9) * 10) / 10;
}

// "1234.56" -> "1,234.6": always one decimal place.
export function fmt1(n) {
  if (n == null || !Number.isFinite(n)) return '';
  return round1(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

// Signed change, e.g. "+2.5", "−1.0", "0.0".
export function fmtChange(n) {
  const r = round1(n);
  if (r === 0) return '0.0';
  return (r > 0 ? '+' : '−') + fmt1(Math.abs(r));
}

// Local calendar date as YYYY-MM-DD.
export function localDate(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function isDateString(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

// Builds a history entry from valid inputs.
export function makeEntry(date, total, lbm, id = newId()) {
  const r = calculate(total, lbm);
  return { id, date, total, lbm, protein: r.A, fat: r.B, carbs: r.D, carbLow: r.C1, carbHigh: r.C2 };
}

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Oldest first; entries on the same date keep their saved order.
export function sortEntries(entries) {
  return [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// Adds an entry, replacing any entry already saved for the same date.
export function upsertEntry(entries, entry) {
  return sortEntries([...entries.filter((e) => e.date !== entry.date), entry]);
}

// ---------- CSV (for Google Sheets / Excel) ----------

export function entriesToCsv(entries) {
  const head = ['Date', 'Total weight (lbs)', 'Lean body mass (lbs)', 'Total protein (g)', 'Total fat (g)', 'Total carbs (g)', 'Carb range low (g)', 'Carb range high (g)'];
  const n = (v) => round1(v).toFixed(1);
  const rows = sortEntries(entries).map((e) => [e.date, n(e.total), n(e.lbm), n(e.protein), n(e.fat), n(e.carbs), n(e.carbLow), n(e.carbHigh)]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function csvCell(v) {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------- Backup / restore ----------

export const BACKUP_APP = 'macro-tracker';

export function makeBackup(state) {
  return {
    app: BACKUP_APP,
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: state.settings,
    entries: state.entries,
  };
}

// Validates a backup file. Results are recalculated from the saved weights,
// so a backup can never bring in numbers the formula wouldn't give.
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not a Macro Tracker backup.');
  }
  if (!data || data.app !== BACKUP_APP || !Array.isArray(data.entries)) {
    throw new Error('That file is not a Macro Tracker backup.');
  }
  const entries = [];
  for (const e of data.entries) {
    if (!e || !isDateString(e.date)) continue;
    const c = check(String(e.total), String(e.lbm));
    if (!c.ok) continue;
    entries.push(makeEntry(e.date, c.total, c.lbm, typeof e.id === 'string' ? e.id : newId()));
  }
  // One entry per date: later ones in the file win.
  let merged = [];
  for (const e of entries) merged = upsertEntry(merged, e);
  return { settings: data.settings && typeof data.settings === 'object' ? data.settings : {}, entries: merged };
}
