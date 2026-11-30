/**
 * Operasyon sızıntı kilidi: sigortalı telefon, WhatsApp wa.me, PDF/resim oturum baytı, durum geçişi.
 * Çalıştır: node --experimental-strip-types --test packages/shared/src/ops-contact-doc-status.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  buildWhatsAppMeUrl,
  normalizeWhatsAppPhone,
  INSURED_PHONE_MISSING_MESSAGE,
} from './whatsapp-link.ts';
import {
  deriveOperationStage,
  OPERATION_STAGES,
} from './operation-status.ts';
import { resolveDigitalApprovalInsuredPhone } from './dijital-onay-whatsapp-message.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../..');

describe('ops-contact-doc-status LOCK', () => {
  it('1) eksper kartı telefonu Sigortalı yedeği olmaz; wa.me/90… tek formattır', () => {
    assert.equal(
      resolveDigitalApprovalInsuredPhone({
        insuredPhone: '',
        customerPhone: '+905336356414',
        customer: { subType: 'eksper_firmasi', type: 'corporate' },
      }),
      '',
    );
    assert.equal(normalizeWhatsAppPhone('0532 647 01 18'), '905326470118');
    assert.equal(
      buildWhatsAppMeUrl('05326470118', 'Merhaba'),
      `https://wa.me/905326470118?text=${encodeURIComponent('Merhaba')}`,
    );
    assert.equal(buildWhatsAppMeUrl('', 'Merhaba'), null);
    assert.equal(INSURED_PHONE_MISSING_MESSAGE, 'Sigortalı telefonu eksik/geçersiz');

    const opCenter = readFileSync(
      join(root, 'apps/backend/src/modules/claim-files/claim-operation-center.service.ts'),
      'utf8',
    );
    assert.match(opCenter, /resolveDigitalApprovalInsuredPhone/);
    assert.doesNotMatch(opCenter, /insuredPhone \?\? claim\.customer\?\.phone \?\? null/);

    const panel = readFileSync(
      join(root, 'apps/web/src/components/file-documents/FileDocumentPanel.tsx'),
      'utf8',
    );
    assert.match(panel, /Sigortalı telefonu eksik\/geçersiz/);
    assert.match(panel, /openWhatsAppChat/);

    const waShared = readFileSync(join(here, 'whatsapp-link.ts'), 'utf8');
    assert.match(waShared, /https:\/\/wa\.me\/\$\{normalized\}/);
    assert.doesNotMatch(waShared, /api\.whatsapp\.com\/send\?text=/);
  });

  it('2) PDF/resim oturumlu bayt; boş dosya önizleme açılmaz', () => {
    const pdf = readFileSync(join(root, 'apps/web/src/utils/pdf-preview-open.ts'), 'utf8');
    assert.match(pdf, /blob\.size < 32/);
    assert.match(pdf, /openSessionBlob/);
    assert.match(pdf, /presentPdfPreview/);

    const img = readFileSync(join(root, 'apps/web/src/utils/protected-image.ts'), 'utf8');
    assert.match(img, /fetchAuthImageBlob/);
    assert.match(img, /blob\.size < 32/);
    assert.match(img, /redirect: 'manual'/);

    const entity = readFileSync(join(root, 'apps/web/src/components/EntityDocumentsTab.tsx'), 'utf8');
    assert.match(entity, /fetchAuthImageBlob/);
    assert.match(entity, /AuthBlobImg|openSessionBlob/);
    assert.doesNotMatch(entity, /entity-documents\/\$\{doc\.id\}\/signed-url/);

    const tedarikci = readFileSync(
      join(root, 'apps/web/src/app/panel/tedarikciler/[id]/page.tsx'),
      'utf8',
    );
    assert.match(tedarikci, /AuthBlobImg/);
    assert.match(tedarikci, /vendorDocumentFileUrl/);
  });

  it('3) Red Dosya Kapatıldı olmaz; saha tamam kapanış değildir; ofis kapatır', () => {
    const red = deriveOperationStage({
      claimStatusCode: 'closed',
      reportStatus: 'rejected',
    });
    assert.equal(red.id, 'rapor_reddedildi');
    assert.equal(red.label, 'Reddedildi');
    assert.notEqual(red.label, 'Dosya Kapatıldı');

    const saha = deriveOperationStage({
      claimStatusCode: 'site_visit_done',
      reportStatus: null,
    });
    assert.equal(saha.id, 'saha_tamamlandi');
    assert.equal(OPERATION_STAGES.saha_tamamlandi.label, 'Saha Tamamlandı · Ofis Onayında');
    assert.notEqual(saha.label, 'Dosya Kapatıldı');

    const claimSvc = readFileSync(
      join(root, 'apps/backend/src/modules/claim-files/claim-files.service.ts'),
      'utf8',
    );
    assert.match(claimSvc, /closeAfterFieldInspection/);
    assert.match(claimSvc, /Saha «Dosyayı Kapat» \/ field-close tespiti sonlandırır/);
    assert.match(claimSvc, /Dosya dosya sorumlusuna açık düşer/);

    const ctrl = readFileSync(
      join(root, 'apps/backend/src/modules/claim-files/claim-files.controller.ts'),
      'utf8',
    );
    assert.match(ctrl, /field-close/);
    assert.match(ctrl, /office-close/);
  });
});
