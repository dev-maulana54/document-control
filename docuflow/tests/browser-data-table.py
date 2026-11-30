"""Shared DataTable interactions, form preservation and permissions in an isolated browser."""
import csv
import importlib.util
import io
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

spec = importlib.util.spec_from_file_location('fixture', Path(__file__).with_name('browser-workbook.py'))
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)
BASE = 'http://127.0.0.1:4173/'


def visible_rows(page):
    return page.locator('.dt-table tbody > tr:not(.dt-empty-row):visible')


def download_csv(page):
    with page.expect_download() as result:
        page.get_by_role('button', name='Ekspor CSV', exact=True).click()
    return Path(result.value.path()).read_text(encoding='utf-8-sig')


def settle(page):
    page.evaluate('''async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }''')


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chromium')
        context = browser.new_context(viewport={'width': 1440, 'height': 1000}, reduced_motion='reduce')
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(BASE)
        fixture.login(page, 'admin')
        page.evaluate('''() => {
          const next = transaction(), base = next.documents[0], category = next.documentCategories[0];
          next.documents = Array.from({length:27}, (_,i) => ({...base,id:'dt-doc-'+i,
            title:'Dokumen '+String(i+1).padStart(2,'0'), code:'DT-'+String(i+1).padStart(3,'0'),
            revision:i, status:'active', effectiveDate:i%2?'2025-12-15':'2026-01-02',
            updatedAt:new Date(Date.UTC(2026,0,27-i)).toISOString()}));
          next.documents[0].title = '=HYPERLINK("bad")';
          next.documentCategories.push(...Array.from({length:27},(_,i)=>({...category,
            id:'dt-cat-'+i,code:'DT-CAT-'+i,name:'Kategori uji '+String(i).padStart(2,'0')})));
          next.departmentAuthorizations[next.departments[0].id] = ['dt-cat-0','dt-cat-12','dt-cat-26'];
          next.documentRequests = Array.from({length:27},(_,i)=>({...base,id:'dt-request-'+i,
            entityType:'request', title:'Permintaan '+String(i).padStart(2,'0'),code:'REQ-'+i,
            requesterId:'u-user',status:i%2?'approved':'in_review',revision:0,reviewRound:1,
            approverIds:['u-admin'],reviews:[{round:1,userId:'u-admin',status:i%2?'approved':'pending'}],
            events:[],submissions:[]}));
          next.documentRequests.push({...next.documentRequests[0],id:'dt-private',
            title:'Rahasia tidak ditugaskan',approverIds:['u-qa']});
          if(!saveDatabase(next)) throw Error('Cannot save fixture');
        }''')

        # Every list uses exactly one shared toolbar and pager; no legacy pagers.
        for route in ['master', 'documents', 'requests', 'approvals', 'document-types', 'categories', 'authorizations', 'templates', 'users']:
            page.goto(BASE + '#' + route)
            expect(page.locator('.dt-shell')).to_have_count(1)
            expect(page.locator('.dt-pages')).to_have_count(1)
            expect(page.locator('.table-footer, .approval-pagination')).to_have_count(0)
        for name in ['Departemen', 'Seksi', 'Pengguna']:
            page.get_by_role('button', name=__import__('re').compile('^' + name + r'\s')).click()
            expect(page.locator('.dt-shell')).to_have_count(1)
        page.goto(BASE + '#master')
        expect(visible_rows(page)).to_have_count(10)
        page.get_by_role('button', name='Halaman berikutnya', exact=True).click()
        expect(visible_rows(page).first.locator('.index-cell')).to_have_text('11')
        expect(page.get_by_role('button', name='Halaman berikutnya', exact=True)).to_be_focused()
        page.get_by_role('button', name='Halaman 1', exact=True).click()

        # Selection retains original nodes/focus and survives pagination.
        checkbox = visible_rows(page).first.locator('[data-dt-select]')
        checkbox.focus()
        checkbox.press('Space')
        expect(checkbox).to_be_checked()
        expect(checkbox).to_be_focused()
        page.get_by_role('checkbox', name='Pilih semua baris di halaman ini', exact=True).check()
        page.get_by_role('button', name='Halaman berikutnya', exact=True).click()
        visible_rows(page).first.locator('[data-dt-select]').check()
        expect(page.locator('.dt-selection [role=status]')).to_have_text('11 baris dipilih')
        exported = list(csv.reader(io.StringIO(download_csv(page))))
        assert len(exported) == 12, len(exported)
        assert 'Aksi' not in exported[0]
        assert any(cell.startswith("'=HYPERLINK") for row in exported for cell in row)
        page.get_by_role('button', name='Batal pilih', exact=True).click()
        expect(page.locator('.dt-selection')).not_to_be_visible()

        # Sort dates correctly and remember safe display preferences.
        page.get_by_role('button', name='Tanggal Efektif', exact=True).click()
        expect(visible_rows(page).first.locator('.effective-cell')).to_contain_text('Des 2025')
        page.get_by_role('button', name='Ringkas', exact=True).click()
        page.locator('.dt-view summary').click()
        page.locator('[data-dt-column="departement"]').uncheck()
        page.locator('.dt-sort-select').select_option('1:asc')
        page.locator('.dt-view').press('Escape')
        expect(page.locator('.dt-view')).not_to_have_attribute('open', '')
        page.get_by_role('combobox', name='Baris per halaman', exact=True).select_option('25')
        page.reload()
        expect(visible_rows(page)).to_have_count(25)
        expect(page.locator('.dt-shell')).to_have_class(__import__('re').compile('dt-compact'))
        assert page.locator('.department-cell:visible').count() == 0
        page.locator('#document-search').fill('Dokumen 02')
        expect(visible_rows(page)).to_have_count(1)
        expect(visible_rows(page).first.locator('.index-cell')).to_have_text('1')
        page.locator('#document-search').fill('tidak ada hasil')
        expect(page.get_by_role('heading', name='Tidak ada hasil yang cocok')).to_be_visible()
        page.locator('.dt-empty button').click()
        expect(visible_rows(page)).to_have_count(25)
        page.get_by_role('button', name='Reset tampilan tabel', exact=True).click()

        # Generic search, column visibility and filtered CSV operate on all rows.
        page.goto(BASE + '#categories')
        page.get_by_role('searchbox', name='Cari di tabel', exact=True).fill('Kategori uji 26')
        expect(visible_rows(page)).to_have_count(1)
        assert len(list(csv.reader(io.StringIO(download_csv(page))))) == 2
        page.get_by_role('searchbox', name='Cari di tabel', exact=True).fill('<img src=x>')
        expect(page.locator('.dt-empty')).to_be_visible()
        page.locator('.dt-empty button').click()
        expect(page.get_by_role('searchbox', name='Cari di tabel', exact=True)).to_be_focused()

        # Filtering/page changes must preserve checkbox values from other pages.
        page.goto(BASE + '#authorizations')
        expect(page.locator('[data-dt-select]')).to_have_count(0)
        page.locator('#authorization-search').fill('Kategori uji 26')
        expect(visible_rows(page)).to_have_count(1)
        expect(page.locator('input[name=categoryIds][value=dt-cat-26]')).to_be_checked()
        page.locator('input[name=categoryIds][value=dt-cat-26]').uncheck()
        page.locator('#authorization-search').fill('Kategori uji 25')
        page.locator('input[name=categoryIds][value=dt-cat-25]').check()
        page.get_by_role('button', name='Simpan Otorisasi', exact=True).click()
        assert page.evaluate("JSON.stringify([...db.departmentAuthorizations[db.departments[0].id]].sort())") == '["dt-cat-0","dt-cat-12","dt-cat-25"]'

        # Approval search/status feed the same pagination and export engine.
        page.goto(BASE + '#approvals')
        expect(visible_rows(page)).to_have_count(10)
        assert 'Rahasia tidak ditugaskan' not in download_csv(page)
        page.get_by_role('combobox', name='Dokumen per halaman', exact=True).select_option('25')
        expect(visible_rows(page)).to_have_count(25)
        page.locator('#approval-search').fill('Permintaan 26')
        expect(visible_rows(page)).to_have_count(1)
        page.get_by_role('button', name='Reset pencarian', exact=True).click()
        fixture.choose(page, 'Status dokumen', 'Siap diterbitkan')
        expect(visible_rows(page)).to_have_count(13)
        page.get_by_role('button', name='Reset pencarian', exact=True).click()

        for route in ['master', 'categories', 'authorizations', 'approvals', 'users']:
            page.goto(BASE + '#' + route)
            for width in [320, 768, 1024, 1440]:
                page.set_viewport_size({'width': width, 'height': 1000})
                settle(page)
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), (route, width)
                page.screenshot(path=str(fixture.ARTIFACTS / f'datatable-{route}-{width}.png'), full_page=True)

        # Another account does not inherit admin preferences or protected data.
        page.set_viewport_size({'width': 1440, 'height': 1000})
        page.get_by_role('button', name=__import__('re').compile('^Profil ')).click()
        page.get_by_role('button', name='Keluar dari workspace').click()
        fixture.login(page, 'user')
        page.goto(BASE + '#master')
        expect(page.get_by_role('combobox', name='Baris per halaman', exact=True)).to_have_value('10')
        expect(page.locator('[data-action=delete-doc]')).to_have_count(0)
        assert 'Rahasia tidak ditugaskan' not in download_csv(page)
        assert not errors, errors

        # The three entrypoints must also work over file://.
        for entry in [fixture.ROOT.parent / 'index.html', fixture.ROOT / 'index.html', fixture.ROOT / 'dist/index.html']:
            local = browser.new_context(viewport={'width': 1440, 'height': 1000})
            tab = local.new_page()
            tab.on('pageerror', lambda error: errors.append(str(error)))
            tab.goto(entry.as_uri())
            fixture.login(tab, 'admin')
            tab.goto(entry.as_uri() + '#master')
            expect(tab.locator('.dt-shell')).to_have_count(1)
            local.close()
        assert not errors, errors
        print('PASS shared lists, sorting, pagination, selection/focus, CSV safety, preferences, authorization form, approval filters, roles, file entrypoints, 320/768/1024/1440px. Screenshots:', fixture.ARTIFACTS, flush=True)
        browser.close()


if __name__ == '__main__':
    run()
