(function () {
  'use strict';
  const core = window.DataTableCore;
  const instances = new WeakMap();
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const paths = {
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
    compact: '<path d="M4 5h16M4 10h16M4 15h16M4 20h16"/>',
    reset: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    sort: '<path d="M8 4v16m-4-4 4 4 4-4M16 20V4m-4 4 4-4 4 4"/>',
    left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>',
    empty: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 10h18M8 15h8"/>'
  };
  const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
  let sequence = 0;

  class DataTable {
    constructor(table, options = {}) {
      this.table = table;
      this.options = options;
      this.id = 'dt-' + ++sequence;
      this.storageKey = 'docuflow.datatable.v1:' + options.key;
      this.search = '';
      this.page = 1;
      this.predicate = () => true;
      this.selected = new Set();
      const headers = Array.from(table.tHead.rows[0].cells);
      const primary = headers.findIndex(th => !/^no\.?$/i.test(th.textContent.trim()));
      this.primaryIndex = primary;
      this.columns = headers.map((th, index) => {
        const label = th.textContent.trim();
        const action = /^aksi$|boleh dibuka/i.test(label);
        return { key: th.dataset.columnKey || label.toLocaleLowerCase('id'), label, th, index, action,
          required: index === primary || action, sortable: !action && !/^no\.?$/i.test(label) };
      });
      this.rows = Array.from(table.tBodies[0].rows).filter(row => row.cells.length === headers.length && !row.querySelector('[colspan]')).map((element, id) => {
        const cells = Array.from(element.cells);
        cells.forEach((cell, index) => { if (!cell.dataset.label) cell.dataset.label = this.columns[index].label; });
        const values = cells.map((cell, index) => this.columns[index].action ? '' : cell.textContent.replace(/\s+/g, ' ').trim());
        const sortValues = cells.map((cell, index) => cell.dataset.sortValue ?? values[index]);
        return { element, cells, id, values, sortValues };
      });
      Array.from(table.tBodies[0].rows).filter(row => !this.rows.some(record => record.element === row)).forEach(row => { row.hidden = true; });
      let saved;
      try { saved = JSON.parse(localStorage.getItem(this.storageKey)); } catch { /* Preferences are optional. */ }
      this.preferences = core.readPreferences(saved, this.columns);
      this.selectable = options.selectable !== false && this.rows.length > 0;
      this.build();
      instances.set(table, this);
      this.render();
    }

    build() {
      const scroll = this.table.closest('.table-scroll') || this.table.parentElement;
      const shell = document.createElement('div');
      shell.className = 'dt-shell';
      scroll.before(shell);
      this.shell = shell;
      scroll.classList.add('dt-scroll');
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', (this.table.caption?.textContent || 'Tabel data') + '; geser untuk melihat kolom');
      this.table.classList.add('dt-table');
      this.table.id ||= this.id + '-table';
      const toolbar = document.createElement('div');
      toolbar.className = 'dt-toolbar';
      toolbar.innerHTML = `<div class="dt-toolbar-main">${this.options.externalSearch ? `<span class="dt-records">${icon('columns')}<span>${this.rows.length.toLocaleString('id-ID')} catatan</span></span>` : `<label class="dt-search">${icon('search')}<input type="search" aria-label="Cari di tabel" placeholder="Cari di tabel…" maxlength="200" aria-controls="${this.table.id}"></label>`}</div>
        <div class="dt-tools"><button type="button" class="dt-button dt-density" aria-pressed="false" title="Ubah kepadatan baris">${icon('compact')}<span>Ringkas</span></button>
        <details class="dt-view"><summary class="dt-button">${icon('columns')}<span>Tampilan</span></summary><div class="dt-view-menu"><strong>Kolom yang ditampilkan</strong><p>Sesuaikan informasi yang Anda perlukan.</p>${this.columns.map(column => `<label class="dt-column-option"><input type="checkbox" data-dt-column="${escape(column.key)}" ${column.required ? 'disabled' : ''}><span>${escape(column.label)}</span>${column.required ? '<small>Wajib</small>' : ''}</label>`).join('')}
        <label class="dt-sort-label" for="${this.id}-sort">Urutkan data</label><select id="${this.id}-sort" class="dt-sort-select" data-native-select aria-label="Urutkan data"><option value="">Urutan awal</option>${this.columns.filter(column => column.sortable).flatMap(column => ['asc', 'desc'].map(direction => `<option value="${column.index}:${direction}">${escape(column.label)} · ${direction === 'asc' ? 'naik' : 'turun'}</option>`)).join('')}</select></div></details>
        <button type="button" class="dt-button dt-export" title="Unduh metadata pada hasil filter">${icon('download')}<span>Ekspor CSV</span></button><button type="button" class="dt-button dt-reset" aria-label="Reset tampilan tabel" title="Reset tampilan tabel">${icon('reset')}</button></div>`;
      shell.append(toolbar, scroll);
      const selection = document.createElement('div');
      selection.className = 'dt-selection';
      selection.hidden = true;
      selection.innerHTML = '<span role="status"></span><button type="button" class="dt-button" data-dt-clear>Batal pilih</button><span class="dt-selection-hint">Ekspor hanya baris yang dipilih</span>';
      toolbar.after(selection);
      this.selectionBar = selection;
      const footer = document.createElement('div');
      footer.className = 'dt-footer';
      const sizeLabel = this.options.sizeLabel || 'Baris per halaman';
      footer.innerHTML = `<div class="dt-footer-info"><span class="dt-count" role="status" aria-live="polite" aria-atomic="true"></span><label class="dt-size">${escape(sizeLabel)}<select data-native-select aria-label="${escape(sizeLabel)}">${core.sizes.map(size => `<option value="${size}">${size}</option>`).join('')}</select></label></div><nav class="dt-pages" aria-label="Navigasi halaman tabel"></nav>`;
      shell.append(footer);
      this.count = footer.querySelector('.dt-count');
      this.pager = footer.querySelector('.dt-pages');
      this.sizeSelect = footer.querySelector('select');
      this.empty = document.createElement('tr');
      this.empty.className = 'dt-empty-row';
      this.empty.innerHTML = `<td><div class="dt-empty">${icon('empty')}<h3>${this.rows.length || this.options.filtered ? 'Tidak ada hasil yang cocok' : 'Belum ada data'}</h3><p>${escape(this.options.emptyMessage || (this.rows.length ? 'Coba kata kunci lain atau reset filter pencarian.' : 'Data akan muncul di sini setelah ditambahkan.'))}</p><button type="button" class="dt-button" data-dt-search-reset>Hapus pencarian</button></div></td>`;
      this.table.tBodies[0].append(this.empty);
      this.columns.forEach(column => {
        column.th.scope = 'col';
        if (!column.sortable) return;
        column.th.innerHTML = `<button type="button" class="dt-sort" data-dt-sort="${escape(column.key)}"><span>${escape(column.label)}</span>${icon('sort')}</button>`;
      });
      if (this.selectable) this.buildSelection();
      this.bindEvents();
    }

    buildSelection() {
      const th = document.createElement('th');
      th.scope = 'col'; th.className = 'dt-check-cell';
      th.innerHTML = '<input type="checkbox" aria-label="Pilih semua baris di halaman ini" data-dt-select-page>';
      this.table.tHead.rows[0].prepend(th);
      this.rows.forEach(row => {
        const cell = document.createElement('td');
        cell.className = 'dt-check-cell';
        cell.innerHTML = `<input type="checkbox" aria-label="Pilih ${escape(row.values[this.primaryIndex] || 'baris ' + (row.id + 1))}" data-dt-select="${row.id}">`;
        row.element.prepend(cell);
      });
    }

    bindEvents() {
      this.shell.addEventListener('input', event => {
        if (!event.target.matches('.dt-search input')) return;
        this.search = event.target.value; this.page = 1; this.render();
      });
      this.shell.addEventListener('change', event => {
        const input = event.target;
        if (input === this.sizeSelect) { this.preferences.size = Number(input.value); this.page = 1; }
        else if (input.matches('[data-dt-column]')) {
          this.preferences.hidden = this.columns.filter(column => !column.required && !this.shell.querySelector(`[data-dt-column="${CSS.escape(column.key)}"]`).checked).map(column => column.key);
        } else if (input.matches('.dt-sort-select')) {
          const [index, direction] = input.value.split(':');
          this.preferences.sortKey = input.value ? this.columns[Number(index)].key : ''; this.preferences.direction = direction || 'asc'; this.page = 1;
        } else if (input.matches('[data-dt-select-page]')) {
          this.visible.forEach(row => input.checked ? this.selected.add(row.id) : this.selected.delete(row.id));
        } else if (input.matches('[data-dt-select]')) {
          input.checked ? this.selected.add(Number(input.dataset.dtSelect)) : this.selected.delete(Number(input.dataset.dtSelect));
        } else return;
        this.persist(); this.render();
      });
      this.shell.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button || button.disabled) return;
        if (button.hasAttribute('data-dt-sort')) {
          const key = button.dataset.dtSort;
          this.preferences.direction = this.preferences.sortKey === key && this.preferences.direction === 'asc' ? 'desc' : 'asc';
          this.preferences.sortKey = key; this.page = 1;
        } else if (button.hasAttribute('data-dt-page')) {
          const label = button.getAttribute('aria-label');
          this.page = Number(button.dataset.dtPage); this.render();
          (Array.from(this.pager.querySelectorAll('button')).find(node => node.getAttribute('aria-label') === label && !node.disabled) || this.pager.querySelector('[aria-current]'))?.focus({ preventScroll: true });
          return;
        } else if (button.matches('.dt-density')) this.preferences.density = this.preferences.density === 'compact' ? 'comfortable' : 'compact';
        else if (button.matches('.dt-export')) { this.exportCSV(); return; }
        else if (button.matches('.dt-reset')) this.preferences = core.readPreferences(null, this.columns);
        else if (button.hasAttribute('data-dt-clear')) this.selected.clear();
        else if (button.hasAttribute('data-dt-search-reset')) { this.resetSearch(); return; }
        else return;
        this.persist(); this.render();
      });
      this.shell.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        const menu = this.shell.querySelector('.dt-view[open]');
        if (menu) { menu.open = false; menu.querySelector('summary').focus(); event.stopPropagation(); }
      });
    }

    render() {
      const focused = this.table.contains(document.activeElement) ? document.activeElement : null;
      const preferences = this.preferences;
      const matches = core.queryRows(this.rows, this.columns, { ...preferences, search: this.search }, this.predicate);
      this.matches = matches;
      const matchingIds = new Set(matches.map(row => row.id));
      this.selected.forEach(id => { if (!matchingIds.has(id)) this.selected.delete(id); });
      const bounds = core.pageWindow(matches.length, this.page, preferences.size);
      this.page = bounds.page;
      this.visible = matches.slice(bounds.start, bounds.end);
      this.rows.forEach(row => { row.element.hidden = true; });
      // Move the original nodes: form controls and their values stay connected.
      matches.forEach((row, index) => {
        const number = this.columns.findIndex(column => /^no\.?$/i.test(column.label));
        if (number >= 0) row.cells[number].textContent = String(index + 1);
        this.table.tBodies[0].insertBefore(row.element, this.empty);
      });
      this.visible.forEach(row => { row.element.hidden = false; });
      this.columns.forEach(column => {
        const hidden = preferences.hidden.includes(column.key);
        column.th.hidden = hidden;
        this.rows.forEach(row => { row.cells[column.index].hidden = hidden; });
        this.shell.querySelector(`[data-dt-column="${CSS.escape(column.key)}"]`).checked = !hidden;
        if (column.sortable) column.th.setAttribute('aria-sort', preferences.sortKey === column.key ? preferences.direction === 'asc' ? 'ascending' : 'descending' : 'none');
      });
      this.empty.hidden = matches.length > 0;
      this.empty.cells[0].colSpan = this.columns.length - preferences.hidden.length + Number(this.selectable);
      this.empty.querySelector('button').hidden = !this.rows.length && !this.options.filtered;
      this.shell.classList.toggle('dt-compact', preferences.density === 'compact');
      this.shell.querySelector('.dt-density').setAttribute('aria-pressed', String(preferences.density === 'compact'));
      this.shell.querySelector('.dt-sort-select').value = preferences.sortKey ? this.columns.findIndex(column => column.key === preferences.sortKey) + ':' + preferences.direction : '';
      this.shell.querySelector('.dt-export').disabled = !matches.length;
      this.sizeSelect.value = String(preferences.size);
      this.count.textContent = `Menampilkan ${matches.length ? bounds.start + 1 : 0}–${bounds.end} dari ${matches.length.toLocaleString('id-ID')} catatan` + (matches.length !== this.rows.length ? ` (${this.rows.length} total)` : '');
      this.renderPager(bounds);
      this.renderSelection();
      if (focused?.isConnected && !focused.closest('[hidden]')) focused.focus({ preventScroll: true });
    }

    renderPager(bounds) {
      const numbers = [...new Set([1, bounds.page - 1, bounds.page, bounds.page + 1, bounds.pages])].filter(page => page > 0 && page <= bounds.pages).sort((a, b) => a - b);
      const button = (page, label, content, disabled, active) => `<button type="button" class="dt-button" data-dt-page="${page}" aria-label="${label}" ${disabled ? 'disabled' : ''} ${active ? 'aria-current="page"' : ''}>${content}</button>`;
      this.pager.innerHTML = button(bounds.page - 1, 'Halaman sebelumnya', icon('left'), bounds.page === 1) + numbers.map((page, index) => (index && page > numbers[index - 1] + 1 ? '<span aria-hidden="true">…</span>' : '') + button(page, 'Halaman ' + page, page, false, page === bounds.page)).join('') + button(bounds.page + 1, 'Halaman berikutnya', icon('right'), bounds.page === bounds.pages);
    }

    renderSelection() {
      this.selectionBar.hidden = this.selected.size === 0;
      this.selectionBar.querySelector('[role=status]').textContent = this.selected.size + ' baris dipilih';
      this.rows.forEach(row => {
        row.element.classList.toggle('dt-selected', this.selected.has(row.id));
        const checkbox = row.element.querySelector('[data-dt-select]');
        if (checkbox) checkbox.checked = this.selected.has(row.id);
      });
      const checkbox = this.table.querySelector('[data-dt-select-page]');
      if (!checkbox) return;
      const count = this.visible.filter(row => this.selected.has(row.id)).length;
      checkbox.checked = count > 0 && count === this.visible.length;
      checkbox.indeterminate = count > 0 && count < this.visible.length;
      checkbox.disabled = this.visible.length === 0;
    }

    setFilter(predicate) { this.predicate = predicate; this.page = 1; this.render(); }
    persist() { try { localStorage.setItem(this.storageKey, JSON.stringify(this.preferences)); } catch { /* No storage is needed to use the table. */ } }
    resetSearch() {
      this.search = ''; this.page = 1;
      const input = this.shell.querySelector('.dt-search input');
      if (input) { input.value = ''; this.render(); input.focus(); }
      else this.options.onResetSearch?.();
    }
    exportCSV() {
      const columns = this.columns.filter(column => !column.action && !this.preferences.hidden.includes(column.key));
      const rows = this.matches.filter(row => !this.selected.size || this.selected.has(row.id));
      const csv = core.toCSV(columns.map(column => column.label), rows.map(row => columns.map(column => row.cells[column.index].textContent.replace(/\s+/g, ' ').trim())));
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url; link.download = (this.options.filename || 'docuflow') + '.csv';
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  document.addEventListener('click', event => {
    document.querySelectorAll('.dt-view[open]').forEach(menu => { if (!menu.contains(event.target)) menu.open = false; });
  });
  window.DocuflowDataTable = Object.freeze({
    enhance: (table, options) => instances.get(table) || new DataTable(table, options),
    get: table => instances.get(table)
  });
})();
