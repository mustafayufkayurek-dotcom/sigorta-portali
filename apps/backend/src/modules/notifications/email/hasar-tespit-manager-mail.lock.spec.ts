/**
 * Hasar Tespit yönetici maili onarım satış/maliyet şablonuna düşmez.
 * Başlık: Rapor İncelemenizi Bekliyor · satırlar: Dosya No + Müşteri Bilgileri.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

describe('Hasar Tespit yönetici mail LOCK', () => {
  it('tespitte inceleme başlığı ve yalnız dosya + müşteri satırları', () => {
    const src = readFileSync(join(here, 'claim-event-email.service.ts'), 'utf8');
    const start = src.indexOf('async onManagerApprovalRequested');
    const end = src.indexOf('async onRepairCompleted');
    assert.ok(start > 0 && end > start);
    const body = src.slice(start, end);
    assert.match(body, /Rapor İncelemenizi Bekliyor/);
    assert.match(body, /Müşteri Bilgileri/);
    assert.match(body, /inspection \?/);
    assert.match(body, /customerName/);
    const inspectionArm = body.match(
      /rows:\s*inspection\s*\?\s*\[([\s\S]*?)\]\s*:\s*\[/,
    )?.[1] ?? '';
    assert.match(inspectionArm, /Dosya No/);
    assert.match(inspectionArm, /Müşteri Bilgileri/);
    assert.doesNotMatch(inspectionArm, /Satış/);
    assert.doesNotMatch(inspectionArm, /Maliyet/);
    assert.doesNotMatch(inspectionArm, /Kâr/);
    assert.doesNotMatch(inspectionArm, /İş kalemleri/);
    assert.doesNotMatch(inspectionArm, /Rapor No/);
  });

  it('onaya gönderimde inspection bayrağı ve müşteri adı gider', () => {
    const svc = readFileSync(
      join(here, '../../repair-reports/repair-reports.service.ts'),
      'utf8',
    );
    assert.match(svc, /inspection:\s*inspectionReport/);
    assert.match(svc, /customerName:\s*managerCustomerName/);
    assert.match(svc, /isInspectionServiceKind\(report\.claimFile\?\.serviceKind\)/);
    assert.match(svc, /Rapor İncelemenizi Bekliyor/);
  });
});
