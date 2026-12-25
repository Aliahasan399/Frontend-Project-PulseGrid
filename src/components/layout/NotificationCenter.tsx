import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellOff, BellRing, Gauge, Info, Siren } from 'lucide-react';
import { SideDrawer } from '../ui/Overlays';
import { Button, EmptyState } from '../ui/Primitives';
import { useWorkspace } from '../../stores/WorkspaceProvider';
import { relativeTime } from '../../utils/format';
import { cx } from '../../utils/cn';
import { useToast } from '../../stores/ToastContext';

type NotificationFilter = 'all' | 'unread' | 'alert' | 'incident' | 'system';

const FILTERS: Array<{ value: NotificationFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'alert', label: 'Alerts' },
  { value: 'incident', label: 'Incidents' },
  { value: 'system', label: 'System' },
];

export function NotificationCenter({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const {
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearReadNotifications,
  } = useWorkspace();
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const unreadCount = notifications.filter((notification) => !notification.read).length;
  const readCount = notifications.length - unreadCount;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
  }, [open, notifications]);

  const filtered = notifications.filter((notification) => {
    if (filter === 'unread') return !notification.read;
    if (filter === 'alert' || filter === 'incident' || filter === 'system') {
      return notification.category === filter;
    }
    return true;
  });

  const openNotification = (id: string, link: string | null) => {
    markNotificationRead(id);
    if (link) {
      navigate(link);
      onClose();
    }
  };

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      eyebrow="Local inbox"
      title="Notifications"
      description={`${unreadCount} unread · ${notifications.length} retained in this browser`}
    >
      <div className="notif-toolbar">
        <div className="chip-row" role="group" aria-label="Filter notifications">
          {FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              className="chip"
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="btn-group">
          <Button
            size="sm"
            variant="ghost"
            disabled={unreadCount === 0}
            onClick={() => {
              markAllNotificationsRead();
              pushToast({ title: 'All notifications marked as read', tone: 'success' });
            }}
          >
            Mark all read
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={readCount === 0}
            onClick={() => {
              clearReadNotifications();
              pushToast({ title: 'Read notifications cleared', tone: 'info' });
            }}
          >
            Clear read
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={BellOff}
          title={filter === 'unread' ? 'No unread notifications' : 'Nothing here yet'}
          description="Alerts, incident updates and benchmark results will appear here. Notifications are stored only in this browser."
        />
      ) : (
        <div className="notif-list">
          {filtered.map((notification) => {
            const Icon =
              notification.category === 'alert'
                ? BellRing
                : notification.category === 'incident'
                  ? Siren
                  : notification.category === 'benchmark'
                    ? Gauge
                    : Info;
            return (
              <button
                key={notification.id}
                type="button"
                className={cx('notif-item', !notification.read && 'is-unread')}
                onClick={() => openNotification(notification.id, notification.link)}
              >
                <span className={`notif-icon sev-${notification.severity}`}>
                  <Icon size={15} aria-hidden="true" />
                </span>
                <span className="notif-copy">
                  <span className="notif-title">
                    {!notification.read ? (
                      <>
                        <span className="notif-unread-dot" aria-hidden="true" />
                        <span className="sr-only">Unread: </span>
                      </>
                    ) : null}
                    {notification.title}
                  </span>
                  <span className="notif-msg" style={{ display: 'block' }}>
                    {notification.message}
                  </span>
                  <span className="notif-meta">
                    <span>{notification.category}</span>
                    <span>·</span>
                    <time dateTime={new Date(notification.timestamp).toISOString()} title={new Date(notification.timestamp).toLocaleString()}>
                      {relativeTime(notification.timestamp, now)}
                    </time>
                    {notification.link ? (
                      <>
                        <span>·</span>
                        <span>open →</span>
                      </>
                    ) : null}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </SideDrawer>
  );
}
