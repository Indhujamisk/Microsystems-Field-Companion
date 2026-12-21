import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircleMarker, MapContainer, TileLayer, useMap } from 'react-leaflet';
import {
  AlertTriangle,
  Bell,
  Phone,
  Search,
  Send,
  TrendingUp,
  X,
} from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { STATUS_STYLES, displayOutletName, formatINR, formatINRCompact } from '../../lib/formatters';
import { LoadingState, NoticeBanner, StatusBadge } from '../../components/ui/Badges';

function FlyToPoint({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (center) map.flyTo(center, zoom, { duration: 0.6 });
  }, [map, center, zoom]);
  return null;
}

const STATUS_PILLS = [
  { id: '', label: 'All', cls: 'bg-slate-900 text-white border-slate-900' },
  { id: 'ACTIVE', label: 'Active', cls: 'bg-emerald-600 text-white border-emerald-600' },
  { id: 'DORMANT', label: 'Dormant', cls: 'bg-amber-500 text-white border-amber-500' },
  { id: 'INACTIVE', label: 'Inactive', cls: 'bg-rose-600 text-white border-rose-600' },
  { id: 'UNCLASSIFIED', label: 'Unclassified', cls: 'bg-slate-600 text-white border-slate-600' },
];

export default function OverviewPage() {
  const navigate = useNavigate();
  const [territory, setTerritory] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showVisits, setShowVisits] = useState(true);

  const [overview, setOverview] = useState(null);
  const [mapData, setMapData] = useState(null);
  const [notifData, setNotifData] = useState({ items: [], unsent_count: 0 });
  const [selectedOutlet, setSelectedOutlet] = useState(null);
  const [selectedBriefing, setSelectedBriefing] = useState(null);
  const [focusCenter, setFocusCenter] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    const params = {
      ...(territory ? { territory } : {}),
      ...(statusFilter ? { derived_status: statusFilter } : {}),
    };
    Promise.all([
      api.get('/management/overview', { params }),
      api.get('/management/territory-map', { params }),
      api.get('/notifications'),
    ])
      .then(([ovRes, mpRes, nfRes]) => {
        setOverview(ovRes.data);
        setMapData(mpRes.data);
        setNotifData(nfRes.data);
      })
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [territory, statusFilter]);

  const selectOutletPin = (outlet) => {
    setSelectedOutlet(outlet);
    setSelectedBriefing(null);
    setFocusCenter({ center: [outlet.latitude, outlet.longitude], zoom: 12 });
    api
      .get(`/outlets/${outlet.outlet_code}/briefing`)
      .then((res) => setSelectedBriefing(res.data))
      .catch(() => {});
  };

  const quickSendAlert = async (outlet) => {
    try {
      await api.post('/notifications', {
        recipient_bdm_code: outlet.assigned_bdm_code,
        category: 'visit_review',
        severity: 'medium',
        title: `Follow-up check requested: ${outlet.outlet_code}`,
        message: `Please review status (${outlet.derived_status}; original: ${outlet.original_status || 'Missing'}) and confirm latest visit/billing details for ${displayOutletName(outlet.outlet_name)}.`,
        outlet_code: outlet.outlet_code,
        send_immediately: true,
      });
      setToast(`Alert sent to ${outlet.assigned_bdm_name || outlet.assigned_bdm_code}!`);
      setTimeout(() => setToast(''), 2800);
      const nfRes = await api.get('/notifications');
      setNotifData(nfRes.data);
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  const filteredMarkers = useMemo(() => {
    const list = mapData?.outlets || [];
    if (!search.trim()) return list;
    const s = search.trim().toLowerCase();
    return list.filter(
      (o) =>
        o.outlet_code.toLowerCase().includes(s) ||
        (o.outlet_name || '').toLowerCase().includes(s) ||
        (o.town || '').toLowerCase().includes(s)
    );
  }, [mapData, search]);

  const zoneCards = overview?.territory_breakdown || [];
  const monthlyTrend = overview?.monthly_trend || [];
  const maxTrendVal = Math.max(...monthlyTrend.map((m) => m.value || 0), 1);

  if (loading && !overview) return <LoadingState label="Loading Manager Cockpit..." />;

  return (
    <div className="flex flex-col gap-2.5 lg:h-full">
      {/* Image 6 inspired single-line top filter & action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-card shrink-0">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative w-52">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search outlet, code, town..."
              className="w-full rounded-full border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto">
            {STATUS_PILLS.map((pill) => {
              const active = statusFilter === pill.id;
              return (
                <button
                  key={pill.id || 'all'}
                  onClick={() => setStatusFilter(active && pill.id !== '' ? '' : pill.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active ? pill.cls : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="hidden xl:inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
            <input type="checkbox" checked={showVisits} onChange={(e) => setShowVisits(e.target.checked)} />
            Visit pins
          </label>
          <select
            value={territory}
            onChange={(e) => {
              setTerritory(e.target.value);
              setSelectedOutlet(null);
            }}
            className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium"
          >
            <option value="">All Territories</option>
            {zoneCards.map((z) => <option key={z.territory} value={z.territory}>{z.territory}</option>)}
          </select>
          <Link
            to="/management/notifications"
            className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
          >
            <Bell className="h-3.5 w-3.5" />
            Alerts ({notifData.unsent_count})
          </Link>
        </div>
      </div>

      {toast && (
        <div className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}
      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      {/* 3-Pane Zero-Scroll Cockpit Grid (Image 6 layout!) */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12 flex-1 min-h-0">
        {/* LEFT PANE: Territory / Zone Performance Cards */}
        <aside className="lg:col-span-3 flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-card min-h-[260px] lg:min-h-0">
          <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 shrink-0">
            <div>
              <h2 className="text-xs font-bold text-slate-900">Performance by Zone</h2>
              <p className="text-[10px] text-slate-400">Click territory to filter map</p>
            </div>
            {territory && (
              <button onClick={() => setTerritory('')} className="text-[10px] font-semibold text-brand-700 underline">
                Reset
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2 compact-scroll">
            {zoneCards.map((z, idx) => {
              const activePct = z.total > 0 ? Math.round((z.ACTIVE / z.total) * 100) : 0;
              const isSelected = territory === z.territory;
              return (
                <button
                  key={z.territory}
                  onClick={() => {
                    const next = isSelected ? '' : z.territory;
                    setTerritory(next);
                    const sample = (mapData?.outlets || []).find((o) => o.territory === z.territory);
                    if (sample) setFocusCenter({ center: [sample.latitude, sample.longitude], zoom: 10 });
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition space-y-2 ${
                    isSelected ? 'border-violet-500 bg-violet-50/60' : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      <span className="text-slate-400 mr-1">#{idx + 1}</span> {z.territory}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700">
                      <TrendingUp className="h-3 w-3" /> {activePct}% active
                    </span>
                  </div>

                  {/* Thin progress bar */}
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full rounded-full bg-slate-900" style={{ width: `${activePct}%` }} />
                  </div>

                  <div className="grid grid-cols-3 gap-1 text-[10px]">
                    <div>
                      <span className="text-slate-400 block">Outlets</span>
                      <strong className="text-slate-800">{z.total}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Active</span>
                      <strong className="text-emerald-700">{z.ACTIVE}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Inactive</span>
                      <strong className="text-rose-600">{z.INACTIVE}</strong>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* CENTER PANE: Interactive Tamil Nadu Territory Map */}
        <section className="lg:col-span-6 relative rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-card min-h-[400px] lg:min-h-0">
          <MapContainer center={[10.85, 78.65]} zoom={7} className="h-full w-full">
            <TileLayer
              attribution="&copy; OpenStreetMap contributors"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {focusCenter && <FlyToPoint center={focusCenter.center} zoom={focusCenter.zoom} />}

            {filteredMarkers.map((o) => {
              const isSel = selectedOutlet?.outlet_code === o.outlet_code;
              return (
                <CircleMarker
                  key={o.outlet_code}
                  center={[o.latitude, o.longitude]}
                  radius={isSel ? 10 : 6}
                  eventHandlers={{ click: () => selectOutletPin(o) }}
                  pathOptions={{
                    color: isSel ? '#1e1b4b' : '#ffffff',
                    weight: isSel ? 3 : 1.2,
                    fillColor: STATUS_STYLES[o.derived_status]?.hex || '#64748b',
                    fillOpacity: 0.9,
                  }}
                />
              );
            })}

            {showVisits &&
              (mapData?.recorded_visit_locations || []).map((v) => (
                <CircleMarker
                  key={`v-${v.visit_id}`}
                  center={[v.lat, v.lng]}
                  radius={8}
                  pathOptions={{ color: '#1e3a8a', weight: 2, fillColor: '#38bdf8', fillOpacity: 0.95 }}
                />
              ))}
          </MapContainer>

          {/* Compact bottom-left Legend */}
          <div className="absolute bottom-3 left-3 z-[400] rounded-xl bg-white/95 backdrop-blur border border-slate-200 p-2.5 shadow text-[10px] space-y-1">
            <div className="font-bold text-slate-700">Legend ({filteredMarkers.length} pinned)</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
              {['ACTIVE', 'DORMANT', 'INACTIVE', 'UNCLASSIFIED'].map((st) => (
                <span key={st} className="inline-flex items-center gap-1 text-slate-600">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: STATUS_STYLES[st].hex }} />
                  {st}
                </span>
              ))}
            </div>
            <div className="text-[9px] text-slate-400 pt-0.5 border-t border-slate-100">
              {mapData?.missing_coordinates_count ?? 0} missing coords excluded
            </div>
          </div>
        </section>

        {/* RIGHT PANE: Outlet / Summary Inspector (Image 6 right drawer!) */}
        <aside className="lg:col-span-3 flex flex-col rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-card min-h-[280px] lg:min-h-0">
          {selectedOutlet ? (
            <div className="flex flex-col h-full">
              <div className="flex items-start justify-between border-b border-slate-100 px-3.5 py-2.5 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">{displayOutletName(selectedOutlet.outlet_name)}</h3>
                  <p className="text-[11px] text-slate-500 font-mono">{selectedOutlet.outlet_code} · {selectedOutlet.town}</p>
                </div>
                <button onClick={() => { setSelectedOutlet(null); setSelectedBriefing(null); }} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 compact-scroll text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={selectedOutlet.derived_status} size="xs" />
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                    Orig: {selectedOutlet.original_status || 'Missing'}
                  </span>
                </div>

                {/* 2x2 KPI tiles */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                    <div className="text-[10px] text-slate-400">6M Billing</div>
                    <div className="text-sm font-bold text-slate-900">{formatINRCompact(selectedOutlet.total_billing_value)}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                    <div className="text-[10px] text-slate-400">6M Units</div>
                    <div className="text-sm font-bold text-slate-900">{selectedOutlet.total_billing_units}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                    <div className="text-[10px] text-slate-400">Last Visit</div>
                    <div className="text-xs font-bold text-slate-900">{selectedOutlet.last_visit_date || 'Never'}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                    <div className="text-[10px] text-slate-400">Priority</div>
                    <div className="text-sm font-bold text-brand-700">{selectedOutlet.priority_score}</div>
                  </div>
                </div>

                {/* 6-month mini bar trend */}
                {selectedBriefing?.groups?.billing_six_months && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[10px] font-semibold text-slate-500">
                      <span>6-Month Trend</span>
                      <span>Missing ≠ ₹0</span>
                    </div>
                    <div className="grid grid-cols-6 gap-1 items-end h-16 pt-2 border-b border-slate-200">
                      {(() => {
                        const rows = selectedBriefing.groups.billing_six_months;
                        const mx = Math.max(...rows.map((r) => r.value || 0), 1);
                        return rows.map((r) => {
                          const h = r.has_record ? Math.max(12, Math.round((r.value / mx) * 100)) : 4;
                          return (
                            <div key={r.month} className="flex flex-col items-center gap-0.5 h-full justify-end" title={`${r.month}: ${r.has_record ? formatINR(r.value) : 'No record'}`}>
                              <div className={`w-full rounded-t ${r.has_record ? 'bg-violet-500' : 'bg-slate-200'}`} style={{ height: `${h}%` }} />
                            </div>
                          );
                        });
                      })()}
                    </div>
                    <div className="grid grid-cols-6 gap-1 text-center text-[8px] text-slate-400">
                      {selectedBriefing.groups.billing_six_months.map((r) => (
                        <span key={r.month}>{r.month.slice(5)}</span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 space-y-0.5 text-[11px]">
                  <div>Owner: <strong>{selectedOutlet.owner_name || '—'}</strong></div>
                  <div className="flex items-center gap-1">
                    <Phone className="h-3 w-3 text-slate-400" />
                    <span className="font-mono">{selectedOutlet.phone || 'Missing'}</span>
                  </div>
                  <div>BDM: <strong>{selectedOutlet.assigned_bdm_name}</strong></div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <button
                    onClick={() => quickSendAlert(selectedOutlet)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-violet-600 py-2 text-xs font-bold text-white hover:bg-violet-700"
                  >
                    <Send className="h-3.5 w-3.5" /> Send Review Alert to BDM
                  </button>
                  <button
                    onClick={() => navigate('/management/outlets')}
                    className="w-full rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Open Full Outlet Table
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              <div className="border-b border-slate-100 px-3.5 py-2.5 shrink-0">
                <h3 className="text-xs font-bold text-slate-900">Executive Snapshot</h3>
                <p className="text-[10px] text-slate-400">Tap any map pin to inspect outlet</p>
              </div>
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 compact-scroll">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5">
                    <div className="text-[10px] text-slate-400">Total Outlets</div>
                    <div className="text-lg font-bold text-slate-900">{overview?.kpis.total_outlets}</div>
                  </div>
                  <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-2.5">
                    <div className="text-[10px] text-emerald-700">Billing ({overview?.kpis.selected_billing_month})</div>
                    <div className="text-lg font-bold text-emerald-800">{overview?.kpis.monthly_billing_outlets}</div>
                  </div>
                  <div className="rounded-xl bg-rose-50 border border-rose-100 p-2.5">
                    <div className="text-[10px] text-rose-700">Non-Billing</div>
                    <div className="text-lg font-bold text-rose-800">{overview?.kpis.non_billing_outlets}</div>
                  </div>
                  <div className="rounded-xl bg-blue-50 border border-blue-100 p-2.5">
                    <div className="text-[10px] text-brand-700">App Submitted</div>
                    <div className="text-lg font-bold text-brand-800">{overview?.kpis.submitted_visits}</div>
                  </div>
                </div>

                {/* Mini 6-month billing bar sparkline */}
                <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-800">
                    <span>6-Month Billing</span>
                    <span className="text-violet-700">{formatINRCompact(overview?.kpis.month_billing_value)}</span>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5 items-end h-20">
                    {monthlyTrend.map((m, idx) => {
                      const h = Math.max(14, Math.round((m.value / maxTrendVal) * 100));
                      const isLast = idx === monthlyTrend.length - 1;
                      return (
                        <div key={m.month} className="flex flex-col items-center gap-1 h-full justify-end" title={`${m.month}: ${formatINRCompact(m.value)}`}>
                          <div className={`w-full rounded-t-md ${isLast ? 'bg-violet-600' : 'bg-violet-200'}`} style={{ height: `${h}%` }} />
                        </div>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-6 gap-1.5 text-center text-[9px] text-slate-400">
                    {monthlyTrend.map((m) => <span key={m.month}>{m.month.slice(5)}</span>)}
                  </div>
                </div>

                {/* Live Review Alert Queue preview */}
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-900">
                      <AlertTriangle className="h-3.5 w-3.5" /> In-App Alerts
                    </span>
                    <Link to="/management/notifications" className="text-[10px] font-bold text-amber-800 underline">
                      Open All
                    </Link>
                  </div>
                  {notifData.items.slice(0, 2).map((n) => (
                    <div key={n.id} className="rounded-lg bg-white border border-amber-200/70 p-2 text-[11px]">
                      <div className="font-semibold text-slate-900 line-clamp-1">{n.title}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        → {n.recipient_bdm_name} · {n.sent_to_bdm ? 'Sent' : 'Ready to send'}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="text-[10px] text-slate-400 leading-relaxed">
                  {overview?.kpis.open_data_quality_flags} open data-quality flags preserved untouched for review.
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
