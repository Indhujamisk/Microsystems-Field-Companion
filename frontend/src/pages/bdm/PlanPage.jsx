import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  List,
  Map as MapIcon,
  Navigation,
  Play,
  Plus,
  Route,
  Search,
  Trash2,
} from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { displayOutletName } from '../../lib/formatters';
import { CallOutcomeBadge, LoadingState, NoticeBanner, PriorityBadge, StatusBadge } from '../../components/ui/Badges';

function makePinIcon(label, bg = '#1d4ed8') {
  return L.divIcon({
    className: 'custom-route-pin',
    html: `<div style="background:${bg};color:#fff;width:30px;height:30px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(15,23,42,0.28);">${label}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

function FitMapBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points.length >= 2) {
      map.fitBounds(points, { padding: [36, 36], maxZoom: 14 });
    } else if (points.length === 1) {
      map.setView(points[0], 13);
    }
  }, [map, points]);
  return null;
}

function getWeekStrip() {
  const today = new Date();
  const dayOfWeek = today.getDay();
  const start = new Date(today);
  start.setDate(today.getDate() - dayOfWeek);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return days.map((name, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    return { name, num: d.getDate(), iso, isToday: iso === today.toISOString().slice(0, 10) };
  });
}

export default function PlanPage() {
  const [territoryOutlets, setTerritoryOutlets] = useState([]);
  const [followUps, setFollowUps] = useState([]);
  const [plan, setPlan] = useState(null);
  const [selected, setSelected] = useState([]);
  const [addSearch, setAddSearch] = useState('');
  const [mobileTab, setMobileTab] = useState('route'); // route | map | add
  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const weekStrip = useMemo(() => getWeekStrip(), []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [outRes, planRes, fuRes] = await Promise.all([
        api.get('/outlets', { params: { limit: 300 } }),
        api.get('/plans/today'),
        api.get('/follow-ups'),
      ]);
      setTerritoryOutlets(outRes.data.items);
      setFollowUps(fuRes.data.items || []);
      const p = planRes.data.plan;
      setPlan(p);
      if (p?.outlets) {
        setSelected(
          p.outlets.map((it) => ({
            outlet_code: it.outlet_code,
            override_flag: it.override_flag,
            override_reason: it.override_reason || '',
            leg_distance_km: it.leg_distance_km,
            other_plans_this_month: it.other_plans_this_month || [],
            today_visit: it.today_visit,
            visit_completed_today: Boolean(it.visit_completed_today),
            outlet: it.outlet,
          }))
        );
      } else {
        setSelected([]);
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const followUpDates = useMemo(() => new Set(followUps.filter((f) => f.status !== 'Completed' && f.due_date).map((f) => f.due_date)), [followUps]);

  const selectedCodes = new Set(selected.map((s) => s.outlet_code));
  // Active remaining stops (completed visits removed automatically!)
  const remainingStops = selected.filter((s) => !s.visit_completed_today);
  const completedStops = selected.filter((s) => s.visit_completed_today);

  const confirmedOutlets = territoryOutlets.filter((o) => o.latest_call_outcome === 'available' && !selectedCodes.has(o.outlet_code));
  const otherOutlets = territoryOutlets.filter((o) => {
    if (selectedCodes.has(o.outlet_code)) return false;
    if (!addSearch.trim()) return true;
    const s = addSearch.trim().toLowerCase();
    return (
      (o.outlet_name || '').toLowerCase().includes(s) ||
      o.outlet_code.toLowerCase().includes(s) ||
      (o.town || '').toLowerCase().includes(s)
    );
  });

  const persistDraft = async (nextSelected, optimize = false) => {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const res = await api.post('/plans/save', {
        outlets: nextSelected.map((s, idx) => ({
          outlet_code: s.outlet_code,
          sequence_order: idx + 1,
          override_flag: Boolean(s.override_flag),
          override_reason: s.override_reason || null,
        })),
        optimize,
      });
      setPlan(res.data);
      setSelected(
        res.data.outlets.map((it) => ({
          outlet_code: it.outlet_code,
          override_flag: it.override_flag,
          override_reason: it.override_reason || '',
          leg_distance_km: it.leg_distance_km,
          other_plans_this_month: it.other_plans_this_month || [],
          today_visit: it.today_visit,
          visit_completed_today: Boolean(it.visit_completed_today),
          outlet: it.outlet,
        }))
      );
      if (optimize) setMsg('Route optimized with nearest-neighbour heuristic (straight-line Haversine).');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleOutlet = (outlet) => {
    if (selectedCodes.has(outlet.outlet_code)) {
      const next = selected.filter((s) => s.outlet_code !== outlet.outlet_code);
      setSelected(next);
      persistDraft(next);
    } else {
      const next = [
        ...selected,
        {
          outlet_code: outlet.outlet_code,
          override_flag: outlet.priority_score < 50,
          override_reason: '',
          visit_completed_today: false,
          outlet,
        },
      ];
      setSelected(next);
      persistDraft(next);
    }
  };

  const moveRemaining = (outletCode, direction) => {
    const idx = selected.findIndex((s) => s.outlet_code === outletCode);
    if (idx < 0) return;
    let target = idx + direction;
    while (target >= 0 && target < selected.length && selected[target].visit_completed_today) {
      target += direction;
    }
    if (target < 0 || target >= selected.length) return;
    const copy = [...selected];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setSelected(copy);
    persistDraft(copy);
  };

  const confirmPlan = async () => {
    if (selected.length === 0) {
      setError('Add at least one outlet to confirm your route.');
      return;
    }
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const res = await api.post('/plans/confirm', {
        outlets: selected.map((s, idx) => ({
          outlet_code: s.outlet_code,
          sequence_order: idx + 1,
          override_flag: Boolean(s.override_flag),
          override_reason: s.override_reason || null,
        })),
        use_osrm: true,
      });
      setPlan(res.data);
      setSelected(
        res.data.outlets.map((it) => ({
          outlet_code: it.outlet_code,
          override_flag: it.override_flag,
          override_reason: it.override_reason || '',
          leg_distance_km: it.leg_distance_km,
          other_plans_this_month: it.other_plans_this_month || [],
          today_visit: it.today_visit,
          visit_completed_today: Boolean(it.visit_completed_today),
          outlet: it.outlet,
        }))
      );
      setMsg(
        res.data.route_method === 'osrm'
          ? `Confirmed! Road route via OSRM: ${res.data.total_distance_km} km.`
          : `Confirmed! Straight-line Haversine: ${res.data.total_distance_km ?? 'N/A'} km (OSRM unavailable).`
      );
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const mapPoints = useMemo(() => {
    const pts = [];
    if (plan?.start_point) pts.push([plan.start_point.lat, plan.start_point.lng]);
    remainingStops.forEach((s) => {
      if (s.outlet.latitude != null && s.outlet.longitude != null) {
        pts.push([s.outlet.latitude, s.outlet.longitude]);
      }
    });
    return pts;
  }, [plan, remainingStops]);

  if (loading) return <LoadingState label="Loading My Beat & route map..." />;

  const mapCenter = mapPoints[0] || [9.9252, 78.1198];

  return (
    <div className="flex flex-col lg:h-[calc(100vh-80px)] lg:rounded-2xl lg:border lg:border-slate-200 lg:bg-white lg:overflow-hidden lg:shadow-card">
      {/* Mobile Top Toggle Pills (Image 3 style: Map / Route / Add) */}
      <div className="flex items-center justify-between gap-2 bg-white border-b border-slate-200 px-3 py-2 lg:hidden">
        <div className="flex rounded-full border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold flex-1">
          <button
            onClick={() => setMobileTab('map')}
            className={`flex-1 flex items-center justify-center gap-1 rounded-full py-1.5 ${mobileTab === 'map' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600'}`}
          >
            <MapIcon className="h-3.5 w-3.5" /> Map
          </button>
          <button
            onClick={() => setMobileTab('route')}
            className={`flex-1 flex items-center justify-center gap-1 rounded-full py-1.5 ${mobileTab === 'route' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600'}`}
          >
            <List className="h-3.5 w-3.5" /> Route ({remainingStops.length})
          </button>
          <button
            onClick={() => setMobileTab('add')}
            className={`flex-1 flex items-center justify-center gap-1 rounded-full py-1.5 ${mobileTab === 'add' ? 'bg-brand-700 text-white shadow-sm' : 'text-slate-600'}`}
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>
      </div>

      {/* Main Split View: Map Left/Center (flex-1) + Route/Calendar Right (400px) */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* LEFT: Interactive Map */}
        <div className={`${mobileTab === 'map' ? 'block h-[70vh]' : 'hidden'} lg:block lg:col-span-7 xl:col-span-8 relative lg:h-full border-r border-slate-200`}>
          <MapContainer center={mapCenter} zoom={12} className="h-full w-full">
            <TileLayer
              attribution="&copy; OpenStreetMap contributors"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {mapPoints.length > 0 && <FitMapBounds points={mapPoints} />}

            {plan?.start_point && (
              <Marker position={[plan.start_point.lat, plan.start_point.lng]} icon={makePinIcon('S', '#10b981')}>
                <Popup>
                  <div className="text-xs">
                    <strong>SIMULATED START LOCATION</strong>
                    <br />
                    Demo start near first outlet (not real BDM GPS).
                  </div>
                </Popup>
              </Marker>
            )}

            {remainingStops
              .filter((s) => s.outlet.latitude != null && s.outlet.longitude != null)
              .map((s, i) => (
                <Marker
                  key={s.outlet_code}
                  position={[s.outlet.latitude, s.outlet.longitude]}
                  icon={makePinIcon(String(i + 1), '#1d4ed8')}
                >
                  <Popup>
                    <div className="text-xs space-y-1">
                      <div className="font-bold">
                        #{i + 1} {displayOutletName(s.outlet.outlet_name)}
                      </div>
                      <div className="text-slate-500">
                        {s.outlet_code} · {s.outlet.town}
                      </div>
                      <div>Leg: {s.leg_distance_km ?? '—'} km</div>
                      <Link
                        to={`/bdm/visit/${s.outlet_code}`}
                        className="inline-block rounded bg-brand-700 px-2 py-1 text-[11px] font-semibold text-white"
                      >
                        Start Visit →
                      </Link>
                    </div>
                  </Popup>
                </Marker>
              ))}

            {plan?.route_geometry && plan.route_geometry.length >= 2 && (
              <Polyline positions={plan.route_geometry} pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.85 }} />
            )}
          </MapContainer>

          {/* Floating Map Legend Badge */}
          <div className="absolute left-3 top-3 z-[400] flex flex-wrap items-center gap-2 rounded-xl bg-white/95 backdrop-blur border border-slate-200 px-3 py-1.5 shadow text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
              <Navigation className="h-3.5 w-3.5" /> SIMULATED START
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-700">
              <strong>{plan?.total_distance_km != null ? `${plan.total_distance_km} km` : 'No route'}</strong>{' '}
              <span className="text-slate-400">({plan?.route_method === 'osrm' ? 'OSRM road' : 'Haversine'})</span>
            </span>
          </div>
        </div>

        {/* RIGHT: Calendar Strip + Remaining Visit Stops + Optimize Button (Image 2 & 3 style) */}
        <div className={`${mobileTab === 'route' ? 'flex' : 'hidden'} lg:flex lg:col-span-5 xl:col-span-4 flex-col bg-white lg:h-full min-h-0`}>
          {/* Calendar Week Strip */}
          <div className="border-b border-slate-200 px-4 pt-3 pb-2.5">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h1 className="text-base font-bold text-slate-900">My Beat</h1>
                <p className="text-[11px] text-slate-500">
                  {remainingStops.length} remaining · {completedStops.length} completed today
                </p>
              </div>
              <button
                onClick={() => setShowAddDrawer((v) => !v)}
                className="hidden lg:inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
              >
                <Plus className="h-3.5 w-3.5" />
                {showAddDrawer ? 'Hide Add' : 'Add Stops'}
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {weekStrip.map((d) => {
                const hasFu = followUpDates.has(d.iso);
                return (
                  <Link
                    key={d.iso}
                    to="/bdm/follow-ups"
                    className={`rounded-xl py-1.5 text-[11px] transition ${
                      d.isToday ? 'bg-emerald-600 text-white font-bold shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <div className={`text-[9px] uppercase ${d.isToday ? 'text-emerald-100' : 'text-slate-400'}`}>{d.name}</div>
                    <div>{d.num}</div>
                    {hasFu && (
                      <div className={`mx-auto mt-0.5 h-1 w-1 rounded-full ${d.isToday ? 'bg-white' : 'bg-rose-500'}`} />
                    )}
                  </Link>
                );
              })}
            </div>
          </div>

          {error && <div className="px-4 pt-2"><NoticeBanner tone="rose">{error}</NoticeBanner></div>}
          {msg && <div className="px-4 pt-2"><NoticeBanner tone="emerald">{msg}</NoticeBanner></div>}

          {/* Scrollable Remaining Route Stops */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 compact-scroll">
            {/* Start Location marker */}
            <div className="flex items-center gap-3 text-xs text-slate-500 pb-1 border-b border-dashed border-slate-200">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs shrink-0">
                S
              </div>
              <div>
                <div className="font-semibold text-slate-800">SIMULATED START LOCATION</div>
                <div className="text-[10px] text-slate-400">Near first planned outlet (demo only)</div>
              </div>
            </div>

            {remainingStops.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center space-y-2">
                <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-600" />
                <div className="text-xs font-semibold text-slate-800">
                  {completedStops.length > 0
                    ? `All ${completedStops.length} planned visits completed today!`
                    : 'No remaining stops in today’s beat'}
                </div>
                <p className="text-[11px] text-slate-500">
                  {completedStops.length > 0
                    ? 'Completed visits are automatically removed from this active list.'
                    : 'Add confirmed outlets from your territory to build your route.'}
                </p>
                <button
                  onClick={() => {
                    setShowAddDrawer(true);
                    setMobileTab('add');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Territory Outlets
                </button>
              </div>
            ) : (
              remainingStops.map((s, idx) => (
                <div
                  key={s.outlet_code}
                  className="rounded-xl border border-slate-200 bg-white p-3 hover:border-brand-300 transition space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
                      {idx + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {displayOutletName(s.outlet.outlet_name)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {s.outlet_code} · {s.outlet.town}
                        {s.leg_distance_km != null && (
                          <span className="text-brand-700 font-medium"> · {s.leg_distance_km} km</span>
                        )}
                      </div>
                      {(s.outlet.latitude == null || s.outlet.longitude == null) && (
                        <div className="text-[10px] text-amber-700 font-medium">Coordinates missing in source</div>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={() => moveRemaining(s.outlet_code, -1)}
                        disabled={idx === 0 || busy}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => moveRemaining(s.outlet_code, 1)}
                        disabled={idx === remainingStops.length - 1 || busy}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => toggleOutlet(s.outlet)}
                        disabled={busy}
                        className="rounded p-1 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pl-9">
                    <StatusBadge status={s.outlet.derived_status} size="xs" />
                    <Link
                      to={`/bdm/visit/${s.outlet_code}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-800"
                    >
                      <Play className="h-3 w-3" /> Start Visit
                    </Link>
                  </div>
                </div>
              ))
            )}

            {/* Collapsible completed today counter (removed from active queue) */}
            {completedStops.length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <button
                  onClick={() => setShowCompleted((v) => !v)}
                  className="flex w-full items-center justify-between rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Completed Today ({completedStops.length}) — removed from queue
                  </span>
                  <span className="text-[10px] underline">{showCompleted ? 'Hide' : 'Show'}</span>
                </button>
                {showCompleted && (
                  <div className="mt-1.5 space-y-1">
                    {completedStops.map((s) => (
                      <div key={s.outlet_code} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
                        <span className="line-through">{displayOutletName(s.outlet.outlet_name)}</span>
                        <span className="text-emerald-700 font-semibold text-[10px]">Submitted</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Desktop inline Add Stops drawer */}
            {showAddDrawer && (
              <div className="hidden lg:block rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 mt-2">
                <div className="text-xs font-bold text-slate-800">Add Outlets to Today’s Beat</div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={addSearch}
                    onChange={(e) => setAddSearch(e.target.value)}
                    placeholder="Search code, name, town..."
                    className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-2 text-xs"
                  />
                </div>
                <div className="max-h-52 overflow-y-auto divide-y divide-slate-200 compact-scroll">
                  {otherOutlets.slice(0, 20).map((o) => (
                    <div key={o.outlet_code} className="flex items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">{displayOutletName(o.outlet_name)}</div>
                        <div className="text-[10px] text-slate-500">{o.outlet_code} · {o.town}</div>
                      </div>
                      <button
                        onClick={() => toggleOutlet(o)}
                        disabled={busy}
                        className="rounded-md bg-brand-700 px-2 py-1 text-[10px] font-semibold text-white shrink-0"
                      >
                        + Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Sticky Bottom Action (Image 2 blue OPTIMIZE ROUTE button!) */}
          <div className="border-t border-slate-200 bg-slate-50 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Total distance:{' '}
                <strong className="text-slate-900">
                  {plan?.total_distance_km != null ? `${plan.total_distance_km} km` : '—'}
                </strong>
              </span>
              <span className="text-[10px] text-slate-400">
                {plan?.route_method === 'osrm' ? 'OSRM Road' : 'Haversine'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => persistDraft(selected, true)}
                disabled={busy || remainingStops.length < 2}
                className="flex items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
              >
                <Route className="h-3.5 w-3.5" />
                Nearest-Neighbour
              </button>
              <button
                onClick={confirmPlan}
                disabled={busy || selected.length === 0}
                className="rounded-xl bg-brand-600 py-2.5 text-xs font-bold uppercase tracking-wide text-white shadow hover:bg-brand-700 disabled:opacity-40"
              >
                {busy ? 'Calculating...' : 'Optimize Route'}
              </button>
            </div>
          </div>
        </div>

        {/* MOBILE Add Stops Tab */}
        <div className={`${mobileTab === 'add' ? 'block' : 'hidden'} lg:hidden p-4 space-y-3 bg-white`}>
          <h2 className="text-sm font-bold text-slate-900">Add Outlets to Beat</h2>
          {confirmedOutlets.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase text-emerald-700">Confirmed Available ({confirmedOutlets.length})</div>
              {confirmedOutlets.map((o) => (
                <div key={o.outlet_code} className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{displayOutletName(o.outlet_name)}</div>
                    <div className="text-[10px] text-slate-500">{o.outlet_code} · {o.town}</div>
                  </div>
                  <button onClick={() => toggleOutlet(o)} className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white">
                    + Add
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={addSearch}
              onChange={(e) => setAddSearch(e.target.value)}
              placeholder="Search territory outlets..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs"
            />
          </div>
          <div className="space-y-2">
            {otherOutlets.slice(0, 25).map((o) => (
              <div key={o.outlet_code} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
                <div className="min-w-0 flex-1 pr-2">
                  <div className="text-xs font-semibold text-slate-900 truncate">{displayOutletName(o.outlet_name)}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={o.derived_status} size="xs" />
                    <CallOutcomeBadge outcome={o.latest_call_outcome} />
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <PriorityBadge score={o.priority_score} />
                  <button
                    onClick={() => toggleOutlet(o)}
                    className="rounded-lg bg-brand-700 px-2.5 py-1.5 text-xs font-semibold text-white"
                  >
                    + Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
