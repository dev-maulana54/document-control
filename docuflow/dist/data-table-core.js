(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DataTableCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const sizes = [10, 25, 50, 100];
  const collator = new Intl.Collator('id', { numeric: true, sensitivity: 'base' });
  const normalize = value => String(value ?? '').trim().toLocaleLowerCase('id');

  function queryRows(rows, columns, state = {}, predicate = () => true) {
    const search = normalize(state.search);
    const result = rows.filter(row => predicate(row) && (!search || row.values.some(value => normalize(value).includes(search))));
    const index = columns.findIndex(column => column.key === state.sortKey && column.sortable !== false);
    if (index < 0) return result;
    return result.sort((a, b) => {
      const left = (a.sortValues || a.values)[index], right = (b.sortValues || b.values)[index];
      // Keep missing dates/values at the end in both directions.
      if (left === '' || left == null) return right === '' || right == null ? 0 : 1;
      if (right === '' || right == null) return -1;
      const order = typeof left === 'number' && typeof right === 'number' ? left - right : collator.compare(String(left), String(right));
      return state.direction === 'desc' ? -order : order;
    });
  }

  function pageWindow(count, requestedPage, requestedSize) {
    const size = sizes.includes(requestedSize) ? requestedSize : 10;
    const pages = Math.max(1, Math.ceil(count / size));
    const page = Math.max(1, Math.min(pages, Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : 1));
    return { page, pages, start: (page - 1) * size, end: Math.min(count, page * size), size };
  }

  function readPreferences(value, columns) {
    const saved = value && typeof value === 'object' ? value : {};
    return {
      size: sizes.includes(saved.size) ? saved.size : 10,
      density: saved.density === 'compact' ? 'compact' : 'comfortable',
      hidden: columns.filter(column => !column.required && Array.isArray(saved.hidden) && saved.hidden.includes(column.key)).map(column => column.key),
      sortKey: columns.some(column => column.key === saved.sortKey && column.sortable !== false) ? saved.sortKey : '',
      direction: saved.direction === 'desc' ? 'desc' : 'asc'
    };
  }

  function toCSV(headers, rows) {
    const quote = value => {
      let text = String(value ?? '');
      if (/^[\s\uFEFF]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    return '\uFEFF' + [headers, ...rows].map(row => row.map(quote).join(',')).join('\r\n');
  }

  return { sizes, queryRows, pageWindow, readPreferences, toCSV };
});
