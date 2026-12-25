import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BellPlus,
  Clock3,
  Cpu,
  Info,
  MemoryStick,
  Network,
  Plus,
  ServerCrash,
  Timer,
} from 'lucide-react';
import type { EChartsCoreOption } from 'echarts/core';
import { EChart } from '../../components/charts/EChart';
import {
  Badge,
  EmptyState,
  HealthBadge,
  MetricCard,
  Panel,
  ProgressBar,
  SeverityBadge,
} from '../../components/ui/Primitives';
import { SERVICE_BY_ID, SERVICES } from '../../domain/catalog';
import { describeRuleCondition } from '../../domain/alerts/catalog';
import type { ServiceHistoryPoint } from '../../domain/types';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStream, useStreamService } from '../../stores/StreamProvider';
import { useWorkspace } from '../../stores/WorkspaceProvider';
import { baseAxis, baseTooltip, chartPalette } from '../../utils/chartTheme';
import { cx } from '../../utils/cn';
import { formatNumber, formatPct, formatRate, formatTime, relativeTime } from '../../utils/format';
import './infrastructure.css';

export default function ServiceDetailPage() {
  const { serviceId = '' } = useParams<{ serviceId: string }>();
  const { preferences, resolvedTheme } = usePreferences();
  const stream = useStream();
  const streamService = useStreamService();
  const { rules, incidents, alerts } = useWorkspace();
  const palette = useMemo(() => chartPalette(resolvedTheme, preferences.accent), [resolvedTheme, preferences.accent]);

  const definition = SERVICE_BY_ID.get(serviceId);
  const snapshot = stream.snapshot;
  const service = snapshot?.frame.services.find((entry) => entry.id === serviceId);
  const usedIds = new Set(stream.seed?.services.map((entry) => entry.id) ?? SERVICES.map((entry) => entry.id));
  const history: readonly ServiceHistoryPoint[] = streamService.getServiceHistory(serviceId);
  const events = stream.events;
  const serviceEvents = useMemo(
    () => [...events].reverse().filter((event) => event.entity === serviceId).slice(0, 10),
    [events, serviceId],
  );

  const serviceRules = useMemo(
    () => rules.filter((rule) => (rule.scope === 'service' && rule.targetId === serviceId) || rule.scope === 'global'),
    [rules, serviceId],
  );
  const relatedIncidents = useMemo(
    () =>
      incidents
        .filter(
          (incident) =>
            incident.serviceId === serviceId ||
            (incident.alertId !== null &&
              alerts.find((alert) => alert.id === incident.alertId)?.targetId === serviceId),
        )
        .slice(0, 6),
    [alerts, incidents, serviceId],
  );

  const latencyOption = useMemo<EChartsCoreOption>(() => {
    const points = history.slice(-120);
    const axis = baseAxis(palette);
    return {
      animation: preferences.chartAnimations,
      grid: { left: 2, right: 10, top: 32, bottom: 2, containLabel: true },
      tooltip: { ...baseTooltip(palette), valueFormatter: (value: unknown) => `${Number(value).toFixed(1)} ms` },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 6, textStyle: { color: palette.muted, fontSize: 10, fontFamily: 'JetBrains Mono Variable, monospace' } },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((point) => formatTime(point.t)),
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, interval: Math.max(0, Math.ceil(points.length / 5) - 1) },
      },
      yAxis: { type: 'value', scale: true, ...axis, axisLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: '{value}ms' } },
      series: [
        { name: 'P50', type: 'line', showSymbol: false, data: points.map((point) => point.p50), lineStyle: { width: 1.6, color: palette.series[0] }, itemStyle: { color: palette.series[0] } },
        { name: 'P95', type: 'line', showSymbol: false, data: points.map((point) => point.p95), lineStyle: { width: 2.2, color: palette.series[2] }, itemStyle: { color: palette.series[2] } },
        { name: 'P99', type: 'line', showSymbol: false, data: points.map((point) => point.p99), lineStyle: { width: 1.6, color: palette.series[4], type: 'dashed' }, itemStyle: { color: palette.series[4] } },
      ],
    };
  }, [history, palette, preferences.chartAnimations]);

  const trafficOption = useMemo<EChartsCoreOption>(() => {
    const points = history.slice(-120);
    const axis = baseAxis(palette);
    return {
      animation: preferences.chartAnimations,
      grid: { left: 2, right: 10, top: 32, bottom: 2, containLabel: true },
      tooltip: { ...baseTooltip(palette), axisPointer: { type: 'shadow' } },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 6, textStyle: { color: palette.muted, fontSize: 10, fontFamily: 'JetBrains Mono Variable, monospace' } },
      xAxis: {
        type: 'category',
        data: points.map((point) => formatTime(point.t)),
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, interval: Math.max(0, Math.ceil(points.length / 5) - 1) },
      },
      yAxis: [
        { type: 'value', ...axis, axisLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: '{value} rps' } },
        { type: 'value', ...axis, axisLine: { show: false }, splitLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: '{value}%' } },
      ],
      series: [
        { name: 'Requests/s', type: 'bar', data: points.map((point) => point.rps), itemStyle: { color: palette.series[1], borderRadius: [2, 2, 0, 0] }, barMaxWidth: 8 },
        { name: 'Error rate', type: 'line', yAxisIndex: 1, showSymbol: false, data: points.map((point) => point.errorRate), lineStyle: { width: 2, color: palette.series[4] }, itemStyle: { color: palette.series[4] } },
      ],
    };
  }, [history, palette, preferences.chartAnimations]);

  if (!definition || !usedIds.has(serviceId)) {
    return (
      <div className="page page-enter">
        <Panel title="Service not found">
          <EmptyState
            icon={ServerCrash}
            title={`No service named “${serviceId}”`}
            description="The service identifier does not exist in the simulated mesh. Return to the observatory to choose one of the seven services."
            action={
              <Link to="/infrastructure" className="btn btn-primary">
                <ArrowLeft size={14} aria-hidden="true" /> Back to Observatory
              </Link>
            }
          />
        </Panel>
      </div>
    );
  }

  return (
    <div className="page page-enter">
      <div className="detail-topline">
        <Link to="/infrastructure" className="link-btn">
          <ArrowLeft size={13} aria-hidden="true" /> Infrastructure Observatory
        </Link>
        <span className="sim-note">
          <Info size={12} aria-hidden="true" /> Simulated service telemetry
        </span>
      </div>

      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">
            Service <span className="sep">/</span> {definition.shortName} <span className="sep">/</span> {definition.region}
          </p>
          <h1 className="page-title">{definition.name}</h1>
          <p className="page-sub">{definition.description}</p>
          <div className="chip-row" style={{ marginTop: 10 }}>
            <Badge tone="neutral">{definition.team}</Badge>
            <Badge tone="neutral">{definition.runtime}</Badge>
            <Badge tone="neutral">{definition.replicas} replicas</Badge>
            <Badge tone="neutral">{definition.region}</Badge>
          </div>
        </div>
        <div className="page-head-actions">
          {service ? <HealthBadge status={service.status} /> : <Badge tone="neutral">Waiting for snapshot</Badge>}
          <Link to={`/alerts?new=1&scope=service&target=${encodeURIComponent(serviceId)}&metric=apiLatency`} className="btn btn-secondary">
            <BellPlus size={14} aria-hidden="true" /> Create alert rule
          </Link>
          <Link to={`/incidents?new=1&service=${encodeURIComponent(serviceId)}`} className="btn btn-primary">
            <Plus size={14} aria-hidden="true" /> Open incident
          </Link>
        </div>
      </header>

      <div className="banner banner-info" role="note">
        <Info size={15} aria-hidden="true" />
        <div>
          <strong>Performance history is session-scoped.</strong> Charts retain up to 240 snapshots for this service from the
          moment the worker started. Values are synthetic and reset when you reload the page.
        </div>
      </div>

      {!snapshot || !service ? (
        <div className="metric-grid">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="metric-card" key={index}>
              <div className="skeleton" style={{ height: 10, width: '45%', marginBottom: 14 }} />
              <div className="skeleton" style={{ height: 26, width: '58%', marginBottom: 14 }} />
              <div className="skeleton" style={{ height: 10, width: '75%' }} />
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="metric-grid">
            <MetricCard
              label="Requests/s"
              value={formatNumber(service.rps, 0)}
              unit="req/s"
              icon={Activity}
              accent
              hint={`${formatNumber(service.throughput, 0)} successful responses/s · ${formatNumber(service.activeConnections, 0)} active connections`}
              sparkline={history.slice(-24).map((point) => point.rps)}
              sparkColor={palette.series[1]}
            />
            <MetricCard
              label="P95 latency"
              value={formatNumber(service.p95Latency, 1)}
              unit="ms"
              icon={Timer}
              hint={`P50 ${formatNumber(service.p50Latency, 1)} ms · P99 ${formatNumber(service.p99Latency, 1)} ms`}
              sparkline={history.slice(-24).map((point) => point.p95)}
              sparkColor={palette.series[2]}
            />
            <MetricCard
              label="Error rate"
              value={formatPct(service.errorRate, 2)}
              icon={AlertTriangle}
              hint={`${formatPct(service.successRate, 2)} success · ${formatNumber(service.queueDepth, 0)} queued messages`}
              sparkline={history.slice(-24).map((point) => point.errorRate)}
              sparkColor={palette.series[4]}
            />
            <MetricCard
              label="Availability"
              value={formatPct(service.availability, 2)}
              icon={Cpu}
              hint={`Last activity ${formatTime(service.lastActivity)} · status ${service.status}`}
              sparkline={history.slice(-24).map((point) => 100 - point.errorRate)}
              sparkColor={palette.series[0]}
            />
          </div>

          <div className="detail-grid">
            <div className="detail-main">
              <Panel
                eyebrow="Session performance history"
                title="Latency percentiles"
                subtitle="P50, P95 and P99 response latency for this service, updated on every worker snapshot."
                actions={<Badge tone="neutral">{history.length} / 240 snapshots</Badge>}
                footer={
                  <>
                    <span className="sim-note"><Info size={12} aria-hidden="true" /> Simulated telemetry</span>
                    <span className="mono">Latest P95 {formatNumber(service.p95Latency, 1)} ms</span>
                  </>
                }
              >
                {history.length < 2 ? (
                  <EmptyState icon={Timer} title="Collecting latency samples" description="The chart begins drawing after two worker snapshots for this session." />
                ) : (
                  <EChart option={latencyOption} height={252} ariaLabel={`${definition.name} P50, P95 and P99 latency history. Current P95 ${service.p95Latency.toFixed(1)} milliseconds.`} />
                )}
              </Panel>

              <Panel
                eyebrow="Session performance history"
                title="Traffic & error rate"
                subtitle="Request volume as bars; error percentage overlaid on a second axis."
                footer={
                  <>
                    <span>{formatRate(service.rps, 0)} current request rate</span>
                    <span className={cx('mono', service.errorRate > 4.5 ? 'tone-critical' : 'tone-muted')}>{formatPct(service.errorRate, 2)} error rate</span>
                  </>
                }
              >
                {history.length < 2 ? (
                  <EmptyState icon={Activity} title="Collecting traffic samples" description="Request rate and error rate will be drawn here as telemetry accrues." />
                ) : (
                  <EChart option={trafficOption} height={236} ariaLabel={`${definition.name} request rate and error rate history. Current ${service.rps.toFixed(0)} requests per second and ${service.errorRate.toFixed(2)} percent errors.`} />
                )}
              </Panel>

              <Panel
                eyebrow="Sampled worker events"
                title="Recent logs"
                subtitle={`Events attributed to ${definition.shortName} from the bounded retained sample.`}
                actions={
                  <Link to={`/stream?q=${encodeURIComponent(serviceId)}`} className="btn btn-sm btn-ghost">
                    Search stream <ArrowRight size={12} aria-hidden="true" />
                  </Link>
                }
                flush
              >
                {serviceEvents.length === 0 ? (
                  <EmptyState
                    icon={Activity}
                    title="No retained log samples yet"
                    description="The worker samples events across all services. A few more snapshots should surface traffic, latency and error events for this service."
                  />
                ) : (
                  <ul className="detail-log-list">
                    {serviceEvents.map((event) => (
                      <li key={event.id} className="detail-log-row">
                        <SeverityBadge severity={event.severity} />
                        <div className="grow">
                          <div className="detail-log-title mono">{event.type}</div>
                          <p className="detail-log-msg">{event.message}</p>
                        </div>
                        <time className="mono detail-log-time">{formatTime(event.timestamp)}</time>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>

            <div className="detail-side">
              <Panel eyebrow="Current snapshot" title="Resource envelope" subtitle="CPU and latency respond to shared load; memory tracks scenario pressure.">
                <div className="resource-rows">
                  <div className="resource-row">
                    <div className="row-between">
                      <span className="row"><Cpu size={13} aria-hidden="true" /> CPU</span>
                      <strong className="mono">{formatNumber(service.cpu, 1)}%</strong>
                    </div>
                    <ProgressBar value={service.cpu / 100} tone={service.cpu >= 90 ? 'critical' : service.cpu >= 80 ? 'warning' : 'accent'} label={`${definition.shortName} CPU utilization`} />
                  </div>
                  <div className="resource-row">
                    <div className="row-between">
                      <span className="row"><MemoryStick size={13} aria-hidden="true" /> Memory</span>
                      <strong className="mono">{formatNumber(service.memory, 1)}%</strong>
                    </div>
                    <ProgressBar value={service.memory / 100} tone={service.memory >= 90 ? 'critical' : service.memory >= 82 ? 'warning' : 'accent'} label={`${definition.shortName} memory utilization`} />
                  </div>
                  <div className="resource-row">
                    <div className="row-between">
                      <span className="row"><Network size={13} aria-hidden="true" /> Disk</span>
                      <strong className="mono">{formatNumber(service.disk, 1)}%</strong>
                    </div>
                    <ProgressBar value={service.disk / 100} label={`${definition.shortName} disk utilization`} />
                  </div>
                </div>
                <dl className="detail-stat-grid">
                  <div><dt>Throughput</dt><dd className="mono">{formatNumber(service.throughput, 0)}/s</dd></div>
                  <div><dt>Network in</dt><dd className="mono">{formatNumber(service.networkIn, 2)} MB/s</dd></div>
                  <div><dt>Network out</dt><dd className="mono">{formatNumber(service.networkOut, 2)} MB/s</dd></div>
                  <div><dt>Active connections</dt><dd className="mono">{formatNumber(service.activeConnections, 0)}</dd></div>
                  <div><dt>Queue depth</dt><dd className={cx('mono', service.queueDepth >= 120 ? 'tone-warning' : '')}>{formatNumber(service.queueDepth, 0)} msgs</dd></div>
                  <div><dt>Replicas</dt><dd className="mono">{definition.replicas}</dd></div>
                </dl>
                <div className="detail-endpoints">
                  <span className="eyebrow">Documented endpoints</span>
                  <div className="chip-row">
                    {definition.endpoints.map((endpoint) => (
                      <span className="endpoint-chip mono" key={endpoint}>{endpoint}</span>
                    ))}
                  </div>
                </div>
              </Panel>

              <Panel
                eyebrow="Evaluation on main thread"
                title="Alert rules"
                subtitle={`${serviceRules.length} rule${serviceRules.length === 1 ? '' : 's'} evaluate this service or the global fleet.`}
                actions={
                  <Link to={`/alerts?new=1&scope=service&target=${encodeURIComponent(serviceId)}&metric=apiLatency`} className="btn btn-sm btn-ghost">
                    <BellPlus size={12} aria-hidden="true" /> Add rule
                  </Link>
                }
                flush
              >
                {serviceRules.length === 0 ? (
                  <EmptyState icon={BellPlus} title="No rules cover this service" description="Create a latency, error-rate, CPU or availability rule to open alerts automatically." />
                ) : (
                  <ul className="detail-list">
                    {serviceRules.map((rule) => (
                      <li key={rule.id} className="detail-list-row">
                        <div className="grow">
                          <div className="detail-list-title">
                            <Link to="/alerts" className="link-btn" style={{ color: 'var(--text)' }}>{rule.name}</Link>
                            <SeverityBadge severity={rule.severity} />
                            {!rule.enabled ? <Badge tone="neutral">Disabled</Badge> : null}
                          </div>
                          <p className="detail-list-sub">{rule.scope === 'global' ? 'All services · ' : ''}{describeRuleCondition(rule)}</p>
                          <p className="detail-list-meta mono">
                            {rule.lastTriggeredAt ? `Last fired ${relativeTime(rule.lastTriggeredAt)}` : 'Not fired yet'} · cooldown {rule.cooldownSec}s
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              <Panel
                eyebrow="Incident workspace"
                title="Related incidents"
                subtitle="Incidents linked by service or by an alert targeting this service."
                actions={
                  <Link to={`/incidents?new=1&service=${encodeURIComponent(serviceId)}`} className="btn btn-sm btn-ghost">
                    <Plus size={12} aria-hidden="true" /> New
                  </Link>
                }
                flush
              >
                {relatedIncidents.length === 0 ? (
                  <EmptyState icon={Info} title="No related incidents" description="Open incidents created manually or from service alert rules will appear here with their timelines." />
                ) : (
                  <ul className="detail-list">
                    {relatedIncidents.map((incident) => (
                      <li key={incident.id} className="detail-list-row">
                        <div className="grow">
                          <div className="detail-list-title">
                            <Link to={`/incidents?incident=${encodeURIComponent(incident.id)}`} className="link-btn" style={{ color: 'var(--text)' }}>
                              {incident.title}
                            </Link>
                            <Badge tone={incident.status === 'resolved' ? 'success' : 'warning'} dot>{incident.status}</Badge>
                          </div>
                          <p className="detail-list-sub">{incident.description}</p>
                          <p className="detail-list-meta mono">
                            <Clock3 size={11} aria-hidden="true" style={{ display: 'inline', verticalAlign: '-1px', marginRight: 4 }} />
                            Opened {relativeTime(incident.createdAt)} · {incident.owner ?? 'Unassigned'}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
