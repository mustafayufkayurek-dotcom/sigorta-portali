import { cn } from '@/lib/utils';

/** Ortak yükleme iskeleti — Hasar kart dili (rounded-xl / slate). */
export function PanelLoadingState({
  rows = 3,
  className,
  label = 'Yükleniyor…',
}: {
  rows?: number;
  className?: string;
  label?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-slate-100 bg-white p-4 shadow-sm space-y-3',
        className,
      )}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="h-4 w-40 animate-pulse rounded bg-slate-100" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-3 w-full animate-pulse rounded bg-slate-50" />
      ))}
    </div>
  );
}
