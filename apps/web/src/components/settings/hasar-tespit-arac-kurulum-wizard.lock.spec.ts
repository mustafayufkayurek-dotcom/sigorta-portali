/**
 * Hasar Tespit araç kurulumu — giriş uyarısı + sağ şerit; çıkış serbest; yalnız yönetici.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../../../../');

describe('Hasar Tespit araç kurulum wizard LOCK', () => {
  it('girişte uyarı; sağ şerit; çıkış kilitli değil; yalnız admin', () => {
    const wizard = readFileSync(join(here, 'HasarTespitAracKurulumWizard.tsx'), 'utf8');
    const layout = readFileSync(join(root, 'apps/web/src/app/panel/layout.tsx'), 'utf8');
    const tanimlar = readFileSync(join(root, 'apps/web/src/app/panel/ayarlar/tanimlar/page.tsx'), 'utf8');
    const aracPage = readFileSync(
      join(root, 'apps/web/src/app/panel/ayarlar/hasar-tespit-arac/page.tsx'),
      'utf8',
    );
    const shared = readFileSync(join(root, 'packages/shared/src/hasar-tespit-bedel.ts'), 'utf8');
    const ctrl = readFileSync(
      join(root, 'apps/backend/src/modules/hasar-tespit-bedel/hasar-tespit-bedel.controller.ts'),
      'utf8',
    );
    const finansUi = readFileSync(
      join(root, 'apps/web/src/components/finance/FinansPanelUI.tsx'),
      'utf8',
    );

    assert.match(wizard, /hasar-tespit-arac-kurulum-wizard/);
    assert.match(wizard, /Sayfaya Git/);
    assert.match(wizard, /hasar-tespit-arac-kurulum-cekmece/);
    assert.match(wizard, /RightPanelDockTab/);
    assert.match(wizard, /tone="amber"/);
    assert.match(wizard, /label="Kurulum"/);
    assert.match(wizard, /remindEnabled=\{false\}/);
    assert.doesNotMatch(wizard, /Kurulum \$\{stepNo\}/);
    assert.doesNotMatch(wizard, /Şimdilik Üste Çek/);
    assert.doesNotMatch(wizard, /paddingTop = '3\.5rem'/);
    assert.doesNotMatch(wizard, /border-b border-amber-300 bg-amber-50/);
    // Adımlar bitince şerit kalıcı kalkar; yeni eksikte API show ile yeniden açılır
    assert.match(wizard, /nextSteps\.length === 0/);
    assert.match(wizard, /mode: 'hidden'/);
    assert.match(wizard, /sessionStorage\.removeItem\(UI_KEY\)/);
    assert.match(wizard, /hasarTespitAracKurulumHref/);
    assert.match(wizard, /onBackdropClose/);
    assert.match(wizard, /getToken/);
    assert.doesNotMatch(wizard, /getAccessToken/);
    assert.match(wizard, /HASAR_TESPIT_ARAC_KAYDEDILDI|hasar-tespit-arac-kaydedildi/);
    assert.match(wizard, /forceModal/);
    assert.match(wizard, /data\.show|serverShow/);
    // Çıkış kilidi iptal — her girişte uyarı yeter
    assert.doesNotMatch(wizard, /forbidExit/);
    assert.doesNotMatch(wizard, /logoutOnly/);
    assert.doesNotMatch(wizard, /beforeunload/);
    assert.doesNotMatch(wizard, /Kurulum işlemlerini tamamlayın/);
    assert.doesNotMatch(wizard, /yazılımdan çıkılamaz/);
    assert.match(wizard, /Çıkış kilitli değildir|çıkış serbest/);
    assert.match(layout, /HasarTespitAracKurulumWizard/);
    assert.match(layout, /=== 'admin'/);
    assert.doesNotMatch(tanimlar, /tanimlar-arac-kurulum-checklist/);
    assert.match(aracPage, /arac-kurulum-sorumlular/);
    assert.match(aracPage, /id="arac-kurulum-kira"/);
    assert.match(aracPage, /id="arac-kurulum-cikis"/);
    assert.match(aracPage, /hasar-tespit-arac-kaydedildi/);
    assert.match(shared, /HASAR_TESPIT_ARAC_KURULUM_HREF/);
    assert.match(shared, /canConfigureHasarTespitArac/);
    assert.match(ctrl, /arac-kurulum/);
    assert.match(finansUi, /onBackdropClose/);
  });
});
