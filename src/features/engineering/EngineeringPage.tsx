import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Boxes,
  Cpu,
  Database,
  Gauge,
  HardDrive,
  Layers,
  ListFilter,
  Radio,
  ShieldCheck,
  Timer,
  TriangleAlert,
} from 'lucide-react';
import { Badge, EmptyState, Panel } from '../../components/ui/Primitives';
import type { BenchmarkRunResult } from '../../domain/types';
import { idbGet } from '../../services/storage/db';
import { formatDateTime, formatNumber } from '../../utils/format';
import './engineering.css';

const PIPELINE_STEPS = [
  { title: 'Sources', detail: 'Seeded SimulationEngine (Web Worker), recorded replay frames, or an optional user-supplied WebSocket.', icon: Radio },
  { title: 'Validate & normalise', detail: 'External messages are structurally validated; internal events are typed at the worker boundary.', icon: ShieldCheck },
  { title: 'Aggregate & bound', detail: 'Prices, service metrics, ring buffers and priority sample queues update every 20 ms tick.', icon: Layers },
  { title: 'Snapshot scheduler', detail: 'A compact aggregate + sampled events leave the worker every 50–500 ms (default 200 ms).', icon: Timer },
  { title: 'External store', detail: 'useSyncExternalStore notifies React only when a snapshot arrives. One update, not one per event.', icon: Boxes },
  { title: 'Render & persist', detail: 'Canvas charts update in place, tables virtualise rows, alert rules evaluate, and workspace data lands in IndexedDB.', icon: HardDrive },
];

const DECISIONS = [
  {
    title: 'Workers own high-frequency processing',
    body: 'Event generation, validation, scenario mathematics and aggregation run in stream.worker.ts. React owns interaction and rendering only. Benchmark stress tests run in a separate worker so they can be terminated independently.',
    icon: Cpu,
  },
  {
    title: 'Bounded everything',
    body: 'NumericRingBuffer overwrites the oldest Float64 samples; event history is capped at 1,000–8,000 rows; service history at 240 snapshots; candles at 140 bars; alerts at 300; benchmark history at 40 runs. Memory has a ceiling by construction.',
    icon: HardDrive,
  },
  {
    title: 'Two chart libraries, each with a job',
    body: 'TradingView Lightweight Charts handles candlesticks and volume with incremental series.update() and a stable chart instance. Apache ECharts draws analytical line, bar and pie charts. Both use Canvas, not one DOM node per datum.',
    icon: Gauge,
  },
  {
    title: 'Honest event accounting',
    body: 'Generated, delivered, processed, coalesced and dropped counters are separate. Delivered events are a bounded sample; processed events were folded into aggregates. No UI claims React renders 100,000 individual rows per second.',
    icon: ListFilter,
  },
  {
    title: 'Application-level backpressure only',
    body: 'Standard browser WebSockets expose no transport receive backpressure. PulseGrid uses a bounded 2,000-event drop-oldest queue with 100 ms flushing, and exposes pending, dropped and invalid counters. It does not claim to slow the sender.',
    icon: TriangleAlert,
  },
  {
    title: 'Local-first persistence, validated imports',
    body: 'Small preferences live in localStorage; alerts, incidents, notifications, imported replays and benchmark history live in IndexedDB. Imports are schema-validated, size-capped and confirmed before replacing anything. CSV exports neutralise formula injection.',
    icon: Database,
  },
];

