import { useEffect, useState } from 'react';
import api, { extractErrorMessage } from '../../lib/api';
import { LoadingState, NoticeBanner } from '../../components/ui/Badges';

export default function BdmPerformancePage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/management/bdm-performance')
      .then((res) => setData(res.data))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState label="Loading BDM metrics..." />;
  if (error) return <NoticeBanner tone="rose">{error}</NoticeBanner>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">BDM Performance</h1>
        <p className="text-xs text-slate-500">Operational execution quality across all 12 Tamil Nadu territories — no simplistic visit-count ranking.</p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-3 py-2.5">BDM / Territory</th>
              <th className="px-2 py-2.5 text-right">Assigned</th>
              <th className="px-2 py-2.5 text-right">Rec.</th>
              <th className="px-2 py-2.5 text-right">Called</th>
              <th className="px-2 py-2.5 text-right">Confirmed</th>
              <th className="px-2 py-2.5 text-right">Planned</th>
              <th className="px-2 py-2.5 text-right">Started</th>
              <th className="px-2 py-2.5 text-right">Submitted</th>
              <th className="px-2 py-2.5 text-right">Checklists</th>
              <th className="px-2 py-2.5 text-right">Evidence</th>
              <th className="px-2 py-2.5 text-right">Avg New Dur.</th>
              <th className="px-2 py-2.5 text-right">FU Open/Done</th>
              <th className="px-3 py-2.5 text-right">Hist. Dur. (Missing)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data?.items.map((b) => (
              <tr key={b.bdm_code} className="hover:bg-slate-50">
                <td className="px-3 py-2.5">
                  <div className="font-semibold text-slate-900">{b.name}</div>
                  <div className="text-[10px] text-slate-500">{b.bdm_code} · {b.territory}</div>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">{b.total_assigned_outlets}</td>
                <td className="px-2 py-2.5 text-right tabular-nums text-brand-700 font-medium">{b.outlets_recommended}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{b.outlets_called}</td>
                <td className="px-2 py-2.5 text-right tabular-nums text-emerald-700 font-medium">{b.outlets_confirmed}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{b.planned_visits}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{b.visits_started}</td>
                <td className="px-2 py-2.5 text-right tabular-nums font-semibold">{b.visits_submitted}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{b.completed_checklists}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{b.evidence_uploaded}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">
                  {b.avg_new_visit_duration_mins != null ? `${b.avg_new_visit_duration_mins}m` : <span className="text-slate-400">—</span>}
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">
                  {b.follow_ups_pending} / <span className="text-emerald-700">{b.follow_ups_completed}</span>
                </td>
                <td className="px-3 py-2.5 text-right text-[11px] text-slate-600">
                  {b.historical_avg_duration_display}{' '}
                  <span className="text-amber-700">({b.historical_missing_duration_count} N/A)</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <NoticeBanner tone="slate">{data?.note}</NoticeBanner>
    </div>
  );
}
