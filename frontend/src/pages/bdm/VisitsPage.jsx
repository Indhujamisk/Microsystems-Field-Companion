import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, Clock, MapPin, Play, RefreshCw, ShieldCheck, WifiOff } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { getAllOfflineDrafts } from '../../lib/offlineDb';
import { useAuth } from '../../context/AuthContext';
import { displayOutletName, formatDateTime } from '../../lib/formatters';
import { EmptyState, LoadingState, NoticeBanner, StatusBadge } from '../../components/ui/Badges';
import ProtectedImage from '../../components/ui/ProtectedImage';

export default function VisitsPage() {
  const { isOnline, syncing, triggerSync } = useAuth();
  const [tab, setTab] = useState('remaining'); // remaining | completed
  const [plan, setPlan] = useState(null);
  const [visits, setVisits] = useState([]);
  const [offlineDrafts, setOfflineDrafts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedId, setExpandedId] = useState(null);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [drafts, vRes, pRes] = await Promise.all([
        getAllOfflineDrafts(),
        api.get('/visits'),
        api.get('/plans/today'),
      ]);
      setOfflineDrafts(drafts);
      setVisits(vRes.data.items);
      setPlan(pRes.data.plan);
    } catch (err) {
      setError(extractErrorMessage(err));
      setOfflineDrafts(await getAllOfflineDrafts());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleRetrySync = async () => {
    await triggerSync();
    await loadAll();
  };

  // CRITICAL: Only left-over uncompleted stops remain in the active Visit List!
  const remainingStops = (plan?.outlets || []).filter((it) => !it.visit_completed_today);
  const completedTodayCount = (plan?.outlets || []).filter((it) => it.visit_completed_today).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Visits</h1>
          <p className="text-xs text-slate-500">
            Completed visits automatically leave your remaining visit list so you focus only on stops left today.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/bdm/plan"
            className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800"
          >
            <MapPin className="h-3.5 w-3.5" /> Route Map
          </Link>
          {offlineDrafts.length > 0 && (
            <button
              onClick={handleRetrySync}
              disabled={!isOnline || syncing}
              className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Sync Now
            </button>
          )}
        </div>
      </div>

      {/* Progress Summary Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-center shadow-card">
          <div className="text-xl font-bold tabular-nums text-slate-900">{plan?.selected_count ?? 0}</div>
          <div className="text-[10px] font-semibold uppercase text-slate-500">Planned Today</div>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-center shadow-card">
          <div className="text-xl font-bold tabular-nums text-brand-800">{remainingStops.length}</div>
          <div className="text-[10px] font-semibold uppercase text-brand-700">Remaining</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center shadow-card">
          <div className="text-xl font-bold tabular-nums text-emerald-700">{completedTodayCount}</div>
          <div className="text-[10px] font-semibold uppercase text-emerald-700">Completed</div>
        </div>
      </div>

      {/* Switcher */}
      <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
        <button
          onClick={() => setTab('remaining')}
          className={`flex-1 rounded-lg py-2 ${tab === 'remaining' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
        >
          Remaining Visit List ({remainingStops.length})
        </button>
        <button
          onClick={() => setTab('completed')}
          className={`flex-1 rounded-lg py-2 ${tab === 'completed' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
        >
          Submitted &amp; Drafts ({visits.length})
        </button>
      </div>

      {offlineDrafts.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
            <WifiOff className="h-4 w-4" /> Pending Sync Offline Drafts ({offlineDrafts.length})
          </div>
          {offlineDrafts.map((d) => (
            <div key={d.local_id} className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs flex justify-between">
              <span className="font-semibold">{d.outlet_name || d.outlet_code}</span>
              <span className="text-amber-700 font-semibold">Pending Sync</span>
            </div>
          ))}
        </div>
      )}

      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      {loading ? (
        <LoadingState label="Loading visit list..." />
      ) : tab === 'remaining' ? (
        remainingStops.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={completedTodayCount > 0 ? `All ${completedTodayCount} planned visits finished!` : 'No pending visits planned for today'}
            description={
              completedTodayCount > 0
                ? 'Finished visits have been removed from your active list. Switch to Submitted & Drafts to review them.'
                : 'Add outlets in My Beat or Outlets to build today’s visit list.'
            }
            action={
              <Link to="/bdm/plan" className="inline-flex rounded-lg bg-brand-700 px-4 py-2 text-xs font-semibold text-white">
                Open My Beat
              </Link>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {remainingStops.map((it, idx) => (
              <div key={it.outlet_code} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">
                    {idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">{displayOutletName(it.outlet.outlet_name)}</div>
                    <div className="text-[11px] text-slate-500">
                      {it.outlet_code} · {it.outlet.town} · {it.outlet.outlet_type}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={it.outlet.derived_status} size="xs" />
                      {it.leg_distance_km != null && (
                        <span className="text-[10px] font-semibold text-brand-700">{it.leg_distance_km} km away</span>
                      )}
                    </div>
                  </div>
                </div>
                <Link
                  to={`/bdm/visit/${it.outlet_code}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-brand-800"
                >
                  <Play className="h-3.5 w-3.5" /> Start Visit
                </Link>
              </div>
            ))}
          </div>
        )
      ) : visits.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No submitted visits yet"
          description="Submitted visits appear here with backend-calculated durations and photo evidence."
        />
      ) : (
        <div className="space-y-2.5">
          {visits.map((v) => {
            const expanded = expandedId === v.id;
            return (
              <div key={v.id} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card space-y-2">
                <button onClick={() => setExpandedId(expanded ? null : v.id)} className="w-full text-left flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-900">{displayOutletName(v.outlet_name)}</span>
                      <span className="font-mono text-[10px] text-slate-400">{v.visit_code}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">{v.visit_date} · {v.purpose}</div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${v.status === 'submitted' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                    {v.status}
                  </span>
                </button>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-slate-400" /> {v.duration_minutes != null ? `${v.duration_minutes.toFixed(1)} mins` : 'In progress'}</span>
                  <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-slate-400" /> {v.verification_status}</span>
                  <span>Checklist: {v.checklist_completed_count}/5</span>
                </div>
                {expanded && (
                  <div className="border-t border-slate-100 pt-3 space-y-2 text-xs">
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600">
                      <div>Check-in: <strong>{formatDateTime(v.check_in_time)}</strong></div>
                      <div>Check-out: <strong>{formatDateTime(v.check_out_time)}</strong></div>
                      <div>Location: <strong>{v.location_status}</strong></div>
                      <div>GPS Acc: <strong>{v.gps_accuracy_m != null ? `±${v.gps_accuracy_m}m` : 'N/A'}</strong></div>
                    </div>
                    {v.checklist_responses.map((r) => (
                      <div key={r.question_order} className="rounded-lg bg-slate-50 p-2">
                        <div className="font-semibold text-slate-700">Q{r.question_order}: {r.question_text_snapshot}</div>
                        <div className="text-slate-600 mt-0.5">{r.response_text || '—'}</div>
                      </div>
                    ))}
                    {v.attachments?.[0] && (
                      <ProtectedImage src={v.attachments[0].download_url} alt="Evidence" className="h-44 w-full rounded-lg object-cover border border-slate-200" />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
