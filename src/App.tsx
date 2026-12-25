import { lazy } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { AppShell } from './components/layout/AppShell';
import { LANDING_ROUTES } from './app/navigation';
import { EmptyState, Panel } from './components/ui/Primitives';
import { usePreferences } from './stores/PreferencesContext';

const CommandCenterPage = lazy(() => import('./features/command-center/CommandCenterPage'));
const MarketsPage = lazy(() => import('./features/markets/MarketsPage'));
const InfrastructurePage = lazy(() => import('./features/infrastructure/InfrastructurePage'));
const ServiceDetailPage = lazy(() => import('./features/infrastructure/ServiceDetailPage'));
const StreamExplorerPage = lazy(() => import('./features/stream/StreamExplorerPage'));
const AlertsPage = lazy(() => import('./features/alerts/AlertsPage'));
const IncidentsPage = lazy(() => import('./features/incidents/IncidentsPage'));
const ReplayPage = lazy(() => import('./features/replay/ReplayPage'));
const PerformanceLabPage = lazy(() => import('./features/performance/PerformanceLabPage'));
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'));
const EngineeringPage = lazy(() => import('./features/engineering/EngineeringPage'));

function LandingRedirect() {
  const { preferences } = usePreferences();
  return <Navigate to={LANDING_ROUTES[preferences.defaultLanding]} replace />;
}

function NotFoundPage() {
  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">PulseGrid <span className="sep">/</span> 404</p>
          <h1 className="page-title">Page not found</h1>
          <p className="page-sub">
            This workspace route does not exist. Use the navigation or the command palette (Ctrl + K) to jump to a working page.
          </p>
        </div>
      </header>
      <Panel title="Workspace route not found">
        <EmptyState
          icon={Compass}
          title="404 · Nothing lives at this address"
          description="The page may have moved, or the address was mistyped. Return to PulseGrid or open the command palette with Ctrl + K."
          action={
            <Link to="/" className="btn btn-primary">
              Back to PulseGrid
            </Link>
          }
        />
      </Panel>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<LandingRedirect />} />
        <Route path="/command-center" element={<CommandCenterPage />} />
        <Route path="/markets" element={<MarketsPage />} />
        <Route path="/infrastructure" element={<InfrastructurePage />} />
        <Route path="/infrastructure/:serviceId" element={<ServiceDetailPage />} />
        <Route path="/stream" element={<StreamExplorerPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/incidents" element={<IncidentsPage />} />
        <Route path="/replay" element={<ReplayPage />} />
        <Route path="/performance" element={<PerformanceLabPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/engineering" element={<EngineeringPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
