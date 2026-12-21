import { useEffect, useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import api, { extractErrorMessage } from '../../lib/api';
import { LoadingState, NoticeBanner } from '../../components/ui/Badges';

export default function UserManagementPage() {
  const [users, setUsers] = useState([]);
  const [bdms, setBdms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ username: '', email: '', full_name: '', password: '', role: 'bdm', bdm_code: '' });
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/users');
      setUsers(res.data.items);
      setBdms(res.data.bdms);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/admin/users', { ...form, bdm_code: form.role === 'bdm' ? form.bdm_code || null : null });
      setShowCreate(false);
      setForm({ username: '', email: '', full_name: '', password: '', role: 'bdm', bdm_code: '' });
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (u) => {
    try {
      await api.patch(`/admin/users/${u.id}`, { is_active: !u.is_active });
      await load();
    } catch (err) {
      setError(extractErrorMessage(err));
    }
  };

  if (loading) return <LoadingState label="Loading users..." />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">User Management</h1>
          <p className="text-xs text-slate-500">Admin control over BDM, Manager, and Admin accounts. Passwords are always scrypt-hashed.</p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-2 text-xs font-semibold text-white"
        >
          <UserPlus className="h-4 w-4" /> New User
        </button>
      </div>

      {error && <NoticeBanner tone="rose">{error}</NoticeBanner>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-3 py-2.5">Username</th>
              <th className="px-3 py-2.5">Name</th>
              <th className="px-3 py-2.5">Email</th>
              <th className="px-3 py-2.5">Role</th>
              <th className="px-3 py-2.5">Territory / BDM</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-3 py-2.5 font-mono font-semibold">{u.username}</td>
                <td className="px-3 py-2.5">{u.full_name}</td>
                <td className="px-3 py-2.5 text-slate-500">{u.email}</td>
                <td className="px-3 py-2.5 uppercase font-semibold text-[10px]">{u.role}</td>
                <td className="px-3 py-2.5">{u.territory ? `${u.territory} (${u.bdm_code})` : 'All'}</td>
                <td className="px-3 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${u.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                    {u.is_active ? 'Active' : 'Disabled'}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    onClick={() => toggleActive(u)}
                    className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50"
                  >
                    {u.is_active ? 'Disable' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleCreate} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Create User Account</h2>
              <button type="button" onClick={() => setShowCreate(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <input required placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input required placeholder="Full name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input required type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <input required type="password" minLength={6} placeholder="Password (min 6 chars)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
              <option value="bdm">BDM</option>
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </select>
            {form.role === 'bdm' && (
              <select value={form.bdm_code} onChange={(e) => setForm({ ...form, bdm_code: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                <option value="">Select BDM Territory</option>
                {bdms.map((b) => <option key={b.bdm_code} value={b.bdm_code}>{b.name} — {b.territory}</option>)}
              </select>
            )}
            <button type="submit" disabled={busy} className="w-full rounded-lg bg-brand-700 py-2.5 text-xs font-semibold text-white">
              {busy ? 'Creating...' : 'Create Account'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
