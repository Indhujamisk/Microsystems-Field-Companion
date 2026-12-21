import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, MapPin, ShieldCheck } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { displayOutletName, formatDateTime } from '../../lib/formatters';
import { LoadingState, NoticeBanner } from '../../components/ui/Badges';
import ProtectedImage from '../../components/ui/ProtectedImage';

export default function VisitDetailPage() {
  const { visitId } = useParams();
  const navigate = useNavigate();
  const [visit, setVisit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get(`/management/visits/${visitId}`)
      .then((res) => setVisit(res.data))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [visitId]);

  if (loading) return <LoadingState label="Loading visit detail..." />;
  if (error || !visit) return <NoticeBanner tone="rose">{error || 'Visit not found.'}</NoticeBanner>;

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/management/visits')} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {visit.visit_code} — {displayOutletName(visit.outlet_name)}
          </h1>
          <p className="text-xs text-slate-500">
            {visit.outlet_code} · {visit.town} · {visit.outlet_type} · BDM: {visit.bdm_name} ({visit.bdm_code})
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card space-y-1 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-slate-700">
            <Clock className="h-4 w-4 text-brand-700" /> Timing (Backend Authoritative)
          </div>
          <div>Check-in: <strong>{formatDateTime(visit.check_in_time)}</strong></div>
          <div>Check-out: <strong>{formatDateTime(visit.check_out_time)}</strong></div>
          <div>Duration: <strong>{visit.duration_minutes != null ? `${visit.duration_minutes.toFixed(2)} mins` : 'Draft in progress'}</strong></div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card space-y-1 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-slate-700">
            <MapPin className="h-4 w-4 text-brand-700" /> Location
          </div>
          <div>Status: <strong>{visit.location_status}</strong></div>
          <div>Coords: <strong className="font-mono">{visit.check_in_lat != null ? `${visit.check_in_lat.toFixed(5)}, ${visit.check_in_lng.toFixed(5)}` : 'Not captured'}</strong></div>
          <div>GPS Accuracy: <strong>{visit.gps_accuracy_m != null ? `±${visit.gps_accuracy_m}m` : 'Unavailable'}</strong></div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card space-y-1 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-slate-700">
            <ShieldCheck className="h-4 w-4 text-emerald-600" /> Verification &amp; Status
          </div>
          <div>Mode: <strong>{visit.verification_mode}</strong></div>
          <div>OTP Status: <strong>{visit.verification_status}</strong></div>
          <div>Submission: <strong className="uppercase">{visit.status}</strong></div>
        </div>
      </div>

      <NoticeBanner tone="amber">
        Verification status reflects MVP demonstration OTP only (not real SMS owner verification). Photo status is “Demo evidence uploaded” (not AI or owner verified).
      </NoticeBanner>

      {/* Five checklist responses */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Five-Question Conversation Checklist</h2>
        {visit.checklist_responses.length === 0 ? (
          <p className="text-xs text-slate-500">No checklist responses submitted yet.</p>
        ) : (
          <div className="space-y-2.5">
            {visit.checklist_responses.map((r) => (
              <div key={r.question_order} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="font-semibold text-brand-800">Q{r.question_order}: {r.question_text_snapshot}</div>
                <div className="mt-1 text-slate-800 font-medium">{r.response_text || '—'}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Uploaded photo evidence */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Uploaded Photo Evidence</h2>
        {visit.attachments.length === 0 ? (
          <p className="text-xs text-rose-600">No evidence photo uploaded.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {visit.attachments.map((att) => (
              <div key={att.id} className="space-y-2">
                <ProtectedImage
                  src={att.download_url}
                  alt={att.original_filename}
                  className="h-64 w-full rounded-xl object-cover border border-slate-200"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span className="font-semibold text-amber-800">{att.verification_label}</span>
                  <span>{att.original_filename} ({Math.round(att.file_size_bytes / 1024)} KB)</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
