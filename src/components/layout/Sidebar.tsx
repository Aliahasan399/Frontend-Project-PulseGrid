import { Link, NavLink } from 'react-router-dom';
import { Compass, Settings } from 'lucide-react';
import { NAV_SECTIONS, SETTINGS_NAV } from '../../app/navigation';
import { cx } from '../../utils/cn';
import { BrandMark } from '../ui/Primitives';
import { usePreferences } from '../../stores/PreferencesContext';
import { useUI } from '../../stores/UIContext';
import { useWorkspace } from '../../stores/WorkspaceProvider';

export function Sidebar() {
  const { preferences } = usePreferences();
  const { openGuide } = useUI();
  const { alerts, incidents } = useWorkspace();
  const activeAlerts = alerts.filter((alert) => alert.status === 'active').length;
  const openIncidents = incidents.filter((incident) => incident.status !== 'resolved').length;

  return (
    <aside className="sidebar" aria-label="Primary navigation">
      <Link to="/" className="sidebar-brand">
        <BrandMark size={30} />
        <div className="brand-copy">
          <div className="brand-name">
            PULSE<span>GRID</span>
          </div>
          <div className="brand-meta">Signal workspace · local</div>
        </div>
      </Link>

      <nav className="sidebar-nav" aria-label="Workspace sections">
        {NAV_SECTIONS.map((section) => (
          <div className="nav-section" key={section.label}>
            <div className="nav-section-label">{section.label}</div>
            {section.items.map((item) => {
              const Icon = item.icon;
              const badge =
                item.to === '/alerts' && activeAlerts > 0
                  ? { text: String(activeAlerts), className: 'nav-item-badge' }
                  : item.to === '/incidents' && openIncidents > 0
                    ? { text: '1', className: 'nav-item-accent', dot: true }
                    : null;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to !== '/infrastructure'}
                  aria-label={badge && !badge.dot ? `${item.label} ${badge.text} active alerts` : item.label}
                  className={({ isActive }) => cx('nav-item has-tip', isActive && 'is-active')}
                >
                  <Icon aria-hidden="true" />
                  <span className="nav-item-label">{item.label}</span>
                  {badge && badge.dot ? <span className="nav-item-accent" aria-hidden="true" /> : null}
                  {badge && !badge.dot ? (
                    <span className={badge.className} aria-label={`${badge.text} active alerts`}>
                      {badge.text}
                    </span>
                  ) : null}
                  <span className="tip tip-right" aria-hidden="true">
                    {item.label}
                  </span>
                </NavLink>
              );
            })}
          </div>
        ))}

        <div className="nav-section">
          <div className="nav-section-label">Workspace</div>
          <NavLink
            to={SETTINGS_NAV.to}
            end
            aria-label={SETTINGS_NAV.label}
            className={({ isActive }) => cx('nav-item has-tip', isActive && 'is-active')}
          >
            <Settings aria-hidden="true" />
            <span className="nav-item-label">{SETTINGS_NAV.label}</span>
            <span className="tip tip-right" aria-hidden="true">
              {SETTINGS_NAV.label}
            </span>
          </NavLink>
        </div>
      </nav>

      <div className="sidebar-foot">
        <button type="button" className="sidebar-tour has-tip" onClick={openGuide}>
          <Compass size={15} aria-hidden="true" />
          <span>Product tour</span>
          <span className="tip tip-right" aria-hidden="true">
            Product tour
          </span>
        </button>
        <div className="sidebar-workspace" title={`${preferences.watchlist.length} instruments on watchlist`}>
          <span className="workspace-avatar" aria-hidden="true">
            PG
          </span>
          <div className="workspace-copy">
            <strong>Local workspace</strong>
            <span>browser-only · no account</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
