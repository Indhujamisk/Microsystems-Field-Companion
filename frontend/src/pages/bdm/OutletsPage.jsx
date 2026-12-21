import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  Map as MapIcon,
  Phone,
  PhoneCall,
  Play,
  Plus,
  Search,
  Store,
  X,
} from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { CALL_OUTCOMES, displayOutletName, sanitizeTelHref } from '../../lib/formatters';
import { CallOutcomeBadge, EmptyState, LoadingState, NoticeBanner, PriorityBadge, StatusBadge } from '../../components/ui/Badges';

const TYPE_COLOR = {
  'General Trade': 'bg-blue-50 text-blue-700 border-blue-200',
  'Premium Reseller': 'bg-violet-50 text-violet-700 border-violet-200',
  'Mobile Specialist': 'bg-teal-50 text-teal-700 border-teal-200',
  'Multi-Yard': 'bg-amber-50 text-amber-800 border-amber-200',
};

export default function OutletsPage() {
  const [searchParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [moreFilters, setMoreFilters] = useState(false);

  const [filters, setFilters] = useState({
    search: '',
    outlet_type: '',
    derived_status: searchParams.get('derived_status') || '',
    original_status: '',
    billing_activity: '',
    last_visit: '',
    call_availability: '',
    sort_by: 'priority',
  });

  const [plannedCodes, setPlannedCodes] = useState(new Set());
  const [toast, setToast] = useState('');
  const [callModalOutlet, setCallModalOutlet] = useState(null);
  const [callOutcome, setCallOutcome] = useState('available');
  const [callNotes, setCallNotes] = useState('');
  const [updatedPhone, setUpdatedPhone] = useState('');
  const [callBusy, setCallBusy] = useState(false);
  const [callError, setCallError] = useState('');

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  const fetchOutlets = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      const [outRes, planRes] = await Promise.all([api.get('/outlets', { params }), api.get('/plans/today')]);
      setItems(outRes.data.items);
      setTotal(outRes.data.total);
      setPlannedCodes(new Set((planRes.data.plan?.outlets || []).map((x) => x.outlet_code)));
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    const t = setTimeout(fetchOutlets, 180);
    return () => clearTimeout(t);
  }, [fetchOutlets]);

  const openCallModal = (outlet) => {
    setCallModalOutlet(outlet);
    setCallOutcome(outlet.latest_call_outcome || 'available');
    setCallNotes('');
    setUpdatedPhone('');
    setCallError('');
  };

  const submitCallOutcome = async (e) => {
    e.preventDefault();
    if (!callModalOutlet) return;
    setCallBusy(true);
    setCallError('');
    try {
      const payload = { outcome: callOutcome, notes: callNotes || null };
      if (updatedPhone.trim()) payload.updated_phone = updatedPhone.trim();
      const res = await api.post(`/outlets/${callModalOutlet.outlet_code}/call`, payload);
      setItems((prev) =>
        prev.map((o) =>
          o.outlet_code === callModalOutlet.outlet_code
            ? { ...o, latest_call_outcome: res.data.outcome, latest_call_date: res.data.call_date, phone: res.data.phone_current }
            : o
        )
      );
      setCallModalOutlet(null);
      showToast(`Call logged for ${callModalOutlet.outlet_code}.`);
    } catch (err) {
      setCallError(extractErrorMessage(err));
    } finally {
      setCallBusy(false);
    }
  };

  const toggleInPlan = async (outlet) => {
    try {
      const current = Array.from(plannedCodes);
      const exists = plannedCodes.has(outlet.outlet_code);
      const next = exists ? current.filter((c) => c !== outlet.outlet_code) : [...current, outlet.outlet_code];
      await api.post('/plans/save', { outlets: next.map((code, i) => ({ outlet_code: code, sequence_order: i + 1 })) });
      setPlannedCodes(new Set(next));
      showToast(exists ? `Removed ${outlet.outlet_code} from My Beat.` : `Added ${outlet.outlet_code} to My Beat.`);
    } catch (err) {
      showToast(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Image 4 inspired clean header with Map pill */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Outlets</h1>
          <p className="text-xs text-slate-500">{total} assigned outlets · ranked by rule-based priority</p>
        </div>
        <Link
          to="/bdm/plan"
          className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
        >
          <MapIcon className="h-3.5 w-3.5" />
          Map
        </Link>
      </div>

      {/* Horizontal clean filter pills (Image 4 style!) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { label: 'All', key: 'derived_status', val: '' },
          { label: 'Active', key: 'derived_status', val: 'ACTIVE' },
          { label: 'Dormant', key: 'derived_status', val: 'DORMANT' },
          { label: 'Inactive', key: 'derived_status', val: 'INACTIVE' },
          { label: 'Over 60d visit', key: 'last_visit', val: 'over_60d' },
        ].map((pill) => {
          const active =
            pill.label === 'All'
              ? !filters.derived_status && !filters.last_visit
              : filters[pill.key] === pill.val;
          return (
            <button
              key={pill.label}
              onClick={() =>
                pill.label === 'All'
                  ? setFilters((f) => ({ ...f, derived_status: '', last_visit: '' }))
                  : setFilters((f) => ({ ...f, [pill.key]: f[pill.key] === pill.val ? '' : pill.val }))
              }
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
        <button
          onClick={() => setMoreFilters((v) => !v)}
          className="shrink-0 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1.5 text-xs font-semibold text-brand-700"
        >
          {moreFilters ? 'Less filters' : 'More filters'}
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          value={filters.search}
          onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
          placeholder="Search outlet name, code, town, or owner..."
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm"
        />
      </div>

      {moreFilters && (
        <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-card sm:grid-cols-4">
          <select value={filters.outlet_type} onChange={(e) => setFilters((f) => ({ ...f, outlet_type: e.target.value }))} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
            <option value="">All types</option>
            <option value="General Trade">General Trade</option>
            <option value="Mobile Specialist">Mobile Specialist</option>
            <option value="Premium Reseller">Premium Reseller</option>
            <option value="Multi-Yard">Multi-Yard</option>
          </select>
          <select value={filters.original_status} onChange={(e) => setFilters((f) => ({ ...f, original_status: e.target.value }))} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
            <option value="">All original status</option>
            <option value="active">Active</option>
            <option value="dormant">Dormant</option>
            <option value="inactive">Inactive</option>
            <option value="hold">Hold</option>
            <option value="missing">Missing</option>
          </select>
          <select value={filters.billing_activity} onChange={(e) => setFilters((f) => ({ ...f, billing_activity: e.target.value }))} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
            <option value="">All billing activity</option>
            <option value="billed_latest">Billed latest month</option>
            <option value="no_billing_latest">No billing latest</option>
            <option value="never_billed">No billing records</option>
          </select>
          <select value={filters.call_availability} onChange={(e) => setFilters((f) => ({ ...f, call_availability: e.target.value }))} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
            <option value="">All call outcomes</option>
            <option value="uncalled">Not called</option>
            {CALL_OUTCOMES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
      )}

      {toast && (
        <div className="fixed left-1/2 top-16 z-40 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      {loading ? (
        <LoadingState label="Loading outlets..." />
      ) : items.length === 0 ? (
        <EmptyState icon={Search} title="No outlets found" description="Try adjusting search or filter pills." />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {items.map((o) => {
            const telHref = sanitizeTelHref(o.phone);
            const inPlan = plannedCodes.has(o.outlet_code);
            const typeCls = TYPE_COLOR[o.outlet_type] || 'bg-slate-100 text-slate-700 border-slate-200';
            return (
              <div key={o.outlet_code} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card space-y-3 hover:border-brand-200 transition">
                <div className="flex items-start gap-3">
                  {/* Minimal icon avatar (clean, zero fake store photos) */}
                  <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${typeCls}`}>
                    <Store className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 leading-snug">{displayOutletName(o.outlet_name)}</h3>
                      <PriorityBadge score={o.priority_score} />
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
                      {o.outlet_code} · {o.town}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                      <div>
                        <span className="text-slate-400 block text-[10px]">Last visited on</span>
                        <span className="font-medium text-slate-700">{o.last_visit_date || 'Never'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Type</span>
                        <span className="font-medium text-slate-700">{o.outlet_type}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={o.derived_status} size="xs" />
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-600">
                    Orig: {o.original_status || 'Missing'}
                  </span>
                  <CallOutcomeBadge outcome={o.latest_call_outcome} />
                </div>

                <p className="text-[11px] text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                  {o.priority_reason}
                </p>

                <div className="grid grid-cols-4 gap-1.5">
                  {telHref ? (
                    <a href={telHref} className="flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 py-2 text-xs font-semibold text-emerald-700">
                      <Phone className="h-3.5 w-3.5" /> Call
                    </a>
                  ) : (
                    <button disabled className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-100 py-2 text-xs text-slate-400">
                      <Phone className="h-3.5 w-3.5" /> No #
                    </button>
                  )}
                  <button onClick={() => openCallModal(o)} className="flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700">
                    <PhoneCall className="h-3.5 w-3.5" /> Log
                  </button>
                  <button
                    onClick={() => toggleInPlan(o)}
                    className={`flex items-center justify-center gap-1 rounded-lg border py-2 text-xs font-semibold ${
                      inPlan ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {inPlan ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                    {inPlan ? 'In Beat' : 'Beat'}
                  </button>
                  <Link to={`/bdm/visit/${o.outlet_code}`} className="flex items-center justify-center gap-1 rounded-lg bg-brand-700 py-2 text-xs font-semibold text-white">
                    <Play className="h-3.5 w-3.5" /> Visit
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {callModalOutlet && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center">
          <form onSubmit={submitCallOutcome} className="w-full max-w-md rounded-t-2xl bg-white p-5 sm:rounded-2xl shadow-xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Record Call Outcome</h2>
                <p className="text-xs text-slate-500">{displayOutletName(callModalOutlet.outlet_name)} ({callModalOutlet.outlet_code})</p>
              </div>
              <button type="button" onClick={() => setCallModalOutlet(null)} className="rounded p-1 text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            {callError && <NoticeBanner tone="rose">{callError}</NoticeBanner>}
            <div className="grid grid-cols-1 gap-1.5">
              {CALL_OUTCOMES.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setCallOutcome(opt.value)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
                    callOutcome === opt.value ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <span>{opt.label}</span>
                  {callOutcome === opt.value && <Check className="h-4 w-4 text-brand-700" />}
                </button>
              ))}
            </div>
            <input
              type="tel"
              value={updatedPhone}
              onChange={(e) => setUpdatedPhone(e.target.value)}
              placeholder="Update owner phone (optional, e.g. +91 98400 12345)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              rows={2}
              value={callNotes}
              onChange={(e) => setCallNotes(e.target.value)}
              placeholder="Optional call notes..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button type="submit" disabled={callBusy} className="w-full rounded-xl bg-brand-700 py-3 text-sm font-bold text-white">
              {callBusy ? 'Saving...' : 'Save Call Outcome'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
