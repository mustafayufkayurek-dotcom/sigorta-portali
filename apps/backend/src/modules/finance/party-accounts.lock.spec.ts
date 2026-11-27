/**
 * Şirket cari hesabı + kurulum kapısı.
 * Çalıştır: node --experimental-strip-types --test apps/backend/src/modules/finance/party-accounts.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

describe('Party accounts LOCK', () => {
  it('kurulum ve cari API kapıları durur', () => {
    const ctrl = readFileSync(join(here, 'party-accounts.controller.ts'), 'utf8');
    const svc = readFileSync(join(here, 'party-accounts.service.ts'), 'utf8');
    const mod = readFileSync(join(here, 'finance.module.ts'), 'utf8');
    assert.match(ctrl, /finance\/party-accounts/);
    assert.match(ctrl, /Get\('setup'\)/);
    assert.match(ctrl, /Patch\('setup'\)/);
    assert.match(ctrl, /donem-kapanis/);
    assert.match(ctrl, /donem-kapanis\/:year\/:month/);
    assert.match(ctrl, /seyir-ozet/);
    assert.match(ctrl, /hedef-ciro/);
    assert.match(ctrl, /:id\/statement/);
    assert.match(ctrl, /:id\/entries/);
    assert.match(svc, /FINANS_KURULUM_AYAR_KEY/);
    assert.match(svc, /FINANS_HEDEF_CIRO_AYAR_KEY/);
    assert.match(svc, /canShowFinansSeyir/);
    assert.match(svc, /getSeyirOzet/);
    assert.match(svc, /proposeFinansHedefCiro/);
    assert.match(svc, /patchHedefCiro/);
    assert.match(svc, /isletmeSabitKalemleri/);
    assert.match(svc, /sumFinansIsletmeSabit/);
    assert.match(svc, /resolveFinansHedefSabitGider/);
    assert.match(svc, /hedefParametre/);
    assert.match(svc, /canAcceptFinansHedefCiro/);
    assert.match(svc, /hedefCiro/);
    assert.match(svc, /hedefKabul/);
    assert.match(svc, /hedefOneriYokNeden/);
    assert.doesNotMatch(svc, /manuelSabitAylik/);
    assert.doesNotMatch(svc, /havuzSabitAylik/);
    const dto = readFileSync(join(here, 'dto/party-account.dto.ts'), 'utf8');
    assert.match(dto, /isletmeSabitKalemleri/);
    assert.match(dto, /kategori/);
    assert.match(dto, /baslangic/);
    assert.match(dto, /bitis/);
    assert.match(dto, /durum/);
    assert.match(dto, /'personel'/);
    assert.doesNotMatch(dto, /manuelSabitAylik/);
    assert.match(svc, /normalizeFinansIsletmeSabitKalemi/);
    assert.match(svc, /sourceKind: 'acilis'/);
    assert.match(svc, /postExpenseDebit/);
    assert.match(svc, /confirmDonemKapanis/);
    assert.match(svc, /confirmMaliDonem/);
    assert.match(svc, /uyariMaliDonem/);
    assert.match(svc, /uyariMaliYil/);
    assert.match(svc, /closedYears/);
    assert.match(svc, /closedMonths/);
    assert.match(svc, /maliDonemPromptFromLastPosting/);
    assert.match(svc, /lastPostingDate/);
    assert.match(svc, /openFileCount/);
    assert.match(svc, /closedWithoutInvoiceCount/);
    assert.match(svc, /hasarOpenCount/);
    assert.match(svc, /acilOpenCount/);
    assert.match(svc, /pendingInvoiceRequestCount/);
    assert.match(svc, /suggestedYear/);
    assert.match(svc, /canCloseYear/);
    assert.match(svc, /finansDonemYilListesi/);
    assert.match(svc, /findYearsWithFinanceActivity/);
    assert.match(svc, /oneriVar/);
    assert.match(svc, /Hedef sıfır olamaz/);
    assert.match(svc, /openAcilHref/);
    assert.match(svc, /disiplin/);
    assert.match(svc, /FINANS_DONEM_KAPALI_MESAJ/);
    assert.match(svc, /assertEntryDateOpen/);
    assert.match(svc, /postGelirBorc/);
    assert.match(svc, /postTahsilatAlacak/);
    assert.match(svc, /postOdemeBorc/);
    assert.match(svc, /ensureCustomerAccount/);
    assert.match(svc, /ensureVendorAccount/);
    assert.match(svc, /ensureMissingVendorCariler/);
    assert.match(svc, /resolveActorUserId/);
    assert.match(svc, /partyAccounts: \{ none: \{\} \}/);
    assert.match(svc, /partyAccounts: \{ every: \{ isActive: false \} \}/);
    assert.match(ctrl, /ensureVendors/);
    assert.match(svc, /ensureKarsiTarafCari/);
    assert.match(svc, /ensureVendorTwinForCustomer/);
    assert.match(svc, /ensureCustomerTwinForVendor/);
    assert.match(svc, /musteri_tedarikci/);
    assert.match(svc, /normalizeCariKarsiTarafRol/);
    assert.match(svc, /cariCiftRolKimlikHatasi/);
    assert.match(svc, /coalesceLinkedPartyAccounts/);
    assert.match(svc, /coalesceDualPartyAccounts/);
    assert.match(svc, /mergePartyAccountRows/);
    const customersSvc = readFileSync(join(here, '../customers/customers.service.ts'), 'utf8');
    const vendorsSvc = readFileSync(join(here, '../vendors/vendors.service.ts'), 'utf8');
    assert.match(customersSvc, /cariRol/);
    assert.match(vendorsSvc, /cariRol/);
    assert.match(vendorsSvc, /Inject\(forwardRef\(\(\) => PartyAccountsService\)\)/);
    assert.match(vendorsSvc, /ensureVendorAccount/);
    // create + update: cariRol Vendor kolonuna gitmez (Prisma Unknown argument)
    assert.match(
      vendorsSvc,
      /async create[\s\S]*?const \{ serviceAreas, workGroupIds, contacts, contactInfos, cariRol, \.\.\.rest \} = data/,
    );
    assert.match(
      vendorsSvc,
      /async update[\s\S]*?const \{ serviceAreas, workGroupIds, contacts, contactInfos, cariRol, \.\.\.rest \} = data/,
    );
    assert.doesNotMatch(
      vendorsSvc,
      /tek roller cari sonradan ödemede açılır/,
      'Tedarikçi kaydında cari ertelenmez — masraf listesinde görünür',
    );
    assert.match(customersSvc, /linkedVendorId/);
    assert.match(vendorsSvc, /linkedCustomerId/);
    assert.match(svc, /ensurePersonelAccount/);
    assert.match(svc, /ensureInsuranceCompanyAccount/);
    assert.match(svc, /postTahsilatAlacakInsurance/);
    assert.match(svc, /sigorta-\$/);
    assert.match(svc, /ensureBankAccount/);
    assert.match(svc, /ensureNakitKasaAccount/);
    assert.match(svc, /kind: 'kasa'/);
    assert.match(svc, /postNakitHareket/);
    assert.match(svc, /bankaCariKodu/);
    assert.match(svc, /cariTurFilterKinds/);
    assert.match(svc, /isCariKarsiTarafTur/);
    assert.match(svc, /Müşteriler \/ Tedarikçiler/);
    assert.match(svc, /NAKIT_KASA_CARI_KODU/);
    assert.match(svc, /splitFinansSeyirBakiyeleri/);
    assert.match(svc, /buildFinansSeyirDonemKarZarar/);
    assert.match(svc, /sumSeyirDonemKarZarar/);
    assert.match(svc, /claimFileRevenue\.aggregate/);
    assert.match(svc, /emergencyCostEntry\.aggregate/);
    assert.match(ctrl, /Query\('year'\)/);
    assert.match(ctrl, /Query\('month'\)/);
    assert.match(svc, /\bnakit\b/);
    assert.match(svc, /\bgelir\b/);
    assert.match(svc, /\bgider\b/);
    assert.match(svc, /\bkar\b/);
    assert.match(svc, /sourceKind: 'nakit'/);
    assert.match(svc, /postPersonelMaasBorc/);
    assert.match(svc, /personel-\$/);
    assert.match(svc, /kind: 'personel'/);
    assert.match(svc, /sourceKind: 'maas'/);
    assert.match(svc, /postIsletmeSabitAylikDusum/);
    assert.match(svc, /listIsletmeSabitDusumDurum/);
    assert.match(svc, /sourceKind: 'sabit'/);
    assert.match(svc, /finansIsletmeSabitSourceId/);
    assert.match(ctrl, /isletme-sabit\/dusum/);
    assert.match(mod, /PartyAccountsController/);
    assert.match(mod, /PartyAccountsService/);
  });

  it('tahsilat ve gelir cariye bağlanır', () => {
    const pay = readFileSync(join(here, '../payments/payments.service.ts'), 'utf8');
    const payMod = readFileSync(join(here, '../payments/payments.module.ts'), 'utf8');
    const rev = readFileSync(join(here, 'claim-file-revenue.service.ts'), 'utf8');
    const svc = readFileSync(join(here, 'party-accounts.service.ts'), 'utf8');
    assert.match(pay, /syncPaymentToPartyAccount/);
    assert.match(pay, /createCariOnlyTahsilat/);
    assert.match(pay, /isCariOnlyCustomerTahsilat/);
    assert.match(pay, /postTahsilatAlacak/);
    assert.match(pay, /postTahsilatAlacakInsurance/);
    assert.match(pay, /postOdemeBorc/);
    assert.match(pay, /postNakitHareket/);
    assert.match(pay, /useNakitKasa/);
    assert.match(pay, /bankAccountId/);
    assert.match(pay, /partyAccountId/);
    assert.match(pay, /partyAccountName/);
    assert.match(pay, /resolvePartyAccountForPayment/);
    assert.match(pay, /claimInsuranceCompanyId/);
    assert.match(pay, /Tamamlanmış satırda cari yoksa sırayla yaz/);
    assert.match(pay, /row\.status !== 'completed'/);
    const bankSvc = readFileSync(join(here, '../bank-accounts/bank-accounts.service.ts'), 'utf8');
    const bankMod = readFileSync(join(here, '../bank-accounts/bank-accounts.module.ts'), 'utf8');
    assert.match(bankSvc, /ensureBankAccount/);
    assert.match(bankSvc, /partyAccountId/);
    assert.match(bankSvc, /bankaCariKodu/);
    assert.match(bankMod, /FinanceModule/);
    const cariOnlyStart = pay.indexOf('private async createCariOnlyTahsilat');
    const cariOnlyEnd = pay.indexOf('async uploadReceipt', cariOnlyStart);
    assert.ok(cariOnlyStart > 0 && cariOnlyEnd > cariOnlyStart);
    const cariOnlyBody = pay.slice(cariOnlyStart, cariOnlyEnd);
    assert.match(cariOnlyBody, /claimFileId: null/);
    assert.match(cariOnlyBody, /syncPaymentToPartyAccount/);
    assert.doesNotMatch(cariOnlyBody, /syncPaymentToRevenue/);
    assert.doesNotMatch(cariOnlyBody, /financialSummary\.recalculate/);
    assert.match(payMod, /FinanceModule/);
    assert.match(rev, /postGelirBorc/);
    assert.match(svc, /resolvePartyAccountForPayment/);
    const dto = readFileSync(join(here, '../payments/dto/create-payment.dto.ts'), 'utf8');
    assert.match(dto, /claimFileId\?/);
  });

  it('masraf cari alanına bağlanır', () => {
    const schema = readFileSync(
      join(here, '../../../prisma/schema.prisma'),
      'utf8',
    );
    const dto = readFileSync(
      join(here, '../expenses/dto/expenses.dto.ts'),
      'utf8',
    );
    const exp = readFileSync(join(here, '../expenses/expenses.service.ts'), 'utf8');
    assert.match(schema, /model PartyAccount/);
    assert.match(schema, /model PartyAccountEntry/);
    assert.match(schema, /model FinansDonemKapanis/);
    assert.match(schema, /model FinansDonemKapanisSatir/);
    assert.match(schema, /contactPhone|contact_phone/);
    assert.match(schema, /partyAccountId/);
    assert.match(dto, /partyAccountId/);
    assert.match(exp, /partyAccountId/);
    assert.match(exp, /syncExpenseDebit|postExpenseDebit/);
    assert.match(exp, /voidExpenseDebit/);
    assert.match(exp, /EXPENSE_PARTY_ACCOUNT_REQUIRED_MESSAGE/);
    const ctrl = readFileSync(join(here, 'party-accounts.controller.ts'), 'utf8');
    assert.match(ctrl, /ensure-vendor/);
    assert.match(ctrl, /ensure-all-vendors/);
    assert.match(ctrl, /ensureVendorAccount/);
    assert.match(ctrl, /ensureMissingVendorCariler/);
    const partyDto = readFileSync(join(here, 'dto/party-account.dto.ts'), 'utf8');
    assert.match(partyDto, /contactPhone/);
    assert.match(partyDto, /contactEmail/);
  });
});
