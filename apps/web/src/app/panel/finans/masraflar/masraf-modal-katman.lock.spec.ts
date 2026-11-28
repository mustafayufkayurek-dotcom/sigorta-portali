/**
 * Masraf grup/alt grup penceresi SlidePanel flu örtüsünün altında kalmaz.
 * KDV oranı klavyeden yazılır; yalnız tanımlı oranlar kabul edilir.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

const root = join(import.meta.dirname, '../../../../../../..');

describe('Masraf modal katman LOCK', () => {
  const masraf = readFileSync(
    join(root, 'apps/web/src/app/panel/finans/masraflar/page.tsx'),
    'utf8',
  );
  const finansModal = readFileSync(
    join(root, 'apps/web/src/components/finance/FinansPanelUI.tsx'),
    'utf8',
  );
  const slide = readFileSync(
    join(root, 'apps/web/src/components/SlidePanel.tsx'),
    'utf8',
  );

  it('grup/alt grup FinansModal portal ile açılır; SettingsModal z-50 yok', () => {
    assert.match(masraf, /FinansModal/);
    assert.match(masraf, /masraf-kategori-draft-modal/);
    assert.match(masraf, /masraf-kategori-draft-kdv/);
    assert.match(masraf, /categoryDraft === 'sub'/);
    assert.match(masraf, /aria-pressed=\{selected\}/);
    assert.doesNotMatch(masraf, /SettingsModal/);
    assert.match(finansModal, /createPortal/);
    assert.match(finansModal, /z-\[400\]/);
  });

  it('SlidePanel flu örtü daha düşük katmandadır', () => {
    assert.match(slide, /z-\[200\]/);
    assert.match(slide, /backdrop-blur-\[2px\]/);
    assert.match(slide, /z-\[210\]/);
  });

  it('KDV oranı klavyeden yazılır; tanımlı oranlar listelenir', () => {
    assert.match(masraf, /MasrafKdvOranInput/);
    assert.match(masraf, /rates=\{masrafKdvOranlari\}/);
    assert.doesNotMatch(masraf, /<select[\s\S]{0,500}masraf-kdv-oran/);
    const kdvInput = readFileSync(
      join(root, 'apps/web/src/components/ui/MasrafKdvOranInput.tsx'),
      'utf8',
    );
    assert.match(kdvInput, /inputMode="decimal"/);
    assert.match(kdvInput, /role="combobox"/);
    assert.match(kdvInput, /rates\.find/);
  });

  it('Masraf Yeri Belge Durumu yanındadır; ödeme kaynağı açıklaması i ikonundadır', () => {
    const belge = masraf.indexOf('data-testid="masraf-belge-modu"');
    const yeri = masraf.indexOf('data-testid="masraf-yeri-alan"');
    const sahibi = masraf.indexOf('data-testid="masraf-belge-sahibi"');
    assert.ok(belge > 0 && yeri > 0, 'Belge Durumu ve Masraf Yeri alanları durur');
    assert.ok(belge < yeri && yeri < sahibi, 'Sıra: Belge Durumu → Masraf Yeri → Belge Sahibi');
    // Yan yana: Masraf Yeri tam satır col-span-2 değil
    const yeriBlok = masraf.slice(yeri, yeri + 120);
    assert.doesNotMatch(yeriBlok, /md:col-span-2/);
    assert.match(masraf, /masraf-odeme-kaynak-help/);
    assert.doesNotMatch(
      masraf,
      /Tedarikçiler’deki aktif kartlar burada listelenir[\s\S]{0,40}<\/p>/,
    );
  });

  it('Belgesiz masrafta tarih yanında Belge Sahibi istenir; altta isim şeridi yok', () => {
    assert.match(masraf, /masraf-belgesiz-belge-sahibi-alan/);
    assert.match(masraf, /documentMode === 'belgesiz' && !form\.documentOwner\.trim\(\)/);
    assert.match(masraf, /Belge sahibi yazın/);
    assert.doesNotMatch(masraf, /Ödeme Yapılan/);
    assert.doesNotMatch(masraf, /masraf-belge-sahibi-hatirla-liste/);
    assert.doesNotMatch(
      masraf,
      /MasrafHatirlaChips[\s\S]{0,120}masraf-belge-sahibi/,
    );
  });

  it('Masraf satırı tek başına da temizlenir / kaldırılır', () => {
    assert.match(masraf, /masraf-kalem-satir-sil-/);
    assert.match(masraf, /Satırı Temizle/);
    assert.match(masraf, /Satırı Kaldır/);
    assert.doesNotMatch(
      masraf,
      /kalemSatirlari\.length > 1 && !editId/,
    );
  });
});
