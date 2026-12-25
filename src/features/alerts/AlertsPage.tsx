import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BellPlus,
  BellRing,
  Check,
  CheckCheck,
  ExternalLink,
  Info,
  Pencil,
  Plus,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { ConfirmDialog, Modal } from '../../components/ui/Overlays';
import {
  Badge,
  Button,
  EmptyState,
  IconButton,
  MetricCard,
  Panel,
  SeverityBadge,
  Switch,
} from '../../components/ui/Primitives';
import {
  ALERT_METRICS,
  ALERT_METRIC_BY_ID,
  ALERT_OPERATORS,
  DURATION_OPTIONS,
  WINDOW_OPTIONS,
  describeRuleCondition,
} from '../../domain/alerts/catalog';
import { formatMetricReading } from '../../domain/alerts/metrics';
import { INSTRUMENTS, SERVICES } from '../../domain/catalog';
import type {
  AlertMetric,
  AlertOperator,
  AlertRecord,
  AlertRule,
  AlertScope,
  AlertSeverity,
} from '../../domain/types';
import { getDesktopNotificationPermission, requestDesktopNotificationPermission, showDesktopNotification } from '../../services/notifications/desktop';
import { validateImportedAlertRule } from '../../services/storage/preferences';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStreamService } from '../../stores/StreamProvider';
import { useToast } from '../../stores/ToastContext';
import { useWorkspace, type AlertRuleDraft } from '../../stores/WorkspaceProvider';
import { cx } from '../../utils/cn';
import { formatDateTime, formatTime, relativeTime } from '../../utils/format';
import './alerts.css';

type InboxTab = 'active' | 'acknowledged' | 'dismissed' | 'all';

const TABS: Array<{ value: InboxTab; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'all', label: 'All' },
];

interface RuleFormState {
  name: string;
  description: string;
  scope: AlertScope;
  targetId: string;
  metric: AlertMetric;
  operator: AlertOperator;
  threshold: string;
  durationMs: number;
  windowMs: number;
  severity: AlertSeverity;
  cooldownSec: string;
  autoIncident: boolean;
  enabled: boolean;
}

function metricsForScope(scope: AlertScope) {
  return ALERT_METRICS.filter((metric) => metric.scopes.includes(scope));
}

function defaultTarget(scope: AlertScope): string {
  if (scope === 'instrument') return 'NOVA';
  if (scope === 'service') return 'payments-api';
  return 'global';
}

function defaultSeverity(metric: AlertMetric): AlertSeverity {
  if (metric === 'apiErrorRate' || metric === 'serviceAvailability') return 'critical';
  if (metric === 'price' || metric === 'networkThroughput') return 'medium';
  return 'high';
}

function createRuleForm(scope: AlertScope, metric: AlertMetric, targetId: string): RuleFormState {
  const metricOption = ALERT_METRICS.find((option) => option.value === metric && option.scopes.includes(scope)) ?? metricsForScope(scope)[0]!;
  const severity = defaultSeverity(metricOption.value);
  return {
    name: '',
    description: '',
    scope,
    targetId,
    metric: metricOption.value,
    operator: metricOption.defaultOperator,
    threshold: String(metricOption.defaultThreshold),
    durationMs: 4000,
    windowMs: 10_000,
    severity,
    cooldownSec: '30',
    autoIncident: severity === 'high' || severity === 'critical',
    enabled: true,
  };
}

function formFromRule(rule: AlertRule): RuleFormState {
  return {
    name: rule.name,
    description: rule.description,
    scope: rule.scope,
    targetId: rule.targetId,
    metric: rule.metric,
    operator: rule.operator,
    threshold: String(rule.threshold),
    durationMs: rule.durationMs,
    windowMs: rule.windowMs,
    severity: rule.severity,
    cooldownSec: String(rule.cooldownSec),
    autoIncident: rule.autoIncident,
    enabled: rule.enabled,
  };
}

function alertSourceLink(alert: AlertRecord): string {
  if (alert.targetType === 'instrument') return `/markets?symbol=${encodeURIComponent(alert.targetId)}`;
  if (alert.targetType === 'service') return `/infrastructure/${encodeURIComponent(alert.targetId)}`;
  return '/infrastructure';
}

