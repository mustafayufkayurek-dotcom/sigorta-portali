'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import axios from 'axios';
import { API, authHeader } from '@/utils/api';
import { getAccessToken } from '@/utils/auth-session';

type SetupPayload = {
  seyirAcik?: boolean;
  eksikler?: string[];
};

/**
 * Ana sayfa kurulum kartı — iş listesine gömülmez.
 * Ayrıntılı adımlar Finans Merkezi’ndedir; burada yalnız hatırlatma + yönlendirme.
 */
export function SystemSetupChecklistCard() {
  const [open, setOpen] = useState(false);
  const [eksikler, setEksikler] = useState<string[]>([]);

  useEffect(() => {
    if (!getAccessToken()) return;
    let cancelled = false;
    axios
      .get(`${API}/finance/party-accounts/setup`, { headers: authHeader() })
      .then((r) => {
        if (cancelled) return;
        const data = (r.data?.data ?? {}) as SetupPayload;
        const list = Array.isArray(data.eksikler) ? data.eksikler.map(String) : [];
        const seyirAcik = data.seyirAcik === true;
        setEksikler(list);
        setOpen(!seyirAcik);
      })
      .catch(() => {
        if (!cancelled) setOpen(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!open) return null;

  const labels = eksikler.length
    ? eksikler
    : ['Finans kurulum adımları'];

  return (
    <div
      className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-950 shadow-sm"
      data-testid="sistem-kurulum-kontrol-listesi"
    >
      <p className="font-semibold">Sistem Kurulum Kontrol Listesi</p>
      <p className="mt-1 text-amber-900">
        Kurulum bitince bu kart kaybolur. Adımları Finans Merkezi’nde tamamlayın.
      </p>
      <ul className="mt-3 space-y-2" data-testid="sistem-kurulum-adim-listesi">
        {labels.map((label) => (
          <li
            key={label}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-white/80 px-3 py-2"
          >
            <span className="min-w-0 flex-1 font-medium text-amber-950">{label}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3">
        <Link
          href="/panel/finans"
          className="inline-flex items-center rounded-md bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
          data-testid="sistem-kurulum-finans-git"
        >
          Finans Merkezi’ne Git
        </Link>
      </div>
    </div>
  );
}
