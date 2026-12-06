/**
 * Dış kaynak araması anahtar yokken uydurma firma basmaz.
 * Çalıştır: node --experimental-strip-types --test apps/backend/src/modules/vendor-discovery/dis-kaynak-sahte-aday.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

describe('dış kaynak sahte aday LOCK', () => {
  it('anahtar yokken veya arama düşünce liste boştur', () => {
    const service = read('./vendor-discovery.service.ts');
    assert.match(service, /candidates = \[\]/);
    assert.doesNotMatch(service, /this\.buildMockResults\(/);
    assert.doesNotMatch(service, /MOCK_SUFFIXES/);
  });

  it('uydurma liste ekranda tedarikçi diye durmaz', () => {
    const panel = read('../../../../../apps/web/src/components/vendor-discovery/VendorDiscoveryPanel.tsx');
    assert.match(panel, /searchSource !== 'mock'/);
    assert.match(panel, /Alternatif tedarikçi şu anda önerilemiyor/);
  });
});
