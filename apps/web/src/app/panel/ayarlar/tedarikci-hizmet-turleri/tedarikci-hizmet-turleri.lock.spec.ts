/**
 * Kilit: Tedarikçi hizmet türleri iki sekmeli; eski ofis URL’si Yönetim sekmesine yönlenir.
 * Çalıştır: node --experimental-strip-types --test apps/web/src/app/panel/ayarlar/tedarikci-hizmet-turleri/tedarikci-hizmet-turleri.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

describe('tedarikçi hizmet türleri LOCK', () => {
  it('tek sayfada Operasyon ve Yönetim Giderleri sekmeleri; API ayrımı durur', () => {
    const page = readFileSync(join(here, 'page.tsx'), 'utf8');
    assert.match(page, /tedarikci-hizmet-turleri-sekmeler/);
    assert.match(page, /tedarikci-hizmet-turleri-sekme-\$\{tab\.id\}/);
    assert.match(page, /id: 'operasyon'/);
    assert.match(page, /id: 'yonetim'/);
    assert.match(page, /vendor-types/);
    assert.match(page, /office-vendor-types/);
    assert.match(page, /Yönetim Giderleri|vendorScopeUiLabel/);
    assert.match(page, /resolveVendorTypeList/);
    assert.match(page, /resolveOfisVendorTypeList/);
  });

  it('eski ofis-hizmet-turleri yolu Yönetim sekmesine yönlenir', () => {
    const legacy = readFileSync(join(here, '../ofis-hizmet-turleri/page.tsx'), 'utf8');
    assert.match(legacy, /SettingsLegacyRedirect/);
    assert.match(legacy, /tedarikci-hizmet-turleri\?sekme=yonetim/);
  });

  it('Tanımlar Merkezi tek kart ve breadcrumb güncel adı kullanır', () => {
    const tanimlar = readFileSync(join(here, '../tanimlar/page.tsx'), 'utf8');
    assert.match(tanimlar, /Tedarikçi Hizmet Türleri/);
    assert.match(tanimlar, /\/panel\/ayarlar\/tedarikci-hizmet-turleri/);
    assert.doesNotMatch(tanimlar, /Ofis Hizmet Türleri/);
    const crumbs = readFileSync(join(here, '../../../../utils/settings-breadcrumbs.ts'), 'utf8');
    assert.match(crumbs, /\/panel\/ayarlar\/tedarikci-hizmet-turleri/);
    assert.match(crumbs, /Tedarikçi Hizmet Türleri/);
  });
});
