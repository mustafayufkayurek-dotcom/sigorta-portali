/**
 * Görünüm birliği, cep tablo, Türkçe yazım, ana sayfa kurulum, ilk kullanım şeridi.
 * Çalıştır: node --experimental-strip-types --test packages/shared/src/ui-kalite.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../..');
const webSrc = join(root, 'apps/web/src');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'dev' || name === 'node_modules') continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkTsx(full, out);
    else if (name.endsWith('.tsx') || name.endsWith('.ts')) {
      if (!name.endsWith('.lock.spec.ts')) out.push(full);
    }
  }
  return out;
}

describe('ui kalite LOCK — Madde 11 & 16 görünüm / cep', () => {
  it('panel ErrorBoundary ve Hasar kabuk iskeleti durur', () => {
    const layout = read('apps/web/src/app/panel/layout.tsx');
    assert.match(layout, /<ErrorBoundary key=\{pathname\}>/);
    const boundary = read('apps/web/src/components/ErrorBoundary.tsx');
    assert.match(boundary, /Beklenmeyen Bir Hata Oluştu/);
    assert.match(boundary, /Bağlantı Bekleniyor/);
    assert.match(boundary, /Tekrar Dene/);
    const layoutConn = read('apps/web/src/app/panel/layout.tsx');
    assert.match(layoutConn, /ConnectionWaitBanner/);
    const hasar = read('apps/web/src/app/panel/hasar-dosyalari/[id]/page.tsx');
    assert.match(hasar, /HasarDosyaKabukSkeleton/);
    const confirm = read('apps/web/src/components/ui/PanelConfirmDialog.tsx');
    assert.match(confirm, /Escape/);
    assert.match(confirm, /panel-confirm-overlay/);
    assert.match(confirm, /onCancel/);
  });

  it('günlük listeler yatay kaydırır; colgroup durur', () => {
    const scroll = read('apps/web/src/utils/panel-table-scroll.lock.spec.ts');
    assert.match(scroll, /PanelTableScroll/);
    assert.match(scroll, /overflow-x-auto/);
    const picker = read('apps/web/src/components/ui/TableColumnPicker.tsx');
    assert.match(picker, /min-w-0 w-full max-w-full overflow-x-auto/);
    for (const rel of [
      'apps/web/src/app/panel/hasar-dosyalari/page.tsx',
      'apps/web/src/app/panel/musteriler/page.tsx',
      'apps/web/src/app/panel/tedarikciler/page.tsx',
    ]) {
      const src = read(rel);
      assert.ok(src.includes('PanelTableScroll') || src.includes('overflow-x-auto'), rel);
      assert.match(src, /PanelTableColGroup|panelTableLayoutStyle/);
    }
  });
});

describe('ui kalite LOCK — Madde 17 Türkçe / uppercase', () => {
  it('canlı panel ve bileşenlerde CSS uppercase yok', () => {
    const offenders: string[] = [];
    for (const file of walkTsx(webSrc)) {
      if (file.includes(`${join('app', 'dev')}`)) continue;
      const text = readFileSync(file, 'utf8');
      if (/\buppercase\b/.test(text)) offenders.push(file.replace(root + '/', ''));
    }
    assert.deepEqual(offenders, [], `uppercase kalan: ${offenders.join(', ')}`);
  });

  it('örnek placeholder küçük kalır', () => {
    const acil = read('apps/web/src/app/panel/acil-yardim/[id]/page.tsx');
    assert.match(acil, /Örn\. duvar işleri/);
    const vendor = read('apps/web/src/utils/vendor-form-helpers.ts');
    assert.match(vendor, /Örn\. mobilyacı, boyacı/);
    assert.doesNotMatch(vendor, /Örn: Mobilyacı/);
    const finansTab = read('apps/web/src/app/panel/hasar-dosyalari/[id]/_components/tabs/finans-subtabs.tsx');
    assert.match(finansTab, /Örn\. mutfak dolap değişimi/);
  });
});

describe('ui kalite LOCK — Madde 15 & 18 kurulum / rehber', () => {
  it('ana sayfa kurulum kartı durur; cariler listesinde kurulum yok', () => {
    const card = read('apps/web/src/components/dashboard/SystemSetupChecklistCard.tsx');
    assert.match(card, /sistem-kurulum-kontrol-listesi/);
    assert.match(card, /Finans Merkezi/);
    const panel = read('apps/web/src/app/panel/page.tsx');
    assert.match(panel, /SystemSetupChecklistCard/);
    const mgmt = read('apps/web/src/features/dashboard/components/management-dashboard/ManagementDashboard.tsx');
    assert.match(mgmt, /SystemSetupChecklistCard/);
    const finans = read('apps/web/src/app/panel/finans/page.tsx');
    assert.match(finans, /finans-merkez-kurulum-seridi/);
    const cariler = read('apps/web/src/app/panel/finans/cariler/page.tsx');
    assert.doesNotMatch(cariler, /finans-kurulum-seridi|finans-merkez-kurulum/);
    const masraflar = read('apps/web/src/app/panel/finans/masraflar/page.tsx');
    assert.doesNotMatch(masraflar, /finans-merkez-kurulum-seridi/);
  });

  it('Hasar, rapor, hakediş ve Acil ilk kullanım şeridi durur', () => {
    const hasarListe = read('apps/web/src/app/panel/hasar-dosyalari/page.tsx');
    assert.match(hasarListe, /OpsFirstRunNotice/);
    const hasarDosya = read('apps/web/src/app/panel/hasar-dosyalari/[id]/page.tsx');
    assert.match(hasarDosya, /hasar-dosya-ilk-kullanim-seridi/);
    const rapor = read('apps/web/src/app/panel/hasar-dosyalari/[id]/onarim-raporu/[reportId]/page.tsx');
    assert.match(rapor, /hasar-rapor-ilk-kullanim-seridi/);
    const hakedis = read('apps/web/src/components/finance/HasarFileHakedisPanel.tsx');
    assert.match(hakedis, /hasar-hakedis-ilk-kullanim-seridi/);
    const acil = read('apps/web/src/app/panel/acil-yardim/[id]/page.tsx');
    assert.match(acil, /OpsFirstRunNotice/);
    assert.match(acil, /tedarikci-ilk-kullanim-seridi|acil-hakedis-ilk-kullanim-seridi/);
  });
});
