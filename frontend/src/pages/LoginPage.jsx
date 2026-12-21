import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, KeyRound, ShieldCheck, Smartphone } from 'lucide-react';
import api, { extractErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { login, logout, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isSwitch = searchParams.get('switch') === '1';
  const [username, setUsername] = useState('bdm.madurai');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoInfo, setDemoInfo] = useState({ accounts: [], demo_password_hint: '' });

  useEffect(() => {
    if (isSwitch && user) {
      logout();
    } else if (user && !isSwitch) {
      navigate(user.role === 'bdm' ? '/bdm' : '/management', { replace: true });
    }
    api
      .get('/auth/demo-accounts')
      .then((res) => setDemoInfo(res.data))
      .catch(() => {});
  }, [user, isSwitch, logout, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedIn = await login(username.trim(), password);
      navigate(loggedIn.role === 'bdm' ? '/bdm' : '/management', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (acct) => {
    setUsername(acct.username);
    setPassword(demoInfo.demo_password_hint || '');
    setError('');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-800 text-lg font-bold text-white shadow-sm">
            MS
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Microsystems Field Sales</h1>
          <p className="mt-1 text-xs text-slate-500">
            Smart Field Sales &amp; Outlet Intelligence Platform · Tamil Nadu
          </p>
        </div>

        <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. bdm.madurai"
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-brand-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-brand-600"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-brand-700 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60 transition-colors"
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Passwords are stored as salted scrypt hashes.
          </div>
        </form>

        {/* Clearly labelled demo login section */}
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900">
              <KeyRound className="h-3.5 w-3.5" />
              Demo Evaluation Accounts
            </span>
            {demoInfo.demo_password_hint && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-mono text-amber-900">
                PW: {demoInfo.demo_password_hint}
              </span>
            )}
          </div>
          <p className="text-[11px] text-amber-800">
            Tap any account below to pre-fill credentials for prototype evaluation.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {demoInfo.accounts.map((acct) => (
              <button
                key={acct.username}
                type="button"
                onClick={() => fillDemo(acct)}
                className="rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-left hover:border-brand-400 hover:bg-brand-50/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-slate-900 truncate">{acct.username}</span>
                  <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-semibold uppercase text-slate-600">
                    {acct.role}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 truncate mt-0.5">
                  {acct.territory}
                </div>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-amber-800 pt-0.5">
            <Smartphone className="h-3 w-3 shrink-0" />
            <span>Tip: try <strong>bdm.madurai</strong> for the full BDM workflow (includes Meenakshi Traders OA0812).</span>
          </div>
        </div>
      </div>
    </div>
  );
}
