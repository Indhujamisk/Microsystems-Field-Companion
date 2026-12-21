import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api, { extractErrorMessage } from '../../lib/api';
import { displayOutletName, formatINR, formatINRCompact } from '../../lib/formatters';
import { LoadingState, NoticeBanner, StatusBadge } from '../../components/ui/Badges';
import FilterBar from '../../components/management/FilterBar';

export default function BillingAnalyticsPage() {
  const [filters, setFilters] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
    api
      .get('/management/billing-analytics', { params })
      .then((res) => setData(res.data))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [filters]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Billing Analytics</h1>
        <p className="text-xs text-slate-500">Six-month invoice billing records across outlets and channel types.</p>
      </div>

      <FilterBar filters={filters} onChange={setFilters} />

      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      {loading ? (
        <LoadingState label="Analyzing billing records..." />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
              <h2 className="text-sm font-bold text-slate-900 mb-3">Monthly Billing Value &amp; Units</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthly}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="left" tickFormatter={(v) => `${Math.round(v / 100000)}L`} tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val, name) => (name === 'Value' ? formatINRCompact(val) : val)} />
                    <Legend />
                    <Bar yAxisId="left" dataKey="value" name="Value" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                    <Bar yAxisId="right" dataKey="units" name="Units" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card">
              <h2 className="text-sm font-bold text-slate-900 mb-3">Billing Value by Outlet Type</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.by_outlet_type} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tickFormatter={(v) => `${Math.round(v / 100000)}L`} tick={{ fontSize: 11 }} />
                    <YAxis dataKey="outlet_type" type="category" width={120} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val) => formatINRCompact(val)} />
                    <Bar dataKey="value" name="Billing Value" fill="#0f766e" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Top 15 Billed Outlets (6-Month Total)</h2>
              <span className="text-xs text-slate-500">Outlets with zero billing records: <strong>{data.never_billed_count}</strong></span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2">Outlet</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Months</th>
                    <th className="px-3 py-2 text-right">Units</th>
                    <th className="px-3 py-2 text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.top_outlets.map((o) => (
                    <tr key={o.outlet_code} className="hover:bg-slate-50">
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-900">{displayOutletName(o.outlet_name)}</div>
                        <div className="font-mono text-[10px] text-slate-400">{o.outlet_code} · {o.town}</div>
                      </td>
                      <td className="px-3 py-2 text-slate-600">{o.outlet_type}</td>
                      <td className="px-3 py-2"><StatusBadge status={o.derived_status} size="xs" /></td>
                      <td className="px-3 py-2 text-right tabular-nums">{o.months_billed}/6</td>
                      <td className="px-3 py-2 text-right tabular-nums">{o.units}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatINR(o.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <NoticeBanner tone="blue">{data.note}</NoticeBanner>
        </>
      ) : null}
    </div>
  );
}
