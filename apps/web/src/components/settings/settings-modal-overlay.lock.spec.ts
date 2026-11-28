/**
 * Ayarlar pop-up sol menünün üstünde; body portal.
 * Çalıştır: node --experimental-strip-types --test apps/web/src/components/settings/settings-modal-overlay.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

describe('ayarlar pop-up örtü LOCK', () => {
  it('SettingsModal body portal ve sol menü üstü z-index kullanır', () => {
    const src = readFileSync(join(here, 'SettingsModal.tsx'), 'utf8');
    assert.match(src, /createPortal/);
    assert.match(src, /document\.body/);
    assert.match(src, /z-\[400\]/);
    assert.match(src, /settings-modal-overlay/);
    assert.match(src, /settings-delete-overlay/);
    assert.doesNotMatch(src, /fixed inset-0 z-50/);
  });
});
