/**
 * Sigortalı telefon yedeği — eksper/ofis kartı numarası Sigortalı sayılmaz.
 * Tur 2: PDF, keşif paylaşım, atama SMS, anket, tahsilat, Acil etiket.
 * Çalıştır: node --experimental-strip-types --test apps/web/src/utils/insured-phone-fallback.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../../..');

describe('Sigortalı telefon yedeği tur 2 kilidi', () => {
  it('PDF, keşif, atama SMS, paylaşım, anket, tahsilat ve Acil helper kullanır', () => {
    const pdf = readFileSync(
      join(root, 'apps/backend/src/modules/repair-reports/pdf/report-pdf-fields.ts'),
      'utf8',
    );
    assert.match(pdf, /resolveDigitalApprovalInsuredPhone/);
    assert.match(pdf, /customerPhoneMayBeInsuredFallback/);
    assert.doesNotMatch(pdf, /fromFile\) return fromFile;\n  const fromCustomer = trimOrEmpty\(src\?\.customer\?\.phone\)/);

    const keşifModal = readFileSync(
      join(root, 'apps/web/src/app/panel/hasar-dosyalari/[id]/onarim-raporu/[reportId]/page.tsx'),
      'utf8',
    );
    assert.match(keşifModal, /FieldSurveyBriefModal/);
    assert.match(keşifModal, /resolveDigitalApprovalInsuredPhone/);
    assert.doesNotMatch(
      keşifModal,
      /assignedSupplier\?\.phone\s*\n\s*\?\? report\.claimFile\?\.customer\?\.phone/,
    );

    const sms = readFileSync(
      join(root, 'apps/backend/src/modules/claim-files/claim-files.service.ts'),
      'utf8',
    );
    assert.match(sms, /resolveDigitalApprovalInsuredPhone/);
    assert.match(sms, /sendCustomerAssignmentSms/);
    assert.doesNotMatch(sms, /const customerPhone: string \| undefined = customer\?\.phone;/);

    const share = readFileSync(join(here, 'repair-report-share-recipients.ts'), 'utf8');
    assert.match(share, /resolveDigitalApprovalInsuredPhone/);
    assert.doesNotMatch(share, /cf\?\.insuredPhone \?\? cf\?\.customer\?\.phone/);

    const briefs = readFileSync(
      join(root, 'apps/backend/src/modules/field-survey-briefs/field-survey-briefs.service.ts'),
      'utf8',
    );
    assert.match(briefs, /resolveDigitalApprovalInsuredPhone/);
    assert.doesNotMatch(briefs, /cf\.insuredPhone \?\? cf\.customer\?\.phone \?\? null/);

    const surveys = readFileSync(
      join(root, 'apps/backend/src/modules/surveys/surveys.service.ts'),
      'utf8',
    );
    assert.match(surveys, /resolveDigitalApprovalInsuredPhone/);

    const collection = readFileSync(
      join(root, 'apps/backend/src/modules/collection-links/collection-links.service.ts'),
      'utf8',
    );
    assert.match(collection, /resolveDigitalApprovalInsuredPhone/);
    assert.doesNotMatch(
      collection,
      /claimFile\.insuredPhone \|\| claimFile\.customer\?\.phone \|\| '05000000000'/,
    );

    const acil = readFileSync(
      join(root, 'apps/web/src/app/panel/acil-yardim/[id]/page.tsx'),
      'utf8',
    );
    assert.match(acil, /function insuredPhoneLabel/);
    assert.match(acil, /resolveDigitalApprovalInsuredPhone/);
  });
});
