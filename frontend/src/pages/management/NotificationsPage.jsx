import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2, Plus, Send, X } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { formatDateTime } from '../../lib/formatters';
import { EmptyState, LoadingState, NoticeBanner } from '../../components/ui/Badges';

export default function NotificationsPage() {
  const [data, setData] = useState({ items: [], reminders: [], unsent_count: 0, sent_count: 0 });
  const [bdms, setBdms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [showCompose, setShowCompose] = useState(false);
  const [form, setForm] = useState({
    recipient_bdm_code: 'BDM002',
    category: 'visit_review',
    severity: 'medium',
    title: '',
    message: '',
    outlet_code: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nfRes, fRes] = await Promise.all([api.get('/notifications'), api.get('/management/filters')]);
      setData(nfRes.data);
      setBdms(fRes.data.bdms || []);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sendToBdm = async (notif) => {
    setBusyId(notif.id);
    setError('');
    setMsg('');
    try {
      await api.post(`/notifications/${notif.id}/send`);
      setMsg(`Sent alert "${notif.title}" to ${notif.recipient_bdm_name} (${notif.recipient_bdm_code}). Switch to that BDM account to see it in the top-right bell!`);
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCompose = async (e) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await api.post('/notifications', { ...form, outlet_code: form.outlet_code.trim() || null, send_immediately: true });
      setShowCompose(false);
      setForm({ recipient_bdm_code: 'BDM002', category: 'visit_review', severity: 'medium', title: '', message: '', outlet_code: '' });
      setMsg('Notification created and sent to the BDM.');
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Notifications &amp; In-App Review Alerts</h1>
          <p className="text-xs text-slate-500">
            Review BDM mistakes/data discrepancies and send alerts straight to the respective BDM’s top-right bell.
          </p>
        </div>
        <button
          onClick={() => setShowCompose(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-800"
        >
          <Plus className="h-4 w-4" /> New Alert to BDM
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3 max-w-md">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
          <div className="text-xl font-bold text-amber-800">{data.unsent_count}</div>
          <div className="text-[10px] font-semibold uppercase text-amber-700">Ready to Send</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center">
          <div className="text-xl font-bold text-emerald-700">{data.sent_count}</div>
          <div className="text-[10px] font-semibold uppercase text-emerald-700">Sent to BDMs</div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-center">
          <div className="text-xl font-bold text-rose-700">{data.reminders.length}</div>
          <div className="text-[10px] font-semibold uppercase text-rose-700">Due Reminders</div>
        </div>
      </div>

      {msg && <NoticeBanner tone="emerald">{msg}</NoticeBanner>}
      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      {loading ? (
        <LoadingState label="Loading review alerts..." />
      ) : data.items.length === 0 ? (
        <EmptyState icon={Bell} title="No review alerts yet" description="Use 'New Alert to BDM' to notify a field rep." />
      ) : (
        <div className="space-y-2.5">
          {data.items.map((n) => (
            <div key={n.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1 flex-1 min-w-[260px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      n.severity === 'high' ? 'bg-rose-100 text-rose-700' : n.severity === 'medium' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {n.severity}
                  </span>
                  <span className="text-[10px] uppercase font-semibold text-slate-500">{n.category.replace('_', ' ')}</span>
                  {n.is_demo_sample && (
                    <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-700">DEMO SAMPLE</span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-slate-900">{n.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{n.message}</p>
                <div className="text-[11px] text-slate-500 pt-1">
                  Recipient: <strong className="text-slate-800">{n.recipient_bdm_name} ({n.recipient_bdm_code} · {n.recipient_territory})</strong>
                  {n.outlet_code && <span> · Outlet: <strong className="font-mono">{n.outlet_code}</strong></span>}
                  {n.visit_code && <span> · Visit: <strong className="font-mono">{n.visit_code}</strong></span>}
                </div>
              </div>

              <div className="shrink-0 flex flex-col items-end gap-1.5">
                {n.sent_to_bdm ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Sent to BDM
                    </span>
                    <span className="text-[10px] text-slate-400">{formatDateTime(n.sent_at)}</span>
                  </>
                ) : (
                  <button
                    onClick={() => sendToBdm(n)}
                    disabled={busyId === n.id}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-violet-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {busyId === n.id ? 'Sending...' : 'Send to BDM'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {showCompose && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleCompose} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Send In-App Review Alert</h2>
              <button type="button" onClick={() => setShowCompose(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <select value={form.recipient_bdm_code} onChange={(e) => setForm({ ...form, recipient_bdm_code: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
              {bdms.map((b) => <option key={b.bdm_code} value={b.bdm_code}>{b.name} — {b.territory} ({b.bdm_code})</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                <option value="visit_review">Visit Review</option>
                <option value="data_quality">Data Quality</option>
                <option value="follow_up_reminder">Follow-up Reminder</option>
                <option value="general">General</option>
              </select>
              <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <input required placeholder="Alert title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input placeholder="Outlet code (optional, e.g. OA0812)" value={form.outlet_code} onChange={(e) => setForm({ ...form, outlet_code: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <textarea required rows={3} placeholder="Explain the error/review item for the BDM..." value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <button type="submit" className="w-full rounded-xl bg-violet-600 py-2.5 text-xs font-bold text-white hover:bg-violet-700">
              Send Notification to BDM
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
