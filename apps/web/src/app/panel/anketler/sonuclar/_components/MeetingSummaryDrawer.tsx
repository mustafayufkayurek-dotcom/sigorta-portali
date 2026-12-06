'use client';

import { SlidePanel } from '@/components/SlidePanel';
import type { KpiCardModel, ManagerSummaryColumn } from '../_lib/survey-results-types';

export function MeetingSummaryDrawer({
  open,
  onClose,
  kpis,
  managerSummary,
}: {
  open: boolean;
  onClose: () => void;
  kpis: KpiCardModel[];
  managerSummary: ManagerSummaryColumn[];
}) {
  return (
    <SlidePanel
      open={open}
      onClose={onClose}
      title="Yönetim Özeti"
      subtitle="Toplantı sunumu · kompakt görünüm"
      width={640}
      scrollContent
    >
      <div className="space-y-4 text-sm">
        <section>
          <h3 className="mb-2 text-xs font-semibold text-slate-500">KPI</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {kpis.map((k) => (
              <div key={k.id} className="rounded-lg border border-slate-100 px-2.5 py-2">
                <p className="text-[11px] text-slate-500">{k.title}</p>
                <p className="mt-0.5 text-base font-semibold text-slate-900">{k.value}</p>
                {k.subtitle ? (
                  <p className="mt-0.5 line-clamp-2 text-[10px] text-slate-400">{k.subtitle}</p>
                ) : null}
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold text-slate-500">Yönetici Özeti</h3>
          <ul className="space-y-2">
            {managerSummary.map((col) => (
              <li key={col.id} className="rounded-lg border border-slate-100 px-3 py-2">
                <p className="text-xs font-semibold text-slate-800">{col.title}</p>
                <p className="mt-0.5 text-xs text-slate-600">{col.body}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </SlidePanel>
  );
}
