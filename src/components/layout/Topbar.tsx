import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bell,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  RefreshCw,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { pageLabelForPath } from '../../app/navigation';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStream, useStreamService } from '../../stores/StreamProvider';
import { useUI } from '../../stores/UIContext';
import { useWorkspace } from '../../stores/WorkspaceProvider';
import { formatCompact } from '../../utils/format';
import { cx } from '../../utils/cn';
import { BrandMark, Button, IconButton } from '../ui/Primitives';
import { NotificationCenter } from './NotificationCenter';

function statusLabel(connection: string): string {
  switch (connection) {
    case 'live':
      return 'Live';
    case 'paused':
      return 'Paused';
    case 'external':
      return 'External';
    case 'connecting':
      return 'Starting';
    case 'reconnecting':
      return 'Retrying';
    case 'error':
      return 'Stream error';
    default:
      return 'Offline';
  }
}

export function Topbar() {
  const location = useLocation();
  const { preferences, updatePreferences, resolvedTheme } = usePreferences();
  const { openPalette } = useUI();
  const stream = useStream();
  const streamService = useStreamService();
  const { notifications } = useWorkspace();
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const pageLabel = pageLabelForPath(location.pathname);
  const unreadCount = notifications.filter((notification) => !notification.read).length;
  const connection = stream.connection;
  const rate = stream.snapshot?.rates.processed ?? 0;
  const canToggle = connection === 'live' || connection === 'paused' || connection === 'external';
  const statusClass =
    connection === 'live'
      ? 'is-live'
      : connection === 'paused'
        ? 'is-paused'
        : connection === 'external'
          ? 'is-external'
          : connection === 'error' || connection === 'reconnecting'
            ? 'is-error'
            : '';

  const toggleStream = () => {
    if (connection === 'live' || connection === 'external') streamService.pause();
    else if (connection === 'paused') streamService.resume();
    else if (connection === 'error') streamService.retryWorker();
    else if (connection === 'connecting' || connection === 'reconnecting') streamService.refresh();
  };

  const toggleTheme = () => {
    updatePreferences({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' });
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <IconButton
            label={preferences.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            icon={preferences.sidebarCollapsed ? PanelLeftOpen : PanelLeftClose}
            onClick={() => updatePreferences({ sidebarCollapsed: !preferences.sidebarCollapsed })}
            className="topbar-hide-tablet"
          />
          <Link to="/" className="topbar-brand-mobile" aria-label="PulseGrid home">
            <BrandMark size={26} />
            PULSE<span style={{ color: 'var(--accent)' }}>GRID</span>
          </Link>
          <nav className="crumbs" aria-label="Breadcrumb">
            <span>Workspace</span>
            <span className="sep" aria-hidden="true">
              /
            </span>
            <strong aria-current="page">{pageLabel}</strong>
          </nav>
        </div>

        <button
          type="button"
          className="topbar-search"
          onClick={() => openPalette()}
          aria-label="Search instruments, services and events, or open commands"
          aria-keyshortcuts="Control+K"
        >
          <Search size={15} aria-hidden="true" />
          <span className="grow">Search instruments, services, events…</span>
          <span className="kbd">Ctrl K</span>
        </button>
        <IconButton
          label="Search workspace"
          icon={Search}
          className="topbar-search-mobile"
          onClick={() => openPalette()}
        />

        <div className="topbar-right">
          <button
            type="button"
            className={cx('topbar-status', statusClass)}
            onClick={toggleStream}
            aria-label={`${statusLabel(connection)} stream. Click to ${connection === 'paused' ? 'resume' : connection === 'error' ? 'retry' : 'pause'}.`}
            title={stream.connectionMessage ?? `${statusLabel(connection)} synthetic stream`}
          >
            <span className="live-dot" aria-hidden="true" />
            <span>{statusLabel(connection)}</span>
            {connection === 'live' && rate > 0 ? (
              <span className="status-rate">· {formatCompact(rate, 1)}/s</span>
            ) : null}
            {connection === 'external' ? (
              <span className="status-rate">· {stream.external.received.toLocaleString('en-US')}</span>
            ) : null}
          </button>

          <IconButton
            label={connection === 'paused' ? 'Resume streams' : 'Pause streams'}
            icon={connection === 'paused' ? Play : Pause}
            onClick={toggleStream}
            disabled={!canToggle && connection !== 'error'}
          />

          <button
            type="button"
            className="icon-btn notif-btn"
            aria-label={`Open notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
            title="Notifications"
            onClick={() => setNotificationsOpen(true)}
          >
            <Bell size={17} strokeWidth={1.9} aria-hidden="true" />
            {unreadCount > 0 ? (
              <span className="count-badge" aria-hidden="true">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            ) : null}
          </button>

          <span className="topbar-divider topbar-hide-tablet" aria-hidden="true" />

          <IconButton
            label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            icon={resolvedTheme === 'dark' ? Sun : Moon}
            onClick={toggleTheme}
            className="topbar-hide-tablet"
          />

          <Link to="/settings" className="icon-btn topbar-hide-tablet" aria-label="Open settings" title="Settings">
            <Settings size={17} strokeWidth={1.9} aria-hidden="true" />
          </Link>
        </div>
      </header>

      {connection === 'error' ? (
        <div className="topbar-error-strip" role="alert">
          <span>
            {stream.connectionMessage ??
              'The live stream worker is unavailable. The rest of the workspace is still usable.'}
          </span>
          <Button
            size="sm"
            variant="outline"
            icon={RefreshCw}
            onClick={() => (stream.source === 'external' ? streamService.retryExternal() : streamService.retryWorker())}
          >
            {stream.source === 'external' ? 'Reconnect' : 'Restart worker'}
          </Button>
        </div>
      ) : null}

      <NotificationCenter open={notificationsOpen} onClose={() => setNotificationsOpen(false)} />
    </>
  );
}
