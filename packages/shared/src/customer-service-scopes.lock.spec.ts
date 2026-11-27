import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  CUSTOMER_SERVICE_SCOPE_GROUPS,
  CUSTOMER_SERVICE_SCOPE_MODE_OPTIONS,
  CUSTOMER_SERVICE_SCOPE_OPTIONS,
  applyCustomerServiceScopeMode,
  customerAllowsHasarOnarimFileExpense,
  customerHasServiceScope,
  customerMatchesExpenseServiceScope,
  customerServiceScopeAnswerError,
  customerServiceScopeIsSelected,
  customerServiceScopeModeFromScopes,
  expenseCustomerDisplayName,
  normalizeCustomerServiceScopes,
  toggleCustomerServiceScope,
} from './customer-service-scopes.ts';

describe('müşteri hizmet kapsamı LOCK', () => {
  it('zorunlu yanıt üç durumdur; kutu yığını zorunlu değildir', () => {
    assert.deepEqual(
      CUSTOMER_SERVICE_SCOPE_MODE_OPTIONS.map((o) => o.id),
      ['belirli', 'hepsi', 'yok'],
    );
    assert.equal(CUSTOMER_SERVICE_SCOPE_MODE_OPTIONS[0]?.label, 'Belirli Hizmetler');
    assert.equal(CUSTOMER_SERVICE_SCOPE_MODE_OPTIONS[1]?.label, 'Tüm Hizmetler');
    assert.equal(CUSTOMER_SERVICE_SCOPE_MODE_OPTIONS[2]?.label, 'Kapsam Yok');
    assert.equal(customerServiceScopeModeFromScopes([]), null);
    assert.equal(customerServiceScopeModeFromScopes(['acil']), 'belirli');
    assert.equal(customerServiceScopeModeFromScopes(['hepsi']), 'hepsi');
    assert.equal(customerServiceScopeModeFromScopes(['kapsam-yok']), 'yok');
    assert.deepEqual(applyCustomerServiceScopeMode('yok'), ['kapsam-yok']);
    assert.deepEqual(applyCustomerServiceScopeMode('hepsi'), ['hepsi']);
    assert.deepEqual(applyCustomerServiceScopeMode('belirli', ['hepsi']), []);
    assert.deepEqual(applyCustomerServiceScopeMode('belirli', ['acil', 'danismanlik']), [
      'acil',
      'danismanlik',
    ]);
  });

  it('kaydette durum zorunlu; Belirli’de en az bir hizmet; Kapsam Yok geçerlidir', () => {
    assert.match(
      customerServiceScopeAnswerError([]) ?? '',
      /Hizmet kapsamı durumunu seçin/,
    );
    assert.match(
      customerServiceScopeAnswerError([], null) ?? '',
      /Hizmet kapsamı durumunu seçin/,
    );
    assert.match(
      customerServiceScopeAnswerError([], 'belirli') ?? '',
      /Belirli hizmetlerden en az birini/,
    );
    assert.equal(customerServiceScopeAnswerError(['acil'], 'belirli'), null);
    assert.equal(customerServiceScopeAnswerError(['hepsi'], 'hepsi'), null);
    assert.equal(customerServiceScopeAnswerError(['kapsam-yok'], 'yok'), null);
    assert.equal(customerServiceScopeAnswerError(['kapsam-yok']), null);
  });

  it('Hepsi seçenekler arasındadır; Hepsi diğerlerini temizler', () => {
    assert.ok(CUSTOMER_SERVICE_SCOPE_OPTIONS.some((o) => o.id === 'hepsi' && o.label === 'Hepsi'));
    assert.ok(CUSTOMER_SERVICE_SCOPE_OPTIONS.some((o) => o.id === 'kapsam-yok'));
    assert.deepEqual(toggleCustomerServiceScope([], 'hepsi'), ['hepsi']);
    assert.deepEqual(toggleCustomerServiceScope(['danismanlik'], 'hepsi'), ['hepsi']);
    assert.deepEqual(toggleCustomerServiceScope(['hepsi'], 'danismanlik'), [
      'acil',
      'hasar-onarim',
      'hasar-tespit',
      'police-yonetimi',
    ]);
    assert.deepEqual(
      normalizeCustomerServiceScopes(['hepsi', 'danismanlik', 'acil']),
      ['hepsi'],
    );
    assert.deepEqual(
      normalizeCustomerServiceScopes(['kapsam-yok', 'acil']),
      ['kapsam-yok'],
    );
    assert.deepEqual(
      normalizeCustomerServiceScopes([
        'acil',
        'hasar-onarim',
        'danismanlik',
        'hasar-tespit',
        'police-yonetimi',
      ]),
      ['hepsi'],
    );
  });

  it('Hepsi seçiliyken tüm kutular işaretli görünür; Kapsam Yok’ta hiçbiri', () => {
    assert.equal(customerServiceScopeIsSelected(['hepsi'], 'hepsi'), true);
    assert.equal(customerServiceScopeIsSelected(['hepsi'], 'acil'), true);
    assert.equal(customerServiceScopeIsSelected(['hepsi'], 'danismanlik'), true);
    assert.equal(customerServiceScopeIsSelected(['acil'], 'danismanlik'), false);
    assert.equal(customerServiceScopeIsSelected(['kapsam-yok'], 'acil'), false);
    assert.equal(customerServiceScopeIsSelected(['kapsam-yok'], 'hepsi'), false);
  });

  it('sol menü ile aynı ana başlık / alt hizmet kırılımı', () => {
    assert.deepEqual(
      CUSTOMER_SERVICE_SCOPE_GROUPS.map((g) => g.label),
      ['Asistans Hizmetleri', 'Ek Hizmetler'],
    );
    assert.deepEqual(
      CUSTOMER_SERVICE_SCOPE_GROUPS[0]?.options.map((o) => o.id),
      ['acil', 'hasar-onarim'],
    );
    assert.deepEqual(
      CUSTOMER_SERVICE_SCOPE_GROUPS[1]?.options.map((o) => o.id),
      ['danismanlik', 'hasar-tespit', 'police-yonetimi'],
    );
  });

  it('Masraf müşteri listesi: boş eski kart durur; Kapsam Yok keser; Belirli / Hepsi yol açar', () => {
    assert.equal(customerHasServiceScope([]), false);
    assert.equal(customerHasServiceScope(['kapsam-yok']), false);
    assert.equal(customerHasServiceScope(['acil']), true);
    assert.equal(customerHasServiceScope(['hepsi']), true);
    assert.equal(customerMatchesExpenseServiceScope([], 'danismanlik'), true);
    assert.equal(customerMatchesExpenseServiceScope([], 'tespit'), true);
    assert.equal(customerMatchesExpenseServiceScope([], 'police'), true);
    assert.equal(customerMatchesExpenseServiceScope([], 'asistans'), true);
    assert.equal(customerMatchesExpenseServiceScope(['kapsam-yok'], 'asistans'), false);
    assert.equal(customerMatchesExpenseServiceScope(['hepsi'], 'danismanlik'), true);
    assert.equal(customerMatchesExpenseServiceScope(['hepsi'], 'tespit'), true);
    assert.equal(customerMatchesExpenseServiceScope(['hepsi'], 'asistans'), true);
    assert.equal(customerMatchesExpenseServiceScope(['danismanlik'], 'danismanlik'), true);
    assert.equal(customerMatchesExpenseServiceScope(['hasar-tespit'], 'tespit'), true);
    assert.equal(customerMatchesExpenseServiceScope(['danismanlik'], 'tespit'), false);
    assert.equal(customerMatchesExpenseServiceScope(['danismanlik'], 'police'), false);
    assert.equal(customerMatchesExpenseServiceScope(['police-yonetimi'], 'police'), true);
    assert.equal(customerMatchesExpenseServiceScope(['acil'], 'asistans'), true);
    assert.equal(customerMatchesExpenseServiceScope(['acil'], 'danismanlik'), false);
  });

  it('Hasar Onarım dosya masrafı: boş eski kart durur; yalnız diğer kapsam Doğanlar gibi keser', () => {
    assert.equal(customerAllowsHasarOnarimFileExpense([]), true);
    assert.equal(customerAllowsHasarOnarimFileExpense(['kapsam-yok']), false);
    assert.equal(customerAllowsHasarOnarimFileExpense(['hepsi']), true);
    assert.equal(customerAllowsHasarOnarimFileExpense(['hasar-onarim']), true);
    assert.equal(customerAllowsHasarOnarimFileExpense(['danismanlik']), false);
    assert.equal(customerAllowsHasarOnarimFileExpense(['hasar-tespit']), false);
    assert.equal(customerAllowsHasarOnarimFileExpense(['danismanlik', 'hasar-tespit']), false);
    assert.equal(customerAllowsHasarOnarimFileExpense(['danismanlik', 'hasar-onarim']), true);
  });

  it('Masraf müşteri adı kısa adı kullanmaz', () => {
    assert.equal(
      expenseCustomerDisplayName({
        shortName: 'Dyh',
        companyName: 'Doğanlar Holding',
        fullName: null,
      }),
      'Doğanlar Holding',
    );
    assert.equal(
      expenseCustomerDisplayName({
        shortName: 'Dyh',
        companyName: null,
        fullName: 'Doğanlar Mobilya Grubu',
      }),
      'Doğanlar Mobilya Grubu',
    );
    assert.doesNotMatch(
      expenseCustomerDisplayName({ shortName: 'Dyh', companyName: 'Doğanlar Holding' }),
      /^Dyh$/,
    );
  });

  it('şema, masraf listesi ve müşteri formu bu kapıyı kullanır', () => {
    const root = join(import.meta.dirname, '../../..');
    const schema = readFileSync(join(root, 'apps/backend/prisma/schema.prisma'), 'utf8');
    assert.match(schema, /serviceScopes/);
    assert.match(schema, /service_scopes/);
    const svc = readFileSync(
      join(root, 'apps/backend/src/modules/expenses/expenses.service.ts'),
      'utf8',
    );
    assert.match(svc, /customerMatchesExpenseServiceScope/);
    assert.match(svc, /customerAllowsHasarOnarimFileExpense/);
    assert.match(svc, /expenseCustomerDisplayName/);
    assert.match(svc, /fileCustomerAllowsHasarExpense/);
    const page = readFileSync(join(root, 'apps/web/src/app/panel/musteriler/page.tsx'), 'utf8');
    assert.match(page, /CUSTOMER_SERVICE_SCOPE_GROUPS/);
    assert.match(page, /CUSTOMER_SERVICE_SCOPE_MODE_OPTIONS/);
    assert.match(page, /customerServiceScopeAnswerError/);
    assert.match(page, /hizmetKapsamMode/);
    assert.match(page, /musteri-hizmet-kapsam-durum/);
    assert.match(page, /Belirli Hizmetler/);
    assert.match(page, /Tüm Hizmetler/);
    assert.match(page, /Kapsam Yok/);
    assert.match(page, /customerServiceScopeIsSelected/);
    assert.match(page, /toggleCustomerServiceScope/);
    assert.match(page, /serviceScopes/);
    assert.match(page, /hizmetKapsamOpen/);
    assert.match(page, /musteri-hizmet-kapsam-zorunlu/);
    assert.doesNotMatch(page, /En az bir hizmet kapsamı seçin/);
    assert.doesNotMatch(page, /En az bir seçim zorunludur/);
    assert.doesNotMatch(page, /Seçilmezse masraf listelerinde tüm müşteri yollarında görünür/);
    assert.match(page, /asistan_firmasi' \? \['acil'\]/);
    assert.doesNotMatch(
      page,
      /asistan_firmasi && form\.serviceScopes\.length === 0/,
    );
    const masraf = readFileSync(
      join(root, 'apps/web/src/app/panel/finans/masraflar/page.tsx'),
      'utf8',
    );
    assert.match(masraf, /expenseCustomerDisplayName/);
    assert.doesNotMatch(masraf, /customer\['shortName'\]/);
    assert.match(masraf, /data-testid="masraf-tarih-alan"/);
    assert.doesNotMatch(
      masraf,
      /data-testid="masraf-tarih-alan"[^>]*md:col-span-2/,
    );
  });
});
