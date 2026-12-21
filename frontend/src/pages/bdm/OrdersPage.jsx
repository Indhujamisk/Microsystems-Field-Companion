import { useEffect, useState } from 'react';
import { Plus, ShoppingBag, X } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { displayOutletName, formatDateTime, formatINR } from '../../lib/formatters';
import { EmptyState, LoadingState, NoticeBanner } from '../../components/ui/Badges';

export default function OrdersPage() {
  const [data, setData] = useState({ catalog: [], demo_requests: [], historical_billing: [] });
  const [outlets, setOutlets] = useState([]);
  const [tab, setTab] = useState('requests'); // requests | billing
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ outlet_code: '', product_model: '', quantity: 1, notes: '' });
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [ordRes, outRes] = await Promise.all([api.get('/orders'), api.get('/outlets', { params: { limit: 200 } })]);
      setData(ordRes.data);
      setOutlets(outRes.data.items);
      if (!form.product_model && ordRes.data.catalog?.[0]) {
        setForm((f) => ({ ...f, product_model: ordRes.data.catalog[0].model }));
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await api.post('/orders', {
        outlet_code: form.outlet_code,
        product_model: form.product_model,
        quantity: Number(form.quantity),
        notes: form.notes || null,
      });
      setShowNew(false);
      setForm({ outlet_code: '', product_model: data.catalog?.[0]?.model || '', quantity: 1, notes: '' });
      setMsg('Demo order request logged (not sent to ERP; no price invented).');
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Orders</h1>
          <p className="text-xs text-slate-500">Demo order requests &amp; read-only invoice billing history.</p>
        </div>
        <button
          onClick={() => setShowNew(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-800"
        >
          <Plus className="h-4 w-4" /> New Demo Order
        </button>
      </div>

      <NoticeBanner tone="amber">
        Historical billing rows are actual invoice records (they do not prove physical stock receipt). New orders logged here are clearly marked <strong>DEMO REQUEST</strong> with no invented unit pricing.
      </NoticeBanner>

      {msg && <NoticeBanner tone="emerald">{msg}</NoticeBanner>}
      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      <div className="flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
        <button onClick={() => setTab('requests')} className={`flex-1 rounded-lg py-2 ${tab === 'requests' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
          Demo Order Requests ({data.demo_requests.length})
        </button>
        <button onClick={() => setTab('billing')} className={`flex-1 rounded-lg py-2 ${tab === 'billing' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
          Billed History ({data.historical_billing.length})
        </button>
      </div>

      {loading ? (
        <LoadingState label="Loading orders..." />
      ) : tab === 'requests' ? (
        data.demo_requests.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title="No demo order requests yet"
            description="Tap 'New Demo Order' to record an outlet's requested iPhone model and quantity."
          />
        ) : (
          <div className="space-y-2.5">
            {data.demo_requests.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900">{r.product_model}</span>
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">DEMO REQUEST</span>
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {displayOutletName(r.outlet_name)} ({r.outlet_code}) · Qty: <strong>{r.quantity}</strong>
                  </div>
                  {r.notes && <div className="text-[11px] text-slate-500 mt-0.5">{r.notes}</div>}
                  <div className="text-[10px] text-slate-400 mt-1">{r.order_code} · {formatDateTime(r.created_at)}</div>
                </div>
                <span className="rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-[10px] font-semibold text-brand-700 shrink-0">
                  {r.status}
                </span>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2">Month</th>
                <th className="px-3 py-2">Outlet</th>
                <th className="px-3 py-2 text-right">Units</th>
                <th className="px-3 py-2 text-right">Invoice Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.historical_billing.map((b) => (
                <tr key={b.id}>
                  <td className="px-3 py-2 font-mono">{b.month}</td>
                  <td className="px-3 py-2">
                    <div className="font-semibold text-slate-900">{displayOutletName(b.outlet_name)}</div>
                    <div className="font-mono text-[10px] text-slate-400">{b.outlet_code} · {b.town}</div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{b.units}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatINR(b.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showNew && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center">
          <form onSubmit={handleSubmit} className="w-full max-w-md rounded-t-2xl bg-white p-5 sm:rounded-2xl shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">New Demo Order Request</h2>
              <button type="button" onClick={() => setShowNew(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <select required value={form.outlet_code} onChange={(e) => setForm({ ...form, outlet_code: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm">
              <option value="">Select outlet...</option>
              {outlets.map((o) => <option key={o.outlet_code} value={o.outlet_code}>{displayOutletName(o.outlet_name)} ({o.outlet_code})</option>)}
            </select>
            <select required value={form.product_model} onChange={(e) => setForm({ ...form, product_model: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm">
              {data.catalog.map((c) => <option key={c.model} value={c.model}>{c.model} — {c.segment}</option>)}
            </select>
            <input required type="number" min={1} max={500} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm" placeholder="Quantity" />
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes (e.g. preferred colour or delivery day)" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-brand-700 py-3 text-sm font-bold text-white">
              {busy ? 'Saving...' : 'Log Demo Order Request'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