export default function EngineeringPage() {
  const [history, setHistory] = useState<BenchmarkRunResult[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    idbGet<BenchmarkRunResult[]>('pulsegrid.benchmarks.v1').then((stored) => {
      if (cancelled) return;
      if (Array.isArray(stored)) setHistory(stored.filter((run) => run && typeof run.id === 'string'));
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const latestOptimized = history.find((run) => run.mode === 'optimized') ?? null;
  const latestNaive = history.find((run) => run.mode === 'naive') ?? null;

  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">PulseGrid <span className="sep">/</span> Engineering Showcase</p>
          <h1 className="page-title">How PulseGrid works</h1>
          <p className="page-sub">
            A frontend-only real-time system: Web Workers, typed-array circular buffers, snapshot scheduling, incremental Canvas
            charts, virtualised DOM and measured browser performance. No backend, no account, no external data dependency.
          </p>
        </div>
        <div className="page-head-actions">
          <Link to="/performance" className="btn btn-primary"><Gauge size={14} aria-hidden="true" /> Run a benchmark</Link>
          <Link to="/stream" className="btn btn-secondary"><ListFilter size={14} aria-hidden="true" /> Inspect the stream</Link>
        </div>
      </header>

      <Panel eyebrow="Request path" title="From synthetic source to rendered pixel" subtitle="Where each stage runs and what crosses the thread boundary.">
        <ol className="arch-flow">
          {PIPELINE_STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <li className="arch-step" key={step.title}>
                <span className="arch-step-index mono">0{index + 1}</span>
                <span className="arch-step-icon"><Icon size={16} aria-hidden="true" /></span>
                <strong>{step.title}</strong>
                <p>{step.detail}</p>
              </li>
            );
          })}
        </ol>
        <div className="arch-strip">
          <span><Badge tone="accent">Worker thread</Badge> SimulationEngine · market tick · service metrics · sample queue · benchmark loop</span>
          <span><Badge tone="info">Main thread</Badge> React shell · Canvas charts · virtualised rows · alert evaluator · IndexedDB</span>
        </div>
      </Panel>

      <div className="eng-grid">
        {DECISIONS.map((decision) => {
          const Icon = decision.icon;
          return (
            <article className="panel eng-card" key={decision.title}>
              <span className="eng-card-icon"><Icon size={17} aria-hidden="true" /></span>
              <h2>{decision.title}</h2>
              <p>{decision.body}</p>
            </article>
          );
        })}
      </div>

      <div className="eng-two-col">
        <Panel
          eyebrow="Naive vs optimised"
          title="Why every event must not update React"
          subtitle="The performance lab makes the difference measurable on your own machine."
        >
          <div className="eng-compare">
            <div className="eng-compare-col is-naive">
              <h3>Naive main-thread mode</h3>
              <ul>
                <li>One object allocated per event</li>
                <li>Bounded inbox written on the main thread</li>
                <li>One React state setter call per event</li>
                <li>Main-thread stalls delay input and paint</li>
                <li>Capped at 2,000 events/sec for safety</li>
                <li>Naive publish?handler is a processing-time proxy</li>
              </ul>
            </div>
            <div className="eng-compare-col is-optimized">
              <h3>Optimised worker mode</h3>
              <ul>
                <li>Zero per-event React updates</li>
                <li>Typed-array queue + NumericRingBuffer</li>
                <li>1,024-event sample windows amortise timer quantisation</li>
                <li>Aggregates published every 50–500 ms</li>
                <li>Backlog cap sheds excess work and counts it</li>
                <li>Requested up to 100,000 events/sec</li>
              </ul>
            </div>
          </div>
          <div className="eng-formula mono">
            coalesced events = processed events − aggregate snapshots emitted to the main thread
          </div>
        </Panel>

        <Panel
          eyebrow="Latest local measurement"
          title="Your most recent benchmark"
          subtitle="Read from IndexedDB in this browser. Nothing here is pre-filled or fabricated."
          actions={<Link to="/performance" className="link-btn">Open lab <ArrowRight size={12} aria-hidden="true" /></Link>}
        >
          {!loaded ? (
            <div className="loading-block"><div className="skeleton" style={{ height: 52 }} /><div className="skeleton" style={{ height: 52 }} /></div>
          ) : !latestOptimized && !latestNaive ? (
            <EmptyState
              icon={Gauge}
              title="No benchmark runs saved yet"
              description="Run the optimised worker and the naive main-thread strategy in Performance Laboratory. The latest measured runs will be summarised here."
              action={<Link to="/performance" className="btn btn-primary btn-sm">Open Performance Laboratory</Link>}
            />
          ) : (
            <div className="eng-bench-list">
              {[latestOptimized, latestNaive].filter((run): run is BenchmarkRunResult => run !== null).map((run) => (
                <div className="eng-bench-row" key={run.id}>
                  <div className="row-between">
                    <Badge tone={run.mode === 'optimized' ? 'accent' : 'warning'}>{run.mode === 'optimized' ? 'Optimized worker' : 'Naive main thread'}</Badge>
                    <span className="mono muted" style={{ fontSize: 9.5 }}>{formatDateTime(run.startedAt)}</span>
                  </div>
                  <div className="eng-bench-stats mono">
                    <span><small>Requested</small>{formatNumber(run.requestedRate, 0)}/s</span>
                    <span><small>Generated</small>{formatNumber(run.generatedRate, 0)}/s</span>
                    <span><small>Processed</small>{formatNumber(run.processedRate, 0)}/s</span>
                    <span><small>Avg proc.</small>{run.avgProcessingUs.toFixed(2)} µs</span>
                    <span><small>Publish→handler</small>{run.avgPublicationToHandlerMs.toFixed(2)} ms</span>
                    <span><small>Dropped</small>{formatNumber(run.droppedEvents, 0)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel eyebrow="Measured browser performance" title="Benchmark methodology & approximations" subtitle="What is directly measured, what is sampled, and what is unavailable in some browsers.">
        <div className="eng-method-grid">
          <div>
            <h3>Directly measured</h3>
            <ul>
              <li>Generated event count and rate from worker counters over actual elapsed time</li>
              <li>Admitted (received) and processed counts after queue bounds</li>
              <li>Dropped events from backlog shedding and inbox overflow</li>
              <li>Aggregate snapshots emitted at the publication interval</li>
              <li>Chunk processing duration using performance.now()</li>
              <li>Worker publication → main-thread handler latency</li>
            </ul>
          </div>
          <div>
            <h3>Sampled or approximated</h3>
            <ul>
              <li>Per-event processing µs is amortised over 1,024-event windows, not individual timestamps</li>
              <li>rAF callback cadence approximates frame opportunity; headless Chrome measured ~75 Hz, not paint duration</li>
              <li>Long tasks come from PerformanceObserver('longtask') where supported</li>
              <li>Publish?handler measures worker publication to main-thread handler (excludes paint); naive mode uses a processing-time proxy</li>
              <li>Chart and DOM paint costs are not isolated within this benchmark</li>
            </ul>
          </div>
          <div>
            <h3>Unavailable / limited</h3>
            <ul>
              <li>JS heap delta uses non-standard performance.memory; other browsers report “Unavailable”</li>
              <li>Standard WebSocket has no transport backpressure; queue limits are application-level</li>
              <li>SharedArrayBuffer is intentionally not required because static hosts may lack cross-origin isolation</li>
              <li>All market prices, service telemetry and scenarios are simulated locally</li>
              <li>Playback frames and imported data never contact an external service</li>
            </ul>
          </div>
        </div>
      </Panel>
    </div>
  );
}
