import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  Clock3,
  History,
  Info,
  Pause,
  Play,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { EChartsCoreOption } from 'echarts/core';
import { EChart } from '../../components/charts/EChart';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  HealthBadge,
  Panel,
  Segmented,
  SeverityBadge,
} from '../../components/ui/Primitives';
import { SCENARIO_BY_ID } from '../../domain/catalog';
import type { ReplayRecording } from '../../domain/types';
import {
  builtInSessionSummaries,
  exportReplayRecording,
  listImportedSessions,
  loadReplayRecording,
  saveImportedRecording,
  validateReplayRecording,
} from '../../services/replay/replayService';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStream } from '../../stores/StreamProvider';
import { useToast } from '../../stores/ToastContext';
import { baseAxis, baseTooltip, chartPalette } from '../../utils/chartTheme';
import { cx } from '../../utils/cn';
import { downloadTextFile, readJsonFile, sanitizeFilename } from '../../utils/download';
import { formatClock, formatDateLong, formatNumber, formatPct, formatRate, formatTime } from '../../utils/format';
import '../stream/stream-explorer.css';
import './replay.css';

type Speed = '0.5' | '1' | '2' | '4';
const SPEED_OPTIONS: Array<{ value: Speed; label: string }> = [
  { value: '0.5', label: '0.5×' },
  { value: '1', label: '1×' },
  { value: '2', label: '2×' },
  { value: '4', label: '4×' },
];
const IMPORT_LIMIT_BYTES = 12 * 1024 * 1024;

function frameIndexAt(recording: ReplayRecording | null, elapsedMs: number): number {
  if (!recording || recording.frames.length === 0) return 0;
  const frames = recording.frames;
  let low = 0;
  let high = frames.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((frames[mid]?.t ?? 0) <= elapsedMs) low = mid;
    else high = mid - 1;
  }
  return low;
}

