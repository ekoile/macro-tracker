import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculate, check, parseNum, fmt1, fmtChange, round1, makeEntry, upsertEntry,
  entriesToCsv, makeBackup, parseBackup, isDateString,
} from '../js/logic.js';

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} != ${b}`);

test('formula matches the written steps (200 lbs total, 160 lbs LBM)', () => {
  const r = calculate(200, 160);
  const S = 370 + 21.6 * (160 / 2.2);
  close(r.S, S, 'S');
  close(r.V, S * 1.5, 'V');
  close(r.A, 160, 'A');
  close(r.B, 40, 'B');
  close(r.X, 640, 'X');
  close(r.F, 360, 'F');
  close(r.W, 1000, 'W');
  close(r.Y, S * 1.5 - 1000, 'Y');
  close(r.D, (S * 1.5 - 1000) / 4, 'D');
  close(r.C1, r.D * 0.75, 'C1');
  close(r.C2, r.D * 0.8, 'C2');
  // What the user sees (one decimal place).
  assert.equal(fmt1(r.A), '160.0');
  assert.equal(fmt1(r.B), '40.0');
  assert.equal(fmt1(r.D), '477.8');
  assert.equal(fmt1(r.C1), '358.4');
  assert.equal(fmt1(r.C2), '382.3');
});

test('decimals in the inputs', () => {
  const r = calculate(185.4, 150.2);
  assert.equal(fmt1(r.A), '150.2');
  assert.equal(fmt1(r.B), '37.1'); // 37.08
});

test('parseNum accepts dots and commas, rejects junk', () => {
  assert.equal(parseNum('180'), 180);
  assert.equal(parseNum(' 180.5 '), 180.5);
  assert.equal(parseNum('180,5'), 180.5);
  assert.equal(parseNum('.5'), 0.5);
  assert.equal(parseNum(''), null);
  assert.ok(Number.isNaN(parseNum('abc')));
  assert.ok(Number.isNaN(parseNum('1.2.3')));
  assert.ok(Number.isNaN(parseNum('-5')));
  assert.ok(Number.isNaN(parseNum('.')));
});

test('check gives results only for sensible inputs', () => {
  assert.equal(check('200', '160').ok, true);

  const empty = check('', '');
  assert.equal(empty.ok, false);
  assert.equal(empty.empty, true);
  assert.equal(empty.result, null);

  assert.equal(check('200', '').ok, false);
  assert.ok(check('0', '160').problems.total);
  assert.ok(check('200', '0').problems.lbm);
  assert.ok(check('abc', '160').problems.total);

  const tooBig = check('150', '160');
  assert.equal(tooBig.ok, false);
  assert.equal(tooBig.result, null);
  assert.match(tooBig.problems.lbm, /less than total weight/);

  const same = check('160', '160');
  assert.equal(same.ok, false);
  assert.match(same.problems.lbm, /less than total weight/);
});

test('check refuses inputs that would give zero or negative carbs', () => {
  // LBM 50 lbs: carbs run out once total weight goes past about 606 lbs.
  const c = check('700', '50');
  assert.equal(c.ok, false);
  assert.equal(c.result, null);
  assert.ok(c.problems.overall);
  // Never produce negative output for any LBM < total in a wide grid.
  for (let total = 1; total <= 1000; total += 7) {
    for (let lbm = 1; lbm < total; lbm += 5) {
      const r = check(String(total), String(lbm));
      if (r.ok) {
        for (const k of ['A', 'B', 'D', 'C1', 'C2']) assert.ok(r.result[k] > 0, `${k} for ${total}/${lbm}`);
      }
    }
  }
});

test('formatting', () => {
  assert.equal(fmt1(0.05), '0.1');
  assert.equal(fmt1(1234.56), '1,234.6');
  assert.equal(fmt1(12), '12.0');
  assert.equal(round1(2.25), 2.3);
  assert.equal(fmtChange(-2), '−2.0');
  assert.equal(fmtChange(1.04), '+1.0');
  assert.equal(fmtChange(0.01), '0.0');
});

test('dates', () => {
  assert.ok(isDateString('2026-11-29'));
  assert.ok(!isDateString('2026-02-30'));
  assert.ok(!isDateString('11/29/2026'));
});

test('one entry per date, kept in date order', () => {
  let list = [];
  list = upsertEntry(list, makeEntry('2026-11-20', 200, 160, 'a'));
  list = upsertEntry(list, makeEntry('2026-11-10', 205, 160, 'b'));
  list = upsertEntry(list, makeEntry('2026-11-20', 198, 160, 'c'));
  assert.deepEqual(list.map((e) => e.id), ['b', 'c']);
  assert.equal(list[1].total, 198);
  assert.equal(list[1].fat, 0.2 * 198);
});

test('CSV export', () => {
  const csv = entriesToCsv([makeEntry('2026-11-29', 200, 160, 'x')]);
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^Date,Total weight \(lbs\)/);
  assert.equal(lines[1], '2026-11-29,200.0,160.0,160.0,40.0,477.8,358.4,382.3');
});

test('backup round trip, recalculating and dropping bad entries', () => {
  const state = { settings: { theme: 'dark' }, entries: [makeEntry('2026-11-29', 200, 160, 'x')] };
  const back = parseBackup(JSON.stringify(makeBackup(state)));
  assert.equal(back.settings.theme, 'dark');
  assert.equal(back.entries.length, 1);
  assert.equal(back.entries[0].carbs, calculate(200, 160).D);

  const tampered = makeBackup(state);
  tampered.entries.push({ date: '2026-11-30', total: 100, lbm: 150, carbs: 999 });
  tampered.entries[0].carbs = 1;
  const parsed = parseBackup(JSON.stringify(tampered));
  assert.equal(parsed.entries.length, 1);
  assert.equal(parsed.entries[0].carbs, calculate(200, 160).D);

  assert.throws(() => parseBackup('{"app":"liftlog"}'), /not a Macro Tracker backup/);
  assert.throws(() => parseBackup('nope'), /not a Macro Tracker backup/);
});
