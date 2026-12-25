import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  AlertRecord,
  AlertRule,
  AlertSeverity,
  AppNotification,
  Incident,
  IncidentSeverity,
  IncidentStatus,
  NotificationCategory,
  NotificationTone,
  StreamEvent,
  StreamMessage,
} from '../domain/types';
import { AlertEvaluator } from '../domain/alerts/evaluator';
import { readAlertMetric, formatMetricReading, type MetricReading } from '../domain/alerts/metrics';
import { describeRuleCondition, metricUnit } from '../domain/alerts/catalog';
import {
  addIncidentNote,
  assignIncidentOwner,
  canTransitionIncident,
  createIncident,
  createIncidentFromAlert,
  transitionIncident,
} from '../domain/incidents/lifecycle';
import {
  getDesktopNotificationPermission,
  showDesktopNotification,
} from '../services/notifications/desktop';
import {
  createInitialWorkspace,
  loadWorkspace,
  saveWorkspace,
  type WorkspaceState,
} from '../services/storage/workspaceStore';
import { randomToken } from '../utils/random';
import { round } from '../utils/math';
import { usePreferences } from './PreferencesContext';
import { useStreamService } from './StreamProvider';
import { useToast } from './ToastContext';

export type AlertRuleDraft = Omit<AlertRule, 'id' | 'createdAt' | 'lastTriggeredAt'>;

export interface ManualIncidentInput {
  title: string;
  description: string;
  severity: IncidentSeverity;
  owner?: string | null;
  serviceId?: string | null;
  symbol?: string | null;
}

export interface MutationResult {
  ok: boolean;
  error?: string;
}

interface NotificationInput {
  category: NotificationCategory;
  severity: NotificationTone;
  title: string;
  message: string;
  link?: string | null;
  entity?: string | null;
}

interface WorkspaceContextValue {
  hydrated: boolean;
  storageError: string | null;
  rules: AlertRule[];
  alerts: AlertRecord[];
  incidents: Incident[];
  notifications: AppNotification[];
  addRule: (draft: AlertRuleDraft) => AlertRule;
  updateRule: (id: string, draft: AlertRuleDraft) => void;
  deleteRule: (id: string) => void;
  toggleRule: (id: string, enabled: boolean) => void;
  acknowledgeAlert: (id: string) => void;
  dismissAlert: (id: string) => void;
  createManualIncident: (input: ManualIncidentInput) => Incident;
  setIncidentStatus: (id: string, status: IncidentStatus, detail?: string) => MutationResult;
  assignIncident: (id: string, owner: string | null) => MutationResult;
  addIncidentNote: (id: string, note: string) => MutationResult;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearReadNotifications: () => void;
  pushNotification: (input: NotificationInput) => string;
  resetWorkspace: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const ALERT_TO_INCIDENT_SEVERITY: Record<AlertSeverity, AlertSeverity> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  critical: 'critical',
};

const ALERT_TO_NOTIFY_RANK: Record<AlertSeverity, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

const PREFERENCE_NOTIFY_RANK: Record<'info' | 'warn' | 'error' | 'critical', number> = {
  info: 0,
  warn: 1,
  error: 2,
  critical: 3,
};

const ALERT_TO_TOAST: Record<AlertSeverity, 'info' | 'warning' | 'error'> = {
  low: 'info',
  medium: 'warning',
  high: 'error',
  critical: 'error',
};

const ALERT_TO_EVENT_SEVERITY: Record<AlertSeverity, StreamEvent['severity']> = {
  low: 'info',
  medium: 'warn',
  high: 'error',
  critical: 'critical',
};

const ALERT_TO_NOTIFICATION_TONE: Record<AlertSeverity, NotificationTone> = {
  low: 'low',
  medium: 'medium',
  high: 'high',
  critical: 'critical',
};

const INCIDENT_TO_NOTIFICATION_TONE: Record<IncidentSeverity, NotificationTone> = {
  low: 'info',
  medium: 'medium',
  high: 'high',
  critical: 'critical',
};

