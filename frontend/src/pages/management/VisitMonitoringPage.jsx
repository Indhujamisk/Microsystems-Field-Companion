import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { displayOutletName, formatDateTime } from '../../lib/formatters';
import { LoadingState, NoticeBanner } from '../../components/ui/Badges';

export default function VisitMonitoringPage() {
  const navigate = useNavigate();
  const [source, setSource] = useState('all'); // all | app | historical
  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/management/visits', {
        params: { source, ...(search.trim() ? { search: search.trim() } : {}), limit: 150 },
      });
      setItems(res.data.items);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [source, search]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Visit Monitoring</h1>
          <p className="text-xs text-slate-500">New application visits and preserved historical logs (click an app visit for full checklist &amp; photo evidence).</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs">
            {[
              { id: 'all', label: 'All' },
              { id: 'app', label: 'App Visits' },
              { id: 'historical', label: 'Historical' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSource(tab.id)}
                className={`rounded-md px-3 py-1 font-medium ${
                  source === tab.id ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search visit / outlet / BDM..."
              className="rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs w-52"
            />
          </div>
        </div>
      </div>

      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      {loading ? (
        <LoadingState label="Loading visit records..." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Visit ID</th>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">BDM</th>
                <th className="px-2 py-2.5">Date</th>
                <th className="px-2 py-2.5">Purpose</th>
                <th className="px-2 py-2.5">Check-in</th>
                <th className="px-2 py-2.5">Check-out</th>
                <th className="px-2 py-2.5">Duration</th>
                <th className="px-2 py-2.5">GPS Acc.</th>
                <th className="px-2 py-2.5">Verification</th>
                <th className="px-2 py-2.5">Checklist</th>
                <th className="px-2 py-2.5">Evidence</th>
                <th className="px-2 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((v, i) => (
                <tr
                  key={`${v.source}-${v.visit_code}-${i}`}
                  onClick={() => v.source === 'app' && v.id && navigate(`/management/visits/${v.id}`)}
                  className={v.source === 'app' ? 'cursor-pointer hover:bg-brand-50/40' : 'hover:bg-slate-50 text-slate-600'}
                >
                  <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                    {v.visit_code}
                    {v.source === 'historical' && (
                      <span className="ml-1 rounded bg-slate-100 px-1 py-0.5 text-[9px] font-sans text-slate-500">HIST</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900">{displayOutletName(v.outlet_name)}</div>
                    <div className="font-mono text-[10px] text-slate-400">{v.outlet_code}</div>
                  </td>
                  <td className="px-3 py-2">{v.bdm_name}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{v.visit_date}</td>
                  <td className="px-2 py-2">{v.purpose}</td>
                  <td className="px-2 py-2 whitespace-nowrap text-[11px]">
                    {v.source === 'app' ? formatDateTime(v.check_in) : v.check_in}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap text-[11px]">
                    {v.source === 'app' && v.check_out ? formatDateTime(v.check_out) : v.check_out || '—'}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap font-medium">
                    {v.duration_display === 'Unavailable' ? (
                      <span className="text-amber-700">Unavailable</span>
                    ) : (
                      v.duration_display
                    )}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    {v.gps_accuracy_m != null ? `±${v.gps_accuracy_m}m` : '—'}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap text-[11px]">{v.verification_status}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{v.checklist_completion}</td>
                  <td className="px-2 py-2 whitespace-nowrap text-[11px]">{v.evidence_status}</td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        v.submission_status === 'submitted'
                          ? 'bg-emerald-50 text-emerald-700'
                          : v.submission_status === 'draft'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {v.submission_status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
