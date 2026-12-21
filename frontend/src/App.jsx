import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoadingState } from './components/ui/Badges';
import BdmLayout from './components/layout/BdmLayout';
import ManagerLayout from './components/layout/ManagerLayout';
import LoginPage from './pages/LoginPage';

import MyDayPage from './pages/bdm/MyDayPage';
import OutletsPage from './pages/bdm/OutletsPage';
import PlanPage from './pages/bdm/PlanPage';
import VisitFlowPage from './pages/bdm/VisitFlowPage';
import VisitsPage from './pages/bdm/VisitsPage';
import FollowUpsPage from './pages/bdm/FollowUpsPage';
import OrdersPage from './pages/bdm/OrdersPage';
import ProfilePage from './pages/bdm/ProfilePage';

import OverviewPage from './pages/management/OverviewPage';
import OutletIntelligencePage from './pages/management/OutletIntelligencePage';
import TerritoryMapPage from './pages/management/TerritoryMapPage';
import BdmPerformancePage from './pages/management/BdmPerformancePage';
import VisitMonitoringPage from './pages/management/VisitMonitoringPage';
import VisitDetailPage from './pages/management/VisitDetailPage';
import BillingAnalyticsPage from './pages/management/BillingAnalyticsPage';
import FollowUpsManagementPage from './pages/management/FollowUpsManagementPage';
import DataQualityPage from './pages/management/DataQualityPage';
import NotificationsPage from './pages/management/NotificationsPage';
import ChecklistManagementPage from './pages/management/ChecklistManagementPage';
import UserManagementPage from './pages/management/UserManagementPage';

function ProtectedRoute({ children, roles }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState label="Checking session..." />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={user.role === 'bdm' ? '/bdm' : '/management'} replace />;
  }
  return children;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState label="Loading application..." />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'bdm' ? '/bdm' : '/management'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<HomeRedirect />} />

          {/* BDM Mobile-First PWA Experience */}
          <Route
            path="/bdm"
            element={
              <ProtectedRoute roles={['bdm', 'manager', 'admin']}>
                <BdmLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<MyDayPage />} />
            <Route path="outlets" element={<OutletsPage />} />
            <Route path="plan" element={<PlanPage />} />
            <Route path="visit/:outletCode" element={<VisitFlowPage />} />
            <Route path="visits" element={<VisitsPage />} />
            <Route path="follow-ups" element={<FollowUpsPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          {/* Desktop-First Management Dashboard */}
          <Route
            path="/management"
            element={
              <ProtectedRoute roles={['manager', 'admin']}>
                <ManagerLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<OverviewPage />} />
            <Route path="outlets" element={<OutletIntelligencePage />} />
            <Route path="map" element={<TerritoryMapPage />} />
            <Route path="bdm-performance" element={<BdmPerformancePage />} />
            <Route path="visits" element={<VisitMonitoringPage />} />
            <Route path="visits/:visitId" element={<VisitDetailPage />} />
            <Route path="billing" element={<BillingAnalyticsPage />} />
            <Route path="follow-ups" element={<FollowUpsManagementPage />} />
            <Route path="data-quality" element={<DataQualityPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="checklists" element={<ChecklistManagementPage />} />
            <Route
              path="users"
              element={
                <ProtectedRoute roles={['admin']}>
                  <UserManagementPage />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