function alertLink(alert: AlertRecord): string {
  if (alert.targetType === 'instrument') return `/markets?symbol=${encodeURIComponent(alert.targetId)}`;
  if (alert.targetType === 'service') return `/infrastructure/${encodeURIComponent(alert.targetId)}`;
  return '/infrastructure';
}

function alertNotification(alert: AlertRecord): AppNotification {
  return {
    id: randomToken('ntf'),
    category: 'alert',
    severity: ALERT_TO_NOTIFICATION_TONE[alert.severity],
    title: `Alert · ${alert.ruleName}`,
    message: alert.message,
    timestamp: alert.timestamp,
    read: false,
    link: alertLink(alert),
    entity: alert.targetId,
  };
}

function buildAlertRecord(
  rule: AlertRule,
  reading: MetricReading,
  value: number,
  now: number,
): AlertRecord {
  const rounded = round(value, 3);
  return {
    id: randomToken('alrt'),
    ruleId: rule.id,
    ruleName: rule.name,
    timestamp: now,
    severity: rule.severity,
    status: 'active',
    targetType: reading.targetType,
    targetId: rule.targetId,
    targetLabel: reading.targetLabel,
    metric: rule.metric,
    metricLabel: reading.metricLabel,
    value: rounded,
    threshold: rule.threshold,
    operator: rule.operator,
    unit: metricUnit(rule.metric),
    message: `${reading.targetLabel}: ${reading.metricLabel} reached ${formatMetricReading(rule.metric, rounded)}. Rule: ${describeRuleCondition(rule)}.`,
    acknowledgedAt: null,
    dismissedAt: null,
  };
}

