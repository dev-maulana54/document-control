const { test } = require('node:test');
const assert = require('node:assert/strict');
const { queryRows, pageWindow, toCSV, readPreferences } = require('../dist/data-table-core.js');

const columns = [{ key: 'title' }, { key: 'revision' }, { key: 'date' }];
const rows = [
  { id: 0, values: ['Dokumen 10', 'Rev. 10', '02 Jan 2026'], sortValues: ['Dokumen 10', 10, '2026-01-02'] },
  { id: 1, values: ['Dokumen 2', 'Rev. 2', '15 Des 2025'], sortValues: ['Dokumen 2', 2, '2025-12-15'] },
  { id: 2, values: ['Instruksi Mesin', 'Rev. 0', '—'], sortValues: ['Instruksi Mesin', 0, ''] }
];

test('search matches all data columns, trims whitespace and ignores case', () => {
  assert.deepEqual(queryRows(rows, columns, { search: ' MESIN ' }).map(r => r.id), [2]);
  assert.deepEqual(queryRows(rows, columns, { search: 'rev. 2' }).map(r => r.id), [1]);
  assert.equal(queryRows(rows, columns, { search: 'tidak ada' }).length, 0);
});
test('sorting is natural, supports numeric and ISO dates, and never mutates source', () => {
  for (const key of ['title', 'revision', 'date']) {
    assert.deepEqual(queryRows(rows.slice(0, 2), columns, { sortKey: key, direction: 'asc' }).map(r => r.id), [1, 0]);
    assert.deepEqual(queryRows(rows.slice(0, 2), columns, { sortKey: key, direction: 'desc' }).map(r => r.id), [0, 1]);
  }
  assert.deepEqual(rows.map(r => r.id), [0, 1, 2]);
  assert.equal(queryRows(rows, columns, { sortKey: 'date', direction: 'desc' }).at(-1).id, 2);
});
test('domain filters combine with search before pagination', () => {
  assert.deepEqual(queryRows(rows, columns, { search: 'dokumen' }, r => r.id !== 0).map(r => r.id), [1]);
});
test('pagination clamps stale pages and handles empty results and invalid values', () => {
  assert.deepEqual(pageWindow(23, 9, 10), { page: 3, pages: 3, start: 20, end: 23, size: 10 });
  assert.deepEqual(pageWindow(0, 5, 25), { page: 1, pages: 1, start: 0, end: 0, size: 25 });
  assert.deepEqual(pageWindow(23, NaN, 0), { page: 1, pages: 3, start: 0, end: 10, size: 10 });
});
test('CSV escapes quotes/newlines and neutralizes formula and whitespace injection', () => {
  const csv = toCSV(['Nama', 'Catatan'], [['A, B', 'Baris\n"dua"'], ['=HYPERLINK("x")', ' \t+SUM(1,2)'], ['@cmd', '-1']]);
  assert.ok(csv.startsWith('\uFEFF"Nama","Catatan"\r\n'));
  assert.ok(csv.includes('"A, B","Baris\n""dua"""'));
  assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'));
  assert.ok(csv.includes('"\' \t+SUM(1,2)"'));
  assert.ok(csv.includes('"\'@cmd","\'-1"'));
});
test('stored preferences are bounded to current column schema and protected columns', () => {
  const schema = [{ key: 'title', required: true }, { key: 'date' }, { key: 'actions', required: true }];
  const prefs = readPreferences({ size: 999, density: 'bad', hidden: ['title', 'date', 'removed', 'actions'], sortKey: 'removed', direction: 'bad' }, schema);
  assert.deepEqual(prefs, { size: 10, density: 'comfortable', hidden: ['date'], sortKey: '', direction: 'asc' });
  assert.deepEqual(readPreferences(null, schema).hidden, []);
  assert.equal(readPreferences({ size: 25, density: 'compact', sortKey: 'date', direction: 'desc' }, schema).size, 25);
});
