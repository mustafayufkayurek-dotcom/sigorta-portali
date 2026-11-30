'use client';

import { useEffect, useState } from 'react';
import { PANEL_WEB_VERSION } from '@/config/panel-build-info';

type ReleaseInfo = {
  version?: string;
  backend?: string;
  env?: string;
};

/**
 * Yeni canlı sürüm gelince eski tarayıcı önbelleğinde kalan paneli uyarır.
 * Mevcut menü / iş ekranına dokunmaz.
 */
export function PanelReleaseGuard() {
  const [remoteVersion, setRemoteVersion] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      try {
        const res = await fetch(`/app-release.json?_=${Date.now()}`, {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!res.ok) return;
        const data = (await res.json()) as ReleaseInfo;
        const next = String(data.version ?? '').trim();
        if (!cancelled && next && next !== PANEL_WEB_VERSION) {
          setRemoteVersion(next);
        }
      } catch {
        /* ağ yoksa sessiz */
      }
    };

    void check();
    const timer = window.setInterval(() => void check(), 60_000);
    const onFocus = () => void check();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  if (!remoteVersion) return null;

  const hardReload = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('_surum', remoteVersion);
    window.location.replace(url.toString());
  };

  return (
    <div
      role="status"
      className="fixed bottom-3 left-3 right-3 z-[240] mx-auto flex max-w-lg items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-lg sm:left-auto sm:right-4"
    >
      <p className="min-w-0 leading-snug">
        Yeni sürüm hazır ({remoteVersion}). Eski ekranda kalmamak için sayfayı yenileyin.
      </p>
      <button
        type="button"
        onClick={hardReload}
        className="shrink-0 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
      >
        Yenile
      </button>
    </div>
  );
}
