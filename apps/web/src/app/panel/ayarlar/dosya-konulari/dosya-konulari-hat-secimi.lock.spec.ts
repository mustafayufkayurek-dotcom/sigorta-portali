/**
 * Dosya Konuları: tek listede konu + hizmetler; pop-upta Asistans / Ek Hizmetler seçimi.
 * Çalıştır: node --experimental-strip-types --test apps/web/src/app/panel/ayarlar/dosya-konulari/dosya-konulari-hat-secimi.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

describe('dosya konuları hat seçimi LOCK', () => {
  it('liste konu+hizmet gösterir; pop-upta Asistans / Ek Hizmetler durur', () => {
    const page = readFileSync(join(here, 'page.tsx'), 'utf8');
    assert.match(page, /KONU_TAB_GROUPS/);
    assert.match(page, /Asistans Hizmetleri/);
    assert.match(page, /Ek Hizmetler/);
    assert.match(page, /dosya-konu-liste/);
    assert.match(page, /dosya-konu-hizmet-rozetleri/);
    assert.match(page, /dosya-konu-hat-secimi/);
    assert.match(page, /Hizmetler \*/);
    assert.match(page, /En az bir operasyon hattı seçin/);
    assert.match(page, /lineIds/);
    assert.match(page, /toggleLine/);
    assert.match(page, /findSiblingsByName/);
    assert.match(page, /aggregatedSubjects/);
    assert.match(page, /type="checkbox"/);
    assert.match(page, /Hasar Onarım/);
    assert.match(page, /Hasar Tespit/);
    assert.match(page, /Acil Yardım/);
    assert.match(page, /Danışmanlık/);
    // Sayfa başında hizmet kartı yığını yok
    assert.doesNotMatch(page, /dosya-konu-hat-gruplari/);
    assert.doesNotMatch(page, /<DepartmentTabSelector/);
    assert.doesNotMatch(page, /DepartmentDefinitionToolbar/);
  });
});
