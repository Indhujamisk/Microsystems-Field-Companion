import { useEffect, useState } from 'react';
import { Filter, X } from 'lucide-react';
import api from '../../lib/api';

export default function FilterBar({ filters, onChange, showBillingMonth = false, showCallOutcome = false }) {
  const [opts, setOpts] = useState(null);

  useEffect(() => {
    api
      .get('/management/filters')
      .then((res) => setOpts(res.data))
      .catch(() => {});
  }, []);

  if (!opts) return null;

  const update = (key, val) => onChange({ ...filters, [key]: val });
  const hasAny = Object.values(filters).some((v) => v);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card">
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <Filter className="h-3.5 w-3.5 text-slate-400" />
          Interactive Filters
        </span>
        {hasAny && (
          <button
            onClick={() => onChange({})}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-700 hover:underline"
          >
            <X className="h-3 w-3" /> Reset filters
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <select
          value={filters.territory || ''}
          onChange={(e) => update('territory', e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All Territories</option>
          {opts.territories.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>

        <select
          value={filters.bdm_code || ''}
          onChange={(e) => update('bdm_code', e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All BDMs</option>
          {opts.bdms.map((b) => <option key={b.bdm_code} value={b.bdm_code}>{b.name} ({b.territory})</option>)}
        </select>

        <select
          value={filters.outlet_type || ''}
          onChange={(e) => update('outlet_type', e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All Outlet Types</option>
          {opts.outlet_types.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>

        <select
          value={filters.derived_status || ''}
          onChange={(e) => update('derived_status', e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All Derived Status</option>
          {opts.derived_statuses.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>

        <select
          value={filters.original_status || ''}
          onChange={(e) => update('original_status', e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All Original Status</option>
          {opts.original_statuses.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>

        {showBillingMonth && (
          <select
            value={filters.billing_month || ''}
            onChange={(e) => update('billing_month', e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">Latest Billing Month</option>
            {opts.billing_months.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        )}

        {showCallOutcome && (
          <select
            value={filters.call_availability || ''}
            onChange={(e) => update('call_availability', e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">All Call Outcomes</option>
            <option value="uncalled">Not called</option>
            {opts.call_outcomes.map((c) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}
