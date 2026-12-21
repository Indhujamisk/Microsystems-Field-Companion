import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Bot,
  CalendarCheck,
  CheckCircle2,
  MapPin,
  PhoneCall,
  PhoneIncoming,
  Send,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { displayOutletName } from '../../lib/formatters';
import { LoadingState, NoticeBanner, PriorityBadge, StatusBadge } from '../../components/ui/Badges';

export default function MyDayPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Optional fact-grounded BDM Copilot drawer
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotInput, setCopilotInput] = useState('');
  const [copilotMsgs, setCopilotMsgs] = useState([]);
  const [copilotBusy, setCopilotBusy] = useState(false);

  useEffect(() => {
    api
      .get('/bdm/my-day')
      .then((res) => setData(res.data))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const askCopilot = async (questionText) => {
    const q = (questionText ?? copilotInput).trim();
    if (!q) return;
    setCopilotInput('');
    setCopilotMsgs((prev) => [...prev, { role: 'user', text: q }]);
    setCopilotBusy(true);
    try {
      const res = await api.post('/bdm/copilot', { question: q });
      setCopilotMsgs((prev) => [...prev, { role: 'assistant', text: res.data.answer, mode: res.data.mode }]);
    } catch (err) {
      setCopilotMsgs((prev) => [...prev, { role: 'assistant', text: extractErrorMessage(err) }]);
    } finally {
      setCopilotBusy(false);
    }
  };

  if (loading) return <LoadingState label="Loading your day..." />;
  if (error) return <NoticeBanner tone="rose">{error}</NoticeBanner>;
  if (!data) return null;

  const { metrics, bdm, status_breakdown, recommended_preview, reminders } = data;

  const kpiCards = [
    { label: 'Territory Outlets', value: metrics.total_outlets, icon: Store, color: 'text-slate-700 bg-slate-100' },
    { label: 'Recommended', value: metrics.recommended_outlets, icon: Sparkles, color: 'text-brand-700 bg-brand-50' },
    { label: 'Outlets Called', value: metrics.outlets_called, icon: PhoneCall, color: 'text-sky-700 bg-sky-50' },
    { label: 'Confirmed', value: metrics.outlets_confirmed, icon: PhoneIncoming, color: 'text-emerald-700 bg-emerald-50' },
    { label: "Today's Planned", value: metrics.todays_planned_outlets, icon: CalendarCheck, color: 'text-indigo-700 bg-indigo-50' },
    { label: 'Completed Visits', value: metrics.completed_visits, icon: CheckCircle2, color: 'text-emerald-700 bg-emerald-50' },
    { label: 'Pending Follow-ups', value: metrics.pending_follow_ups, icon: BellRing, color: metrics.overdue_follow_ups > 0 ? 'text-rose-700 bg-rose-50' : 'text-amber-700 bg-amber-50' },
  ];

  return (
    <div className="space-y-4">
      {/* Greeting + Primary CTA */}
      <div className="rounded-2xl bg-gradient-to-br from-brand-800 to-brand-900 p-4 text-white shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-brand-200">
              {bdm.territory} Territory · {data.date}
            </p>
            <h1 className="mt-0.5 text-lg font-bold">Welcome, {bdm.name}</h1>
            <p className="mt-1 text-xs text-brand-100">
              Plan your calls, confirm outlet availability, and run structured 3-step field visits.
            </p>
          </div>
          <button
            onClick={() => setCopilotOpen(true)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/25"
          >
            <Bot className="h-3.5 w-3.5" />
            Copilot
          </button>
        </div>

        <button
          onClick={() => navigate('/bdm/plan')}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-bold text-brand-800 shadow hover:bg-brand-50 active:scale-[0.99] transition"
        >
          <MapPin className="h-4 w-4" />
          Start Planning
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {kpiCards.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-3 shadow-card">
            <div className="flex items-center justify-between">
              <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${color}`}>
                <Icon className="h-3.5 w-3.5" />
              </span>
              <span className="text-xl font-bold tabular-nums text-slate-900">{value}</span>
            </div>
            <div className="mt-1.5 text-[11px] font-medium text-slate-500">{label}</div>
          </div>
        ))}
      </div>

      {/* Status breakdown strip */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Derived Outlet Status</h2>
          <span className="text-[10px] text-slate-400">Prototype rules</span>
        </div>
        <div className="grid grid-cols-5 gap-1.5 text-center">
          {['ACTIVE', 'DORMANT', 'INACTIVE', 'HOLD', 'UNCLASSIFIED'].map((st) => (
            <Link
              key={st}
              to={`/bdm/outlets?derived_status=${st}`}
              className="rounded-lg border border-slate-100 bg-slate-50 px-1 py-2 hover:border-brand-300"
            >
              <div className="text-sm font-bold tabular-nums text-slate-900">{status_breakdown[st] ?? 0}</div>
              <div className="text-[9px] font-medium text-slate-500 truncate">{st}</div>
            </Link>
          ))}
        </div>
      </div>

      {/* Reminders */}
      {reminders.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5" />
              Follow-up Reminders
            </h2>
            <Link to="/bdm/follow-ups" className="text-[11px] font-semibold text-amber-800 underline">
              View all
            </Link>
          </div>
          {reminders.slice(0, 3).map((r) => (
            <div key={r.id} className="rounded-lg border border-amber-200/80 bg-white px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{r.outlet_code}</span>
                <span className={`text-[10px] font-semibold ${r.is_overdue ? 'text-rose-600' : 'text-amber-700'}`}>
                  {r.is_overdue ? 'OVERDUE' : `Due ${r.due_date || 'unscheduled'}`}
                </span>
              </div>
              <p className="mt-0.5 text-slate-600">{r.agreed_action}</p>
            </div>
          ))}
        </div>
      )}

      {/* Top Priority Preview */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Top Recommended Outlets</h2>
          <Link to="/bdm/outlets" className="text-xs font-semibold text-brand-700">
            See all →
          </Link>
        </div>
        <div className="space-y-2">
          {recommended_preview.map((o) => (
            <div
              key={o.outlet_code}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card flex items-start justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-semibold text-slate-900 truncate">{displayOutletName(o.outlet_name)}</span>
                  <span className="text-[11px] font-mono text-slate-400">{o.outlet_code}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {o.town} · {o.outlet_type}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={o.derived_status} size="xs" />
                  <span className="text-[11px] text-slate-600">{o.priority_reason}</span>
                </div>
              </div>
              <div className="flex flex-col items-end gap-2 shrink-0">
                <PriorityBadge score={o.priority_score} />
                <Link
                  to={`/bdm/visit/${o.outlet_code}`}
                  className="rounded-lg bg-brand-50 px-2.5 py-1.5 text-[11px] font-semibold text-brand-700 hover:bg-brand-100"
                >
                  Briefing
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>

      <NoticeBanner tone="slate">
        {data.calculation_note} Priority formula: <code>P = 30B + 25D + 20F + 15N + 10R</code> (missing components renormalised, never invented).
      </NoticeBanner>

      {/* Fact-grounded BDM Copilot Drawer */}
      {copilotOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center">
          <div className="flex h-[75vh] w-full max-w-lg flex-col rounded-t-2xl bg-white sm:rounded-2xl shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Bot className="h-4 w-4 text-brand-700" />
                  BDM Copilot (Rule-based DB Retrieval)
                </h3>
                <p className="text-[10px] text-slate-500">No external LLM · Facts retrieved strictly from PostgreSQL.</p>
              </div>
              <button onClick={() => setCopilotOpen(false)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {copilotMsgs.length === 0 && (
                <div className="space-y-2">
                  <p className="text-xs text-slate-500">Ask a grounded question:</p>
                  {[
                    'Which outlets should I prioritise?',
                    'Which follow-ups are overdue?',
                    'Why is OA0812 ranked this way?',
                    'What happened during the previous visit to OA0812?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      onClick={() => askCopilot(prompt)}
                      className="block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-700 hover:border-brand-400"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
              {copilotMsgs.map((m, i) => (
                <div
                  key={i}
                  className={`rounded-xl px-3 py-2 text-xs whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user' ? 'ml-10 bg-brand-700 text-white' : 'mr-6 border border-slate-200 bg-slate-50 text-slate-800'
                  }`}
                >
                  {m.text}
                </div>
              ))}
              {copilotBusy && <p className="text-xs text-slate-400">Checking database records...</p>}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                askCopilot();
              }}
              className="flex gap-2 border-t border-slate-200 p-3"
            >
              <input
                value={copilotInput}
                onChange={(e) => setCopilotInput(e.target.value)}
                placeholder="Ask about outlets, visits, follow-ups..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={copilotBusy}
                className="rounded-lg bg-brand-700 px-3 py-2 text-white hover:bg-brand-800 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
