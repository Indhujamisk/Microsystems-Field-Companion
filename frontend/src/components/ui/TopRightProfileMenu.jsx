import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, LogOut, RefreshCw, Repeat2, UserCircle2 } from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../context/AuthContext';

export default function TopRightProfileMenu({ profilePath = '/bdm/profile', notificationsPath = null }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifData, setNotifData] = useState({ items: [], reminders: [], unread_count: 0 });
  const ref = useRef(null);

  const loadNotifs = () => {
    api
      .get('/notifications')
      .then((res) => setNotifData(res.data))
      .catch(() => {});
  };

  useEffect(() => {
    loadNotifs();
    const timer = setInterval(loadNotifs, 45000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setNotifOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const markRead = async (id) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      loadNotifs();
    } catch {
      // ignore
    }
  };

  const handleSwitchAccount = () => {
    logout();
    navigate('/login?switch=1', { replace: true });
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const initials = (user?.full_name || user?.username || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div ref={ref} className="relative flex items-center gap-1.5">
      {/* Notification Bell */}
      <div className="relative">
        <button
          onClick={() => {
            if (notificationsPath && user?.role !== 'bdm') {
              navigate(notificationsPath);
            } else {
              setNotifOpen((v) => !v);
              setMenuOpen(false);
              loadNotifs();
            }
          }}
          className="relative flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          title="Notifications & Reminders"
        >
          <Bell className="h-4 w-4" />
          {notifData.unread_count > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
              {notifData.unread_count > 9 ? '9+' : notifData.unread_count}
            </span>
          )}
        </button>

        {notifOpen && (
          <div className="absolute right-0 top-11 z-50 w-80 max-w-[90vw] rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 bg-slate-50">
              <span className="text-xs font-bold text-slate-900">Notifications &amp; Reminders</span>
              <button onClick={loadNotifs} className="text-slate-400 hover:text-slate-700" title="Refresh">
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 compact-scroll">
              {notifData.reminders.map((r) => (
                <button
                  key={r.id}
                  onClick={() => {
                    setNotifOpen(false);
                    navigate('/bdm/follow-ups');
                  }}
                  className="block w-full px-3.5 py-2.5 text-left hover:bg-amber-50/60"
                >
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span className={r.is_overdue ? 'text-rose-600' : 'text-amber-700'}>
                      {r.is_overdue ? 'OVERDUE FOLLOW-UP' : 'DUE TODAY'}
                    </span>
                    <span className="text-slate-400">{r.due_date}</span>
                  </div>
                  <div className="text-xs font-semibold text-slate-900 mt-0.5">{r.outlet_code}</div>
                  <div className="text-[11px] text-slate-600 line-clamp-2">{r.agreed_action}</div>
                </button>
              ))}

              {notifData.items.map((n) => (
                <div key={n.id} className={`px-3.5 py-2.5 text-xs ${n.is_read ? 'bg-white' : 'bg-blue-50/60'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900 leading-snug">{n.title}</span>
                    {!n.is_read && user?.role === 'bdm' && (
                      <button
                        onClick={() => markRead(n.id)}
                        className="shrink-0 text-brand-700 hover:text-brand-900"
                        title="Mark read"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600 leading-relaxed">{n.message}</p>
                  <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                    <span className="uppercase">{n.category.replace('_', ' ')}</span>
                    {n.is_demo_sample && <span className="rounded bg-amber-100 px-1 text-amber-800">DEMO</span>}
                  </div>
                </div>
              ))}

              {notifData.reminders.length === 0 && notifData.items.length === 0 && (
                <div className="px-4 py-6 text-center text-xs text-slate-400">No new notifications.</div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Profile Dropdown */}
      <div className="relative">
        <button
          onClick={() => {
            setMenuOpen((v) => !v);
            setNotifOpen(false);
          }}
          className="flex items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1 pr-2.5 hover:bg-slate-50"
          title="Profile & Account"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-800 text-[11px] font-bold text-white">
            {initials}
          </span>
          <span className="hidden sm:block text-left leading-tight">
            <span className="block text-[11px] font-semibold text-slate-900 max-w-[100px] truncate">{user?.full_name}</span>
            <span className="block text-[9px] uppercase tracking-wide text-slate-500">{user?.role}</span>
          </span>
        </button>

        {menuOpen && (
          <div className="absolute right-0 top-11 z-50 w-56 rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl text-xs">
            <div className="border-b border-slate-100 px-3 py-2">
              <div className="font-semibold text-slate-900 truncate">{user?.full_name}</div>
              <div className="text-[11px] text-slate-500 truncate">
                {user?.username} · {user?.territory || 'All Territories'}
              </div>
            </div>
            <button
              onClick={() => {
                setMenuOpen(false);
                navigate(profilePath);
              }}
              className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              <UserCircle2 className="h-4 w-4 text-slate-400" />
              Profile &amp; Settings
            </button>
            <button
              onClick={handleSwitchAccount}
              className="flex w-full items-center gap-2 px-3 py-2 text-brand-700 hover:bg-brand-50 font-medium"
            >
              <Repeat2 className="h-4 w-4" />
              Switch Account (Main Login)
            </button>
            <button
              onClick={handleLogout}
              className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2 text-rose-700 hover:bg-rose-50 font-medium mt-1"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
