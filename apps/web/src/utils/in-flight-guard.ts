/**
 * Çift kayıt / çift tıklama koruması (Dalga 1 + v738).
 * React state güncellenmeden önceki ikinci submit’i keser.
 */

export const BAGLANTI_BEKLENIYOR_MESSAGE = 'Bağlantı bekleniyor';
export const BAGLANTI_TEKRAR_DENE_LABEL = 'Tekrar Dene';
export const BAGLANTI_ZAYIF_MESSAGE =
  'Bağlantı bekleniyor. İnternet zayıf veya sunucu geç yanıt veriyor. Lütfen bekleyin veya tekrar deneyin.';

export function createInFlightGuard() {
  let inFlight = false;
  return {
    /** true = işe başla; false = zaten devam eden işlem var */
    tryStart(): boolean {
      if (inFlight) return false;
      inFlight = true;
      return true;
    },
    end(): void {
      inFlight = false;
    },
    get active() {
      return inFlight;
    },
  };
}

/**
 * Aynı anda ikinci kez çalışmayı engeller.
 * `setBusy(true/false)` verilirse buton disabled / loading ile kilitlenir.
 */
export async function runBusyAction<T>(
  guard: ReturnType<typeof createInFlightGuard>,
  work: () => Promise<T>,
  setBusy?: (busy: boolean) => void,
): Promise<T | undefined> {
  if (!guard.tryStart()) return undefined;
  setBusy?.(true);
  try {
    return await work();
  } finally {
    guard.end();
    setBusy?.(false);
  }
}

export function isConnectionFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const rec = error as { code?: string; message?: string; name?: string };
  if (rec.code === 'ERR_NETWORK' || rec.code === 'ECONNABORTED' || rec.code === 'ETIMEDOUT') return true;
  if (rec.name === 'TypeError' && /failed to fetch|networkerror|load failed/i.test(String(rec.message ?? ''))) {
    return true;
  }
  const msg = typeof rec.message === 'string' ? rec.message : '';
  if (/network error|failed to fetch|load failed|net::err_/i.test(msg)) return true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return false;
}
