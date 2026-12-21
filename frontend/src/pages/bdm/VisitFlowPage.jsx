import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  KeyRound,
  MapPin,
  MapPinOff,
  ShieldAlert,
  ShieldCheck,
  Upload,
  WifiOff,
} from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { saveOfflineDraft } from '../../lib/offlineDb';
import { useAuth } from '../../context/AuthContext';
import { displayOutletName, formatDateTime, formatINR } from '../../lib/formatters';
import { LoadingState, NoticeBanner, StatusBadge } from '../../components/ui/Badges';
import ProtectedImage from '../../components/ui/ProtectedImage';

function captureGeolocation() {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      resolve({ status: 'unavailable', lat: null, lng: null, accuracy: null, note: 'Geolocation API not supported on this device.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          status: 'captured',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy * 10) / 10,
          note: null,
        });
      },
      (err) => {
        const denied = err.code === 1;
        resolve({
          status: denied ? 'denied' : 'unavailable',
          lat: null,
          lng: null,
          accuracy: null,
          note: denied
            ? 'Location permission denied — coordinates intentionally not fabricated.'
            : 'GPS signal unavailable — coordinates intentionally not fabricated.',
        });
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 0 }
    );
  });
}

export default function VisitFlowPage() {
  const { outletCode } = useParams();
  const navigate = useNavigate();
  const { refreshPendingCount } = useAuth();

  const [step, setStep] = useState(1); // 1 = Briefing, 2 = Demo OTP, 3 = 5-Q Checklist, 4 = Submitted
  const [briefing, setBriefing] = useState(null);
  const [visit, setVisit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  // Check-in metadata
  const [visitPurpose, setVisitPurpose] = useState('Planned visit');
  const [localDraftId] = useState(() => `draft_${outletCode}_${Date.now()}`);
  const [offlineMode, setOfflineMode] = useState(false);
  const [locationInfo, setLocationInfo] = useState(null);

  // Page 2 Demo OTP state
  const [otpInput, setOtpInput] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpStatus, setOtpStatus] = useState('pending'); // pending | demo_verified
  const [otpError, setOtpError] = useState('');

  // Page 3 Checklist state
  const fileInputRef = useRef(null);
  const [evidenceFile, setEvidenceFile] = useState(null);
  const [evidencePreview, setEvidencePreview] = useState(null);
  const [uploadedAttachment, setUploadedAttachment] = useState(null);
  const [uploadBusy, setUploadBusy] = useState(false);

  const [q2Answer, setQ2Answer] = useState('');
  const [q2OtherText, setQ2OtherText] = useState('');
  const [q3Answers, setQ3Answers] = useState([]);
  const [q3OtherText, setQ3OtherText] = useState('');
  const [q4Answers, setQ4Answers] = useState([]);
  const [q4OtherText, setQ4OtherText] = useState('');
  const [nextAction, setNextAction] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState(null);
  const [savedOfflineNotice, setSavedOfflineNotice] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError('');
    api
      .get(`/outlets/${outletCode}/briefing`)
      .then((res) => setBriefing(res.data))
      .catch((err) => setError(extractErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [outletCode]);

  // Trigger check-in when BDM clicks "Start Visit"
  const handleStartVisit = async () => {
    setStarting(true);
    setError('');
    const loc = await captureGeolocation();
    setLocationInfo(loc);

    const payload = {
      outlet_code: outletCode,
      purpose: visitPurpose,
      check_in_lat: loc.lat,
      check_in_lng: loc.lng,
      gps_accuracy_m: loc.accuracy,
      location_status: loc.status,
      location_note: loc.note,
      client_sync_id: localDraftId,
    };

    try {
      const res = await api.post('/visits/start', payload);
      setVisit(res.data);
      setOfflineMode(false);
      setStep(2);
    } catch (err) {
      if (!navigator.onLine || !err.response) {
        // Save offline draft safely in IndexedDB
        await saveOfflineDraft({
          local_id: localDraftId,
          outlet_code: outletCode,
          outlet_name: briefing?.outlet?.outlet_name || outletCode,
          purpose: visitPurpose,
          check_in_time: new Date().toISOString(),
          check_in_lat: loc.lat,
          check_in_lng: loc.lng,
          gps_accuracy_m: loc.accuracy,
          location_status: loc.status,
          location_note: loc.note,
          ready_to_submit: false,
          sync_status: 'pending_sync',
        });
        await refreshPendingCount();
        setOfflineMode(true);
        setStep(2);
      } else {
        setError(extractErrorMessage(err));
      }
    } finally {
      setStarting(false);
    }
  };

  // Page 2 Demo OTP verification
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setOtpError('');
    if (!otpInput.trim()) {
      setOtpError('Enter the demonstration OTP code.');
      return;
    }
    if (offlineMode || !visit) {
      // Offline demo check deferred until sync
      setOtpStatus('demo_verified');
      return;
    }
    setOtpBusy(true);
    try {
      await api.post(`/visits/${visit.id}/verify-otp`, { otp_code: otpInput.trim() });
      setOtpStatus('demo_verified');
    } catch (err) {
      setOtpError(extractErrorMessage(err));
    } finally {
      setOtpBusy(false);
    }
  };

  // Page 3 Question 1 Photo upload
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Only JPEG, PNG, and WebP photos are allowed.');
      return;
    }
    setError('');
    setEvidenceFile(file);
    setEvidencePreview(URL.createObjectURL(file));

    if (offlineMode || !visit) {
      setUploadedAttachment({ original_filename: file.name, verification_label: 'Queued offline (Pending Sync)' });
      return;
    }

    setUploadBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post(`/visits/${visit.id}/evidence`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setUploadedAttachment(res.data);
    } catch (err) {
      if (!navigator.onLine || !err.response) {
        setUploadedAttachment({ original_filename: file.name, verification_label: 'Queued offline (Pending Sync)' });
      } else {
        setError(extractErrorMessage(err));
      }
    } finally {
      setUploadBusy(false);
    }
  };

  const toggleMulti = (val, current, setter) => {
    if (current.includes(val)) setter(current.filter((x) => x !== val));
    else setter([...current, val]);
  };

  // Submit Visit (backend computes authoritative check_out_time & duration_minutes!)
  const handleSubmitVisit = async (e) => {
    e.preventDefault();
    setError('');

    if (!evidenceFile && !uploadedAttachment) {
      setError('Question 1 requires uploading a stock/product photo (JPEG, PNG, or WebP).');
      return;
    }
    if (!q2Answer) {
      setError('Please answer Question 2 (demand and availability).');
      return;
    }
    if (q3Answers.length === 0) {
      setError('Please select at least one option for Question 3.');
      return;
    }
    if (q4Answers.length === 0) {
      setError('Please select at least one option for Question 4.');
      return;
    }
    if (nextAction.trim().length < 5) {
      setError('Please enter a short sentence for Question 5 (Agreed next action).');
      return;
    }

    const hasOther = (arr) => arr.some((x) => x.toLowerCase().includes('other'));
    const formatWithOther = (arr, otherTxt) =>
      arr
        .map((x) => (x.toLowerCase().includes('other') && otherTxt.trim() ? `${x}: ${otherTxt.trim()}` : x))
        .join(', ');

    const q2Final = q2Answer.toLowerCase().includes('other') && q2OtherText.trim()
      ? `${q2Answer}: ${q2OtherText.trim()}`
      : q2Answer;

    if (hasOther(q3Answers) && !q3OtherText.trim()) {
      setError('Please specify details in the line under "Other" for Question 3.');
      return;
    }
    if (hasOther(q4Answers) && !q4OtherText.trim()) {
      setError('Please specify details in the line under "Other" for Question 4.');
      return;
    }

    const templateQuestions = briefing?.checklist_template?.questions || [];
    const getQ = (order) => templateQuestions.find((q) => q.question_order === order);

    const responsesPayload = [
      {
        question_order: 2,
        question_id: getQ(2)?.id || null,
        question_text_snapshot: getQ(2)?.question_text || 'Demand and availability',
        response_text: q2Final,
        response_options: [q2Final],
      },
      {
        question_order: 3,
        question_id: getQ(3)?.id || null,
        question_text_snapshot: getQ(3)?.question_text || 'Factors affecting sales',
        response_text: formatWithOther(q3Answers, q3OtherText),
        response_options: q3Answers.map((x) => (x.toLowerCase().includes('other') && q3OtherText.trim() ? `${x}: ${q3OtherText.trim()}` : x)),
      },
      {
        question_order: 4,
        question_id: getQ(4)?.id || null,
        question_text_snapshot: getQ(4)?.question_text || 'Support or commercial action required',
        response_text: formatWithOther(q4Answers, q4OtherText),
        response_options: q4Answers.map((x) => (x.toLowerCase().includes('other') && q4OtherText.trim() ? `${x}: ${q4OtherText.trim()}` : x)),
      },
    ];

    setSubmitBusy(true);
    try {
      if (offlineMode || !visit || !navigator.onLine) {
        throw new Error('OFFLINE_SAVE');
      }
      const res = await api.post(`/visits/${visit.id}/submit`, {
        responses: responsesPayload,
        agreed_next_action: nextAction.trim(),
        next_action_due_date: dueDate || null,
        purpose: visitPurpose,
      });
      setSubmittedRecord(res.data);
      setStep(4);
    } catch (err) {
      if (err.message === 'OFFLINE_SAVE' || !navigator.onLine || !err.response) {
        await saveOfflineDraft({
          local_id: localDraftId,
          server_visit_id: visit?.id || null,
          outlet_code: outletCode,
          outlet_name: briefing?.outlet?.outlet_name || outletCode,
          purpose: visitPurpose,
          check_in_lat: locationInfo?.lat ?? null,
          check_in_lng: locationInfo?.lng ?? null,
          gps_accuracy_m: locationInfo?.accuracy ?? null,
          location_status: locationInfo?.status || 'unavailable',
          location_note: locationInfo?.note || null,
          otp_code: otpInput.trim(),
          verification_status: 'pending',
          evidence_blob: evidenceFile || null,
          evidence_filename: evidenceFile?.name || 'evidence.jpg',
          evidence_uploaded: Boolean(uploadedAttachment?.id),
          responses: responsesPayload,
          agreed_next_action: nextAction.trim(),
          next_action_due_date: dueDate || null,
          ready_to_submit: true,
          sync_status: 'pending_sync',
        });
        await refreshPendingCount();
        setSavedOfflineNotice(true);
        setStep(4);
      } else {
        setError(extractErrorMessage(err));
      }
    } finally {
      setSubmitBusy(false);
    }
  };

  if (loading) return <LoadingState label="Loading outlet briefing..." />;
  if (!briefing) return <NoticeBanner tone="rose">{error || 'Outlet briefing unavailable.'}</NoticeBanner>;

  const { groups, checklist_template } = briefing;
  const q2 = checklist_template?.questions?.find((q) => q.question_order === 2);
  const q3 = checklist_template?.questions?.find((q) => q.question_order === 3);
  const q4 = checklist_template?.questions?.find((q) => q.question_order === 4);
  const q1 = checklist_template?.questions?.find((q) => q.question_order === 1);
  const q5 = checklist_template?.questions?.find((q) => q.question_order === 5);

  return (
    <div className="space-y-4">
      {/* Header + Stepper */}
      <div className="flex items-center gap-2">
        <button onClick={() => navigate(-1)} className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600">
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-bold text-slate-900 truncate">{displayOutletName(groups.identity.outlet_name)}</h1>
          <p className="text-[11px] text-slate-500">
            {groups.identity.outlet_code} · {groups.identity.town} · {groups.identity.outlet_type}
          </p>
        </div>
      </div>

      {/* 3-Step Indicator */}
      {step < 4 && (
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { n: 1, label: '1. Briefing' },
            { n: 2, label: '2. Demo OTP' },
            { n: 3, label: '3. Checklist' },
          ].map(({ n, label }) => (
            <div
              key={n}
              className={`rounded-lg py-1.5 text-center text-[11px] font-semibold border ${
                step === n
                  ? 'border-brand-600 bg-brand-700 text-white'
                  : step > n
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-white text-slate-400'
              }`}
            >
              {label}
            </div>
          ))}
        </div>
      )}

      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      {/* Image 5 inspired compact Check-in / Duration / GPS Acc. strip */}
      {visit && step < 4 && (
        <div className="rounded-2xl border border-blue-200 bg-white p-3 shadow-card space-y-2">
          <div className="flex items-center justify-between text-xs text-brand-800 bg-blue-50 rounded-xl px-3 py-2">
            <span className="font-semibold">Checked in — {displayOutletName(groups.identity.outlet_name)}</span>
            <span className="font-mono text-[10px]">{visit.visit_code}</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 py-1.5 px-2">
              <div className="text-xs font-bold text-slate-900">
                {new Date(visit.check_in_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </div>
              <div className="text-[9px] uppercase font-semibold text-slate-400">Check-in</div>
            </div>
            <div className="rounded-lg bg-slate-50 py-1.5 px-2">
              <div className="text-xs font-bold text-amber-700">Live</div>
              <div className="text-[9px] uppercase font-semibold text-slate-400">Duration</div>
            </div>
            <div className="rounded-lg bg-slate-50 py-1.5 px-2">
              <div className={`text-xs font-bold ${visit.location_status === 'captured' ? 'text-emerald-700' : 'text-amber-700'}`}>
                {visit.location_status === 'captured' ? `±${visit.gps_accuracy_m ?? '?'}m` : visit.location_status}
              </div>
              <div className="text-[9px] uppercase font-semibold text-slate-400">GPS Acc.</div>
            </div>
          </div>
        </div>
      )}

      {offlineMode && step < 4 && (
        <NoticeBanner tone="amber">
          <span className="inline-flex items-center gap-1 font-semibold">
            <WifiOff className="h-3.5 w-3.5" /> Offline Draft Active:
          </span>{' '}
          Your visit is saved locally in IndexedDB and will be marked <strong>Pending Sync</strong> until confirmed by the server.
        </NoticeBanner>
      )}

      {/* ==================== PAGE 1 — OUTLET BRIEFING ==================== */}
      {step === 1 && (
        <div className="space-y-3">
          {/* Group 1: Outlet identity and type */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">1. Outlet Identity &amp; Type</h2>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <div><span className="text-slate-500">Code:</span> <strong className="font-mono">{groups.identity.outlet_code}</strong></div>
              <div><span className="text-slate-500">Type:</span> <strong>{groups.identity.outlet_type}</strong></div>
              <div><span className="text-slate-500">Owner:</span> <strong>{groups.identity.owner_name || '—'}</strong></div>
              <div><span className="text-slate-500">Phone:</span> <strong className="font-mono">{groups.identity.phone || 'Missing'}</strong></div>
              <div><span className="text-slate-500">Town:</span> <strong>{groups.identity.town}</strong></div>
              <div><span className="text-slate-500">Onboarded:</span> <strong>{groups.identity.onboarded_date || '—'}</strong></div>
            </div>
          </section>

          {/* Group 2: Original vs Derived Status */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">2. Original &amp; Derived Status</h2>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={groups.status.derived_status} />
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-700">
                Original Status: <strong>{groups.status.original_status || 'Missing in source'}</strong>
              </span>
              <span className="text-[11px] text-slate-500">
                Calc date: {groups.status.status_calculation_date || '—'} ({groups.status.status_rule_version})
              </span>
            </div>
            <p className="text-xs text-slate-700">{groups.status.derived_status_reason}</p>
            <p className="text-[10px] text-slate-500">{groups.status.disclaimer}</p>
          </section>

          {/* Group 3: Credit Terms */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">3. Credit Terms</h2>
            <div className="mt-1 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900">{groups.credit_terms.label}</span>
              <span className="text-slate-400">Raw source: {groups.credit_terms.raw || 'blank'}</span>
            </div>
          </section>

          {/* Group 4: Six-Month Billing Table (chronological, missing ≠ zero) */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">4. Six-Month Billing History</h2>
              <span className="text-[10px] text-slate-400">Chronological · Read-only</span>
            </div>
            <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 compact-scroll">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Month</th>
                    <th className="px-3 py-2 text-right">Billing Value</th>
                    <th className="px-3 py-2 text-right">Units</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {groups.billing_six_months.map((row) => (
                    <tr key={row.month} className={row.has_record ? 'bg-white' : 'bg-slate-50/70 text-slate-400'}>
                      <td className="px-3 py-2 font-mono">{row.month}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {row.has_record ? formatINR(row.value) : <span className="italic">No record</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {row.has_record ? row.units : <span className="italic">Missing</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-slate-500">
              “No record / Missing” indicates no billing row exists for that month — distinct from ₹0 / 0 units. Billed units do not prove physical stock receipt.
            </p>
          </section>

          {/* Group 5: Historical Visit Remarks */}
          <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">5. Previous Visits &amp; Remarks</h2>
            {groups.historical_remarks.length === 0 ? (
              <p className="text-xs text-slate-500">No historical visit records found for this outlet.</p>
            ) : (
              <div className="space-y-2">
                {groups.historical_remarks.slice(0, 3).map((hv) => (
                  <div key={hv.visit_id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">{hv.purpose || 'Purpose not recorded'}</span>
                      <span className="font-mono text-[10px] text-slate-400">{hv.visit_id} · {hv.visit_date}</span>
                    </div>
                    <p className="text-slate-600">
                      Remarks: <strong>{hv.remarks || 'None recorded'}</strong>
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Duration: {hv.duration_mins != null ? `${hv.duration_mins} mins` : 'Unavailable'} · BDM: {hv.bdm_name}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Visit Purpose selector + Start Visit Check-in button */}
          <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-3.5 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Visit Purpose</label>
              <select
                value={visitPurpose}
                onChange={(e) => setVisitPurpose(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="Planned visit">Planned visit</option>
                <option value="Follow up">Follow up</option>
                <option value="Stock check">Stock check</option>
                <option value="Order discussion">Order discussion</option>
                <option value="Collection">Collection</option>
                <option value="Reactivation visit">Reactivation visit</option>
              </select>
            </div>
            <button
              onClick={handleStartVisit}
              disabled={starting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-700 py-3.5 text-sm font-bold text-white shadow hover:bg-brand-800 disabled:opacity-60"
            >
              {starting ? 'Recording check-in & GPS...' : 'Start Visit & Continue'}
              <ArrowRight className="h-4 w-4" />
            </button>
            <p className="text-center text-[10px] text-slate-500">
              Requests GPS location permission. If denied, records “unavailable” without fabricating coordinates.
            </p>
          </div>
        </div>
      )}

      {/* ==================== PAGE 2 — OWNER OTP DEMONSTRATION ==================== */}
      {step === 2 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Owner OTP Demonstration</h2>
              <p className="text-xs text-slate-500">MVP Backend-Controlled Verification Step</p>
            </div>
          </div>

          <NoticeBanner tone="amber">
            <span className="inline-flex items-center gap-1 font-semibold">
              <ShieldAlert className="h-3.5 w-3.5" /> Demonstration Only:
            </span>{' '}
            For this MVP, a backend-controlled fixed demo OTP (<strong>246810</strong>) is validated. The actual outlet owner did <strong>not</strong> receive an SMS OTP. Code is structured for a future SMS/OTP gateway.
          </NoticeBanner>

          {otpStatus === 'demo_verified' ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <ShieldCheck className="h-6 w-6 text-emerald-600 shrink-0" />
                <div>
                  <div className="text-sm font-bold text-emerald-800">Demo verified</div>
                  <div className="text-xs text-emerald-700">
                    Stored as <code>verification_mode = demo</code>, <code>verification_status = demo_verified</code>.
                  </div>
                </div>
              </div>

              <button
                onClick={() => setStep(3)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-700 py-3.5 text-sm font-bold text-white hover:bg-brand-800"
              >
                Continue to 5-Question Checklist
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              {otpError && <NoticeBanner tone="rose">{otpError}</NoticeBanner>}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Enter Demonstration OTP</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="Enter demo OTP (246810)"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center font-mono text-lg tracking-widest"
                />
              </div>
              <button
                type="submit"
                disabled={otpBusy}
                className="w-full rounded-xl bg-brand-700 py-3 text-sm font-bold text-white hover:bg-brand-800 disabled:opacity-60"
              >
                {otpBusy ? 'Validating with backend...' : 'Verify Demo OTP'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* ==================== PAGE 3 — FIVE-QUESTION CHECKLIST ==================== */}
      {step === 3 && (
        <form onSubmit={handleSubmitVisit} className="space-y-4">
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] text-blue-900">
            Template: <strong>{checklist_template?.name}</strong> (editable by Admin per outlet type · max 5 questions).
          </div>

          {/* Q1 — Mandatory Photo Evidence */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700">Question 1 of 5 · Mandatory</span>
                <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
                  {q1?.question_text || 'Upload a photo showing iPhone models, variants, stock, order sheet, or billing document.'}
                </h3>
              </div>
              <Camera className="h-5 w-5 text-slate-400 shrink-0" />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadBusy}
              className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/40 py-4 text-sm font-semibold text-brand-700 hover:bg-brand-50"
            >
              <Upload className="h-4 w-4" />
              {uploadBusy ? 'Uploading...' : uploadedAttachment ? 'Replace Photo Evidence' : 'Capture / Upload Photo (JPEG, PNG, WebP)'}
            </button>

            {evidencePreview && (
              <div className="space-y-2">
                <img src={evidencePreview} alt="Evidence preview" className="h-48 w-full rounded-xl object-cover border border-slate-200" />
                <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
                  <span className="font-semibold">
                    {uploadedAttachment?.verification_label || 'Demo evidence uploaded'}
                  </span>
                  <span className="text-[10px]">Not AI or owner verified</span>
                </div>
              </div>
            )}
          </section>

          {/* Q2 — Single Select */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card space-y-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700">Question 2 of 5 · Select one</span>
            <h3 className="text-sm font-semibold text-slate-900">{q2?.question_text}</h3>
            <div className="grid grid-cols-1 gap-2">
              {(q2?.options || ['High demand', 'Moderate demand', 'Low demand', 'Frequently out of stock', 'Adequate stock']).map((opt) => (
                <div key={opt}>
                  <button
                    type="button"
                    onClick={() => setQ2Answer(opt)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition ${
                      q2Answer === opt
                        ? 'border-brand-600 bg-brand-50 text-brand-800'
                        : 'border-slate-200 bg-slate-50/50 text-slate-700'
                    }`}
                  >
                    {opt}
                  </button>
                  {q2Answer === opt && opt.toLowerCase().includes('other') && (
                    <input
                      type="text"
                      value={q2OtherText}
                      onChange={(e) => setQ2OtherText(e.target.value)}
                      placeholder="Please specify other details..."
                      className="mt-1.5 w-full border-0 border-b-2 border-brand-500 bg-brand-50/30 px-2 py-2 text-xs text-slate-900 focus:ring-0"
                    />
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Q3 — Multi Select */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card space-y-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700">Question 3 of 5 · Select all that apply</span>
            <h3 className="text-sm font-semibold text-slate-900">{q3?.question_text}</h3>
            <div className="flex flex-wrap gap-2">
              {(q3?.options || ['Customer demand', 'Pricing', 'Stock availability', 'Competition', 'Product awareness', 'Payment issues', 'Other']).map((opt) => {
                const active = q3Answers.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => toggleMulti(opt, q3Answers, setQ3Answers)}
                    className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-brand-600 bg-brand-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {q3Answers.some((x) => x.toLowerCase().includes('other')) && (
              <div className="pt-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-brand-700">Specify Other</label>
                <input
                  type="text"
                  value={q3OtherText}
                  onChange={(e) => setQ3OtherText(e.target.value)}
                  placeholder="Write what else is affecting sales..."
                  className="mt-1 w-full border-0 border-b-2 border-brand-500 bg-brand-50/30 px-2 py-2 text-sm text-slate-900 focus:ring-0"
                />
              </div>
            )}
          </section>

          {/* Q4 — Multi Select */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card space-y-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700">Question 4 of 5 · Select all that apply</span>
            <h3 className="text-sm font-semibold text-slate-900">{q4?.question_text}</h3>
            <div className="flex flex-wrap gap-2">
              {(q4?.options || ['Stock replenishment', 'Payment discussion', 'Credit support discussion', 'Sales support', 'Display or promotional support', 'Next order discussion', 'No immediate support required']).map((opt) => {
                const active = q4Answers.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => toggleMulti(opt, q4Answers, setQ4Answers)}
                    className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'border-brand-600 bg-brand-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {q4Answers.some((x) => x.toLowerCase().includes('other')) && (
              <div className="pt-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-brand-700">Specify Other</label>
                <input
                  type="text"
                  value={q4OtherText}
                  onChange={(e) => setQ4OtherText(e.target.value)}
                  placeholder="Write what other support is required..."
                  className="mt-1 w-full border-0 border-b-2 border-brand-500 bg-brand-50/30 px-2 py-2 text-sm text-slate-900 focus:ring-0"
                />
              </div>
            )}
          </section>

          {/* Q5 — Agreed next action */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card space-y-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-brand-700">Question 5 of 5 · Required short sentence</span>
            <h3 className="text-sm font-semibold text-slate-900">{q5?.question_text || 'Agreed next action'}</h3>
            <textarea
              rows={2}
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
              placeholder='e.g. "BDM will coordinate stock replenishment and follow up with the owner on Friday."'
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Optional Follow-up Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </section>

          <button
            type="submit"
            disabled={submitBusy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitBusy ? 'Submitting & calculating duration...' : 'Submit Visit & Check Out'}
          </button>
        </form>
      )}

      {/* ==================== STEP 4 — CONFIRMATION ==================== */}
      {step === 4 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card text-center space-y-4">
          {savedOfflineNotice ? (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <WifiOff className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">Saved as Pending Sync</h2>
              <p className="text-xs text-slate-600">
                Connectivity was unavailable. Your visit draft and evidence photo are safely preserved in IndexedDB. This visit is <strong>not</strong> marked completed until the backend confirms receipt.
              </p>
            </>
          ) : (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">Visit Submitted</h2>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-left text-xs space-y-1.5">
                <div className="flex justify-between"><span className="text-slate-500">Visit Code:</span> <strong className="font-mono">{submittedRecord?.visit_code}</strong></div>
                <div className="flex justify-between"><span className="text-slate-500">Check-in:</span> <strong>{formatDateTime(submittedRecord?.check_in_time)}</strong></div>
                <div className="flex justify-between"><span className="text-slate-500">Check-out:</span> <strong>{formatDateTime(submittedRecord?.check_out_time)}</strong></div>
                <div className="flex justify-between"><span className="text-slate-500">Duration (backend-computed):</span> <strong>{submittedRecord?.duration_minutes?.toFixed(2)} mins</strong></div>
                <div className="flex justify-between"><span className="text-slate-500">Verification:</span> <strong className="text-emerald-700">{submittedRecord?.verification_status} ({submittedRecord?.verification_mode})</strong></div>
                <div className="flex justify-between"><span className="text-slate-500">Evidence:</span> <strong>Demo evidence uploaded</strong></div>
              </div>
              {submittedRecord?.attachments?.[0] && (
                <ProtectedImage
                  src={submittedRecord.attachments[0].download_url}
                  alt="Uploaded evidence"
                  className="mx-auto h-40 w-full rounded-xl object-cover border border-slate-200"
                />
              )}
            </>
          )}

          <div className="grid grid-cols-2 gap-2 pt-2">
            <Link to="/bdm/visits" className="rounded-xl border border-slate-300 py-2.5 text-xs font-semibold text-slate-700">
              View Visits
            </Link>
            <Link to="/bdm/plan" className="rounded-xl bg-brand-700 py-2.5 text-xs font-semibold text-white">
              Back to Plan
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
