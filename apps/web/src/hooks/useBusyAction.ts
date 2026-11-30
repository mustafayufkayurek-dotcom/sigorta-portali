'use client';

import { useCallback, useRef, useState } from 'react';
import { createInFlightGuard, runBusyAction } from '@/utils/in-flight-guard';

/** Kritik tuşlarda çift tıklama ve mükerrer kayıt kilidi. */
export function useBusyAction() {
  const guardRef = useRef(createInFlightGuard());
  const [busy, setBusy] = useState(false);

  const run = useCallback(async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
    return runBusyAction(guardRef.current, work, setBusy);
  }, []);

  return { busy, run, guard: guardRef.current };
}
