import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BellRing,
  CheckSquare,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Repeat2,
  Smartphone,
  Store,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import TopRightProfileMenu from '../ui/TopRightProfileMenu';

// Exact primary navigation requested for Manager
const PRIMARY_NAV = [
  { to: '/management', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/management/bdm-performance', label: 'BDM performance', icon: TrendingUp },
  { to: '/management/outlets', label: 'Outlet intelligence', icon: Store },
  { to: '/management/visits', label: 'Visit monitoring', icon: ClipboardList },
  { to: '/management/map', label: 'Territory analysis', icon: Map },
];

const SECONDARY_NAV = [
  { to: '/management/billing', label: 'Billing analytics', icon: BarChart3 },
  { to: '/management/follow-ups', label: 'Follow-ups', icon: BellRing },
  { to: '/management/data-quality', label: 'Data quality', icon: AlertTriangle },
  { to: '/management/checklists', label: 'Checklists', icon: CheckSquare },
];

export default function ManagerLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unsentCount, setUnsentCount] = useState(0);

  const isCockpitOverview = location.pathname === '/management';

  useEffect(() => {
    api
      .get('/notifications')
      .then((res) => setUnsentCount(res.data.unsent_count || 0))
      .catch(() => {});
  }, [location.pathname]);

  const handleSwitchAccount = () => {
    logout();
    navigate('/login?switch=1', { replace: true });
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-sm font-bold text-white">
            MS
          </div>
          <div>
            <div className="text-sm font-bold leading-tight text-white">Microsystems</div>
            <div className="text-[10px] text-slate-400">Field Companion · Manager</div>
          </div>
        </div>
        <button className="lg:hidden text-slate-400 hover:text-white" onClick={() => setSidebarOpen(false)}>
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5 compact-scroll">
        <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Monitoring &amp; Analytics
        </div>
        {PRIMARY_NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}

        {/* Dedicated In-App Review Notifications Tab */}
        <NavLink
          to="/management/notifications"
          onClick={() => setSidebarOpen(false)}
          className={({ isActive }) =>
            `flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors mt-1 ${
              isActive ? 'bg-amber-600 text-white' : 'text-amber-300 hover:bg-slate-800'
            }`
          }
        >
          <span className="flex items-center gap-2.5 truncate">
            <Bell className="h-4 w-4 shrink-0" />
            Notifications
          </span>
          {unsentCount > 0 && (
            <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {unsentCount}
            </span>
          )}
        </NavLink>

        <div className="pt-3 mt-3 border-t border-slate-800">
          <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Admin &amp; Audit
          </div>
          {SECONDARY_NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive ? 'bg-slate-700 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
          {user?.role === 'admin' && (
            <NavLink
              to="/management/users"
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive ? 'bg-slate-700 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">User management</span>
            </NavLink>
          )}
        </div>

        <div className="pt-3 mt-3 border-t border-slate-800">
          <button
            onClick={() => navigate('/bdm')}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-sky-300 hover:bg-slate-800"
          >
            <Smartphone className="h-4 w-4 shrink-0" />
            Open BDM App View
          </button>
        </div>
      </nav>

      <div className="border-t border-slate-800 p-3 space-y-1">
        <button
          onClick={handleSwitchAccount}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <Repeat2 className="h-3.5 w-3.5" />
          Switch Account
        </button>
        <button
          onClick={() => {
            logout();
            navigate('/login', { replace: true });
          }}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-slate-800 hover:text-rose-200"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <aside className="hidden lg:block lg:w-60 lg:shrink-0 lg:fixed lg:inset-y-0 z-30">{SidebarContent}</aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-10 w-60 max-w-[80vw]">{SidebarContent}</div>
        </div>
      )}

      <div className="flex-1 lg:pl-60 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <button className="lg:hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-100" onClick={() => setSidebarOpen(true)}>
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">Microsystems Field Companion</div>
              <div className="text-[10px] text-slate-500 truncate">Tamil Nadu iPhone Distribution · PostgreSQL Live Data</div>
            </div>
          </div>

          <TopRightProfileMenu profilePath="/bdm/profile" notificationsPath="/management/notifications" />
        </header>

        <main className={isCockpitOverview ? 'flex-1 p-3 lg:h-[calc(100vh-56px)] lg:overflow-hidden' : 'flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto'}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
