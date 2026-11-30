/**
 * Sürüm etiketi + önbellek uyarısı — Lokal ≠ Canlı.
 * Çalıştır: node --experimental-strip-types --test apps/web/src/config/panel-release.lock.spec.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../../../..');

describe('Panel sürüm ve önbellek kilidi', () => {
  it('sol menü etiket + Yenile uyarısı + alım sürüm argümanı durur', () => {
    const info = readFileSync(join(here, 'panel-build-info.ts'), 'utf8');
    assert.match(info, /PANEL_APP_ENV/);
    assert.match(info, /NEXT_PUBLIC_APP_VERSION/);
    assert.match(info, /LOKAL|CANLI/);

    const footer = readFileSync(
      join(root, 'apps/web/src/components/panel/PanelSidebarGuideFooter.tsx'),
      'utf8',
    );
    assert.match(footer, /panel-surum-etiketi/);
    assert.match(footer, /PANEL_APP_ENV/);

    const guard = readFileSync(
      join(root, 'apps/web/src/components/panel/PanelReleaseGuard.tsx'),
      'utf8',
    );
    assert.match(guard, /app-release\.json/);
    assert.match(guard, /Yenile/);

    const layout = readFileSync(join(root, 'apps/web/src/app/panel/layout.tsx'), 'utf8');
    assert.match(layout, /PanelReleaseGuard/);

    const dockerfile = readFileSync(join(root, 'Dockerfile.web'), 'utf8');
    assert.match(dockerfile, /NEXT_PUBLIC_APP_VERSION/);
    assert.match(dockerfile, /app-release\.json/);

    const deploy = readFileSync(join(root, 'scripts/deploy-full-production.sh'), 'utf8');
    assert.match(deploy, /NEXT_PUBLIC_APP_VERSION=\$WEB_VERSION/);
    assert.match(deploy, /NEXT_PUBLIC_APP_ENV=CANLI/);
  });
});
