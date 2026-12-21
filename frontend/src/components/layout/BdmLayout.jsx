import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarCheck2,
  ClipboardList,
  Home,
  LayoutDashboard,
  LogOut,
  MapPin,
  RefreshCw,
  Repeat2,
  ShoppingBag,
  Store,
  UserCircle2,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import TopRightProfileMenu from '../ui/TopRightProfileMenu';

const DESKTOP_NAV = [
  { to: '/bdm', label: 'Home', icon: Home, end: true },
  { to: '/bdm/plan', label: 'My Beat', icon: MapPin },
  { to: '/bdm/visits', label: 'Visits', icon: ClipboardList },
  { to: '/bdm/outlets', label: 'Outlets', icon: Store },
  { to: '/bdm/follow-ups', label: 'Follow-ups', icon: CalendarCheck2 },
  { to: '/bdm/orders', label: 'Orders', icon: ShoppingBag },
  { to: '/bdm/profile', label: 'Profile', icon: UserCircle2 },
];

const MOBILE_NAV = [
  { to: '/bdm', label: 'Home', icon: Home, end: true },
  { to: '/bdm/outlets', label: 'Outlets', icon: Store },
  { to: '/bdm/visits', label: 'Visits', icon: ClipboardList },
  { to: '/bdm/plan', label: 'My Beat', icon: MapPin },
  { to: '/bdm/follow-ups', label: 'Follow-ups', icon: CalendarCheck2 },
  { to: '/bdm/orders', label: 'Orders', icon: ShoppingBag },
];

export default function BdmLayout() {
  const { user, logout, isOnline, pendingSyncCount, syncing, triggerSync } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isFullBleed = location.pathname === '/bdm/plan';

  const handleSwitchAccount = () => {
    logout();
    navigate('/login?switch=1', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar (Image 2 inspired clean white rail) */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 lg:border-r lg:border-slate-200 bg-white z-30">
        <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-800 text-xs font-bold text-white shadow-sm">
            MS
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight text-slate-900 truncate">Microsystems</div>
            <div className="text-[10px] font-medium text-brand-700 truncate">Field Companion</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            My Work
          </div>
          {DESKTOP_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-50 text-brand-800 font-semibold border border-brand-100'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}

          {(user?.role === 'manager' || user?.role === 'admin') && (
            <div className="pt-3 mt-3 border-t border-slate-100">
              <button
                onClick={() => navigate('/management')}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
              >
                <LayoutDashboard className="h-4 w-4" />
                Manager Console
              </button>
            </div>
          )}
        </nav>

        <div className="border-t border-slate-100 p-3 space-y-1.5">
          <button
            onClick={handleSwitchAccount}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <Repeat2 className="h-4 w-4 text-brand-700" />
            Switch Account
          </button>
          <button
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Top Bar (with Bell + Profile / Logout in top right corner!) */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex items-center justify-between px-4 py-2.5 lg:px-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-800 text-xs font-bold text-white lg:hidden">
                MS
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold leading-tight text-slate-900 truncate">
                  Microsystems Field Companion
                </div>
                <div className="text-[11px] leading-tight text-slate-500 truncate">
                  {user?.territory || 'Tamil Nadu'} Territory · {user?.bdm_code || user?.role?.toUpperCase()}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {pendingSyncCount > 0 && (
                <button
                  onClick={triggerSync}
                  disabled={!isOnline || syncing}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800"
                >
                  <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
                  Pending Sync ({pendingSyncCount})
                </button>
              )}
              <TopRightProfileMenu profilePath="/bdm/profile" />
            </div>
          </div>

          {!isOnline && (
            <div className="flex items-center justify-center gap-1.5 bg-amber-600 px-3 py-1 text-[11px] font-medium text-white">
              <WifiOff className="h-3.5 w-3.5" />
              Offline mode — visit drafts save in IndexedDB until connectivity returns.
            </div>
          )}
        </header>

        {/* Responsive Content Container */}
        <main
          className={`flex-1 w-full pb-20 lg:pb-6 ${
            isFullBleed ? 'p-0 lg:p-3' : 'mx-auto max-w-5xl px-4 py-4 lg:px-6 lg:py-5'
          }`}
        >
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white shadow-nav safe-bottom lg:hidden">
        <div className="grid grid-cols-6">
          {MOBILE_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors ${
                  isActive ? 'text-brand-700 font-semibold' : 'text-slate-500 hover:text-slate-800'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`h-5 w-5 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                  <span className="truncate max-w-full px-0.5">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
