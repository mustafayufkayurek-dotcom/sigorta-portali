/**
 * Yeni tedarikçi seçim listesinden düşmesin.
 * Çalıştır: node --experimental-strip-types --test apps/web/src/components/hasar-operasyon-planlayicisi/hasar-tedarikci-liste.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../../../../');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

describe('hasar tedarikçi seçim listesi LOCK', () => {
  it('planlayıcı adayları ilk 12 isimde kesmez; arama durur', () => {
    const panel = read(
      'apps/web/src/components/hasar-operasyon-planlayicisi/OperasyonPlanlayiciPanel.tsx',
    );
    const steps = read('apps/web/src/components/hasar-operasyon-planlayicisi/steps.tsx');
    assert.doesNotMatch(panel, /vendorRaw\.slice\(\s*0\s*,\s*12\s*\)/);
    assert.match(panel, /createdAt/);
    assert.match(steps, /Tedarikçi Ara/);
    assert.match(steps, /visibleSuppliers/);
    assert.match(steps, /removeAssignedSupplier\(vendorId\)/);
    assert.doesNotMatch(steps, /setAssigned\(\(a\) => a\.filter/);
    const planner = read(
      'apps/web/src/components/hasar-operasyon-planlayicisi/planner-context.tsx',
    );
    assert.match(planner, /\/suppliers\/\$\{vendorId\}/);
    assert.match(planner, /preAssignedSupplierIds\.filter/);
  });

  it('yakın tedarikçi sorgusu ada göre ilk 100’de kesilmez; yeni kayıt pencerededir', () => {
    const src = read('apps/backend/src/modules/claim-files/claim-files.service.ts');
    const fn = src.slice(src.indexOf('async getNearbyVendors'), src.indexOf('private async loadApproval72hReminderClaim'));
    assert.match(fn, /take:\s*500/);
    assert.match(fn, /orderBy:\s*\{\s*createdAt:\s*'desc'\s*\}/);
    const filePage = read('apps/web/src/app/panel/hasar-dosyalari/[id]/page.tsx');
    assert.match(filePage, /hasar-dosya-tedarikci-ara/);
    assert.match(filePage, /search: q/);
    assert.doesNotMatch(fn, /take:\s*100/);
    assert.doesNotMatch(fn, /orderBy:\s*\{\s*name:\s*'asc'\s*\}/);
  });
});
