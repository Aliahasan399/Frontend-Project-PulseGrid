import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  Clock3,
  Cpu,
  Gauge,
  Info,
  MemoryStick,
  Network,
  Timer,
} from 'lucide-react';
import type { EChartsCoreOption } from 'echarts/core';
import { EChart } from '../../components/charts/EChart';
import { Badge, EmptyState, HealthBadge, MetricCard, Panel, ProgressBar } from '../../components/ui/Primitives';
import { SCENARIOS, SCENARIO_BY_ID, SCENARIO_DURATION_SECONDS, SERVICES } from '../../domain/catalog';
import { getScenarioEffects } from '../../domain/simulation/scenarios';
import type { ScenarioId } from '../../domain/types';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStream } from '../../stores/StreamProvider';
import { useToast } from '../../stores/ToastContext';
import { baseAxis, baseTooltip, chartPalette } from '../../utils/chartTheme';
import { cx } from '../../utils/cn';
import {
  formatNumber,
  formatPct,
  formatRate,
  formatTime,
} from '../../utils/format';
import './infrastructure.css';

export default function InfrastructurePage() {
  const { preferences, updatePreferences, resolvedTheme } = usePreferences();
  const { pushToast } = useToast();
  const stream = useStream();
  const palette = useMemo(() => chartPalette(resolvedTheme, preferences.accent), [resolvedTheme, preferences.accent]);

  const snapshot = stream.snapshot;
  const frame = snapshot?.frame;
  const services = frame?.services ?? [];
  const aggregate = frame?.aggregate;
  const metrics = { p50: aggregate?.latencyP50 ?? 0, p95: aggregate?.latencyP95 ?? 0, p99: aggregate?.latencyP99 ?? 0 };
  const activeScenario = SCENARIO_BY_ID.get(preferences.streamScenario) ?? SCENARIOS[0]!;
  const history = stream.liveHistory;

  const resourceOption = useMemo<EChartsCoreOption>(() => {
    const points = history.slice(-120);
    const axis = baseAxis(palette);
    return {
      animation: preferences.chartAnimations,
      grid: { left: 2, right: 10, top: 30, bottom: 2, containLabel: true },
      tooltip: { ...baseTooltip(palette), valueFormatter: (value: unknown) => `${Number(value).toFixed(1)}%` },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 6, textStyle: { color: palette.muted, fontSize: 10, fontFamily: 'JetBrains Mono Variable, monospace' } },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((point) => formatTime(point.t)),
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, interval: Math.max(0, Math.ceil(points.length / 5) - 1) },
      },
      yAxis: { type: 'value', min: 0, max: 100, ...axis, axisLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: '{value}%' } },
      series: [
        { name: 'CPU', type: 'line', showSymbol: false, data: points.map((point) => point.cpu), lineStyle: { width: 2, color: palette.series[0] }, itemStyle: { color: palette.series[0] } },
        { name: 'Memory', type: 'line', showSymbol: false, data: points.map((point) => point.memory), lineStyle: { width: 2, color: palette.series[1] }, itemStyle: { color: palette.series[1] } },
        {
          name: 'Error rate',
          type: 'line',
          showSymbol: false,
          data: points.map((point) => point.errorRate),
          lineStyle: { width: 1.5, color: palette.series[4], type: 'dashed' },
          itemStyle: { color: palette.series[4] },
        },
      ],
    };
  }, [history, palette, preferences.chartAnimations]);

  const latencyOption = useMemo<EChartsCoreOption>(() => {
    const points = history.slice(-120);
    const axis = baseAxis(palette);
    return {
      animation: preferences.chartAnimations,
      grid: { left: 2, right: 10, top: 30, bottom: 2, containLabel: true },
      tooltip: { ...baseTooltip(palette) },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 6, textStyle: { color: palette.muted, fontSize: 10, fontFamily: 'JetBrains Mono Variable, monospace' } },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((point) => formatTime(point.t)),
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, interval: Math.max(0, Math.ceil(points.length / 5) - 1) },
      },
      yAxis: [
        { type: 'value', ...axis, axisLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: '{value}ms' } },
        { type: 'value', ...axis, axisLine: { show: false }, splitLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: '{value}%' } },
      ],
      series: [
        { name: 'P95 latency', type: 'line', showSymbol: false, data: points.map((point) => point.latencyP95), lineStyle: { width: 2, color: palette.series[2] }, itemStyle: { color: palette.series[2] } },
        { name: 'Error rate', type: 'line', yAxisIndex: 1, showSymbol: false, data: points.map((point) => point.errorRate), lineStyle: { width: 2, color: palette.series[4] }, itemStyle: { color: palette.series[4] } },
      ],
    };
  }, [history, palette, preferences.chartAnimations]);

  if (!snapshot || !frame || !aggregate) {
    return (
      <div className="page page-enter">
        <header className="page-head">
          <div className="page-head-main">
            <p className="page-kicker">PulseGrid <span className="sep">/</span> Infrastructure Observatory</p>
            <h1 className="page-title">Infrastructure Observatory</h1>
            <p className="page-sub">Waiting for the first worker snapshot to populate service telemetry.</p>
          </div>
        </header>
        <div className="metric-grid">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="metric-card" key={index}>
              <div className="skeleton" style={{ height: 10, width: '46%', marginBottom: 14 }} />
              <div className="skeleton" style={{ height: 26, width: '60%', marginBottom: 14 }} />
              <div className="skeleton" style={{ height: 10, width: '78%' }} />
            </div>
          ))}
        </div>
        <Panel title="Loading service mesh">
          <div className="loading-block">
            <div className="skeleton" style={{ height: 240 }} />
          </div>
        </Panel>
      </div>
    );
  }

  const effects = getScenarioEffects(frame.scenario, frame.scenarioProgress);
  const degraded = services.filter((service) => service.status === 'degraded').length;
  const severe = services.filter((service) => service.status === 'critical' || service.status === 'down').length;
  const healthy = services.filter((service) => service.status === 'healthy').length;
  const scenarioElapsed = (frame.scenarioProgress * SCENARIO_DURATION_SECONDS).toFixed(1);
  const correlations = Object.entries(metrics).length ? `P50 ${formatNumber(metrics.p50, 1)} · P95 ${formatNumber(metrics.p95, 1)} · P99 ${formatNumber(metrics.p99, 1)} ms` : '';

  const chooseScenario = (scenarioId: ScenarioId) => {
    updatePreferences({ streamScenario: scenarioId });
    pushToast({
      title: `Scenario · ${SCENARIO_BY_ID.get(scenarioId)?.label}`,
      message: 'Synthetic metrics now follow this scenario curve for the next 60-second cycle.',
      tone: 'info',
    });
  };

  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">PulseGrid <span className="sep">/</span> Infrastructure Observatory</p>
          <h1 className="page-title">Infrastructure Observatory</h1>
          <p className="page-sub">
            Telemetry for seven fictional services in a synthetic mesh. Resource pressure, latency and error rates are derived
            from shared traffic loads, not independent random numbers.
          </p>
        </div>
        <div className="page-head-actions">
          <Badge tone="accent">Simulated telemetry</Badge>
          <span className="status-pill">
            <span className={cx('live-dot', stream.connection === 'live' && 'tone-success')} aria-hidden="true" />
            {stream.connection === 'live' ? 'Worker live' : stream.connection}
          </span>
        </div>
      </header>

      <div className="banner banner-info" role="note">
        <Info size={15} aria-hidden="true" />
        <div>
          <strong>Simulated infrastructure metrics.</strong> No real servers, clusters or cloud accounts are monitored. Values
          are generated in a Web Worker, aggregated per snapshot, and persisted only in volatile session history.
        </div>
      </div>

      <section className="panel infra-scenario-bar" aria-label="Scenario selector">
        <div className="infra-scenario-head">
          <div>
            <p className="panel-eyebrow">Scenario lab</p>
            <h2 className="panel-title">Inject a coupled failure mode</h2>
          </div>
          <div className="infra-scenario-state">
            <Badge tone={frame.scenario === 'normal' ? 'success' : 'warning'} dot>
              {activeScenario.shortLabel} · {effects.phase}
            </Badge>
            <span className="mono">{scenarioElapsed}s / {SCENARIO_DURATION_SECONDS}s</span>
          </div>
        </div>
        <div className="chip-row infra-scenario-chips" role="group" aria-label="Choose scenario">
          {SCENARIOS.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              className="chip"
              aria-pressed={preferences.streamScenario === scenario.id}
              onClick={() => chooseScenario(scenario.id)}
            >
              {scenario.shortLabel}
            </button>
          ))}
        </div>
        <div className="infra-scenario-copy">
          <p className="secondary">{activeScenario.description}</p>
          <div className="infra-scenario-progress">
            <ProgressBar value={frame.scenarioProgress} tone={frame.scenario === 'normal' ? 'accent' : 'warning'} label="Scenario progress" />
          </div>
        </div>
      </section>

      <div className="metric-grid">
        <MetricCard
          label="Fleet CPU"
          value={formatNumber(aggregate.cpu, 1)}
          unit="%"
          icon={Cpu}
          accent
          hint={`${healthy} healthy · ${degraded} degraded · ${severe} critical/down`}
          sparkline={history.slice(-24).map((point) => point.cpu)}
          sparkColor={palette.series[0]}
        />
        <MetricCard
          label="Fleet memory"
          value={formatNumber(aggregate.memory, 1)}
          unit="%"
          icon={MemoryStick}
          hint={`Disk pooled at ${formatNumber(aggregate.disk, 1)}%`}
          sparkline={history.slice(-24).map((point) => point.memory)}
          sparkColor={palette.series[1]}
        />
        <MetricCard
          label="API P95 latency"
          value={formatNumber(aggregate.latencyP95, 0)}
          unit="ms"
          icon={Timer}
          hint={correlations}
          sparkline={history.slice(-24).map((point) => point.latencyP95)}
          sparkColor={palette.series[2]}
        />
        <MetricCard
          label="Fleet error rate"
          value={formatPct(aggregate.errorRate, 2)}
          icon={AlertTriangle}
          hint={`${formatRate(aggregate.rps, 0)} requests · ${formatNumber(aggregate.queueDepth, 0)} peak queue`}
          sparkline={history.slice(-24).map((point) => point.errorRate)}
          sparkColor={palette.series[4]}
        />
      </div>

      <div className="infra-charts">
        <Panel
          eyebrow="Live aggregate · session window"
          title="Resource pressure"
          subtitle="CPU, memory and error rate weighted by request share across the mesh."
          actions={<Badge tone="neutral">{history.length} snapshots</Badge>}
          footer={
            <>
              <span className="sim-note"><Info size={12} aria-hidden="true" /> {history.length} snapshots retained</span>
              <span className="mono">Network in {formatNumber(aggregate.networkIn, 1)} · out {formatNumber(aggregate.networkOut, 1)} MB/s</span>
            </>
          }
        >
          {history.length < 2 ? (
            <EmptyState icon={Gauge} title="Collecting live samples" description="Charts populate as the worker publishes snapshots, five times per second by default." />
          ) : (
            <EChart option={resourceOption} height={250} ariaLabel={`Fleet CPU, memory and error rate history over ${history.length} snapshots. Current CPU ${aggregate.cpu.toFixed(1)} percent, memory ${aggregate.memory.toFixed(1)} percent, error rate ${aggregate.errorRate.toFixed(2)} percent.`} />
          )}
        </Panel>
        <Panel
          eyebrow="Live aggregate · session window"
          title="Latency & error correlation"
          subtitle="P95 responses track CPU pressure and traffic surges on a dual axis."
          actions={<Badge tone="neutral">Simulated</Badge>}
          footer={
            <>
              <span>P50 {formatNumber(aggregate.latencyP50, 1)} ms · P95 {formatNumber(aggregate.latencyP95, 1)} ms · P99 {formatNumber(aggregate.latencyP99, 1)} ms</span>
            </>
          }
        >
          {history.length < 2 ? (
            <EmptyState icon={Timer} title="Collecting latency samples" description="Latency percentiles and error rate will appear here within a few snapshots." />
          ) : (
            <EChart option={latencyOption} height={250} ariaLabel={`P95 latency and error rate history. Current P95 ${aggregate.latencyP95.toFixed(1)} milliseconds and error rate ${aggregate.errorRate.toFixed(2)} percent.`} />
          )}
        </Panel>
      </div>

      <Panel
        eyebrow="Mesh inventory · 7 simulated services"
        title="Service telemetry"
        subtitle="Open any service for historical charts, recent logs, alert rules and related incidents."
        actions={
          <div className="row">
            <Badge tone="success" dot>{healthy} healthy</Badge>
            <Badge tone="warning" dot>{degraded} degraded</Badge>
            <Badge tone="critical" dot>{severe} critical</Badge>
          </div>
        }
        flush
        footer={
          <>
            <span className="sim-note"><Info size={12} aria-hidden="true" /> All service metrics are simulated · last snapshot {formatTime(snapshot.timestamp)}</span>
            <Link to="/stream" className="link-btn">Inspect events <ArrowRight size={12} aria-hidden="true" /></Link>
          </>
        }
      >
        <div className="table-wrap infra-table-wrap">
          <table className="data-table infra-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Health</th>
                <th className="num">Req/s</th>
                <th className="num">Throughput</th>
                <th className="num">P50</th>
                <th className="num">P95</th>
                <th className="num">P99</th>
                <th className="num">Error</th>
                <th className="num">Success</th>
                <th className="num">CPU</th>
                <th className="num">Memory</th>
                <th className="num">Network in / out</th>
                <th className="num">Queue</th>
                <th className="num">Connections</th>
              </tr>
            </thead>
            <tbody>
              {services.map((service) => {
                const definition = SERVICES.find((item) => item.id === service.id);
                return (
                  <tr key={service.id}>
                    <td>
                      <Link to={`/infrastructure/${service.id}`} className="row-btn">
                        <span className="cell-primary">
                          <span>{definition?.name ?? service.id}</span>
                          <small className="mono">{service.id} · {definition?.region ?? '—'}</small>
                        </span>
                      </Link>
                    </td>
                    <td><HealthBadge status={service.status} /></td>
                    <td className="num mono strong">{formatNumber(service.rps, 0)}</td>
                    <td className="num mono">{formatNumber(service.throughput, 0)}/s</td>
                    <td className="num mono">{formatNumber(service.p50Latency, 1)} ms</td>
                    <td className={cx('num mono', service.p95Latency > 480 ? 'tone-warning' : '')}>{formatNumber(service.p95Latency, 1)} ms</td>
                    <td className="num mono">{formatNumber(service.p99Latency, 1)} ms</td>
                    <td className={cx('num mono', service.errorRate > 4.5 ? 'tone-critical' : service.errorRate > 2 ? 'tone-warning' : '')}>{formatPct(service.errorRate, 2)}</td>
                    <td className="num mono">{formatPct(service.successRate, 2)}</td>
                    <td className={cx('num mono', service.cpu >= 90 ? 'tone-critical' : service.cpu >= 80 ? 'tone-warning' : '')}>{formatNumber(service.cpu, 1)}%</td>
                    <td className="num mono">{formatNumber(service.memory, 1)}%</td>
                    <td className="num mono">{formatNumber(service.networkIn, 1)} / {formatNumber(service.networkOut, 1)}</td>
                    <td className={cx('num mono', service.queueDepth >= 140 ? 'tone-warning' : '')}>{formatNumber(service.queueDepth, 0)}</td>
                    <td className="num mono">{formatNumber(service.activeConnections, 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="infra-notes">
        <span><Activity size={13} aria-hidden="true" /> Incoming requests = <span className="mono">rps</span></span>
        <span><Network size={13} aria-hidden="true" /> Outgoing success = <span className="mono">throughput</span></span>
        <span><Boxes size={13} aria-hidden="true" /> Availability = <span className="mono">100 − errorRate</span></span>
        <span><Clock3 size={13} aria-hidden="true" /> Session history capped at 240 snapshots</span>
      </div>
    </div>
  );
}