function alertToStreamEvent(alert: AlertRecord): StreamEvent {
  return {
    id: `evt_alert_${alert.id}`,
    timestamp: alert.timestamp,
    source: 'alert-engine',
    category: 'alert',
    severity: ALERT_TO_EVENT_SEVERITY[alert.severity],
    type: 'alert.triggered',
    entity: alert.targetId,
    metric: alert.metric,
    value: alert.value,
    unit: alert.unit,
    status: 'processed',
    message: `${alert.ruleName} triggered — ${alert.message}`,
    payload: {
      alertId: alert.id,
      ruleId: alert.ruleId,
      ruleName: alert.ruleName,
      threshold: alert.threshold,
      severity: alert.severity,
    },
  };
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const streamService = useStreamService();
  const { pushToast } = useToast();
  const { preferences } = usePreferences();

  const [workspace, setWorkspace] = useState<WorkspaceState>(() => createInitialWorkspace());
  const workspaceRef = useRef(workspace);
  const [hydrated, setHydrated] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const evaluatorRef = useRef(new AlertEvaluator());
  const lastSeqRef = useRef(-1);
  const desktopPrefsRef = useRef({
    enabled: preferences.desktopNotifications,
    minSeverity: preferences.notifyMinSeverity,
  });
  useEffect(() => {
    desktopPrefsRef.current = {
      enabled: preferences.desktopNotifications,
      minSeverity: preferences.notifyMinSeverity,
    };
  }, [preferences.desktopNotifications, preferences.notifyMinSeverity]);

  const commit = useCallback((next: WorkspaceState) => {
    workspaceRef.current = next;
    setWorkspace(next);
    // Workspace mutations are infrequent (alerts, incidents, notifications), so persist each
    // one immediately. IndexedDB queues same-store transactions in order, avoiding stale writes.
    void saveWorkspace(next).then((ok) => {
      if (ok) setStorageError(null);
      else setStorageError('Workspace changes could not be saved to IndexedDB. Alerts and incidents may not survive a reload.');
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadWorkspace().then((stored) => {
      if (cancelled) return;
      if (stored) {
        workspaceRef.current = stored;
        setWorkspace(stored);
      }
      lastSeqRef.current = -1;
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;

    const handleSnapshot = (snapshot: Extract<StreamMessage, { kind: 'snapshot' }>) => {
      const current = workspaceRef.current;
      const now = snapshot.timestamp;
      const triggered: Array<{ rule: AlertRule; reading: MetricReading; value: number }> = [];

      for (const rule of current.rules) {
        if (!rule.enabled) continue;
        const reading = readAlertMetric(snapshot.frame, rule);
        if (!reading) continue;
        const outcome = evaluatorRef.current.evaluate(rule, reading.value, now);
        if (outcome.triggered) {
          triggered.push({ rule, reading, value: outcome.value });
        }
      }
      if (triggered.length === 0) return;

      const newAlerts = triggered.map(({ rule, reading, value }) =>
        buildAlertRecord(rule, reading, value, now),
      );
      const newIncidents: Incident[] = [];
      for (const alert of newAlerts) {
        const rule = triggered.find((entry) => entry.rule.id === alert.ruleId)?.rule;
        if (!rule?.autoIncident) continue;
        const alreadyOpen =
          current.incidents.some(
            (incident) =>
              incident.ruleId === rule.id &&
              (incident.status !== 'resolved' || now - incident.createdAt < 600_000),
          ) ||
          newIncidents.some(
            (incident) =>
              incident.ruleId === rule.id &&
              (incident.status !== 'resolved' || now - incident.createdAt < 600_000),
          );
        if (alreadyOpen) continue;
        newIncidents.push(
          createIncidentFromAlert(
            { ...alert, severity: ALERT_TO_INCIDENT_SEVERITY[alert.severity] },
            now,
          ),
        );
      }

      const ruleUpdates = new Map<string, AlertRule>();
      for (const entry of triggered) {
        ruleUpdates.set(entry.rule.id, { ...entry.rule, lastTriggeredAt: now });
      }
      const newNotifications = [...newAlerts].reverse().map(alertNotification);
      const next: WorkspaceState = {
        ...current,
        rules: current.rules.map((rule) => ruleUpdates.get(rule.id) ?? rule),
        alerts: [...newAlerts].reverse().concat(current.alerts).slice(0, 300),
        incidents: [...newIncidents].reverse().concat(current.incidents).slice(0, 200),
        notifications: newNotifications.concat(current.notifications).slice(0, 150),
      };
      commit(next);

      const desktop = desktopPrefsRef.current;
      for (const item of triggered) {
        const alert = newAlerts.find((candidate) => candidate.ruleId === item.rule.id && candidate.timestamp === now);
        if (!alert) continue;
        streamService.pushEvent(alertToStreamEvent(alert));
        pushToast({
          title: `Alert · ${item.rule.name}`,
          message: `${item.reading.targetLabel} — ${item.reading.metricLabel}: ${formatMetricReading(item.rule.metric, item.value)}`,
          tone: ALERT_TO_TOAST[item.rule.severity],
          durationMs: 6500,
        });
        if (
          desktop.enabled &&
          getDesktopNotificationPermission() === 'granted' &&
          ALERT_TO_NOTIFY_RANK[item.rule.severity] >= PREFERENCE_NOTIFY_RANK[desktop.minSeverity]
        ) {
          showDesktopNotification(`PulseGrid alert · ${item.rule.name}`, alert.message, alert.id);
        }
      }
    };

    const unsubscribe = streamService.subscribe(() => {
      const state = streamService.getSnapshot();
      const snapshot = state.snapshot;
      if (!snapshot || state.source !== 'simulated' || !snapshot.running) return;
      if (snapshot.seq === lastSeqRef.current) return;
      lastSeqRef.current = snapshot.seq;
      handleSnapshot(snapshot);
    });

    return unsubscribe;
  }, [hydrated, streamService, commit, pushToast]);

  const addRule = useCallback(
    (draft: AlertRuleDraft): AlertRule => {
      const rule: AlertRule = {
        ...draft,
        id: randomToken('rule'),
        createdAt: Date.now(),
        lastTriggeredAt: null,
      };
      evaluatorRef.current.reset(rule.id);
      const current = workspaceRef.current;
      commit({ ...current, rules: [rule, ...current.rules].slice(0, 100) });
      return rule;
    },
    [commit],
  );

  const updateRule = useCallback(
    (id: string, draft: AlertRuleDraft) => {
      evaluatorRef.current.reset(id);
      const current = workspaceRef.current;
      commit({
        ...current,
        rules: current.rules.map((rule) =>
          rule.id === id ? { ...rule, ...draft, lastTriggeredAt: null } : rule,
        ),
      });
    },
    [commit],
  );

  const deleteRule = useCallback(
    (id: string) => {
      evaluatorRef.current.reset(id);
      const current = workspaceRef.current;
      commit({ ...current, rules: current.rules.filter((rule) => rule.id !== id) });
    },
    [commit],
  );

  const toggleRule = useCallback(
    (id: string, enabled: boolean) => {
      evaluatorRef.current.reset(id);
      const current = workspaceRef.current;
      commit({
        ...current,
        rules: current.rules.map((rule) => (rule.id === id ? { ...rule, enabled } : rule)),
      });
    },
    [commit],
  );

  const acknowledgeAlert = useCallback(
    (id: string) => {
      const current = workspaceRef.current;
      commit({
        ...current,
        alerts: current.alerts.map((alert) =>
          alert.id === id && alert.status === 'active'
            ? { ...alert, status: 'acknowledged', acknowledgedAt: Date.now() }
            : alert,
        ),
      });
    },
    [commit],
  );

  const dismissAlert = useCallback(
    (id: string) => {
      const current = workspaceRef.current;
      commit({
        ...current,
        alerts: current.alerts.map((alert) =>
          alert.id === id && alert.status !== 'dismissed'
            ? { ...alert, status: 'dismissed', dismissedAt: Date.now() }
            : alert,
        ),
      });
    },
    [commit],
  );

  const pushNotification = useCallback(
    (input: NotificationInput): string => {
      const notification: AppNotification = {
        id: randomToken('ntf'),
        category: input.category,
        severity: input.severity,
        title: input.title,
        message: input.message,
        timestamp: Date.now(),
        read: false,
        link: input.link ?? null,
        entity: input.entity ?? null,
      };
      const current = workspaceRef.current;
      commit({
        ...current,
        notifications: [notification, ...current.notifications].slice(0, 150),
      });
      return notification.id;
    },
    [commit],
  );

  const createManualIncident = useCallback(
    (input: ManualIncidentInput): Incident => {
      const incident = createIncident({
        title: input.title,
        description: input.description,
        severity: input.severity,
        owner: input.owner ?? null,
        serviceId: input.serviceId ?? null,
        symbol: input.symbol ?? null,
        origin: 'Created manually from Incident Management',
      });
      const current = workspaceRef.current;
      const notification: AppNotification = {
        id: randomToken('ntf'),
        category: 'incident',
        severity: INCIDENT_TO_NOTIFICATION_TONE[incident.severity],
        title: `Incident opened · ${incident.title}`,
        message: incident.description,
        timestamp: incident.createdAt,
        read: false,
        link: `/incidents?incident=${incident.id}`,
        entity: incident.serviceId ?? incident.symbol,
      };
      commit({
        ...current,
        incidents: [incident, ...current.incidents].slice(0, 200),
        notifications: [notification, ...current.notifications].slice(0, 150),
      });
      return incident;
    },
    [commit],
  );

  const setIncidentStatus = useCallback(
    (id: string, status: IncidentStatus, detail?: string): MutationResult => {
      const current = workspaceRef.current;
      const incident = current.incidents.find((candidate) => candidate.id === id);
      if (!incident) return { ok: false, error: 'Incident was not found.' };
      if (!canTransitionIncident(incident.status, status)) {
        return {
          ok: false,
          error: `Cannot move an incident from ${incident.status} to ${status}.`,
        };
      }
      try {
        const now = Date.now();
        const updated = transitionIncident(incident, status, 'You', now, detail);
        let notifications = current.notifications;
        if (status === 'resolved') {
          const notification: AppNotification = {
            id: randomToken('ntf'),
            category: 'incident',
            severity: 'info',
            title: `Incident resolved · ${updated.title}`,
            message: `Resolved by You after ${Math.max(1, Math.round((now - incident.createdAt) / 60_000))} min.`,
            timestamp: now,
            read: false,
            link: `/incidents?incident=${updated.id}`,
            entity: updated.serviceId ?? updated.symbol,
          };
          notifications = [notification, ...notifications].slice(0, 150);
        }
        commit({
          ...current,
          incidents: current.incidents.map((candidate) =>
            candidate.id === id ? updated : candidate,
          ),
          notifications,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Could not update the incident.',
        };
      }
    },
    [commit],
  );

  const assignIncident = useCallback(
    (id: string, owner: string | null): MutationResult => {
      const current = workspaceRef.current;
      const incident = current.incidents.find((candidate) => candidate.id === id);
      if (!incident) return { ok: false, error: 'Incident was not found.' };
      const updated = assignIncidentOwner(incident, owner);
      commit({
        ...current,
        incidents: current.incidents.map((candidate) => (candidate.id === id ? updated : candidate)),
      });
      return { ok: true };
    },
    [commit],
  );

  const addNote = useCallback(
    (id: string, note: string): MutationResult => {
      const current = workspaceRef.current;
      const incident = current.incidents.find((candidate) => candidate.id === id);
      if (!incident) return { ok: false, error: 'Incident was not found.' };
      try {
        const updated = addIncidentNote(incident, note);
        commit({
          ...current,
          incidents: current.incidents.map((candidate) => (candidate.id === id ? updated : candidate)),
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Could not add the note.',
        };
      }
    },
    [commit],
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      const current = workspaceRef.current;
      if (!current.notifications.some((notification) => notification.id === id && !notification.read)) return;
      commit({
        ...current,
        notifications: current.notifications.map((notification) =>
          notification.id === id ? { ...notification, read: true } : notification,
        ),
      });
    },
    [commit],
  );

  const markAllNotificationsRead = useCallback(() => {
    const current = workspaceRef.current;
    if (!current.notifications.some((notification) => !notification.read)) return;
    commit({
      ...current,
      notifications: current.notifications.map((notification) => ({ ...notification, read: true })),
    });
  }, [commit]);

  const clearReadNotifications = useCallback(() => {
    const current = workspaceRef.current;
    const remaining = current.notifications.filter((notification) => !notification.read);
    if (remaining.length === current.notifications.length) return;
    commit({ ...current, notifications: remaining });
  }, [commit]);

  const resetWorkspace = useCallback(() => {
    evaluatorRef.current.reset();
    lastSeqRef.current = -1;
    commit(createInitialWorkspace());
  }, [commit]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      hydrated,
      storageError,
      rules: workspace.rules,
      alerts: workspace.alerts,
      incidents: workspace.incidents,
      notifications: workspace.notifications,
      addRule,
      updateRule,
      deleteRule,
      toggleRule,
      acknowledgeAlert,
      dismissAlert,
      createManualIncident,
      setIncidentStatus,
      assignIncident: assignIncident,
      addIncidentNote: addNote,
      markNotificationRead,
      markAllNotificationsRead,
      clearReadNotifications,
      pushNotification,
      resetWorkspace,
    }),
    [
      hydrated,
      storageError,
      workspace,
      addRule,
      updateRule,
      deleteRule,
      toggleRule,
      acknowledgeAlert,
      dismissAlert,
      createManualIncident,
      assignIncident,
      setIncidentStatus,
      addNote,
      markNotificationRead,
      markAllNotificationsRead,
      clearReadNotifications,
      pushNotification,
      resetWorkspace,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return context;
}
