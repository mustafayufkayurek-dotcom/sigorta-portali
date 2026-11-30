/**
 * Madde 8–9–12–14 + AI yetki sınırı — finans / rapor / mail / hakediş merkezi kilit.
 * Çalıştır: node --experimental-strip-types --test packages/shared/src/finance-report-mail.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  canAttachInternalRepairPdf,
  filterRepairReportMailAttachments,
} from './repair-report-mail-pdf.ts';
import {
  filterUsableOutboundEmails,
  isUsableOutboundEmail,
  mailRecipientRoleTone,
  mailRecipientRoleToneClass,
  MISSING_EMAIL_SKIP_LOG,
} from './mail-recipient-skip.ts';
import { groupRepairPdfItems } from './repair-report-pdf-groups.ts';
import { pickReusableHasarHakedisStatement } from './hasar-hakedis-once.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

describe('finans-rapor-mail merkezi LOCK — Madde 8 rapor/onay', () => {
  it('WorkDefinitionSelector ve Yeni İş Kalemi Ekle durur', () => {
    const page = read('apps/web/src/app/panel/hasar-dosyalari/[id]/onarim-raporu/[reportId]/page.tsx');
    assert.match(page, /function WorkDefinitionSelector/);
    assert.match(page, /\+ Yeni İş Kalemi Ekle/);
    assert.match(page, /createSubGroup/);
  });

  it('Onaya Gönder önce satır kaydeder, sonra güncel raporu okur', () => {
    const page = read('apps/web/src/app/panel/hasar-dosyalari/[id]/onarim-raporu/[reportId]/page.tsx');
    assert.match(page, /const beginRequestApproval = async/);
    assert.match(page, /const handleRequestApproval = async/);
    const begin = page.slice(page.indexOf('const beginRequestApproval'), page.indexOf('const handleUpdateField'));
    assert.match(begin, /prepareGlobalSave/);
    assert.match(begin, /saveAllDirtyRows/);
    assert.match(begin, /repair-reports\/\$\{reportId\}/);
    assert.match(begin, /reportForValidation/);
    assert.match(begin, /validateApprovalRequirements\(reportForValidation/);
    const handle = page.slice(page.indexOf('const handleRequestApproval'), page.indexOf('const beginRequestApproval'));
    assert.match(handle, /prepareGlobalSave/);
    assert.match(handle, /saveAllDirtyRows/);
    assert.match(handle, /reportForValidation/);
    assert.match(page, /repairItemSalesTotal/);
    assert.match(page, /repairItemResolvedSupplierTotal/);
  });

  it('çoklu hasar PDF ara toplamı hasar nedeninedir', () => {
    const groups = groupRepairPdfItems(
      [
        { salesTotal: 1000, damageTypeId: 'su', damageType: { id: 'su', damageTypeName: 'Dahili Su' }, workGroup: { name: 'Boya' } },
        { salesTotal: 500, damageTypeId: 'firtina', damageType: { id: 'firtina', damageTypeName: 'Fırtına' }, workGroup: { name: 'Boya' } },
      ],
      'multi',
      [
        { id: 'su', damageTypeName: 'Dahili Su' },
        { id: 'firtina', damageTypeName: 'Fırtına' },
      ],
    );
    assert.deepEqual(groups.map((g) => g.label), ['Dahili Su', 'Fırtına']);
    assert.ok(!groups.some((g) => /Boya/i.test(g.label)));
    const pdfLayout = read('apps/backend/src/modules/repair-reports/pdf/report-pdf.service.ts');
    assert.match(pdfLayout, /groupRepairPdfItems/);
  });
});

describe('finans-rapor-mail merkezi LOCK — Madde 9 mail', () => {
  it('iç PDF dış alıcıya gitmez; SendEmailDto yalnız external', () => {
    assert.equal(canAttachInternalRepairPdf('mustafa@meridyen-tr.com'), true);
    assert.equal(canAttachInternalRepairPdf('musteri@allianz.com'), false);
    assert.equal(canAttachInternalRepairPdf('hasar@meridyen-tr.com'), false);
    const kept = filterRepairReportMailAttachments('eksper@ofis.com', [
      { filename: 'hasar-raporu-IC-1.pdf' },
      { filename: 'hasar-raporu-DIS-1.pdf' },
    ]);
    assert.deepEqual(kept.map((a) => a.filename), ['hasar-raporu-DIS-1.pdf']);
    const dto = read('apps/backend/src/modules/repair-reports/dto/repair-reports.dto.ts');
    assert.match(dto, /@IsIn\(\['external'\]\)/);
    const reportMail = read('apps/backend/src/modules/repair-reports/email/report-email.service.ts');
    assert.match(reportMail, /yalnız dış kullanım raporu gider|viewType !== 'external'/);
    assert.match(reportMail, /hasar-raporu-DIS-/);
    const claimEvent = read('apps/backend/src/modules/notifications/email/claim-event-email.service.ts');
    assert.match(claimEvent, /filterRepairReportMailAttachments/);
  });

  it('eksik e-posta atlanır; akış kesilmez', () => {
    assert.equal(isUsableOutboundEmail(''), false);
    assert.equal(isUsableOutboundEmail('yok'), false);
    assert.equal(isUsableOutboundEmail('a@b.co'), true);
    const skipped: string[] = [];
    const usable = filterUsableOutboundEmails(
      ['ok@firma.com', '', null, 'bozuk', 'ok@firma.com'],
      (raw) => skipped.push(String(raw ?? '')),
    );
    assert.deepEqual(usable, ['ok@firma.com']);
    assert.ok(skipped.length >= 3);
    assert.equal(MISSING_EMAIL_SKIP_LOG, 'E-posta tanımlı değil - atlandı');
    const service = read('apps/backend/src/modules/repair-reports/repair-reports.service.ts');
    assert.match(service, /filterUsableOutboundEmails/);
    assert.match(service, /MISSING_EMAIL_SKIP_LOG/);
    const claimFiles = read('apps/backend/src/modules/claim-files/claim-files.service.ts');
    assert.match(claimFiles, /MISSING_EMAIL_SKIP_LOG/);
    assert.match(claimFiles, /isUsableOutboundEmail/);
  });

  it('alıcı rolü zorunlu ve renk kodlu; onay tarihçesi append-only', () => {
    assert.equal(mailRecipientRoleTone('Sigorta Şirketi'), 'insurance');
    assert.equal(mailRecipientRoleTone('Tedarikçi'), 'vendor');
    assert.equal(mailRecipientRoleTone('Sigortalı'), 'insured');
    assert.match(mailRecipientRoleToneClass('insurance'), /blue/);
    assert.match(mailRecipientRoleToneClass('vendor'), /orange/);
    const picker = read('apps/web/src/components/repair-reports/ReportRecipientPicker.tsx');
    assert.match(picker, /mail-recipient-role/);
    assert.match(picker, /mailRecipientRoleToneClass/);
    assert.match(picker, /Rol zorunlu/);
    const service = read('apps/backend/src/modules/repair-reports/repair-reports.service.ts');
    assert.match(service, /reportApprovalHistory\.create/);
    assert.doesNotMatch(service, /reportApprovalHistory\.update/);
    assert.doesNotMatch(service, /reportApprovalHistory\.delete/);
    const external = read('apps/backend/src/modules/external-approvals/external-approvals.service.ts');
    assert.match(external, /reportApprovalHistory\.create/);
    assert.doesNotMatch(external, /reportApprovalHistory\.deleteMany|reportApprovalHistory\.update/);
  });
});

describe('finans-rapor-mail merkezi LOCK — Madde 12–14 ödeme/hakediş/masraf/acil', () => {
  it('ofis Ödendi basamaz; çift hakediş ve örnek satır kapalı', () => {
    const payments = read('apps/backend/src/modules/payments/payments.controller.ts');
    assert.match(payments, /office_staff.*dto\.status === 'completed'/);
    const reuse = pickReusableHasarHakedisStatement(
      [{
        id: 'st-1',
        vendorId: 'v1',
        status: 'APPROVED',
        items: [{ claimFileId: 'hf-1', workGroupId: 'mob' }],
      }],
      { vendorId: 'v1', claimFileId: 'hf-1', workGroupIds: ['mob'] },
    );
    assert.equal(reuse?.id, 'st-1');
    const vendorStatements = read('apps/backend/src/modules/vendor-statements/vendor-statements.service.ts');
    assert.match(vendorStatements, /pickReusableHasarHakedisStatement/);
    const hakedis = read('apps/web/src/components/finance/HasarFileHakedisPanel.tsx');
    assert.doesNotMatch(hakedis, /ORNEK_HAKEDIS_TEDARIKCILERI/);
    assert.match(hakedis, /hakedisSayfaSatirlari = useMemo/);
    assert.match(hakedis, /\(\) => secimSatirlari/);
    assert.match(hakedis, /isOrnekHakedisSatiri/);
  });

  it('Kaydet ve Yeni + KDV pop-up; Acil kapanış ve bölge filtresi', () => {
    const expenseVat = read('packages/shared/src/expense-vat.lock.spec.ts');
    assert.match(expenseVat, /Kaydet ve Yeni/);
    assert.match(expenseVat, /masraf-kategori-draft-kdv/);
    const masraf = read('apps/web/src/app/panel/finans/masraflar/page.tsx');
    assert.match(masraf, /EMPTY_FORM/);
    assert.match(masraf, /openExpenseForm/);
    assert.match(masraf, /masraf-kategori-draft-kdv/);
    const acilPage = read('apps/web/src/app/panel/acil-yardim/acil-canli-netlesen.lock.spec.ts');
    assert.match(acilPage, /loading && !vaka/);
    const plannerUi = read('apps/web/src/components/acil-operasyon-planlayicisi/AcilOperasyonPlanlayiciPanel.tsx');
    assert.match(plannerUi, /acil-planner-ui:/);
    assert.match(plannerUi, /sessionStorage/);
    const acilSupplier = read('apps/backend/src/modules/vendors/acil-supplier-recommendation.lock.spec.ts');
    assert.match(acilSupplier, /allowNationalFallback: false/);
  });
});

describe('finans-rapor-mail merkezi LOCK — Madde 19 AI yetki', () => {
  it('fiş okuma ve gelen kutu sınıflandırma kayıt/mail açmaz', () => {
    const receipt = read('apps/backend/src/modules/expenses/expenses.service.ts');
    const scanStart = receipt.indexOf('async scanReceipt');
    assert.ok(scanStart >= 0);
    const scanFn = receipt.slice(scanStart, scanStart + 2500);
    assert.doesNotMatch(scanFn, /this\.prisma\.expense\.create/);
    assert.doesNotMatch(scanFn, /sendMail/);
    const classifyProc = read('apps/backend/src/modules/operation-inbox/processors/inbound-classify.processor.ts');
    assert.doesNotMatch(classifyProc, /sendMail/);
    const scanUtil = read('apps/backend/src/modules/expenses/receipt-scan.util.ts');
    assert.match(scanUtil, /alanları kontrol edip kaydedin/);
  });
});
