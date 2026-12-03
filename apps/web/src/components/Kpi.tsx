import type { LucideIcon } from 'lucide-react';
import { cx } from './ui.tsx';

/** A headline figure with an icon, as on the Forecast and Financials pages. */
export function Kpi({ label, value, hint, icon: IconCmp, tone }: { label: string; value: string; hint?: string; icon: LucideIcon; tone: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
        <span className={cx('grid size-6 place-items-center rounded-md', tone)}>
          <IconCmp className="size-3.5" aria-hidden />
        </span>
        {label}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}
