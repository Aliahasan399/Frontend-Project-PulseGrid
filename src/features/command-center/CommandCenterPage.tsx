import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BellRing,
  Boxes,
  CandlestickChart,
  ChevronRight,
  HeartPulse,
  Info,
  Pause,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Siren,
  Sparkles,
  X,
} from 'lucide-react';
import type { EChartsCoreOption } from 'echarts/core';
import { EChart } from '../../components/charts/EChart';
import { Sparkline } from '../../components/charts/Sparkline';
import { SideDrawer } from '../../components/ui/Overlays';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  HealthBadge,
  IconButton,
  MetricCard,
  Panel,
  ProgressBar,
  Segmented,
  SeverityBadge,
  Switch,
} from '../../components/ui/Primitives';
import { SCENARIOS, SCENARIO_BY_ID, SCENARIO_DURATION_SECONDS } from '../../domain/catalog';
import { getScenarioEffects } from '../../domain/simulation/scenarios';
import { buildAggregateHistory } from '../../domain/simulation/history';
import type { AggregatePoint, DashboardWidgetId, ScenarioId, TimeRange } from '../../domain/types';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStream, useStreamService } from '../../stores/StreamProvider';
import { useToast } from '../../stores/ToastContext';
import { useUI } from '../../stores/UIContext';
import { useWorkspace } from '../../stores/WorkspaceProvider';
import { baseAxis, baseTooltip, chartPalette } from '../../utils/chartTheme';
import { cx } from '../../utils/cn';
import {
  formatCompact,
  formatCurrency,
  formatDateLong,
  formatNumber,
  formatPct,
  formatRate,
  formatSignedPct,
  formatTime,
  relativeTime,
} from '../../utils/format';
import {
  DASHBOARD_WIDGET_LABELS,
  TIME_RANGE_OPTIONS,
} from '../../services/storage/preferences';
import './command-center.css';

type PulseMetric = 'marketIndex' | 'throughput' | 'latencyP95' | 'errorRate';

const PULSE_METRICS: Array<{ value: PulseMetric; label: string }> = [
  { value: 'marketIndex', label: 'Market index' },
  { value: 'throughput', label: 'Throughput' },
  { value: 'latencyP95', label: 'P95 latency' },
  { value: 'errorRate', label: 'Error rate' },
];

function metricValue(point: AggregatePoint, metric: PulseMetric): number {
  return point[metric];
}

