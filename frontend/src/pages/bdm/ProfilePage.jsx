import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Info, LogOut, ShieldCheck, UserCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { NoticeBanner } from '../../components/ui/Badges';

export default function ProfilePage() {
  const { user, logout, isOnline, pendingSyncCount } = useAuth();
  const navigate = useNavigate();
  const [installPrompt, setInstallPrompt] = useState(null);

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card flex items-center gap-3.5">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-brand-700">
          <UserCircle2 className="h-8 w-8" />
        </div>
        <div>
          <h1 className="text-base font-bold text-slate-900">{user?.full_name}</h1>
          <div className="text-xs text-slate-500">{user?.email}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-brand-50 px-2 py-0.5 text-[10px] font-bold uppercase text-brand-700">
              {user?.role}
            </span>
            {user?.bdm_code && (
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-mono text-slate-700">
                {user.bdm_code} · {user.territory}
              </span>
            )}
          </div>
        </div>
      </div>

      {installPrompt && (
        <button
          onClick={handleInstall}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-700 py-3 text-sm font-semibold text-white"
        >
          <Download className="h-4 w-4" />
          Install Microsystems Field App (PWA)
        </button>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card space-y-2 text-xs">
        <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Sync &amp; Connectivity
        </h2>
        <div className="flex justify-between">
          <span className="text-slate-500">Network status:</span>
          <strong className={isOnline ? 'text-emerald-700' : 'text-amber-700'}>{isOnline ? 'Online' : 'Offline'}</strong>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Pending offline drafts:</span>
          <strong>{pendingSyncCount}</strong>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card space-y-2 text-xs text-slate-600">
        <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
          <Info className="h-4 w-4 text-brand-700" />
          Prototype Scoring &amp; Status Rules
        </h2>
        <p>
          <strong>Priority formula:</strong> <code>P = 30B + 25D + 20F + 15N + 10R</code>. B = billing decline, D = days since last visit, F = follow-up urgency, N = new/reactivation need, R = historical billing importance. Missing values are never invented; weights renormalise automatically.
        </p>
        <p>
          <strong>Derived status priority:</strong> 1. HOLD (&lt;2 months onboarded), 2. ACTIVE (both latest months billed &gt; 0 units), 3. INACTIVE (no billing in latest 4 consecutive months), 4. DORMANT (6-month history, no billing in latest 3, billed in month 4), 5. UNCLASSIFIED.
        </p>
      </div>

      <NoticeBanner tone="amber">
        All derived statuses, demo OTP verification, simulated start locations, and demo photo evidence labels are prototype assumptions — not official company records or SMS/AI verifications.
      </NoticeBanner>

      <button
        onClick={() => {
          logout();
          navigate('/login');
        }}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-3 text-sm font-semibold text-rose-700 hover:bg-rose-100"
      >
        <LogOut className="h-4 w-4" />
        Sign Out
      </button>
    </div>
  );
}
