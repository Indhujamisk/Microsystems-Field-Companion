import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Search, X } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { LoadingState, NoticeBanner } from '../../components/ui/Badges';

const CATEGORY_LABELS = {
  missing_owner_phone: 'Missing Owner Phone',
  missing_outlet_coordinates: 'Missing Coordinates',
  historical_onboarding_conflict: 'Onboarding-Purpose Conflict',
  missing_historical_duration: 'Missing Historical Duration',
  missing_visit_purpose: 'Missing Visit Purpose',
  missing_visit_action: 'Missing Visit Action/Remarks',
  missing_required_evidence: 'Missing Required Evidence',
  incomplete_new_visit: 'Incomplete New Visit',
  status_billing_inconsistency: 'Status/Billing Inconsistency',
};

export default function DataQualityPage() {
  const [data, setData] = useState(null);
  const [category, setCategory] = useState('');
  const [reviewStatus, setReviewStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [bdms, setBdms] = useState([]);
  const [form, setForm] = useState({ review_status: 'reviewed', assigned_bdm_code: '', review_note: '', resolution: '' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        ...(category ? { category } : {}),
        ...(reviewStatus ? { review_status: reviewStatus } : {}),
        ...(search.trim() ? { search: search.trim() } : {}),
        limit: 100,
      };
      const [dqRes, filtRes] = await Promise.all([
        api.get('/management/data-quality', { params }),
        api.get('/management/filters'),
      ]);
      setData(dqRes.data);
      setBdms(filtRes.data.bdms || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [category, reviewStatus, search]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const openReview = (flag) => {
    setSelected(flag);
    setForm({
      review_status: flag.review_status === 'open' ? 'reviewed' : flag.review_status,
      assigned_bdm_code: flag.assigned_bdm_code || '',
      review_note: flag.review_note || '',
      resolution: flag.resolution || '',
    });
  };

  const submitReview = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      await api.patch(`/management/data-quality/${selected.id}/review`, form);
      setSelected(null);
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const rescan = async () => {
    setLoading(true);
    try {
      await api.post('/management/data-quality/scan');
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Data Quality Review</h1>
          <p className="text-xs text-slate-500">Flags source inconsistencies for human review — source records are NEVER overwritten automatically.</p>
        </div>
        <button
          onClick={rescan}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Rescan Records
        </button>
      </div>

      {/* Category summary chips */}
      {data?.summary && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {Object.entries(data.summary.by_category).map(([cat, cnt]) => (
            <button
              key={cat}
              onClick={() => setCategory(category === cat ? '' : cat)}
              className={`rounded-xl border p-3 text-left transition ${
                category === cat ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="text-lg font-bold tabular-nums text-slate-900">{cnt}</div>
              <div className="text-[11px] font-medium text-slate-600">{CATEGORY_LABELS[cat] || cat}</div>
            </button>
          ))}
        </div>
      )}

      {/* Highlighted Meenakshi Traders Case */}
      {data?.highlighted_case?.length > 0 && (
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <AlertTriangle className="h-4 w-4" />
            Demonstration Case: Meenakshi Traders (Source Inconsistency Preserved)
          </div>
          <p className="text-xs text-amber-800">
            Actual source records show an onboarding-purpose conflict on <strong>OA0812 (Meenakshi Traders - Branch)</strong>. No resolution is invented; managers can review and assign it directly.
          </p>
          <div className="space-y-1.5">
            {data.highlighted_case.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs">
                <div>
                  <span className="font-mono font-semibold text-slate-900">{f.flag_code}</span>: {f.description}
                </div>
                <button
                  onClick={() => openReview(f)}
                  className="shrink-0 rounded-lg bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
                >
                  Review ({f.review_status})
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Review Status Filters */}
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search flag code, outlet, visit ID..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs"
          />
        </div>
        <select
          value={reviewStatus}
          onChange={(e) => setReviewStatus(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="">All review statuses</option>
          <option value="open">Open</option>
          <option value="assigned">Assigned</option>
          <option value="reviewed">Reviewed</option>
          <option value="resolved">Resolved</option>
        </select>
      </div>

      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      {loading ? (
        <LoadingState label="Loading data quality queue..." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Flag</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-2 py-2.5">Severity</th>
                <th className="px-3 py-2.5">Description</th>
                <th className="px-2 py-2.5">Status</th>
                <th className="px-2 py-2.5">Assigned</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.items.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-mono text-[11px] font-semibold text-slate-900">{f.flag_code}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{CATEGORY_LABELS[f.category] || f.category}</td>
                  <td className="px-2 py-2.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        f.severity === 'high'
                          ? 'bg-rose-50 text-rose-700'
                          : f.severity === 'medium'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {f.severity}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 max-w-md text-slate-700">{f.description}</td>
                  <td className="px-2 py-2.5 uppercase font-semibold text-[10px]">{f.review_status}</td>
                  <td className="px-2 py-2.5 font-mono text-[11px]">{f.assigned_bdm_code || '—'}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      onClick={() => openReview(f)}
                      className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100"
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Review Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={submitReview} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-mono">{selected.flag_code}</h2>
                <p className="text-xs text-slate-500">{CATEGORY_LABELS[selected.category] || selected.category}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
              {selected.description}
            </div>
            {selected.source_snapshot && (
              <pre className="max-h-32 overflow-auto rounded-lg bg-slate-900 p-2.5 text-[10px] text-slate-100">
                {JSON.stringify(selected.source_snapshot, null, 2)}
              </pre>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs font-medium text-slate-700">Review Status</label>
                <select
                  value={form.review_status}
                  onChange={(e) => setForm({ ...form, review_status: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="open">Open</option>
                  <option value="assigned">Assigned to BDM</option>
                  <option value="reviewed">Reviewed</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Assign BDM</label>
                <select
                  value={form.assigned_bdm_code}
                  onChange={(e) => setForm({ ...form, assigned_bdm_code: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="">Unassigned</option>
                  {bdms.map((b) => <option key={b.bdm_code} value={b.bdm_code}>{b.name} ({b.territory})</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Review Note</label>
              <textarea
                rows={2}
                value={form.review_note}
                onChange={(e) => setForm({ ...form, review_note: e.target.value })}
                placeholder="Document findings without modifying source data..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-700">Resolution (if verified)</label>
              <textarea
                rows={2}
                value={form.resolution}
                onChange={(e) => setForm({ ...form, resolution: e.target.value })}
                placeholder="Leave blank if still awaiting field verification."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setSelected(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="rounded-lg bg-brand-700 px-4 py-2 text-xs font-semibold text-white">
                {saving ? 'Saving...' : 'Save Review'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