export default function AlertsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { preferences, updatePreferences } = usePreferences();
  const { pushToast } = useToast();
  const streamService = useStreamService();
  const {
    rules,
    alerts,
    incidents,
    addRule,
    updateRule,
    deleteRule,
    toggleRule,
    acknowledgeAlert,
    dismissAlert,
    pushNotification,
  } = useWorkspace();

  const [tab, setTab] = useState<InboxTab>('active');
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [form, setForm] = useState<RuleFormState>(() => createRuleForm('global', 'cpu', 'global'));
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<AlertRule | null>(null);
  const [permission, setPermission] = useState(getDesktopNotificationPermission);

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    const scopeParam = searchParams.get('scope');
    const scope: AlertScope = scopeParam === 'instrument' || scopeParam === 'service' || scopeParam === 'global' ? scopeParam : 'global';
    const target = searchParams.get('target') ?? defaultTarget(scope);
    const metricParam = searchParams.get('metric') as AlertMetric | null;
    const validMetric = metricParam && ALERT_METRICS.some((option) => option.value === metricParam && option.scopes.includes(scope)) ? metricParam : metricsForScope(scope)[0]!.value;
    const validTarget =
      scope === 'instrument' && INSTRUMENTS.some((instrument) => instrument.symbol === target)
        ? target
        : scope === 'service' && SERVICES.some((service) => service.id === target)
          ? target
          : defaultTarget(scope);
    setEditingRuleId(null);
    setForm(createRuleForm(scope, validMetric, validTarget));
    setFormErrors([]);
    setRuleModalOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const counts = useMemo(
    () => ({
      active: alerts.filter((alert) => alert.status === 'active').length,
      acknowledged: alerts.filter((alert) => alert.status === 'acknowledged').length,
      dismissed: alerts.filter((alert) => alert.status === 'dismissed').length,
      all: alerts.length,
    }),
    [alerts],
  );
  const filteredAlerts = alerts.filter((alert) => tab === 'all' || alert.status === tab);
  const enabledRules = rules.filter((rule) => rule.enabled).length;
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const triggeredLastHour = alerts.filter((alert) => nowMs - alert.timestamp <= 3_600_000).length;

  const armSpike = () => {
    updatePreferences({ streamScenario: 'traffic-spike' });
    streamService.resume();
    pushToast({
      title: 'Traffic Spike armed',
      message: 'Fleet CPU and latency now ramp up. Starter rules will open alerts and auto-incidents within seconds.',
      tone: 'info',
    });
  };

  const openNewRule = () => {
    setEditingRuleId(null);
    setForm(createRuleForm('global', 'cpu', 'global'));
    setFormErrors([]);
    setRuleModalOpen(true);
  };

  const openEditRule = (rule: AlertRule) => {
    setEditingRuleId(rule.id);
    setForm(formFromRule(rule));
    setFormErrors([]);
    setRuleModalOpen(true);
  };

  const updateForm = <K extends keyof RuleFormState>(key: K, value: RuleFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleScopeChange = (scope: AlertScope) => {
    setForm((current) => {
      const metricOption = metricsForScope(scope)[0]!;
      return {
        ...current,
        scope,
        targetId: defaultTarget(scope),
        metric: metricOption.value,
        operator: metricOption.defaultOperator,
        threshold: String(metricOption.defaultThreshold),
        severity: defaultSeverity(metricOption.value),
        autoIncident: defaultSeverity(metricOption.value) === 'critical' || defaultSeverity(metricOption.value) === 'high',
      };
    });
    setFormErrors([]);
  };

  const handleMetricChange = (metric: AlertMetric) => {
    const option = ALERT_METRIC_BY_ID.get(metric);
    if (!option) return;
    const severity = defaultSeverity(metric);
    setForm((current) => ({
      ...current,
      metric,
      operator: option.defaultOperator,
      threshold: String(option.defaultThreshold),
      severity,
      autoIncident: severity === 'high' || severity === 'critical',
    }));
  };

  const submitRule = (event: FormEvent) => {
    event.preventDefault();
    const candidate: RuleRuleDraftCandidate = {
      name: form.name,
      description: form.description,
      scope: form.scope,
      targetId: form.targetId,
      metric: form.metric,
      operator: form.operator,
      threshold: Number(form.threshold),
      durationMs: form.durationMs,
      windowMs: form.windowMs,
      severity: form.severity,
      cooldownSec: Number(form.cooldownSec),
      autoIncident: form.autoIncident,
      enabled: form.enabled,
    };
    const validation = validateImportedAlertRule(candidate);
    const errors = [...validation.errors];
    const allowedMetrics = metricsForScope(form.scope).map((option) => option.value);
    if (!allowedMetrics.includes(form.metric)) errors.push('Metric is not available for the selected scope.');
    if (form.description.trim().length > 240) errors.push('Description must be 240 characters or fewer.');
    if (!form.targetId) errors.push('Choose a target for this rule.');
    if (errors.length > 0) {
      setFormErrors(errors.slice(0, 5));
      return;
    }
    const draft: AlertRuleDraft = {
      ...(candidate as AlertRuleDraft),
      name: form.name.trim(),
      description: form.description.trim(),
    };
    if (editingRuleId) {
      updateRule(editingRuleId, draft);
      pushToast({ title: `Rule updated · ${draft.name}`, message: 'Evaluation state and cooldown were reset for this rule.', tone: 'success' });
    } else {
      addRule(draft);
      pushToast({ title: `Rule created · ${draft.name}`, message: `${describeRuleCondition(draft)} · ${draft.severity} severity.`, tone: 'success' });
    }
    setRuleModalOpen(false);
    setEditingRuleId(null);
  };

  const handleDesktopToggle = async (next: boolean) => {
    if (!next) {
      updatePreferences({ desktopNotifications: false });
      pushToast({ title: 'Desktop notifications disabled', tone: 'info' });
      return;
    }
    const result = await requestDesktopNotificationPermission();
    setPermission(result);
    if (result === 'granted') {
      updatePreferences({ desktopNotifications: true });
      pushToast({ title: 'Desktop notifications enabled', message: 'New qualifying alerts can now raise a browser notification.', tone: 'success' });
    } else if (result === 'denied') {
      updatePreferences({ desktopNotifications: false });
      pushToast({ title: 'Desktop notifications blocked', message: 'Permission was denied. Allow notifications in browser site settings to use this feature.', tone: 'warning' });
    } else {
      updatePreferences({ desktopNotifications: false });
      pushToast({ title: 'Desktop notifications unavailable', message: 'This browser does not expose the Notification API.', tone: 'warning' });
    }
  };

  const sendTestNotification = () => {
    const sent = showDesktopNotification('PulseGrid test notification', 'Desktop notifications are connected to qualifying alert triggers.', `test-${Date.now()}`);
    pushNotification({
      category: 'system',
      severity: 'info',
      title: 'Test notification sent',
      message: sent ? 'A browser desktop notification was dispatched for this local workspace.' : 'In-app notification recorded. Desktop delivery was not requested or permission is unavailable.',
      link: '/alerts',
      entity: 'notifications',
    });
    pushToast({ title: sent ? 'Test notification sent' : 'In-app test notification recorded', message: sent ? 'Check your desktop notification tray.' : 'Enable desktop notifications to test OS delivery.', tone: 'success' });
  };

  const activeRuleTargetLabel = (rule: AlertRule): string => {
    if (rule.scope === 'instrument') return INSTRUMENTS.find((instrument) => instrument.symbol === rule.targetId)?.name ?? rule.targetId;
    if (rule.scope === 'service') return SERVICES.find((service) => service.id === rule.targetId)?.name ?? rule.targetId;
    return 'All services';
  };

  const selectedMetricOptions = metricsForScope(form.scope);
  const currentMetricOption = ALERT_METRIC_BY_ID.get(form.metric);

  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">PulseGrid <span className="sep">/</span> Alert Center</p>
          <h1 className="page-title">Alert Center</h1>
          <p className="page-sub">
            Rules evaluate every simulated stream snapshot. Firing creates an alert event, a notification, and optionally an incident with cooldown protection.
          </p>
        </div>
        <div className="page-head-actions">
          <Badge tone="accent" dot>Evaluating on snapshot</Badge>
          <Button variant="primary" icon={Plus} onClick={openNewRule}>
            New alert rule
          </Button>
        </div>
      </header>

      <div className="metric-grid">
        <MetricCard label="Active alerts" value={counts.active} icon={BellRing} accent hint={counts.active > 0 ? 'Waiting for acknowledgement' : 'No unacknowledged alerts'} />
        <MetricCard label="Acknowledged" value={counts.acknowledged} icon={CheckCheck} hint={`${counts.dismissed} dismissed · ${counts.all} total retained`} />
        <MetricCard label="Enabled rules" value={`${enabledRules}/${rules.length}`} icon={SlidersHorizontal} hint={`${ALERT_METRICS.length} supported metrics · cooldown protected`} />
        <MetricCard label="Triggered · last hour" value={triggeredLastHour} icon={Zap} hint="Alerts generated by snapshot evaluation" />
      </div>

      <Panel
        eyebrow="Alert inbox"
        title="Firing history"
        subtitle="Newest first. Acknowledge, dismiss or jump to the source metric. Auto-created incidents are linked when present."
        actions={<Badge tone="neutral">{counts.all} retained · max 300</Badge>}
        flush
      >
        <div className="tabs" role="tablist" aria-label="Filter alerts by status" style={{ padding: '0 12px' }}>
          {TABS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={tab === option.value}
              className="tab"
              onClick={() => setTab(option.value)}
            >
              {option.label}
              <span className="count-badge">{counts[option.value]}</span>
            </button>
          ))}
        </div>
        <div role="tabpanel" aria-label={`${tab} alerts`}>
          {filteredAlerts.length === 0 ? (
            <EmptyState
              icon={BellRing}
              title={tab === 'active' && counts.all === 0 ? 'No alerts have fired yet' : `No ${tab} alerts`}
              description={
                tab === 'active' && counts.all === 0
                  ? 'Starter rules stay quiet during calm baseline traffic. Arm a scenario such as Traffic Spike and watch CPU, latency and error rules fire within seconds.'
                  : tab === 'active'
                    ? 'Everything in this status bucket is clear. Check Acknowledged, Dismissed or All for history.'
                    : 'Alerts appear here when a rule threshold is met after its sustained duration and cooldown checks.'
              }
              action={
                counts.all === 0 ? (
                  <Button variant="primary" icon={Zap} onClick={armSpike}>
                    Arm traffic spike
                  </Button>
                ) : tab !== 'all' ? (
                  <Button onClick={() => setTab('all')}>View all alerts</Button>
                ) : undefined
              }
            />
          ) : (
            <ul className="alert-list">
              {filteredAlerts.map((alert) => {
                const incident = incidents.find((candidate) => candidate.alertId === alert.id);
                return (
                  <li key={alert.id} className={cx('alert-card', `is-${alert.status}`)}>
                    <div className="alert-sev">
                      <SeverityBadge severity={alert.severity} />
                      <span className={`alert-status-dot is-${alert.status}`} aria-hidden="true" />
                    </div>
                    <div className="alert-main">
                      <div className="alert-title-row">
                        <h3 className="alert-title">{alert.ruleName}</h3>
                        <Badge tone={alert.status === 'active' ? 'critical' : alert.status === 'acknowledged' ? 'warning' : 'neutral'}>
                          {alert.status}
                        </Badge>
                        <span className="mono alert-time" title={formatDateTime(alert.timestamp)}>
                          {relativeTime(alert.timestamp)}
                        </span>
                      </div>
                      <p className="alert-message">{alert.message}</p>
                      <div className="alert-meta">
                        <span className="mono"><strong>{alert.targetLabel}</strong></span>
                        <span>·</span>
                        <span>{alert.metricLabel} = <strong className="mono">{formatMetricReading(alert.metric, alert.value)}</strong></span>
                        <span>·</span>
                        <span className="mono">threshold {alert.threshold}{alert.metric === 'price' || alert.metric === 'priceChangePct' ? (alert.metric === 'price' ? ' USD' : '%') : alert.unit === '%' ? '%' : ` ${alert.unit}`}</span>
                        <span>·</span>
                        <span className="mono">{formatTime(alert.timestamp)} local</span>
                      </div>
                    </div>
                    <div className="alert-actions">
                      {alert.status === 'active' ? (
                        <Button
                          size="sm"
                          icon={Check}
                          onClick={() => {
                            acknowledgeAlert(alert.id);
                            pushToast({ title: 'Alert acknowledged', message: `${alert.ruleName} · ${alert.targetLabel}`, tone: 'success' });
                          }}
                        >
                          Acknowledge
                        </Button>
                      ) : null}
                      {alert.status !== 'dismissed' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={X}
                          onClick={() => {
                            dismissAlert(alert.id);
                            pushToast({ title: 'Alert dismissed', message: 'Historical record is retained in the alert log.', tone: 'info' });
                          }}
                        >
                          Dismiss
                        </Button>
                      ) : null}
                      <Link to={alertSourceLink(alert)} className="btn btn-sm btn-ghost">
                        <ExternalLink size={12} aria-hidden="true" /> Source
                      </Link>
                      {incident ? (
                        <Link to={`/incidents?incident=${encodeURIComponent(incident.id)}`} className="btn btn-sm btn-ghost">
                          Incident <ExternalLink size={12} aria-hidden="true" />
                        </Link>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Panel>

      <div className="alerts-bottom">
        <Panel
          eyebrow="Rule engine"
          title="Alert rules"
          subtitle="Enable, edit or remove rules. Edits reset that rule’s evaluation state so sustained timers start fresh."
          actions={<Button size="sm" icon={BellPlus} onClick={openNewRule}>New rule</Button>}
          flush
        >
          {rules.length === 0 ? (
            <EmptyState icon={SlidersHorizontal} title="No alert rules configured" description="Create a rule for price movement, CPU, latency, errors, network throughput, availability or queue depth." action={<Button variant="primary" size="sm" onClick={openNewRule}>Create your first rule</Button>} />
          ) : (
            <ul className="rule-list">
              {rules.map((rule) => (
                <li key={rule.id} className={cx('rule-row', !rule.enabled && 'is-disabled')}>
                  <div className="rule-copy">
                    <div className="rule-title-row">
                      <h3 className="rule-name">{rule.name}</h3>
                      <SeverityBadge severity={rule.severity} />
                      {rule.autoIncident ? <Badge tone="neutral">Auto-incident</Badge> : null}
                      {!rule.enabled ? <Badge tone="neutral">Disabled</Badge> : null}
                    </div>
                    <p className="rule-condition mono">{activeRuleTargetLabel(rule)} · {describeRuleCondition(rule)}</p>
                    {rule.description ? <p className="rule-desc">{rule.description}</p> : null}
                    <p className="rule-meta mono">
                      Window {Math.round(rule.windowMs / 1000)}s · Cooldown {rule.cooldownSec}s · {rule.lastTriggeredAt ? `Last fired ${relativeTime(rule.lastTriggeredAt)}` : 'Never fired'}
                    </p>
                  </div>
                  <div className="rule-actions">
                    <Switch
                      checked={rule.enabled}
                      onChange={(enabled) => {
                        toggleRule(rule.id, enabled);
                        pushToast({ title: `${rule.name} ${enabled ? 'enabled' : 'disabled'}`, tone: 'info' });
                      }}
                      label={`${rule.enabled ? 'Disable' : 'Enable'} rule ${rule.name}`}
                      hideLabel
                    />
                    <IconButton label={`Edit rule ${rule.name}`} size="sm" icon={Pencil} onClick={() => openEditRule(rule)} />
                    <IconButton label={`Delete rule ${rule.name}`} size="sm" icon={Trash2} onClick={() => setDeleteTarget(rule)} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          eyebrow="Delivery preferences"
          title="Notification preferences"
          subtitle="In-app notifications are always recorded. Desktop notifications require your explicit opt-in."
        >
          <Switch
            checked={preferences.desktopNotifications && permission === 'granted'}
            onChange={(next) => void handleDesktopToggle(next)}
            label="Desktop notifications"
            description={
              permission === 'unsupported'
                ? 'Not supported in this browser. In-app notifications keep working.'
                : permission === 'denied'
                  ? 'Permission is blocked in browser settings. Reset it in site settings to enable.'
                  : permission === 'granted'
                    ? 'Browser permission granted. Qualifying alerts can raise a desktop notification.'
                    : 'We request browser permission only when you turn this on.'
            }
          />
          <div className="form-grid" style={{ marginTop: 8 }}>
            <label className="field span-2">
              <span className="field-label">Minimum desktop severity</span>
              <select
                className="select"
                value={preferences.notifyMinSeverity}
                disabled={!preferences.desktopNotifications}
                onChange={(event) => updatePreferences({ notifyMinSeverity: event.target.value as 'info' | 'warn' | 'error' | 'critical' })}
              >
                <option value="info">All alerts (low and above)</option>
                <option value="warn">Medium and above</option>
                <option value="error">High and above</option>
                <option value="critical">Critical only</option>
              </select>
              <span className="field-hint">Desktop delivery is layered on top of in-app notifications and toasts. Nothing is sent to a server.</span>
            </label>
          </div>
          <div className="btn-group" style={{ marginTop: 14 }}>
            <Button
              size="sm"
              icon={Send}
              disabled={!preferences.desktopNotifications || permission !== 'granted'}
              onClick={sendTestNotification}
            >
              Send test notification
            </Button>
            <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
              Permission: {permission}
            </span>
          </div>
          <div className="banner" style={{ marginTop: 14 }}>
            <Info size={14} aria-hidden="true" />
            <div>
              Cooldown and deduplication: a rule cannot fire again inside its cooldown window. Auto-incident creation is skipped if an
              open incident already exists for that rule.
            </div>
          </div>
        </Panel>
      </div>

      <Modal
        open={ruleModalOpen}
        onClose={() => setRuleModalOpen(false)}
        title={editingRuleId ? 'Edit alert rule' : 'Create alert rule'}
        description="Rules evaluate the latest worker snapshot. All times and thresholds refer to simulated telemetry."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRuleModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="alert-rule-form">
              {editingRuleId ? 'Save changes' : 'Create rule'}
            </Button>
          </>
        }
      >
        <form id="alert-rule-form" className="form-section" onSubmit={submitRule} noValidate>
          {formErrors.length > 0 ? (
            <div className="error-state" role="alert">
              <Info size={16} aria-hidden="true" />
              <div>
                <h3>Check the rule details</h3>
                <ul style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {formErrors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          <div className="form-grid">
            <label className="field span-2">
              <span className="field-label">Rule name</span>
              <input
                className="input"
                value={form.name}
                onChange={(event) => updateForm('name', event.target.value)}
                placeholder="e.g. Payments P95 breach"
                maxLength={80}
                aria-label="Rule name"
                aria-invalid={formErrors.some((error) => error.startsWith('name'))}
              />
              <span className="field-hint">3–64 characters. Shown in alerts, notifications and incidents.</span>
            </label>
            <label className="field span-2">
              <span className="field-label">Description <span className="optional">optional</span></span>
              <textarea
                className="textarea"
                value={form.description}
                onChange={(event) => updateForm('description', event.target.value)}
                placeholder="What does this rule protect? Add operator context."
                maxLength={240}
                rows={2}
                aria-label="Description"
              />
            </label>

            <label className="field">
              <span className="field-label">Source scope</span>
              <select className="select" value={form.scope} onChange={(event) => handleScopeChange(event.target.value as AlertScope)} aria-label="Source scope">
                <option value="instrument">Market instrument</option>
                <option value="service">Infrastructure service</option>
                <option value="global">All services (fleet aggregate)</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Target</span>
              {form.scope === 'instrument' ? (
                <select className="select" value={form.targetId} onChange={(event) => updateForm('targetId', event.target.value)} aria-label="Target">
                  {INSTRUMENTS.map((instrument) => (
                    <option key={instrument.symbol} value={instrument.symbol}>
                      {instrument.symbol} · {instrument.name}
                    </option>
                  ))}
                </select>
              ) : form.scope === 'service' ? (
                <select className="select" value={form.targetId} onChange={(event) => updateForm('targetId', event.target.value)} aria-label="Target">
                  {SERVICES.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name} ({service.id})
                    </option>
                  ))}
                </select>
              ) : (
                <input className="input" value="All services · request-weighted aggregate" readOnly aria-readonly="true" aria-label="Target" />
              )}
            </label>

            <label className="field">
              <span className="field-label">Metric</span>
              <select className="select" value={form.metric} onChange={(event) => handleMetricChange(event.target.value as AlertMetric)} aria-label="Metric">
                {selectedMetricOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label} ({option.unit})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Condition</span>
              <select className="select" value={form.operator} onChange={(event) => updateForm('operator', event.target.value as AlertOperator)} aria-label="Condition">
                {ALERT_OPERATORS.map((operator) => (
                  <option key={operator.value} value={operator.value}>
                    {operator.label}
                  </option>
                ))}
              </select>
              <span className="field-hint">{ALERT_OPERATORS.find((operator) => operator.value === form.operator)?.description}</span>
            </label>

            <label className="field">
              <span className="field-label">Threshold {currentMetricOption ? `(${currentMetricOption.unit})` : ''}</span>
              <input
                className="input mono"
                type="number"
                step="any"
                value={form.threshold}
                onChange={(event) => updateForm('threshold', event.target.value)}
                aria-label="Threshold"
                aria-invalid={formErrors.some((error) => error.startsWith('threshold'))}
              />
              <span className="field-hint">
                {form.operator === 'changePct'
                  ? 'Absolute % change versus the oldest sample in the window.'
                  : form.metric === 'priceChangePct'
                    ? 'Signed percentage, e.g. −4 for a sell-off.'
                    : 'Numeric threshold in the metric unit.'}
              </span>
            </label>
            <label className="field">
              <span className="field-label">Severity</span>
              <select className="select" value={form.severity} onChange={(event) => updateForm('severity', event.target.value as AlertSeverity)} aria-label="Severity">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </label>

            <label className="field">
              <span className="field-label">Evaluation window</span>
              <select className="select" value={form.windowMs} onChange={(event) => updateForm('windowMs', Number(event.target.value))} aria-label="Evaluation window">
                {WINDOW_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <span className="field-hint">History retained for per-rule % change comparisons.</span>
            </label>
            <label className="field">
              <span className="field-label">Sustained duration {form.operator === 'gtForDuration' ? '' : <span className="optional">(used by sustained-above)</span>}</span>
              <select
                className="select"
                value={form.durationMs}
                onChange={(event) => updateForm('durationMs', Number(event.target.value))}
                disabled={form.operator !== 'gtForDuration'}
                aria-label="Sustained duration"
              >
                {DURATION_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <span className="field-hint">The condition must hold continuously for this long before firing.</span>
            </label>
            <label className="field">
              <span className="field-label">Cooldown (seconds)</span>
              <input
                className="input mono"
                type="number"
                min={0}
                max={86400}
                step={1}
                value={form.cooldownSec}
                onChange={(event) => updateForm('cooldownSec', event.target.value)}
                aria-label="Cooldown (seconds)"
                aria-invalid={formErrors.some((error) => error.startsWith('cooldownSec'))}
              />
              <span className="field-hint">Minimum gap between triggers for this rule.</span>
            </label>
            <div className="field" style={{ justifyContent: 'center', gap: 10 }}>
              <label className="checkbox">
                <input type="checkbox" checked={form.autoIncident} onChange={(event) => updateForm('autoIncident', event.target.checked)} />
                <span>
                  <strong>Open incident automatically</strong>
                  Create a linked incident when the rule fires (unless one is already open for it).
                </span>
              </label>
              <label className="checkbox">
                <input type="checkbox" checked={form.enabled} onChange={(event) => updateForm('enabled', event.target.checked)} />
                <span>
                  <strong>Rule enabled</strong>
                  Start evaluating immediately after saving.
                </span>
              </label>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title={`Delete “${deleteTarget?.name ?? ''}”?`}
        description="The rule stops evaluating immediately. Historical alerts and incidents keep their embedded rule names."
        confirmLabel="Delete rule"
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteRule(deleteTarget.id);
          pushToast({ title: `Rule deleted · ${deleteTarget.name}`, tone: 'info' });
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}

type RuleRuleDraftCandidate = {
  name: string;
  description: string;
  scope: AlertScope;
  targetId: string;
  metric: AlertMetric;
  operator: AlertOperator;
  threshold: number;
  durationMs: number;
  windowMs: number;
  severity: AlertSeverity;
  cooldownSec: number;
  autoIncident: boolean;
  enabled: boolean;
};
