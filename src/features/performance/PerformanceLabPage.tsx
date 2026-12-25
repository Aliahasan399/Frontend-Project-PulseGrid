import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  BarChart3,
  CheckCircle2,
  Cpu,
  Database,
  Gauge,
  Info,
  Layers,
  MemoryStick,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import type { EChartsCoreOption } from 'echarts/core';
import { EChart } from '../../components/charts/EChart';
import { ConfirmDialog } from '../../components/ui/Overlays';
import {
  Badge,
  Button,
  EmptyState,
  MetricCard,
  Panel,
  ProgressBar,
  Segmented,
} from '../../components/ui/Primitives';
import type { BenchmarkMode, BenchmarkRunResult } from '../../domain/types';
import { useBenchmarkLab, NAIVE_RATE_CAP } from './useBenchmarkLab';
import { buildBenchmarksCsv, buildBenchmarksJson } from '../../services/export/exporters';
import { downloadCsv, downloadJson, timestampSlug } from '../../utils/download';
import { usePreferences } from '../../stores/PreferencesContext';
import { useToast } from '../../stores/ToastContext';
import { baseAxis, baseTooltip, chartPalette } from '../../utils/chartTheme';
import { cx } from '../../utils/cn';
import {
  formatCompact,
  formatDateTime,
  formatElapsed,
  formatNumber,
} from '../../utils/format';
import './performance.css';

const RATE_OPTIONS = [100, 1000, 2000, 5000, 10000, 25000, 50000, 100000];
const DURATION_OPTIONS = [5, 10, 15, 30];
const PUBLICATION_OPTIONS = [50, 100, 200, 500];
const QUEUE_OPTIONS = [4096, 16384, 65536];
const MODE_OPTIONS: Array<{ value: BenchmarkMode; label: string }> = [
  { value: 'optimized', label: 'Optimized worker' },
  { value: 'naive', label: 'Naive main thread' },
];

function statusBadge(status: string) {
  if (status === 'running') return <Badge tone="warning" dot>Running</Badge>;
  if (status === 'completed') return <Badge tone="success" dot>Completed</Badge>;
  if (status === 'stopped') return <Badge tone="info" dot>Stopped</Badge>;
  if (status === 'error') return <Badge tone="critical" dot>Error</Badge>;
  return <Badge tone="neutral">Idle</Badge>;
}

function displayDash(value: number | null | undefined, formatter: (value: number) => string): string {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : formatter(value);
}

