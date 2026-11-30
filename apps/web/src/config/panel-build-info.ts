/**
 * Panel sürüm / ortam — derleme anında NEXT_PUBLIC_* ile dolar.
 * Canlı alımda Dockerfile + deploy-full-production.sh sürümü yazar.
 * Lokal ≠ canlı karışmasın diye etiket ve /app-release.json birlikte gider.
 */

const envVersion = String(process.env.NEXT_PUBLIC_APP_VERSION ?? '').trim();
const envBackend = String(process.env.NEXT_PUBLIC_BACKEND_VERSION ?? '').trim();
const envApp = String(process.env.NEXT_PUBLIC_APP_ENV ?? '').trim().toUpperCase();

/** Bilinen son canlı (alım kaydı güncellenince burası da güncellenir) */
const FALLBACK_VERSION = 'v737';

export const PANEL_WEB_VERSION = envVersion || FALLBACK_VERSION;
export const PANEL_BACKEND_VERSION = envBackend || PANEL_WEB_VERSION;

export type PanelAppEnv = 'LOKAL' | 'CANLI';

export const PANEL_APP_ENV: PanelAppEnv =
  envApp === 'CANLI'
    ? 'CANLI'
    : envApp === 'LOKAL'
      ? 'LOKAL'
      : process.env.NODE_ENV === 'production'
        ? 'CANLI'
        : 'LOKAL';

export function panelVersionLabel(collapsed = false): string {
  if (collapsed) return `${PANEL_WEB_VERSION}`;
  return `${PANEL_APP_ENV} · ${PANEL_WEB_VERSION}`;
}