export default function ReplayPage() {
  const { preferences, resolvedTheme } = usePreferences();
  const { pushToast } = useToast();
  const stream = useStream();
  const palette = useMemo(() => chartPalette(resolvedTheme, preferences.accent), [resolvedTheme, preferences.accent]);

  const [importedSessions, setImportedSessions] = useState<ReturnType<typeof builtInSessionSummaries>>([]);
  const [selectedId, setSelectedId] = useState('builtin:normal');
  const [recording, setRecording] = useState<ReplayRecording | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>('1');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [frameIndex, setFrameIndex] = useState(0);
  const [seekToken, setSeekToken] = useState(0);

  const elapsedRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const eventsScrollRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef(Number(speed));
  useEffect(() => {
    speedRef.current = Number(speed);
  }, [speed]);

  const sessions = useMemo(() => [...builtInSessionSummaries(), ...importedSessions], [importedSessions]);

  useEffect(() => {
    let cancelled = false;
    listImportedSessions().then((sessionsList) => {
      if (!cancelled) setImportedSessions(sessionsList);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setPlaying(false);
    setLoading(true);
    setError(null);
    loadReplayRecording(selectedId)
      .then((loaded) => {
        if (cancelled) return;
        setRecording(loaded);
        elapsedRef.current = 0;
        setElapsedMs(0);
        setFrameIndex(0);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setRecording(null);
        setLoading(false);
        setError(loadError instanceof Error ? loadError.message : 'Could not load that replay session.');
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  // Playback loop: advances a virtual clock only. No event is generated here.
  useEffect(() => {
    if (!playing || !recording) return;
    let raf = 0;
    const baseElapsed = elapsedRef.current;
    const startPerf = performance.now();
    const duration = recording.durationMs;
    const tick = (now: number) => {
      const nextElapsed = Math.min(duration, baseElapsed + (now - startPerf) * speedRef.current);
      elapsedRef.current = nextElapsed;
      setElapsedMs(nextElapsed);
      setFrameIndex(frameIndexAt(recording, nextElapsed));
      if (nextElapsed >= duration) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, recording, seekToken]);

  // Selection changes reset; a new recording always starts from the first frame.
  useEffect(() => {
    if (!recording) return;
    const nextElapsed = elapsedRef.current;
    setFrameIndex(frameIndexAt(recording, nextElapsed));
  }, [recording]);

  const seek = useCallback(
    (nextMs: number) => {
      if (!recording) return;
      const clamped = Math.max(0, Math.min(recording.durationMs, nextMs));
      elapsedRef.current = clamped;
      setElapsedMs(clamped);
      setFrameIndex(frameIndexAt(recording, clamped));
      setSeekToken((token) => token + 1);
      if (clamped >= recording.durationMs) setPlaying(false);
    },
    [recording],
  );

  const restart = () => {
    if (!recording) return;
    elapsedRef.current = 0;
    setElapsedMs(0);
    setFrameIndex(0);
    setSeekToken((token) => token + 1);
    setPlaying(true);
  };

  const togglePlay = () => {
    if (!recording) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (elapsedRef.current >= recording.durationMs) {
      elapsedRef.current = 0;
      setElapsedMs(0);
      setFrameIndex(0);
    }
    setSeekToken((token) => token + 1);
    setPlaying(true);
  };

  const frame = recording?.frames[frameIndex] ?? null;

  const prefixes = useMemo(() => {
    if (!recording) return null;
    const generated: number[] = [];
    const delivered: number[] = [];
    const coalesced: number[] = [];
    const dropped: number[] = [];
    let g = 0;
    let d = 0;
    let c = 0;
    let x = 0;
    for (const item of recording.frames) {
      g += item.generatedDelta;
      d += item.deliveredDelta;
      c += item.coalescedDelta;
      x += item.droppedDelta;
      generated.push(g);
      delivered.push(d);
      coalesced.push(c);
      dropped.push(x);
    }
    return { generated, delivered, coalesced, dropped };
  }, [recording]);

  const visibleEvents = useMemo(() => {
    if (!recording) return [];
    const result = [];
    const start = Math.max(0, frameIndex - 249);
    for (let index = frameIndex; index >= start; index -= 1) {
      const item = recording.frames[index];
      if (!item) continue;
      for (let e = item.events.length - 1; e >= 0; e -= 1) {
        const event = item.events[e];
        if (event) result.push(event);
      }
    }
    return result;
  }, [recording, frameIndex]);

  const eventsVirtualizer = useVirtualizer({
    count: visibleEvents.length,
    getScrollElement: () => eventsScrollRef.current,
    estimateSize: () => 38,
    overscan: 10,
  });

  const aggregatePoints = useMemo(
    () => (recording ? recording.frames.slice(0, frameIndex + 1).slice(-180) : []),
    [recording, frameIndex],
  );

  const replayChartOption = useMemo<EChartsCoreOption>(() => {
    const axis = baseAxis(palette);
    return {
      animation: false,
      grid: { left: 2, right: 10, top: 32, bottom: 2, containLabel: true },
      tooltip: { ...baseTooltip(palette) },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 6, textStyle: { color: palette.muted, fontSize: 10, fontFamily: 'JetBrains Mono Variable, monospace' } },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: aggregatePoints.map((item) => formatClock(item.t)),
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, interval: Math.max(0, Math.ceil(aggregatePoints.length / 6) - 1) },
      },
      yAxis: [
        { type: 'value', scale: true, ...axis, axisLine: { show: false } },
        { type: 'value', scale: true, ...axis, axisLine: { show: false }, splitLine: { show: false }, axisLabel: { ...axis.axisLabel, formatter: '{value}%' } },
      ],
      series: [
        { name: 'Market index', type: 'line', showSymbol: false, data: aggregatePoints.map((item) => item.aggregate.marketIndex), lineStyle: { width: 2, color: palette.series[0] }, itemStyle: { color: palette.series[0] } },
        { name: 'Fleet CPU', type: 'line', yAxisIndex: 1, showSymbol: false, data: aggregatePoints.map((item) => item.aggregate.cpu), lineStyle: { width: 2, color: palette.series[2] }, itemStyle: { color: palette.series[2] } },
      ],
    };
  }, [aggregatePoints, palette]);

  const handleExport = () => {
    if (!recording) return;
    try {
      const fileName = sanitizeFilename(`pulsegrid-replay-${recording.scenarioId}-${Date.now()}.json`);
      downloadTextFile(fileName, exportReplayRecording(recording), 'application/json;charset=utf-8');
      pushToast({ title: 'Replay recording exported', message: `${recording.frames.length} frames written as compact JSON.`, tone: 'success' });
    } catch {
      pushToast({ title: 'Replay export failed', message: 'The browser could not create the download.', tone: 'error' });
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const read = await readJsonFile(file, IMPORT_LIMIT_BYTES);
    if (!read.ok) {
      pushToast({ title: 'Replay import failed', message: read.error, tone: 'error' });
      return;
    }
    const validation = validateReplayRecording(read.value);
    if (!validation.ok || !validation.recording) {
      pushToast({ title: 'Replay file rejected', message: validation.errors[0] ?? 'Invalid replay structure.', tone: 'error' });
      return;
    }
    const saved = await saveImportedRecording(validation.recording);
    if (!saved) {
      pushToast({ title: 'Replay imported for this session only', message: 'IndexedDB is unavailable, so the import could not be persisted.', tone: 'warning' });
    }
    const imported = await listImportedSessions();
    setImportedSessions(imported);
    setSelectedId(validation.recording.id);
    pushToast({ title: `Imported · ${validation.recording.name}`, message: `${validation.recording.frames.length} frames · ${(validation.recording.durationMs / 1000).toFixed(0)}s.`, tone: 'success' });
  };

  const selectedSummary = sessions.find((session) => session.id === selectedId);
  const totalEventsUpToFrame = prefixes && frameIndex >= 0 ? prefixes.delivered[frameIndex] ?? 0 : 0;
  const generatedUpToFrame = prefixes && frameIndex >= 0 ? prefixes.generated[frameIndex] ?? 0 : 0;
  const coalescedUpToFrame = prefixes && frameIndex >= 0 ? prefixes.coalesced[frameIndex] ?? 0 : 0;
  const droppedUpToFrame = prefixes && frameIndex >= 0 ? prefixes.dropped[frameIndex] ?? 0 : 0;
  const scenarioAccent = recording ? SCENARIO_BY_ID.get(recording.scenarioId)?.accent : undefined;
  const stageLabel = frame ? (frame.scenarioProgress < 0.15 ? 'ramping' : frame.scenarioProgress < 0.78 ? 'incident window' : frame.scenarioProgress < 0.96 ? 'easing' : 'recovery') : '';

  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">PulseGrid <span className="sep">/</span> Session Replay</p>
          <h1 className="page-title">Session Replay</h1>
          <p className="page-sub">
            Replay eight deterministic recorded scenarios frame by frame. The playback clock only selects recorded frames; it never
            generates unrelated events.
          </p>
        </div>
        <div className="page-head-actions">
          <Badge tone="neutral"><History size={11} aria-hidden="true" /> {sessions.length} sessions</Badge>
          <input ref={fileInputRef} type="file" accept=".json,application/json" className="sr-only" onChange={(event) => void handleImportFile(event)} aria-label="Import replay session JSON" />
          <Button size="sm" icon={Upload} onClick={() => fileInputRef.current?.click()}>Import session</Button>
          <Button size="sm" icon={ArrowDownToLine} disabled={!recording} onClick={handleExport}>Export recording</Button>
        </div>
      </header>

      <div className="banner banner-info" role="note">
        <Info size={15} aria-hidden="true" />
        <div>
          <strong>Separate replay workspace.</strong> Recorded data is isolated from the live stream. Synthetic live ingestion
          continues in the background ({stream.connection === 'live' ? 'currently live' : stream.connection}) and is not mixed into
          replay charts, services or events.
        </div>
      </div>

      <div className="replay-layout">
        <aside className="replay-sessions" aria-label="Replay sessions">
          <Panel eyebrow="Scenario library" title="Recorded sessions" subtitle="Built-in sessions use fixed scenario seeds; imports are stored in IndexedDB." flush>
            <ul className="session-list">
              {sessions.map((session) => (
                <li key={session.id}>
                  <button
                    type="button"
                    className={cx('session-row', session.id === selectedId && 'is-active')}
                    onClick={() => setSelectedId(session.id)}
                    aria-pressed={session.id === selectedId}
                  >
                    <span className="session-row-top">
                      <strong>{session.name}</strong>
                      {session.imported ? <Badge tone="info">Imported</Badge> : null}
                    </span>
                    <span className="session-row-desc">{session.description}</span>
                    <span className="session-row-meta mono">
                      <span>{formatClock(session.durationMs)}</span>
                      <span>{session.frameCount} frames</span>
                      <span>~{session.eventCount} events</span>
                      <span>{session.requestedRate}/s</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
          <div className="replay-note">
            <Clock3 size={14} aria-hidden="true" />
            <p>
              Recordings step the simulation engine at 200 ms frames for 60 seconds. Playback never calls the engine; an imported
              session is validated and bounded before it can be loaded.
            </p>
          </div>
        </aside>

        <div className="replay-main">
          {loading ? (
            <Panel title="Recording session">
              <div className="loading-block">
                <div className="skeleton" style={{ height: 14, width: '42%' }} />
                <div className="skeleton" style={{ height: 68 }} />
                <div className="skeleton" style={{ height: 240 }} />
              </div>
            </Panel>
          ) : error || !recording || !frame ? (
            <Panel title="Replay unavailable">
              <ErrorState title="Could not load this recording" message={error ?? 'Unknown playback error.'} onRetry={() => setSelectedId((current) => current)} />
            </Panel>
          ) : (
            <>
              <Panel
                className="replay-player"
                eyebrow="Playback controls"
                title={recording.name}
                subtitle={recording.description}
                actions={
                  <div className="chip-row">
                    <Badge tone="accent">REPLAY MODE</Badge>
                    <Badge tone="neutral">{recording.imported ? 'Imported session' : 'Built-in recorded session'}</Badge>
                  </div>
                }
              >
                <div className="replay-transport">
                  <div className="btn-group">
                    <Button size="sm" icon={RotateCcw} onClick={restart}>Restart</Button>
                    <Button size="sm" icon={ArrowLeftToLine} onClick={() => seek(elapsedMs - 5000)} title="Skip back five seconds">5s back</Button>
                    <Button size="sm" variant="primary" icon={playing ? Pause : Play} onClick={togglePlay}>{playing ? 'Pause' : elapsedMs >= recording.durationMs ? 'Replay' : 'Play'}</Button>
                    <Button size="sm" icon={ArrowRightToLine} onClick={() => seek(elapsedMs + 5000)} title="Skip forward five seconds">5s ahead</Button>
                  </div>
                  <div className="replay-speed">
                    <span className="eyebrow">Speed</span>
                    <Segmented options={SPEED_OPTIONS} value={speed} onChange={setSpeed} ariaLabel="Playback speed" accent size="sm" />
                  </div>
                  <div className="replay-clock mono" aria-live="off">
                    <strong>{formatClock(elapsedMs)}</strong>
                    <span>/ {formatClock(recording.durationMs)}</span>
                  </div>
                </div>
                <div className="replay-scrubber">
                  <label className="sr-only" htmlFor="replay-timeline">Replay timeline scrubber</label>
                  <input
                    id="replay-timeline"
                    type="range"
                    min={0}
                    max={recording.durationMs}
                    step={50}
                    value={elapsedMs}
                    onChange={(event) => seek(Number(event.target.value))}
                    className="scrubber"
                    style={{ '--scrub-fill': `${(elapsedMs / Math.max(1, recording.durationMs)) * 100}%` } as CSSProperties}
                    aria-valuetext={`${formatClock(elapsedMs)} of ${formatClock(recording.durationMs)}`}
                  />
                  <div className="scrubber-legend mono">
                    <span>00:00</span>
                    <span>Frame {frameIndex + 1} / {recording.frames.length} · scenario phase {Math.round(frame.scenarioProgress * 100)}% · {stageLabel}</span>
                    <span>{formatClock(recording.durationMs)}</span>
                  </div>
                </div>
                <div className="replay-facts">
                  <span className="sim-note"><Info size={12} aria-hidden="true" /> Deterministic seed <span className="mono">0x{recording.seed.toString(16)}</span></span>
                  <span className="mono">Recorded {formatDateLong(recording.recordedAt)}</span>
                  <span className="mono">Frame {recording.frameMs} ms · requested {formatRate(recording.requestedRate, 0)}</span>
                  <Badge tone={frame.aggregate.errorRate > 4 ? 'critical' : scenarioAccent === 'accent' ? 'success' : 'warning'} dot>{recording.scenarioLabel}</Badge>
                </div>
              </Panel>

              <div className="stream-stats replay-stats" aria-label="Replay counters up to current frame">
                <div className="stream-stat"><span className="eyebrow">Replay time</span><strong className="mono">{formatClock(elapsedMs)}</strong><small>{frameIndex + 1} of {recording.frames.length} frames</small></div>
                <div className="stream-stat"><span className="eyebrow">Generated</span><strong className="mono">{formatNumber(generatedUpToFrame, 0)}</strong><small>events recorded up to this frame</small></div>
                <div className="stream-stat"><span className="eyebrow">Delivered samples</span><strong className="mono">{formatNumber(totalEventsUpToFrame, 0)}</strong><small>{frame.events.length} in current frame</small></div>
                <div className="stream-stat"><span className="eyebrow">Coalesced</span><strong className="mono">{formatNumber(coalescedUpToFrame, 0)}</strong><small>folded into frame aggregates</small></div>
                <div className="stream-stat"><span className="eyebrow">Dropped</span><strong className={cx('mono', droppedUpToFrame > 0 && 'tone-critical')}>{formatNumber(droppedUpToFrame, 0)}</strong><small>sample overflow in recording</small></div>
                <div className="stream-stat"><span className="eyebrow">Current market index</span><strong className="mono">{formatNumber(frame.aggregate.marketIndex, 2)}</strong><small>simulated at this frame</small></div>
              </div>

              <div className="replay-charts">
                <Panel
                  eyebrow="Replayed aggregates"
                  title="Market index vs fleet CPU"
                  subtitle="Only frames up to the playback cursor are drawn."
                  actions={<Badge tone="neutral">{aggregatePoints.length} points</Badge>}
                >
                  {aggregatePoints.length < 2 ? (
                    <EmptyState icon={History} title="Press play to draw the replay" description="Charts accumulate frames as the playback cursor advances." />
                  ) : (
                    <EChart option={replayChartOption} height={246} ariaLabel={`Replayed market index and fleet CPU up to ${formatClock(elapsedMs)}. Current index ${frame.aggregate.marketIndex.toFixed(2)} and CPU ${frame.aggregate.cpu.toFixed(1)} percent.`} />
                  )}
                </Panel>
                <Panel
                  eyebrow="Current replay frame"
                  title="Service snapshot"
                  subtitle="Health status and key metrics at the playback cursor."
                  actions={<Badge tone="neutral">{formatRate(frame.aggregate.rps, 0)} req/s</Badge>}
                >
                  <div className="replay-kpis">
                    <div><span className="eyebrow">P95 latency</span><strong className="mono">{formatNumber(frame.aggregate.latencyP95, 0)} ms</strong></div>
                    <div><span className="eyebrow">Error rate</span><strong className="mono">{formatPct(frame.aggregate.errorRate, 2)}</strong></div>
                    <div><span className="eyebrow">Memory</span><strong className="mono">{formatNumber(frame.aggregate.memory, 1)}%</strong></div>
                    <div><span className="eyebrow">Peak queue</span><strong className="mono">{formatNumber(frame.aggregate.queueDepth, 0)}</strong></div>
                  </div>
                  <ul className="replay-services">
                    {[...frame.services].sort((a, b) => b.errorRate - a.errorRate).map((service) => (
                      <li key={service.id}>
                        <span className="mono replay-service-name">{service.id}</span>
                        <HealthBadge status={service.status} />
                        <span className="mono">{formatNumber(service.p95Latency, 0)} ms</span>
                        <span className={cx('mono', service.errorRate > 4 ? 'tone-critical' : 'muted')}>{formatPct(service.errorRate, 1)} err</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </div>

              <Panel
                eyebrow="Replayed event sequence"
                title="Events up to playback cursor"
                subtitle="Newest recorded events at or before the current frame. Rewind the scrubber to inspect earlier events."
                actions={<Badge tone="neutral">{selectedSummary?.imported ? 'Imported' : 'Recorded'} · {visibleEvents.length} visible</Badge>}
                flush
              >
                {visibleEvents.length === 0 ? (
                  <EmptyState icon={History} title="No events in this slice" description="Advance the playback cursor to reveal recorded sampled events." />
                ) : (
                  <div className="replay-events" ref={eventsScrollRef} tabIndex={0} role="region" aria-label="Replayed events up to the current playback cursor">
                    <div style={{ height: `${eventsVirtualizer.getTotalSize()}px`, position: 'relative' }}>
                      {eventsVirtualizer.getVirtualItems().map((virtualRow) => {
                        const event = visibleEvents[virtualRow.index];
                        if (!event) return null;
                        return (
                          <div
                            key={`${event.id}-${virtualRow.index}`}
                            className="replay-event-row"
                            style={{ transform: `translateY(${virtualRow.start}px)`, height: `${virtualRow.size}px` }}
                          >
                            <span className="mono replay-event-time">{formatTime(event.timestamp)}</span>
                            <SeverityBadge severity={event.severity} />
                            <strong className="mono replay-event-entity">{event.entity}</strong>
                            <span className="mono replay-event-type">{event.type}</span>
                            <span className="replay-event-msg" title={event.message}>{event.message}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="panel-foot" style={{ borderTop: '1px solid var(--border)' }}>
                  <span>Rendered {Math.min(eventsVirtualizer.getVirtualItems().length, visibleEvents.length)} rows of {formatNumber(visibleEvents.length, 0)} · virtualised</span>
                  <span className="mono">Window: frames {Math.max(0, frameIndex - 249)}–{frameIndex}</span>
                </div>
              </Panel>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
