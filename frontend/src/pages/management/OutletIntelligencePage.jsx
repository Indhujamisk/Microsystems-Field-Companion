import { useCallback, useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { displayOutletName, formatINR } from '../../lib/formatters';
import { CallOutcomeBadge, LoadingState, NoticeBanner, PriorityBadge, StatusBadge } from '../../components/ui/Badges';
import FilterBar from '../../components/management/FilterBar';

export default function OutletIntelligencePage() {
  const [filters, setFilters] = useState({});
  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedBriefing, setSelectedBriefing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
        ...(search.trim() ? { search: search.trim() } : {}),
        limit: 200,
      };
      const res = await api.get('/outlets', { params });
      setItems(res.data.items);
      setTotal(res.data.total);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters, search]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const openDetail = async (code) => {
    try {
      const res = await api.get(`/outlets/${code}/briefing`);
      setSelectedBriefing(res.data);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Outlet Intelligence</h1>
          <p className="text-xs text-slate-500">Showing {items.length} of {total} outlets · original and derived statuses side by side.</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code, name, town, owner..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      <FilterBar filters={filters} onChange={setFilters} showCallOutcome />

      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      {loading ? (
        <LoadingState label="Loading outlet intelligence..." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">Territory / BDM</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5">Derived</th>
                <th className="px-3 py-2.5">Original</th>
                <th className="px-3 py-2.5 text-right">Priority</th>
                <th className="px-3 py-2.5 text-right">6M Billing</th>
                <th className="px-3 py-2.5">Last Visit</th>
                <th className="px-3 py-2.5">Call Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((o) => (
                <tr
                  key={o.outlet_code}
                  onClick={() => openDetail(o.outlet_code)}
                  className="cursor-pointer hover:bg-brand-50/40"
                >
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">{displayOutletName(o.outlet_name)}</div>
                    <div className="font-mono text-[10px] text-slate-400">{o.outlet_code} · {o.town}</div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">
                    <div>{o.territory}</div>
                    <div className="text-[10px] text-slate-400">{o.assigned_bdm_name}</div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">{o.outlet_type}</td>
                  <td className="px-3 py-2.5"><StatusBadge status={o.derived_status} size="xs" /></td>
                  <td className="px-3 py-2.5 text-slate-600">{o.original_status || <span className="italic text-rose-500">Missing</span>}</td>
                  <td className="px-3 py-2.5 text-right"><PriorityBadge score={o.priority_score} /></td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{o.billing_months_count > 0 ? formatINR(o.total_billing_value) : <span className="text-slate-400">No record</span>}</td>
                  <td className="px-3 py-2.5 text-slate-600">{o.last_visit_date || 'Never'}</td>
                  <td className="px-3 py-2.5"><CallOutcomeBadge outcome={o.latest_call_outcome} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Outlet Briefing Modal */}
      {selectedBriefing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {displayOutletName(selectedBriefing.groups.identity.outlet_name)}
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedBriefing.groups.identity.outlet_code} · {selectedBriefing.groups.identity.town} · {selectedBriefing.groups.identity.outlet_type}
                </p>
              </div>
              <button onClick={() => setSelectedBriefing(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <StatusBadge status={selectedBriefing.groups.status.derived_status} />
              <span className="rounded-full border border-slate-200 px-2 py-0.5">Original: <strong>{selectedBriefing.groups.status.original_status || 'Missing'}</strong></span>
              <span className="text-slate-500">Calc date: {selectedBriefing.groups.status.status_calculation_date}</span>
            </div>
            <p className="text-xs text-slate-700 bg-slate-50 rounded-lg p-2.5">{selectedBriefing.groups.status.derived_status_reason}</p>
            <div>
              <h3 className="text-xs font-bold uppercase text-slate-500 mb-1.5">Six-Month Billing History</h3>
              <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-3 py-1.5 text-left">Month</th>
                    <th className="px-3 py-1.5 text-right">Value</th>
                    <th className="px-3 py-1.5 text-right">Units</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedBriefing.groups.billing_six_months.map((b) => (
                    <tr key={b.month}>
                      <td className="px-3 py-1.5 font-mono">{b.month}</td>
                      <td className="px-3 py-1.5 text-right">{b.has_record ? formatINR(b.value) : <span className="italic text-slate-400">No record</span>}</td>
                      <td className="px-3 py-1.5 text-right">{b.has_record ? b.units : <span className="italic text-slate-400">Missing</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <h3 className="text-xs font-bold uppercase text-slate-500 mb-1.5">Recent Historical Visits</h3>
              <div className="space-y-1.5">
                {selectedBriefing.groups.historical_remarks.map((hv) => (
                  <div key={hv.visit_id} className="rounded-lg border border-slate-200 p-2 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span>{hv.purpose || 'Purpose missing'}</span>
                      <span className="font-mono text-slate-400">{hv.visit_id} · {hv.visit_date}</span>
                    </div>
                    <div className="text-slate-600">Remarks: {hv.remarks || 'None'} · Duration: {hv.duration_mins != null ? `${hv.duration_mins} mins` : 'Unavailable'}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