export default function CommandCenterPage() {
  const { preferences, updatePreferences, resolvedTheme } = usePreferences();
  const { openGuide } = useUI();
  const { pushToast } = useToast();
  const stream = useStream();
  const streamService = useStreamService();
  const { alerts, incidents, notifications } = useWorkspace();

  const [range, setRange] = useState<TimeRange>(preferences.defaultTimeRange);
  const [pulseMetric, setPulseMetric] = useState<PulseMetric>('marketIndex');
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const [historyEpoch] = useState(() => Date.now());
  const baseHistory = useMemo(() => buildAggregateHistory(historyEpoch, 0x51a7c0de), [historyEpoch]);
  const snapshot = stream.snapshot;
  const palette = useMemo(() => chartPalette(resolvedTheme, preferences.accent), [resolvedTheme, preferences.accent]);

  const mergedHistory = useMemo(() => {
    const lastPoint = baseHistory[baseHistory.length - 1];
    if (!lastPoint) return baseHistory;
    if (!snapshot) return baseHistory;
    const frame = snapshot.frame;
    const lastMinute = Math.floor(snapshot.timestamp / 60_000) * 60_000;
    const livePoint: AggregatePoint = {
      t: lastMinute,
      throughput: snapshot.rates.processed,
      marketIndex: frame.aggregate.marketIndex,
      cpu: frame.aggregate.cpu,
      memory: frame.aggregate.memory,
      latencyP95: frame.aggregate.latencyP95,
      errorRate: frame.aggregate.errorRate,
      networkIn: frame.aggregate.networkIn,
      networkOut: frame.aggregate.networkOut,
    };
    const next = baseHistory.slice();
    if (lastMinute <= lastPoint.t) next[next.length - 1] = livePoint;
    else {
      next.push(livePoint);
      if (next.length > 1440) next.shift();
    }
    return next;
  }, [baseHistory, snapshot]);

  const rangeMinutes = TIME_RANGE_OPTIONS.find((option) => option.value === range)?.minutes ?? 60;
  const cutoff = Math.floor(clock / 60_000) * 60_000 - rangeMinutes * 60_000;
  const rangePoints = useMemo(
    () => mergedHistory.filter((point) => point.t >= cutoff),
    [mergedHistory, cutoff],
  );

  const pulseOption = useMemo<EChartsCoreOption>(() => {
    const color =
      pulseMetric === 'marketIndex'
        ? palette.series[0]
        : pulseMetric === 'throughput'
          ? palette.series[1]
          : pulseMetric === 'latencyP95'
            ? palette.series[2]
            : palette.series[4];
    const points = rangePoints;
    return {
      animation: preferences.chartAnimations,
      grid: { left: 4, right: 10, top: 16, bottom: 2, containLabel: true },
      tooltip: {
        ...baseTooltip(palette),
        valueFormatter: (value: unknown) =>
          pulseMetric === 'marketIndex'
            ? `${formatNumber(Number(value), 2)} pts`
            : pulseMetric === 'throughput'
              ? `${formatNumber(Number(value), 0)} ev/s`
              : pulseMetric === 'latencyP95'
                ? `${formatNumber(Number(value), 1)} ms`
                : `${formatNumber(Number(value), 2)}%`,
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((point) => formatTime(point.t).slice(0, 5)),
        ...baseAxis(palette),
        splitLine: { show: false },
        axisLabel: { ...baseAxis(palette).axisLabel, interval: Math.max(0, Math.ceil(points.length / 7) - 1) },
      },
      yAxis: {
        type: 'value',
        scale: true,
        ...baseAxis(palette),
        axisLine: { show: false },
      },
      series: [
        {
          type: 'line',
          name: PULSE_METRICS.find((item) => item.value === pulseMetric)?.label,
          data: points.map((point) => metricValue(point, pulseMetric)),
          showSymbol: false,
          smooth: false,
          lineStyle: { width: 2, color },
          itemStyle: { color },
          areaStyle: { color, opacity: 0.1 },
        },
      ],
    };
  }, [palette, preferences.chartAnimations, pulseMetric, rangePoints]);

  const networkOption = useMemo<EChartsCoreOption>(() => {
    const points = rangePoints.slice(-14);
    const axis = baseAxis(palette);
    return {
      animation: preferences.chartAnimations,
      grid: { left: 2, right: 6, top: 26, bottom: 2, containLabel: true },
      tooltip: { ...baseTooltip(palette), axisPointer: { type: 'shadow' } },
      legend: {
        top: 0,
        right: 0,
        itemWidth: 10,
        itemHeight: 6,
        textStyle: { color: palette.muted, fontSize: 10, fontFamily: 'JetBrains Mono Variable, monospace' },
      },
      xAxis: {
        type: 'category',
        data: points.map((point) => formatTime(point.t).slice(0, 5)),
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, interval: Math.max(0, Math.ceil(points.length / 5) - 1) },
      },
      yAxis: { type: 'value', ...axis, axisLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: '{value}' } },
      series: [
        {
          name: 'Ingress MB/s',
          type: 'bar',
          data: points.map((point) => point.networkIn),
          itemStyle: { color: palette.series[1], borderRadius: [3, 3, 0, 0] },
          barMaxWidth: 9,
        },
        {
          name: 'Egress MB/s',
          type: 'bar',
          data: points.map((point) => point.networkOut),
          itemStyle: { color: palette.series[0], borderRadius: [3, 3, 0, 0] },
          barMaxWidth: 9,
        },
      ],
    };
  }, [palette, preferences.chartAnimations, rangePoints]);

  if (!snapshot) {
    return (
      <div className="page page-enter">
        <header className="page-head">
          <div className="page-head-main">
            <p className="page-kicker">PulseGrid <span className="sep">/</span> Command Center</p>
            <h1 className="page-title">Operations overview</h1>
            <p className="page-sub">
              Starting the synthetic stream worker. Market quotes, service telemetry and alerts will fill in within a moment.
            </p>
          </div>
        </header>
        {stream.connection === 'error' ? (
          <Panel title="Stream worker unavailable">
            <ErrorState
              title="Could not start synthetic ingestion"
              message={stream.connectionMessage ?? 'The stream worker failed to start.'}
              onRetry={() => streamService.retryWorker()}
              retryLabel="Restart worker"
            />
          </Panel>
        ) : (
          <div className="metric-grid cc-kpis">
            {Array.from({ length: 6 }, (_, index) => (
              <div className="metric-card" key={index}>
                <div className="skeleton" style={{ height: 10, width: '48%', marginBottom: 14 }} />
                <div className="skeleton" style={{ height: 26, width: '62%', marginBottom: 14 }} />
                <div className="skeleton" style={{ height: 10, width: '80%' }} />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const frame = snapshot.frame;
  const aggregate = frame.aggregate;
  const services = frame.services;
  const quotes = frame.instruments;
  const scenario = SCENARIO_BY_ID.get(frame.scenario);
  const effects = getScenarioEffects(frame.scenario, frame.scenarioProgress);
  const activeAlerts = alerts.filter((alert) => alert.status === 'active');
  const openIncidents = incidents.filter((incident) => incident.status !== 'resolved');
  const degraded = services.filter((service) => service.status === 'degraded').length;
  const severe = services.filter((service) => service.status === 'critical' || service.status === 'down').length;
  const healthy = services.filter((service) => service.status === 'healthy').length;
  const healthScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        100 - degraded * 7 - severe * 16 - Math.min(12, activeAlerts.length * 5) - Math.max(0, aggregate.errorRate - 2) * 2,
      ),
    ),
  );
  const healthLabel = healthScore >= 90 ? 'Operational' : healthScore >= 70 ? 'Degraded' : 'Critical';
  const healthTone = healthScore >= 90 ? 'success' : healthScore >= 70 ? 'warning' : 'critical';
  const throughputSpark = stream.liveHistory.slice(-18).map((point) => point.throughput);
  const movers = [...quotes].sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct)).slice(0, 5);
  const importantEvents = [...stream.events]
    .reverse()
    .filter((event) => ['warn', 'error', 'critical'].includes(event.severity) || event.category === 'alert')
    .slice(0, 6);
  const fallbackEvents = importantEvents.length > 0 ? importantEvents : [...stream.events].reverse().slice(0, 6);
  const currentPulseValue = metricValue(
    {
      t: snapshot.timestamp,
      throughput: snapshot.rates.processed,
      marketIndex: aggregate.marketIndex,
      cpu: aggregate.cpu,
      memory: aggregate.memory,
      latencyP95: aggregate.latencyP95,
      errorRate: aggregate.errorRate,
      networkIn: aggregate.networkIn,
      networkOut: aggregate.networkOut,
    },
    pulseMetric,
  );
  const scenarioElapsed = (frame.scenarioProgress * SCENARIO_DURATION_SECONDS).toFixed(1);
  const paused = stream.connection === 'paused';

  const handleRefresh = () => {
    setRefreshing(true);
    streamService.refresh();
    window.setTimeout(() => setRefreshing(false), 500);
  };

  const moveWidget = (id: DashboardWidgetId, direction: -1 | 1) => {
    updatePreferences((current) => {
      const index = current.dashboard.findIndex((widget) => widget.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.dashboard.length) return current;
      const next = current.dashboard.slice();
      const a = next[index];
      const b = next[target];
      if (!a || !b) return current;
      next[index] = b;
      next[target] = a;
      return { ...current, dashboard: next };
    });
  };

  const toggleWidget = (id: DashboardWidgetId, visible: boolean) => {
    updatePreferences((current) => ({
      ...current,
      dashboard: current.dashboard.map((widget) => (widget.id === id ? { ...widget, visible } : widget)),
    }));
  };

  const resetDashboard = () => {
    const order: DashboardWidgetId[] = ['pulse', 'markets', 'health', 'network', 'events', 'activity'];
    updatePreferences((current) => ({
      ...current,
      dashboard: order.map((id) => ({ id, visible: true })),
    }));
    pushToast({ title: 'Dashboard layout reset', tone: 'success' });
  };

  const handleScenario = (value: string) => {
    updatePreferences({ streamScenario: value as ScenarioId });
    pushToast({
      title: `Scenario · ${SCENARIO_BY_ID.get(value as ScenarioId)?.label ?? value}`,
      message: 'The worker timeline restarts for this scenario. Watch coupled metrics react over the next 60 seconds.',
      tone: 'info',
    });
  };

  const symptoms: string[] = [];
  if (aggregate.cpu > 80) symptoms.push('high fleet CPU');
  if (aggregate.latencyP95 > 420) symptoms.push('rising P95 latency');
  if (aggregate.errorRate > 3) symptoms.push('error budget burn');
  if (aggregate.memory > 82) symptoms.push('heap pressure');
  if (degraded + severe > 0) symptoms.push(`${degraded + severe} service${degraded + severe === 1 ? '' : 's'} affected`);

  const visibleWidgets = preferences.dashboard.filter((widget) => widget.visible);

  const renderWidget = (id: DashboardWidgetId) => {
    switch (id) {
      case 'pulse':
        return (
          <Panel
            key={id}
            className="cc-widget w-pulse"
            eyebrow="Aggregate history · live overlay"
            title="System pulse"
            subtitle="24 hours of synthetic one-minute baseline, updated by the live worker each snapshot."
            actions={
              <Segmented
                options={PULSE_METRICS}
                value={pulseMetric}
                onChange={setPulseMetric}
                ariaLabel="Select system pulse metric"
                size="sm"
              />
            }
            footer={
              <>
                <span className="sim-note">
                  <Info size={12} aria-hidden="true" /> Simulated metrics · {range} window · {rangePoints.length} points
                </span>
                <span className="mono" style={{ color: 'var(--text-secondary)' }}>
                  Now {pulseMetric === 'marketIndex'
                    ? `${formatNumber(currentPulseValue, 2)} pts`
                    : pulseMetric === 'throughput'
                      ? formatRate(currentPulseValue, 0)
                      : pulseMetric === 'latencyP95'
                        ? `${formatNumber(currentPulseValue, 1)} ms`
                        : formatPct(currentPulseValue)}
                </span>
              </>
            }
          >
            <EChart
              option={pulseOption}
              height={268}
              ariaLabel={`${PULSE_METRICS.find((item) => item.value === pulseMetric)?.label} over the last ${range}. Current value ${currentPulseValue.toFixed(2)}.`}
            />
          </Panel>
        );
      case 'health':
        return (
          <Panel
            key={id}
            className="cc-widget w-health"
            eyebrow="Service mesh"
            title="Service health"
            subtitle={`${healthy} healthy · ${degraded} degraded · ${severe} critical or down`}
            actions={<Badge tone={healthTone as 'success' | 'warning' | 'critical'} dot>{healthLabel}</Badge>}
            footer={
              <>
                <span>Weighted aggregate · {formatNumber(aggregate.rps, 0)} req/s</span>
                <Link to="/infrastructure" className="link-btn">
                  Observatory <ArrowRight size={12} aria-hidden="true" />
                </Link>
              </>
            }
          >
            <ul className="cc-service-list">
              {services.map((service) => {
                const label = stream.seed?.services.find((item) => item.id === service.id)?.shortName ?? service.id;
                return (
                  <li key={service.id}>
                    <Link to={`/infrastructure/${service.id}`} className="cc-service-row">
                      <span className="cc-service-name">
                        <span className="mono">{label}</span>
                        <HealthBadge status={service.status} />
                      </span>
                      <span className="cc-service-metrics">
                        <span className="mono">{formatNumber(service.rps, 0)} rps</span>
                        <span className="mono">{formatNumber(service.cpu, 0)}% cpu</span>
                        <span className={cx('mono', service.errorRate > 4 ? 'tone-critical' : '')}>
                          {formatPct(service.errorRate, 1)} err
                        </span>
                      </span>
                      <ProgressBar
                        value={service.cpu / 100}
                        tone={service.cpu >= 90 ? 'critical' : service.cpu >= 78 ? 'warning' : 'accent'}
                        label={`${label} CPU utilization`}
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Panel>
        );
      case 'markets':
        return (
          <Panel
            key={id}
            className="cc-widget w-markets"
            eyebrow="Simulated market data"
            title="Market overview"
            subtitle="Largest absolute movers across the 12 synthetic instruments."
            actions={<Badge tone="accent">Simulated</Badge>}
            footer={
              <>
                <span>Index {formatNumber(aggregate.marketIndex, 2)} pts</span>
                <Link to="/markets" className="link-btn">
                  Open markets <ArrowRight size={12} aria-hidden="true" />
                </Link>
              </>
            }
          >
            <ul className="cc-movers">
              {movers.map((quote) => (
                <li key={quote.symbol}>
                  <Link to={`/markets?symbol=${quote.symbol}`} className="cc-mover-row">
                    <span className="cc-mover-id">
                      <strong className="mono">{quote.symbol}</strong>
                      <small>{stream.seed?.instruments.find((item) => item.symbol === quote.symbol)?.name ?? ''}</small>
                    </span>
                    <span className="cc-mover-spark" style={{ color: quote.changePct >= 0 ? 'var(--success)' : 'var(--critical)' }}>
                      <Sparkline values={quote.sparkline.slice(-16)} width={64} height={22} color="currentColor" />
                    </span>
                    <span className="cc-mover-price mono">{formatCurrency(quote.price)}</span>
                    <span className={cx('cc-mover-change mono', quote.changePct >= 0 ? 'is-up' : 'is-down')}>
                      {formatSignedPct(quote.changePct)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        );
      case 'network':
        return (
          <Panel
            key={id}
            className="cc-widget w-network"
            eyebrow="Simulated network activity"
            title="Network activity"
            subtitle="Aggregate service ingress and egress in MB/s."
            footer={
              <>
                <span>Current in {formatNumber(aggregate.networkIn, 1)} MB/s</span>
                <span>out {formatNumber(aggregate.networkOut, 1)} MB/s</span>
              </>
            }
          >
            <EChart
              option={networkOption}
              height={218}
              ariaLabel={`Network ingress and egress over the selected ${range} window. Current ingress ${aggregate.networkIn.toFixed(1)} MB/s and egress ${aggregate.networkOut.toFixed(1)} MB/s.`}
            />
          </Panel>
        );
      case 'events':
        return (
          <Panel
            key={id}
            className="cc-widget w-events"
            eyebrow="Priority sample"
            title="Recent important events"
            subtitle="Warnings, errors and alert-engine events retained from the live stream."
            actions={<Badge tone="neutral">{stream.events.length.toLocaleString('en-US')} retained</Badge>}
            footer={
              <>
                <span>Worker sample · {snapshot.sampleCount} this snapshot</span>
                <Link to="/stream" className="link-btn">
                  Stream Explorer <ArrowRight size={12} aria-hidden="true" />
                </Link>
              </>
            }
          >
            {fallbackEvents.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="Collecting events"
                description="The stream worker has not delivered retained samples yet. Give it a moment or resume ingestion."
              />
            ) : (
              <ul className="cc-event-list">
                {fallbackEvents.map((event) => (
                  <li key={event.id}>
                    <Link to={`/stream?event=${encodeURIComponent(event.id)}`} className="cc-event-row">
                      <SeverityBadge severity={event.severity} />
                      <span className="cc-event-copy">
                        <span className="cc-event-title">
                          <span className="mono">{event.entity}</span> · {event.type}
                        </span>
                        <span className="cc-event-msg">{event.message}</span>
                      </span>
                      <time className="cc-event-time mono">{formatTime(event.timestamp)}</time>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        );
      case 'activity':
        return (
          <Panel
            key={id}
            className="cc-widget w-activity"
            eyebrow="Workspace timeline"
            title="Live activity timeline"
            subtitle="Alert triggers, incident updates and local workspace notifications."
            actions={
              <Link to="/alerts" className="btn btn-sm btn-ghost">
                Alert Center <ChevronRight size={13} aria-hidden="true" />
              </Link>
            }
          >
            {notifications.length === 0 ? (
              <EmptyState
                icon={BellRing}
                title="No activity yet"
                description="Trigger a scenario such as Traffic Spike to watch alerts open and incidents appear."
              />
            ) : (
              <ol className="cc-timeline">
                {notifications.slice(0, 6).map((notification) => {
                  const Icon =
                    notification.category === 'alert'
                      ? BellRing
                      : notification.category === 'incident'
                        ? Siren
                        : Info;
                  return (
                    <li key={notification.id} className="cc-timeline-item">
                      <span className={`cc-timeline-icon sev-${notification.severity}`}>
                        <Icon size={14} aria-hidden="true" />
                      </span>
                      <div className="grow">
                        <div className="cc-timeline-title">
                          {notification.link ? (
                            <Link to={notification.link} className="link-btn" style={{ color: 'var(--text)' }}>
                              {notification.title}
                            </Link>
                          ) : (
                            notification.title
                          )}
                          {!notification.read ? (
                            <>
                              <span className="notif-unread-dot" aria-hidden="true" />
                              <span className="sr-only">Unread: </span>
                            </>
                          ) : null}
                        </div>
                        <p className="cc-timeline-msg">{notification.message}</p>
                      </div>
                      <time className="mono cc-event-time" title={new Date(notification.timestamp).toLocaleString()}>
                        {relativeTime(notification.timestamp, clock)}
                      </time>
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>
        );
      default:
        return null;
    }
  };

  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">
            PulseGrid <span className="sep">/</span> Command Center <span className="sep">/</span> Simulated workspace
          </p>
          <h1 className="page-title">Operations overview</h1>
          <p className="page-sub">
            One control room for a synthetic market and service mesh. {formatDateLong(clock)} · {new Date(clock).toLocaleTimeString('en-GB')} local.
          </p>
        </div>
        <div className="page-head-actions">
          <Segmented
            options={TIME_RANGE_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
            value={range}
            onChange={setRange}
            ariaLabel="Dashboard time range"
            size="sm"
          />
          <Button
            size="sm"
            icon={RefreshCw}
            onClick={handleRefresh}
            disabled={refreshing}
            className={refreshing ? 'is-spinning' : undefined}
            aria-label="Refresh dashboard snapshot"
          >
            Refresh
          </Button>
          <Button
            size="sm"
            variant={paused ? 'primary' : 'secondary'}
            icon={paused ? Play : Pause}
            onClick={() => (paused ? streamService.resume() : streamService.pause())}
          >
            {paused ? 'Resume' : 'Pause'}
          </Button>
          <Button size="sm" variant="secondary" icon={Settings2} onClick={() => setCustomizeOpen(true)}>
            Customize
          </Button>
        </div>
      </header>

      {!preferences.guideDismissed ? (
        <div className="cc-tour-banner">
          <span className="cc-tour-icon">
            <Sparkles size={16} aria-hidden="true" />
          </span>
          <div className="grow">
            <strong>New here? Arm a synthetic incident in one click.</strong>{' '}
            <span>Walk the full path from traffic spike to alert, incident and benchmark in about four minutes.</span>
          </div>
          <div className="btn-group">
            <Button size="sm" variant="primary" onClick={openGuide}>
              Open product tour
            </Button>
            <IconButton
              label="Dismiss product tour hint"
              size="sm"
              icon={X}
              onClick={() => updatePreferences({ guideDismissed: true })}
            />
          </div>
        </div>
      ) : null}

      <section className="cc-brief" aria-label="Active scenario briefing">
        <div className="cc-brief-main">
          <div className="cc-brief-top">
            <span className="eyebrow">Scenario engine</span>
            <Badge tone={frame.scenario === 'normal' ? 'success' : 'warning'} dot>
              {scenario?.shortLabel ?? frame.scenario} · {effects.phase}
            </Badge>
            {paused ? <Badge tone="warning">Paused</Badge> : <Badge tone="accent">Running</Badge>}
          </div>
          <p className="cc-brief-text">
            {frame.scenario === 'normal'
              ? 'Baseline synthetic traffic is flowing through the mesh. Market drift, latencies and error rates are inside normal ranges.'
              : scenario?.description}
          </p>
          <div className="cc-brief-symptoms">
            {symptoms.length > 0 ? (
              symptoms.map((symptom) => (
                <span key={symptom} className="cc-symptom">
                  <AlertTriangle size={12} aria-hidden="true" /> {symptom}
                </span>
              ))
            ) : (
              <span className="cc-symptom is-ok">
                <ShieldCheck size={12} aria-hidden="true" /> No coupled symptoms detected
              </span>
            )}
          </div>
        </div>
        <div className="cc-brief-controls">
          <label className="field">
            <span className="field-label">Active scenario</span>
            <select
              className="select"
              value={preferences.streamScenario}
              onChange={(event) => handleScenario(event.target.value)}
              aria-label="Active simulation scenario"
            >
              {SCENARIOS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className="cc-brief-progress">
            <div className="row-between">
              <span className="mono">Cycle progress</span>
              <span className="mono">{scenarioElapsed}s / {SCENARIO_DURATION_SECONDS}s</span>
            </div>
            <ProgressBar
              value={frame.scenarioProgress}
              tone={frame.scenario === 'normal' ? 'accent' : symptoms.length > 0 ? 'warning' : 'accent'}
              label="Scenario cycle progress"
            />
          </div>
        </div>
      </section>

      <div className="metric-grid cc-kpis" aria-label="Key workspace indicators">
        <MetricCard
          label="Monitored instruments"
          value={quotes.length}
          unit="synthetic"
          icon={CandlestickChart}
          hint={`${preferences.watchlist.length} on watchlist · ${formatNumber(aggregate.marketIndex, 1)} index`}
          sparkline={quotes[0]?.sparkline}
          sparkColor={palette.series[0]}
        />
        <MetricCard
          label="Active services"
          value={services.length}
          unit="in mesh"
          icon={Boxes}
          hint={`${healthy} healthy · ${degraded + severe} need attention`}
        />
        <MetricCard
          label="Stream throughput"
          value={formatCompact(snapshot.rates.processed, 1)}
          unit="events/s"
          icon={Activity}
          accent
          hint={`Requested ${formatNumber(preferences.streamRate, 0)}/s · ${formatPct((snapshot.rates.processed / Math.max(1, preferences.streamRate)) * 100, 0)} of target`}
          sparkline={throughputSpark}
          sparkColor={palette.series[1]}
        />
        <MetricCard
          label="System health"
          value={healthScore}
          unit="/100"
          icon={HeartPulse}
          hint={
            <>
              <span className={`tone-${healthTone}`}>{healthLabel}</span> · {formatPct(aggregate.errorRate, 2)} error rate
            </>
          }
        />
        <MetricCard
          label="Active alerts"
          value={activeAlerts.length}
          icon={BellRing}
          hint={
            activeAlerts.length > 0
              ? `${alerts.filter((alert) => alert.status === 'acknowledged').length} acknowledged · ${alerts.length} total`
              : 'No unacknowledged alerts'
          }
        />
        <MetricCard
          label="Open incidents"
          value={openIncidents.length}
          icon={Siren}
          hint={
            openIncidents.length > 0
              ? `${incidents.filter((incident) => incident.status === 'resolved').length} resolved in local log`
              : 'All clear · history retained'
          }
        />
      </div>

      {visibleWidgets.length === 0 ? (
        <Panel title="Dashboard is empty">
          <EmptyState
            icon={Settings2}
            title="Every widget is hidden"
            description="Re-enable widgets in the customize drawer or reset the layout to the default operations view."
            action={
              <Button variant="primary" onClick={() => setCustomizeOpen(true)}>
                Open customize
              </Button>
            }
          />
        </Panel>
      ) : (
        <div className="cc-grid">
          {visibleWidgets.map((widget) => renderWidget(widget.id))}
        </div>
      )}

      <SideDrawer
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        eyebrow="Workspace preferences"
        title="Customize dashboard"
        description="Show, hide and reorder Command Center widgets. Changes persist locally immediately."
        footer={
          <>
            <Button variant="ghost" onClick={resetDashboard}>
              Reset layout
            </Button>
            <Button variant="primary" onClick={() => setCustomizeOpen(false)}>
              Done
            </Button>
          </>
        }
      >
        <div className="cc-customize-list">
          {preferences.dashboard.map((widget, index) => (
            <div className="cc-customize-row" key={widget.id}>
              <div className="grow">
                <Switch
                  checked={widget.visible}
                  onChange={(visible) => toggleWidget(widget.id, visible)}
                  label={DASHBOARD_WIDGET_LABELS[widget.id]}
                  description={`Position ${index + 1} · ${widget.visible ? 'visible on dashboard' : 'hidden'}`}
                />
              </div>
              <div className="btn-group">
                <IconButton
                  label={`Move ${DASHBOARD_WIDGET_LABELS[widget.id]} up`}
                  size="sm"
                  icon={ArrowUp}
                  disabled={index === 0}
                  onClick={() => moveWidget(widget.id, -1)}
                />
                <IconButton
                  label={`Move ${DASHBOARD_WIDGET_LABELS[widget.id]} down`}
                  size="sm"
                  icon={ArrowDown}
                  disabled={index === preferences.dashboard.length - 1}
                  onClick={() => moveWidget(widget.id, 1)}
                />
              </div>
            </div>
          ))}
        </div>
        <div className="banner banner-info" style={{ marginTop: 16 }}>
          <Info size={14} aria-hidden="true" />
          <div>
            Widget order and visibility are stored in <span className="mono">localStorage</span>. Dashboard chrome remains fixed so
            layout changes never hide the scenario briefing or key indicators.
          </div>
        </div>
      </SideDrawer>
    </div>
  );
}
