import { useEffect, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import api, { extractErrorMessage } from '../../lib/api';
import { STATUS_STYLES, displayOutletName, formatINRCompact } from '../../lib/formatters';
import { LoadingState, NoticeBanner, StatusBadge } from '../../components/ui/Badges';
import FilterBar from '../../components/management/FilterBar';

export default function TerritoryMapPage() {
  const [filters, setFilters] = useState({});
  const [data, setData] = useState(null);
  const [showVisits, setShowVisits] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
    api
      .get('/management/territory-map', { params })
      .then((res) => setData(res.data))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [filters]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Territory Map</h1>
          <p className="text-xs text-slate-500">Tamil Nadu outlet locations colour-coded by derived status · recorded visit check-ins shown separately.</p>
        </div>
        <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer">
          <input type="checkbox" checked={showVisits} onChange={(e) => setShowVisits(e.target.checked)} />
          Show recorded visit GPS check-ins
        </label>
      </div>

      <FilterBar filters={filters} onChange={setFilters} />

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs">
        <span className="font-semibold text-slate-600">Legend:</span>
        {['ACTIVE', 'DORMANT', 'INACTIVE', 'HOLD', 'UNCLASSIFIED'].map((st) => (
          <span key={st} className="inline-flex items-center gap-1.5 text-slate-700">
            <span className="h-3 w-3 rounded-full" style={{ backgroundColor: STATUS_STYLES[st].hex }} />
            {st}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 text-slate-700 pl-2 border-l border-slate-200">
          <span className="h-3 w-3 rounded-full border-2 border-blue-900 bg-sky-400" />
          Recorded App Visit Check-in
        </span>
      </div>

      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      {loading ? (
        <LoadingState label="Plotting Tamil Nadu outlets..." />
      ) : data ? (
        <>
          <div className="h-[540px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
            <MapContainer center={[10.85, 78.65]} zoom={7} className="h-full w-full">
              <TileLayer
                attribution='&copy; OpenStreetMap contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {data.outlets.map((o) => (
                <CircleMarker
                  key={o.outlet_code}
                  center={[o.latitude, o.longitude]}
                  radius={6}
                  pathOptions={{
                    color: '#fff',
                    weight: 1,
                    fillColor: STATUS_STYLES[o.derived_status]?.hex || '#64748b',
                    fillOpacity: 0.88,
                  }}
                >
                  <Popup>
                    <div className="w-56 space-y-1 text-xs">
                      <div className="font-bold text-slate-900">{displayOutletName(o.outlet_name)}</div>
                      <div className="font-mono text-[10px] text-slate-500">{o.outlet_code} · {o.town}</div>
                      <div><StatusBadge status={o.derived_status} size="xs" /></div>
                      <div>Original status: <strong>{o.original_status || 'Missing'}</strong></div>
                      <div>Owner: <strong>{o.owner_name || '—'}</strong></div>
                      <div>Phone: <strong className="font-mono">{o.phone || 'Missing'}</strong></div>
                      <div>Type: {o.outlet_type}</div>
                      <div>6M Billing: <strong>{o.billing_months_count > 0 ? `${formatINRCompact(o.total_billing_value)} (${o.billing_months_count} mo)` : 'No records'}</strong></div>
                      <div>Last Visit: {o.last_visit_date || 'Never'}</div>
                      <div>Assigned BDM: {o.assigned_bdm_name} ({o.assigned_bdm_code})</div>
                    </div>
                  </Popup>
                </CircleMarker>
              ))}

              {showVisits &&
                data.recorded_visit_locations.map((v) => (
                  <CircleMarker
                    key={`visit-${v.visit_id}`}
                    center={[v.lat, v.lng]}
                    radius={8}
                    pathOptions={{ color: '#1e3a8a', weight: 2.5, fillColor: '#38bdf8', fillOpacity: 0.9 }}
                  >
                    <Popup>
                      <div className="text-xs space-y-0.5">
                        <div className="font-bold text-brand-800">Recorded Visit Check-in</div>
                        <div className="font-mono">{v.visit_code} ({v.outlet_code})</div>
                        <div>Date: {v.visit_date} · BDM: {v.bdm_code}</div>
                        <div>GPS accuracy: <strong>{v.gps_accuracy_m != null ? `±${v.gps_accuracy_m}m` : 'Unavailable'}</strong></div>
                        <div>Verification: {v.verification_status}</div>
                      </div>
                    </Popup>
                  </CircleMarker>
                ))}
            </MapContainer>
          </div>

          <NoticeBanner tone="amber">
            {data.outlets.length} outlets plotted · <strong>{data.missing_coordinates_count}</strong> outlets have missing coordinates and are excluded (never fabricated). {data.recorded_visit_locations.length} recorded visit check-in(s) shown. {data.disclaimer}
          </NoticeBanner>
        </>
      ) : null}
    </div>
  );
}
