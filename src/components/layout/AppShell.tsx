import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { MobileNav } from './MobileNav';
import { CommandPalette } from '../navigation/CommandPalette';
import { DemoGuide } from './DemoGuide';
import { usePreferences } from '../../stores/PreferencesContext';

export function AppShell() {
  const { preferences } = usePreferences();

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <div className="app-shell" data-collapsed={preferences.sidebarCollapsed}>
        <Sidebar />
        <div className="app-frame">
          <Topbar />
          <main id="main-content" className="app-main" tabIndex={-1}>
            <Suspense
              fallback={
                <div className="page">
                  <div className="panel">
                    <div className="loading-block" aria-label="Loading workspace">
                      <div className="skeleton" style={{ height: 18, width: '32%' }} />
                      <div className="skeleton" style={{ height: 112 }} />
                      <div className="skeleton" style={{ height: 280 }} />
                    </div>
                  </div>
                </div>
              }
            >
              <Outlet />
            </Suspense>
          </main>
        </div>
        <MobileNav />
      </div>
      <CommandPalette />
      <DemoGuide />
    </>
  );
}
