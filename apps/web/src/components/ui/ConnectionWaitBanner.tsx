'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BAGLANTI_BEKLENIYOR_MESSAGE,
  BAGLANTI_TEKRAR_DENE_LABEL,
  BAGLANTI_ZAYIF_MESSAGE,
} from '@/utils/in-flight-guard';

/**
 * Zayıf internet / çevrimdışı: beyaz ekran yerine Türkçe uyarı.
 * Panel kabuğunda durur; mevcut ekranı sökmez.
 */
export function ConnectionWaitBanner() {
  const [offline, setOffline] = useState(false);
  const [slowHint, setSlowHint] = useState(false);

  const syncOnline = useCallback(() => {
    setOffline(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  }, []);

  useEffect(() => {
    syncOnline();
    const onOffline = () => {
      setOffline(true);
      setSlowHint(false);
    };
    const onOnline = () => {
      setOffline(false);
      setSlowHint(false);
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [syncOnline]);

  useEffect(() => {
    if (offline) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setOffline(true);
        return;
      }
      // Uzun süre arka planda kalan sekme dönüşünde kısa «bekleniyor» ipucu
      setSlowHint(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setSlowHint(false), 4_000);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer) clearTimeout(timer);
    };
  }, [offline]);

  if (!offline && !slowHint) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="baglanti-bekleniyor-seridi"
      className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{BAGLANTI_BEKLENIYOR_MESSAGE}</p>
          <p className="mt-0.5 text-xs text-amber-900/80">{BAGLANTI_ZAYIF_MESSAGE}</p>
        </div>
        <button
          type="button"
          data-testid="baglanti-tekrar-dene"
          onClick={() => {
            syncOnline();
            if (typeof navigator !== 'undefined' && navigator.onLine) {
              setOffline(false);
              setSlowHint(false);
              window.location.reload();
            }
          }}
          className="shrink-0 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
        >
          {BAGLANTI_TEKRAR_DENE_LABEL}
        </button>
      </div>
    </div>
  );
}
