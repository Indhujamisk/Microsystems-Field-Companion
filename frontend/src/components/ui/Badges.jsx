import { Loader2 } from 'lucide-react';
import { CALL_OUTCOMES, STATUS_STYLES } from '../../lib/formatters';

export function StatusBadge({ status, size = 'sm' }) {
  const key = (status || 'UNCLASSIFIED').toUpperCase();
  const st = STATUS_STYLES[key] || STATUS_STYLES.UNCLASSIFIED;
  const pad = size === 'xs' ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-medium ${pad} ${st.bg} ${st.text} ${st.border}`}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: st.dot }} />
      {key}
    </span>
  );
}

export function CallOutcomeBadge({ outcome }) {
  if (!outcome) {
    return (
      <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500">
        Not called
      </span>
    );
  }
  const found = CALL_OUTCOMES.find((c) => c.value === outcome);
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${found?.color || 'bg-slate-100 text-slate-700 border-slate-200'}`}>
      {found?.label || outcome}
    </span>
  );
}

export function PriorityBadge({ score }) {
  const val = Number(score ?? 0);
  let cls = 'bg-slate-100 text-slate-700 border-slate-200';
  if (val >= 70) cls = 'bg-rose-50 text-rose-700 border-rose-200';
  else if (val >= 50) cls = 'bg-amber-50 text-amber-800 border-amber-200';
  else if (val >= 30) cls = 'bg-blue-50 text-blue-700 border-blue-200';
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold tabular-nums ${cls}`}>
      {val.toFixed(1)}
    </span>
  );
}

export function LoadingState({ label = 'Loading data...' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      {Icon && (
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          <Icon className="h-5 w-5" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      {description && <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function NoticeBanner({ tone = 'amber', children }) {
  const styles = {
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    blue: 'border-blue-200 bg-blue-50 text-blue-900',
    rose: 'border-rose-200 bg-rose-50 text-rose-900',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    slate: 'border-slate-200 bg-slate-100 text-slate-700',
  };
  return <div className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${styles[tone]}`}>{children}</div>;
}
