import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { displayOutletName } from '../../lib/formatters';
import { EmptyState, LoadingState, NoticeBanner } from '../../components/ui/Badges';

export default function FollowUpsManagementPage() {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/follow-ups')
      .then((res) => {
        setItems(res.data.items);
        setCounts(res.data.counts);
      })
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState label="Loading all follow-ups..." />;
  if (error) return <NoticeBanner tone="rose">{error}</NoticeBanner>;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Follow-ups Across All BDMs</h1>
        <p className="text-xs text-slate-500">
          Pending: {counts.Pending ?? 0} · In Progress: {counts['In Progress'] ?? 0} · Overdue: {counts.Overdue ?? 0} · Completed: {counts.Completed ?? 0}
        </p>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={BellRing}
          title="No follow-ups recorded yet"
          description="Follow-ups are automatically created when BDMs submit field visits with an agreed next action."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">Outlet</th>
                <th className="px-3 py-2.5">BDM</th>
                <th className="px-3 py-2.5">Agreed Action</th>
                <th className="px-3 py-2.5">Due Date</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Completion Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((f) => (
                <tr key={f.id}>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">{displayOutletName(f.outlet_name)}</div>
                    <div className="font-mono text-[10px] text-slate-400">{f.outlet_code} · {f.town}</div>
                  </td>
                  <td className="px-3 py-2.5">{f.bdm_name}</td>
                  <td className="px-3 py-2.5 max-w-sm">{f.agreed_action}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{f.due_date || '—'}</td>
                  <td className="px-3 py-2.5 font-semibold">{f.status}</td>
                  <td className="px-3 py-2.5 text-slate-600">{f.completion_note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