export default function PerformanceLabPage() {
  const { preferences, resolvedTheme } = usePreferences();
  const { pushToast } = useToast();
  const lab = useBenchmarkLab();
  const palette = useMemo(() => chartPalette(resolvedTheme, preferences.accent), [resolvedTheme, preferences.accent]);

  const [mode, setMode] = useState<BenchmarkMode>('optimized');
  const [rate, setRate] = useState(10_000);
  const [durationSec, setDurationSec] = useState(5);
  const [publicationMs, setPublicationMs] = useState(100);
  const [queueCapacity, setQueueCapacity] = useState(16_384);
  const [viewedRun, setViewedRun] = useState<BenchmarkRunResult | null>(null);
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);

  const isRunning = lab.status === 'running';
  const shownResult = viewedRun ?? lab.result;
  const activeProgress = isRunning ? lab.progress : null;
  const isOptimizedView = (shownResult?.mode ?? mode) === 'optimized';

  useEffect(() => {
    if (lab.result) setViewedRun(null);
  }, [lab.result]);

  const handleModeChange = (next: BenchmarkMode) => {
    setMode(next);
    if (next === 'naive' && rate > NAIVE_RATE_CAP) {
      setRate(1000);
      pushToast({
        title: 'Rate adjusted for naive mode',
        message: `Naive main-thread mode is capped at ${NAIVE_RATE_CAP.toLocaleString('en-US')} events/sec. Rate set to 1,000/s.`,
        tone: 'info',
      });
    }
  };

  const start = () => {
    if (isRunning) return;
    setViewedRun(null);
    const safeRate = mode === 'naive' ? Math.min(rate, NAIVE_RATE_CAP) : rate;
    lab.startBenchmark({ mode, requestedRate: safeRate, durationSec, publicationMs, queueCapacity });
  };

  const elapsedMs = activeProgress?.elapsedMs ?? (shownResult ? shownResult.endedAt - shownResult.startedAt : 0);
  const totalMs = (shownResult?.durationSec ?? durationSec) * 1000;
  const progressValue = isRunning && activeProgress ? Math.min(1, activeProgress.elapsedMs / (durationSec * 1000)) : shownResult ? 1 : 0;

  const requestedRate = activeProgress?.requestedRate ?? shownResult?.requestedRate ?? rate;
  const generatedRate = shownResult?.generatedRate ?? activeProgress?.generatedRate ?? null;
  const receivedRate = shownResult?.receivedRate ?? activeProgress?.receivedRate ?? null;
  const processedRate = shownResult?.processedRate ?? activeProgress?.processedRate ?? null;
  const aggregatedRate = shownResult?.aggregatedRate ?? activeProgress?.aggregatedRate ?? null;
  const avgProcessingUs = shownResult?.avgProcessingUs ?? activeProgress?.avgProcessingUs ?? null;
  const p50 = shownResult?.p50ProcessingUs ?? activeProgress?.p50ProcessingUs ?? null;
  const p95 = shownResult?.p95ProcessingUs ?? activeProgress?.p95ProcessingUs ?? null;
  const p99 = shownResult?.p99ProcessingUs ?? activeProgress?.p99ProcessingUs ?? null;
  const avgHandoff = shownResult?.avgPublicationToHandlerMs ?? activeProgress?.avgPublicationToHandlerMs ?? null;
  const p95Handoff = shownResult?.p95PublicationToHandlerMs ?? activeProgress?.p95PublicationToHandlerMs ?? null;
  const fps = shownResult?.avgFps ?? activeProgress?.sample.fps ?? null;
  const dropped = shownResult?.droppedEvents ?? activeProgress?.droppedEvents ?? null;
  const coalesced = shownResult?.coalescedEvents ?? activeProgress?.coalescedEvents ?? null;
  const bufferNow = activeProgress?.bufferUtilization ?? shownResult?.bufferPeakUtilization ?? null;
  const bufferPeak = activeProgress?.bufferPeakUtilization ?? shownResult?.bufferPeakUtilization ?? null;

  const throughputOption = useMemo<EChartsCoreOption>(() => {
    const samples = shownResult?.samples ?? [];
    const axis = baseAxis(palette);
    return {
      animation: preferences.chartAnimations,
      grid: { left: 2, right: 10, top: 32, bottom: 2, containLabel: true },
      tooltip: { ...baseTooltip(palette), valueFormatter: (value: unknown) => `${Number(value).toLocaleString('en-US')} ev/s` },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 6, textStyle: { color: palette.muted, fontSize: 10, fontFamily: 'JetBrains Mono Variable, monospace' } },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: samples.map((sample) => `${(sample.t / 1000).toFixed(1)}s`),
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, interval: Math.max(0, Math.ceil(samples.length / 5) - 1) },
      },
      yAxis: { type: 'value', ...axis, axisLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: (value: number) => formatCompact(value, 0) } },
      series: [
        { name: 'Requested target', type: 'line', showSymbol: false, data: samples.map(() => shownResult?.requestedRate ?? 0), lineStyle: { width: 1.5, type: 'dashed', color: palette.muted }, itemStyle: { color: palette.muted } },
        { name: 'Generated/s', type: 'line', showSymbol: false, data: samples.map((sample) => sample.generatedRate), lineStyle: { width: 2, color: palette.series[1] }, itemStyle: { color: palette.series[1] } },
        { name: 'Processed/s', type: 'line', showSymbol: false, data: samples.map((sample) => sample.processedRate), lineStyle: { width: 2, color: palette.series[0] }, itemStyle: { color: palette.series[0] } },
      ],
    };
  }, [palette, preferences.chartAnimations, shownResult]);

  const latencyOption = useMemo<EChartsCoreOption>(() => {
    const samples = shownResult?.samples ?? [];
    const axis = baseAxis(palette);
    return {
      animation: preferences.chartAnimations,
      grid: { left: 2, right: 10, top: 32, bottom: 2, containLabel: true },
      tooltip: { ...baseTooltip(palette), valueFormatter: (value: unknown) => `${Number(value).toFixed(2)} µs` },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 6, textStyle: { color: palette.muted, fontSize: 10, fontFamily: 'JetBrains Mono Variable, monospace' } },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: samples.map((sample) => `${(sample.t / 1000).toFixed(1)}s`),
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, interval: Math.max(0, Math.ceil(samples.length / 5) - 1) },
      },
      yAxis: { type: 'value', scale: true, ...axis, axisLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: (value: number) => `${value.toFixed(1)}µs` } },
      series: [
        { name: 'P50', type: 'line', showSymbol: false, data: samples.map((sample) => sample.p50Us), lineStyle: { width: 1.6, color: palette.series[0] }, itemStyle: { color: palette.series[0] } },
        { name: 'P95', type: 'line', showSymbol: false, data: samples.map((sample) => sample.p95Us), lineStyle: { width: 2.1, color: palette.series[2] }, itemStyle: { color: palette.series[2] } },
      ],
    };
  }, [palette, preferences.chartAnimations, shownResult]);

  const exportHistory = (format: 'csv' | 'json') => {
    if (lab.history.length === 0) {
      pushToast({ title: 'No benchmark history to export', tone: 'warning' });
      return;
    }
    try {
      const base = `pulsegrid-benchmarks-${timestampSlug()}`;
      if (format === 'csv') downloadCsv(`${base}.csv`, buildBenchmarksCsv(lab.history));
      else downloadJson(`${base}.json`, JSON.parse(buildBenchmarksJson(lab.history)));
      pushToast({ title: `Exported ${lab.history.length} benchmark run${lab.history.length === 1 ? '' : 's'}`, message: `Local ${format.toUpperCase()} download generated.`, tone: 'success' });
    } catch {
      pushToast({ title: 'Export failed', message: 'The browser could not generate the download.', tone: 'error' });
    }
  };

  const selectedRateIsNaiveCapped = mode === 'naive' && rate > NAIVE_RATE_CAP;

  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">PulseGrid <span className="sep">/</span> Performance Laboratory</p>
          <h1 className="page-title">Performance Laboratory</h1>
          <p className="page-sub">
            Stress-test synthetic ingestion and compare a naive main-thread loop with the optimised Web Worker pipeline. Every
            reported number is measured locally in this browser tab.
          </p>
        </div>
        <div className="page-head-actions">
          <Badge tone="accent" dot>Measured in this browser</Badge>
          {statusBadge(lab.status)}
        </div>
      </header>

      <div className="banner banner-info" role="note">
        <Info size={15} aria-hidden="true" />
        <div>
          <strong>Requested workload is not achieved throughput.</strong> The target rate is what the generator is asked to
          produce. Generated, received, processed and aggregated rates are measured independently and may be lower on this
          machine. No value is extrapolated or filled in.
        </div>
      </div>

      <div className="lab-layout">
        <Panel
          className="lab-config"
          eyebrow="Workload configuration"
          title="Benchmark setup"
          subtitle="Choose a strategy, event target, duration and aggregation cadence."
          actions={statusBadge(lab.status)}
        >
          <div className="lab-config-grid">
            <div className="field span-2">
              <span className="field-label">Processing strategy</span>
              <Segmented options={MODE_OPTIONS} value={mode} onChange={handleModeChange} ariaLabel="Benchmark processing strategy" accent />
              <span className="field-hint">
                {mode === 'optimized'
                  ? 'Generation, validation, bounded queue and typed-array aggregation run inside a dedicated benchmark worker. Only compact aggregate snapshots reach the UI thread.'
                  : `Naive mode allocates an object and calls a React state setter for every event on the main thread. Capped at ${NAIVE_RATE_CAP.toLocaleString('en-US')} events/sec to protect the browser.`}
              </span>
            </div>
            <label className="field">
              <span className="field-label">Requested event rate</span>
              <select className="select" value={rate} onChange={(event) => setRate(Number(event.target.value))} disabled={isRunning}>
                {RATE_OPTIONS.map((option) => (
                  <option key={option} value={option} disabled={mode === 'naive' && option > NAIVE_RATE_CAP}>
                    {formatNumber(option, 0)} events/sec{mode === 'naive' && option > NAIVE_RATE_CAP ? ' — optimized only' : ''}
                  </option>
                ))}
              </select>
              <span className="field-hint">Generator target, not a guaranteed result.{selectedRateIsNaiveCapped ? ' Disabled above naive cap.' : ''}</span>
            </label>
            <label className="field">
              <span className="field-label">Stress-test duration</span>
              <select className="select" value={durationSec} onChange={(event) => setDurationSec(Number(event.target.value))} disabled={isRunning}>
                {DURATION_OPTIONS.map((option) => <option key={option} value={option}>{option} seconds</option>)}
              </select>
              <span className="field-hint">Short 5–10s runs are useful when comparing strategies.</span>
            </label>
            <label className="field">
              <span className="field-label">Aggregate publication interval</span>
              <select className="select" value={publicationMs} onChange={(event) => setPublicationMs(Number(event.target.value))} disabled={isRunning}>
                {PUBLICATION_OPTIONS.map((option) => <option key={option} value={option}>{option} ms</option>)}
              </select>
              <span className="field-hint">How often compact snapshots are eligible to reach the UI thread.</span>
            </label>
            <label className="field">
              <span className="field-label">Bounded inbox capacity</span>
              <select className="select" value={queueCapacity} onChange={(event) => setQueueCapacity(Number(event.target.value))} disabled={isRunning}>
                {QUEUE_OPTIONS.map((option) => <option key={option} value={option}>{formatNumber(option, 0)} events</option>)}
              </select>
              <span className="field-hint">Per-tick intake is dropped and counted if it exceeds this bound.</span>
            </label>
          </div>

          {lab.error ? (
            <div className="error-state" role="alert" style={{ marginTop: 14 }}>
              <AlertTriangle size={16} aria-hidden="true" />
              <div><strong>{lab.error}</strong></div>
            </div>
          ) : null}

          <div className="lab-controls">
            <div className="btn-group">
              <Button variant="primary" icon={Play} onClick={start} disabled={isRunning || selectedRateIsNaiveCapped}>
                {isRunning ? 'Run in progress…' : `Start ${mode === 'optimized' ? 'optimized' : 'naive'} run`}
              </Button>
              <Button icon={Square} onClick={lab.stopBenchmark} disabled={!isRunning}>
                Stop
              </Button>
              <Button variant="ghost" icon={RotateCcw} onClick={() => { setViewedRun(null); lab.resetBenchmark(); }} disabled={isRunning || (lab.progress === null && lab.result === null && lab.error === null)}>
                Reset
              </Button>
            </div>
            <div className="lab-config-summary mono">
              <span>Requested {formatNumber(selectedRateIsNaiveCapped ? Math.min(rate, NAIVE_RATE_CAP) : rate, 0)}/s</span>
              <span>× {durationSec}s</span>
              <span>→ {formatNumber(Math.round((selectedRateIsNaiveCapped ? Math.min(rate, NAIVE_RATE_CAP) : rate) * durationSec), 0)} target events</span>
            </div>
          </div>

          {isRunning || activeProgress ? (
            <div className="lab-progress">
              <div className="row-between">
                <span className="eyebrow">{isRunning ? 'Run in progress' : 'Last run'}</span>
                <span className="mono">{formatElapsed(elapsedMs)} / {formatElapsed(totalMs)}{isRunning ? ` · ${Math.max(0, totalMs - elapsedMs).toFixed(0)} ms remaining` : ''}</span>
              </div>
              <ProgressBar value={progressValue} tone={mode === 'naive' ? 'warning' : 'accent'} label="Benchmark run progress" />
            </div>
          ) : null}
        </Panel>

        <Panel eyebrow="Measurement guide" title="Where the work happens" className="lab-layers-panel">
          <ul className="lab-layers">
            <li>
              <span className="lab-layer-icon"><Cpu size={15} aria-hidden="true" /></span>
              <div><strong>Browser main thread</strong><p>React commits, layout and paint. Observed via rAF callback cadence, long-task observer and worker publication → main-thread handler latency (paint excluded).</p></div>
            </li>
            <li>
              <span className="lab-layer-icon"><Gauge size={15} aria-hidden="true" /></span>
              <div><strong>Worker processing</strong><p>Event generation, validation, normalisation and typed-array writes. Per-event processing time is sampled across 1,024-event windows inside the worker.</p></div>
            </li>
            <li>
              <span className="lab-layer-icon"><Database size={15} aria-hidden="true" /></span>
              <div><strong>Data aggregation</strong><p>Individual events fold into bounded ring buffers and window aggregates. Only one compact snapshot per publication interval leaves the worker.</p></div>
            </li>
            <li>
              <span className="lab-layer-icon"><BarChart3 size={15} aria-hidden="true" /></span>
              <div><strong>Chart rendering</strong><p>ECharts redraws after the run from collected samples (at most 240 points). Isolated chart-draw time is not separately profiled here.</p></div>
            </li>
            <li>
              <span className="lab-layer-icon"><Layers size={15} aria-hidden="true" /></span>
              <div><strong>DOM rendering</strong><p>Optimised mode re-renders only when snapshots arrive (≤ publication rate). Naive mode calls a state setter for every event.</p></div>
            </li>
          </ul>
        </Panel>
      </div>

      <div className="metric-grid lab-metrics">
        <MetricCard
          label="Requested rate"
          value={formatCompact(requestedRate, 1)}
          unit="events/s"
          icon={Gauge}
          hint={shownResult ? `${shownResult.mode === 'optimized' ? 'Optimized worker' : 'Naive main thread'} · ${shownResult.durationSec}s run` : 'Generator target for the next run'}
        />
        <MetricCard
          label={shownResult ? 'Generated rate' : 'Generated / sec'}
          value={displayDash(generatedRate, (value) => formatCompact(value, 1))}
          unit="events/s"
          icon={Activity}
          accent
          hint={activeProgress ? `${formatNumber(activeProgress.generatedEvents, 0)} generated so far` : shownResult ? `${formatNumber(shownResult.generatedEvents, 0)} of ${formatNumber(shownResult.requestedEvents, 0)} target events` : 'Measured during a run'}
        />
        <MetricCard
          label={shownResult ? 'Processed rate' : 'Processed / sec'}
          value={displayDash(processedRate, (value) => formatCompact(value, 1))}
          unit="events/s"
          icon={CheckCircle2}
          hint={processedRate !== null && requestedRate > 0 ? `${((processedRate / requestedRate) * 100).toFixed(1)}% of requested target` : 'Accepted events processed per second'}
        />
        <MetricCard
          label={isOptimizedView ? 'Publish → handler latency' : 'Naive processing proxy'}
          value={displayDash(avgHandoff, (value) => value.toFixed(value < 10 ? 2 : 1))}
          unit="ms avg"
          icon={MemoryStick}
          hint={p95Handoff !== null ? `P95 ${p95Handoff.toFixed(2)} ms${isOptimizedView ? ' · worker publish → handler receipt; excludes paint' : ' · proxy = amortised processing time'}` : 'Measured publication-handler hand-off (not paint)'}
        />
      </div>

      {lab.result === null && lab.progress === null ? (
        <Panel title="No benchmark data yet">
          <EmptyState
            icon={Gauge}
            title="Run your first benchmark"
            description="Pick a target rate and start a run. The table and charts will populate with measured throughput, latency, buffer and dropped-event counters. A 10,000 events/sec optimised run for 5 seconds is a good first comparison."
            action={<Button variant="primary" icon={Play} onClick={start}>Start optimized run</Button>}
          />
        </Panel>
      ) : (
        <>
          {viewedRun ? (
            <div className="banner banner-accent">
              <Info size={15} aria-hidden="true" />
              <div className="grow">
                <strong>Viewing saved run from {formatDateTime(viewedRun.startedAt)}.</strong> {viewedRun.mode === 'optimized' ? 'Optimized worker' : 'Naive main thread'} · requested {formatNumber(viewedRun.requestedRate, 0)}/s.
              </div>
              <Button size="sm" variant="ghost" onClick={() => setViewedRun(null)}>Return to latest</Button>
            </div>
          ) : null}

          <div className="lab-results-grid">
            <Panel
              eyebrow="Measured results · reported exactly as recorded"
              title="Throughput and workload"
              subtitle={shownResult ? `${shownResult.mode === 'optimized' ? 'Optimized worker + batching' : 'Naive main-thread updates'} · ${shownResult.durationSec}s · publication every ${shownResult.publicationMs} ms.` : 'Live counters update only at the publication interval.'}
              actions={shownResult ? <Badge tone={shownResult.droppedEvents > 0 ? 'warning' : 'success'}>{shownResult.droppedEvents > 0 ? `${formatCompact(shownResult.droppedEvents, 1)} dropped` : 'No dropped events'}</Badge> : undefined}
            >
              <div className="lab-stat-grid">
                <div><span className="eyebrow">Generated /s</span><strong className="mono">{displayDash(generatedRate, (value) => formatNumber(value, 0))}</strong><small>{shownResult ? `${formatNumber(shownResult.generatedEvents, 0)} generated` : activeProgress ? `${formatNumber(activeProgress.generatedEvents, 0)} generated` : '—'}</small></div>
                <div><span className="eyebrow">Received /s</span><strong className="mono">{displayDash(receivedRate, (value) => formatNumber(value, 0))}</strong><small>admitted into bounded inbox</small></div>
                <div><span className="eyebrow">Processed /s</span><strong className="mono">{displayDash(processedRate, (value) => formatNumber(value, 0))}</strong><small>{processedRate !== null && receivedRate !== null && receivedRate > 0 ? 'processed ÷ received covered' : 'validated + aggregated'}</small></div>
                <div><span className="eyebrow">Aggregated updates /s</span><strong className="mono">{displayDash(aggregatedRate, (value) => formatNumber(value, 2))}</strong><small>snapshots emitted to main thread</small></div>
                <div><span className="eyebrow">Coalesced events</span><strong className="mono">{displayDash(coalesced, (value) => formatCompact(value, 1))}</strong><small>processed − aggregate snapshots</small></div>
                <div><span className="eyebrow">Dropped events</span><strong className={cx('mono', dropped !== null && dropped > 0 && 'tone-critical')}>{displayDash(dropped, (value) => formatNumber(value, 0))}</strong><small>backlog shed + inbox overflow</small></div>
                <div><span className="eyebrow">Buffer utilization</span><strong className="mono">{displayDash(bufferNow, (value) => `${(value * 100).toFixed(1)}%`)}</strong><small>peak {displayDash(bufferPeak, (value) => `${(value * 100).toFixed(1)}%`)} of capacity</small></div>
                <div><span className="eyebrow">Queue capacity</span><strong className="mono">{formatNumber(shownResult?.queueCapacity ?? queueCapacity, 0)}</strong><small>events · bounded per-tick intake</small></div>
              </div>
            </Panel>

            <Panel
              eyebrow="Processing, hand-off and browser health"
              title="Latency and responsiveness"
              subtitle={shownResult ? `Averaged across ${formatNumber(shownResult.processedEvents, 0)} processed events.` : 'Per-event processing is amortised across 1,024-event windows inside the worker.'}
            >
              <div className="lab-stat-grid">
                <div><span className="eyebrow">Avg processing</span><strong className="mono">{displayDash(avgProcessingUs, (value) => `${value.toFixed(3)} µs`)}</strong><small>per processed event</small></div>
                <div><span className="eyebrow">P50 processing</span><strong className="mono">{displayDash(p50, (value) => `${value.toFixed(3)} µs`)}</strong><small>sample-window median</small></div>
                <div><span className="eyebrow">P95 processing</span><strong className="mono">{displayDash(p95, (value) => `${value.toFixed(3)} µs`)}</strong><small>sample-window 95th percentile</small></div>
                <div><span className="eyebrow">P99 processing</span><strong className="mono">{displayDash(p99, (value) => `${value.toFixed(3)} µs`)}</strong><small>sample-window tail</small></div>
                <div><span className="eyebrow">Avg publish → handler</span><strong className="mono">{displayDash(avgHandoff, (value) => `${value.toFixed(3)} ms`)}</strong><small>{shownResult?.mode === 'naive' ? 'naive proxy = amortised processing time' : 'worker publish → main handler; excludes paint'}</small></div>
                <div><span className="eyebrow">P95 publish → handler</span><strong className="mono">{displayDash(p95Handoff, (value) => `${value.toFixed(3)} ms`)}</strong><small>{shownResult?.mode === 'optimized' ? 'excludes browser paint time' : 'naive proxy p95'}</small></div>
                <div><span className="eyebrow">rAF callback cadence</span><strong className="mono">{displayDash(fps, (value) => `${value.toFixed(1)} fps`)}</strong><small>{shownResult ? `min ${shownResult.minFps.toFixed(1)} fps · cadence, not paint` : 'running cadence · not paint time'}</small></div>
                <div><span className="eyebrow">Long tasks</span><strong className="mono">{shownResult ? `${shownResult.longTasks} · ${shownResult.longTaskMs.toFixed(0)} ms` : '—'}</strong><small>{shownResult ? 'PerformanceObserver, where supported' : 'captured until run ends'}</small></div>
                <div><span className="eyebrow">JS heap delta</span><strong className="mono">{shownResult ? shownResult.memoryDeltaMb !== null ? `${shownResult.memoryDeltaMb >= 0 ? '+' : ''}${shownResult.memoryDeltaMb.toFixed(1)} MB` : 'Unavailable' : '—'}</strong><small>{shownResult ? shownResult.memoryStartMb !== null ? `${shownResult.memoryStartMb.toFixed(1)} → ${shownResult.memoryEndMb?.toFixed(1)} MB` : 'performance.memory not exposed' : 'Chromium-only estimate'}</small></div>
              </div>
              {shownResult?.notes.length ? (
                <details className="lab-notes">
                  <summary>Methodology notes for this run ({shownResult.notes.length})</summary>
                  <ul>{shownResult.notes.map((note) => <li key={note}>{note}</li>)}</ul>
                </details>
              ) : null}
            </Panel>
          </div>

          {shownResult && shownResult.samples.length > 0 ? (
            <div className="lab-charts">
              <Panel
                eyebrow="Measured samples across the run"
                title="Throughput over time"
                subtitle="Requested target (dashed) against measured generated and processed rates."
                actions={<Badge tone="neutral">{shownResult.samples.length} samples</Badge>}
              >
                <EChart option={throughputOption} height={248} ariaLabel={`Benchmark throughput over time. Requested ${shownResult.requestedRate} events per second; average generated ${shownResult.generatedRate.toFixed(0)} and processed ${shownResult.processedRate.toFixed(0)} per second.`} />
              </Panel>
              <Panel
                eyebrow="Measured samples across the run"
                title="Processing latency"
                subtitle="P50 and P95 per-event processing time, amortised over 1,024-event windows. Early windows include JIT warm-up."
                actions={<Badge tone="neutral">avg {shownResult.avgProcessingUs.toFixed(3)} µs</Badge>}
              >
                <EChart option={latencyOption} height={248} ariaLabel={`Benchmark processing latency over time. Average ${shownResult.avgProcessingUs.toFixed(3)} microseconds, P95 ${shownResult.p95ProcessingUs.toFixed(3)} microseconds.`} />
              </Panel>
            </div>
          ) : (
            <Panel title="Charts ready after the run">
              <EmptyState icon={BarChart3} title="Collecting measurement samples" description="Throughput and processing-latency charts draw from the completed run's recorded samples. Stop the run early or wait for completion." />
            </Panel>
          )}
        </>
      )}

      <Panel
        eyebrow="Persisted in IndexedDB"
        title="Benchmark history"
        subtitle="Up to 40 measured runs are retained locally. Open a row to inspect its recorded results."
        actions={
          <div className="btn-group">
            <Button size="sm" icon={ArrowDownToLine} disabled={lab.history.length === 0} onClick={() => exportHistory('csv')}>Export CSV</Button>
            <Button size="sm" icon={ArrowDownToLine} disabled={lab.history.length === 0} onClick={() => exportHistory('json')}>Export JSON</Button>
            <Button size="sm" variant="danger" icon={Trash2} disabled={lab.history.length === 0 || isRunning} onClick={() => setClearHistoryOpen(true)}>Clear</Button>
          </div>
        }
        flush
      >
        {lab.historyLoading ? (
          <div className="loading-block"><div className="skeleton" style={{ height: 44 }} /><div className="skeleton" style={{ height: 44 }} /></div>
        ) : lab.history.length === 0 ? (
          <EmptyState icon={Database} title="No saved benchmark runs" description="Completed and stopped runs are saved automatically to IndexedDB with their measured counters. Exports are generated from this history." />
        ) : (
          <div className="table-wrap">
            <table className="data-table lab-history-table">
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Strategy</th>
                  <th className="num">Requested</th>
                  <th className="num">Generated/s</th>
                  <th className="num">Processed/s</th>
                  <th className="num">Avg µs</th>
                  <th className="num">P95 µs</th>
                  <th className="num">Pub?handler ms</th>
                  <th className="num">FPS</th>
                  <th className="num">Dropped</th>
                  <th className="num">Heap Δ</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {lab.history.map((run) => (
                  <tr key={run.id} className={cx((viewedRun?.id === run.id || (!viewedRun && lab.result?.id === run.id)) && 'is-selected')}>
                    <td>
                      <button type="button" className="row-btn" onClick={() => setViewedRun(run)}>
                        {formatDateTime(run.startedAt)}
                      </button>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{run.durationSec}s · {run.publicationMs} ms publish</div>
                    </td>
                    <td><Badge tone={run.mode === 'optimized' ? 'accent' : 'warning'}>{run.mode === 'optimized' ? 'Optimized' : 'Naive'}</Badge></td>
                    <td className="num mono">{formatNumber(run.requestedRate, 0)}</td>
                    <td className="num mono">{formatNumber(run.generatedRate, 0)}</td>
                    <td className="num mono">{formatNumber(run.processedRate, 0)}</td>
                    <td className="num mono">{run.avgProcessingUs.toFixed(3)}</td>
                    <td className="num mono">{run.p95ProcessingUs.toFixed(2)}</td>
                    <td className="num mono">{run.avgPublicationToHandlerMs.toFixed(2)}</td>
                    <td className="num mono">{run.avgFps.toFixed(1)}</td>
                    <td className={cx('num mono', run.droppedEvents > 0 && 'tone-warning')}>{formatNumber(run.droppedEvents, 0)}</td>
                    <td className="num mono">{run.memoryDeltaMb !== null ? `${run.memoryDeltaMb >= 0 ? '+' : ''}${run.memoryDeltaMb.toFixed(1)} MB` : '—'}</td>
                    <td className="num">
                      <Button size="sm" variant="ghost" onClick={() => lab.deleteRun(run.id)} aria-label={`Delete benchmark run from ${formatDateTime(run.startedAt)}`}>Remove</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="panel-foot" style={{ borderTop: '1px solid var(--border)' }}>
          <span>All values were measured in this browser tab on this machine. History is capped at 40 runs.</span>
          <span className="mono">{lab.history.length} / 40 retained</span>
        </div>
      </Panel>

      <div className="lab-method">
        <Info size={14} aria-hidden="true" />
        <p>
          <strong>How to read this lab.</strong> Requested rate is an input. Generated rate counts events the worker actually
          produced. Received rate counts events admitted into the bounded inbox. Processed rate counts validated events folded into
          aggregates. Aggregated updates per second is far lower because individual events are coalesced. Dropped events are
          requested events shed by the backlog cap or inbox overflow. Publish → handler latency measures worker publication epoch to the main-thread message handler and excludes paint; naive mode reports a processing-time proxy. Frame cadence is measured from requestAnimationFrame callbacks, not paint duration; headless Chrome may emit at its own ~75 Hz cadence. Heap delta uses the non-standard <span className="mono">performance.memory</span> estimate
          where available and is reported as “Unavailable” elsewhere.
        </p>
      </div>

      <ConfirmDialog
        open={clearHistoryOpen}
        onClose={() => setClearHistoryOpen(false)}
        title="Clear benchmark history?"
        description={`This removes all ${lab.history.length} saved benchmark runs from IndexedDB. Recorded results and exports already downloaded are not affected.`}
        confirmLabel="Clear history"
        onConfirm={() => { void lab.clearHistory(); setViewedRun(null); pushToast({ title: 'Benchmark history cleared', tone: 'info' }); }}
      />
    </div>
  );
}
