/**
 * Müşteri form kimlik bandı ve tip uyarısı.
 * Çalıştır: node --experimental-strip-types --test apps/web/src/utils/customer-form-identity.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

describe('müşteri form kimlik bandı LOCK', () => {
  it('adı yazılınca eksper uyarısı kalkar; üst bant kısa adı basar', () => {
    const helpers = readFileSync(join(here, 'customer-form-helpers.ts'), 'utf8');
    assert.match(helpers, /customerSubTypeHintForForm/);
    assert.match(helpers, /customerFormHasIdentity/);
    assert.match(helpers, /customerFormIdentityBand/);
    assert.match(helpers, /if \(customerFormHasIdentity\(form\)\) return null/);
    assert.match(helpers, /Eksper firması bilgilerini giriniz/);
    assert.match(helpers, /label: 'Asistans Firma'/);
    assert.doesNotMatch(helpers, /Asistan Firması/);
  });

  it('yazılan ad Mustafa Yufkayürek biçimine çekilir; e-posta durur', () => {
    const helpers = readFileSync(join(here, 'customer-form-helpers.ts'), 'utf8');
    const page = readFileSync(join(here, '../app/panel/musteriler/page.tsx'), 'utf8');
    const text = readFileSync(join(here, 'text-helpers.ts'), 'utf8');
    assert.match(text, /MUSTAFA YUFKAYÜREK/);
    assert.match(helpers, /titleCaseCustomerWrittenFields/);
    assert.match(helpers, /return toTitleCaseTR\(raw\)/);
    assert.match(page, /titleCaseCustomerWrittenFields\(form\)/);
    assert.match(page, /normalizeFormFreeText\(r\.title/);
    assert.match(page, /Asistans Firma/);
    assert.doesNotMatch(page, /Asistan Firması/);
  });

  it('müşteri tedarikçi personel formunda kimlik bandı durur', () => {
    const musteriler = readFileSync(join(here, '../app/panel/musteriler/page.tsx'), 'utf8');
    assert.match(musteriler, /musteri-form-kimlik-bandi/);
    assert.match(musteriler, /from-emerald-600/);
    assert.match(musteriler, /identityFilled=\{customerFormHasIdentity\(form\)\}/);
    const tedarik = readFileSync(join(here, '../app/panel/tedarikciler/page.tsx'), 'utf8');
    assert.match(tedarik, /tedarikci-form-kimlik-bandi/);
    assert.match(tedarik, /bg-brand-600/);
    assert.doesNotMatch(tedarik, /from-indigo-600/);
    const personel = readFileSync(join(here, '../components/hr/PersonelEklePanel.tsx'), 'utf8');
    assert.match(personel, /personel-form-kimlik-bandi/);
    assert.match(personel, /from-emerald-600/);
  });

  it('kurumsal kartta yetkili e-posta görev ünvanın yanındadır', () => {
    const musteriler = readFileSync(join(here, '../app/panel/musteriler/page.tsx'), 'utf8');
    const kurumsal = musteriler.slice(musteriler.indexOf('title="Kurumsal Bilgiler"'));
    const gorev = kurumsal.indexOf('label="Görev / Ünvan"');
    const yetkiliMail = kurumsal.indexOf('label="Yetkili E-posta"');
    const telefon = kurumsal.indexOf('label="Telefon"');
    assert.ok(gorev > 0 && yetkiliMail > gorev && yetkiliMail < telefon);
    assert.doesNotMatch(kurumsal.slice(gorev, yetkiliMail), /label="Telefon"/);
  });
});
