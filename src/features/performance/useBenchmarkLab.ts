import { useCallback, useEffect, useRef, useState } from 'react';
import { NumericRingBuffer } from '../../domain/buffers/ringBuffer';
import type {
  BenchmarkProgress,
  BenchmarkRequest,
  BenchmarkRunResult,
  BenchmarkSample,
  BenchmarkStatus,
  BenchmarkWorkerMessage,
  BenchmarkWorkerResult,
  BenchmarkWorkerStart,
  BenchmarkWorkerStop,
} from '../../domain/types';
import { idbGet, idbSet } from '../../services/storage/db';
import { randomToken } from '../../utils/random';
import { percentile, round } from '../../utils/math';
import { useToast } from '../../stores/ToastContext';

const BENCHMARK_STORAGE_KEY = 'pulsegrid.benchmarks.v1';
const MAX_HISTORY = 40;
export const NAIVE_RATE_CAP = 2000;
const NAIVE_TICK_MS = 16;

interface PerformanceWithMemory extends Performance {
  memory?: {
    usedJSHeapSize: number;
    totalJSHeapSize: number;
    jsHeapSizeLimit: number;
  };
}

interface FpsTracker {
  rafId: number;
  startPerf: number;
  frames: number;
  windowFrames: number;
  windowStart: number;
  minWindowFps: number;
  hasWindow: boolean;
}

interface LongTaskTracker {
  observer: PerformanceObserver | null;
  count: number;
  totalMs: number;
}

interface MainMonitors {
  fps: FpsTracker;
  longTasks: LongTaskTracker;
  displayLatencies: number[];
  displaySum: number;
  samples: BenchmarkSample[];
  heapStartMb: number | null;
}

interface NaiveRun {
  runId: string;
  request: BenchmarkRequest;
  startedAtEpoch: number;
  startedAtPerf: number;
  lastTickPerf: number;
  lastProgressPerf: number;
  timer: ReturnType<typeof setInterval> | null;
  finished: boolean;
  requestedSoFar: number;
  credit: number;
  generated: number;
  received: number;
  processed: number;
  aggregated: number;
  dropped: number;
  prevGenerated: number;
  prevReceived: number;
  prevProcessed: number;
  queue: Array<{ id: string; timestamp: number; value: number; source: string }>;
  latencies: NumericRingBuffer;
  totalProcessMs: number;
  latencyAccumMs: number;
  latencyAccumEvents: number;
  peakBufferUtilization: number;
  lastUtilization: number;
  eventCounter: number;
  monitors: MainMonitors;
}

function readHeapMb(): number | null {
  if (typeof performance === 'undefined') return null;
  const memory = (performance as PerformanceWithMemory).memory;
  if (!memory || !Number.isFinite(memory.usedJSHeapSize)) return null;
  return round(memory.usedJSHeapSize / (1024 * 1024), 2);
}

function startMonitors(): MainMonitors {
  const now = performance.now();
  const tracker: FpsTracker = {
    rafId: 0,
    startPerf: now,
    frames: 0,
    windowFrames: 0,
    windowStart: now,
    minWindowFps: Number.POSITIVE_INFINITY,
    hasWindow: false,
  };
  const loop = (timestamp: number) => {
    tracker.frames += 1;
    tracker.windowFrames += 1;
    const windowElapsed = timestamp - tracker.windowStart;
    if (windowElapsed >= 500) {
      const fps = (tracker.windowFrames * 1000) / windowElapsed;
      if (fps < tracker.minWindowFps) tracker.minWindowFps = fps;
      tracker.hasWindow = true;
      tracker.windowFrames = 0;
      tracker.windowStart = timestamp;
    }
    tracker.rafId = requestAnimationFrame(loop);
  };
  if (typeof requestAnimationFrame === 'function') {
    tracker.rafId = requestAnimationFrame(loop);
  }

  const longTasks: LongTaskTracker = { observer: null, count: 0, totalMs: 0 };
  if (
    typeof PerformanceObserver !== 'undefined' &&
    Array.isArray(PerformanceObserver.supportedEntryTypes) &&
    PerformanceObserver.supportedEntryTypes.includes('longtask')
  ) {
    try {
      longTasks.observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          longTasks.count += 1;
          longTasks.totalMs += entry.duration;
        }
      });
      longTasks.observer.observe({ entryTypes: ['longtask'] });
    } catch {
      longTasks.observer = null;
    }
  }

  return {
    fps: tracker,
    longTasks,
    displayLatencies: [],
    displaySum: 0,
    samples: [],
    heapStartMb: readHeapMb(),
  };
}

function stopMonitors(monitors: MainMonitors, elapsedMs: number): {
  avgFps: number;
  minFps: number;
  longTasks: number;
  longTaskMs: number;
} {
  if (monitors.fps.rafId && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(monitors.fps.rafId);
  }
  monitors.longTasks.observer?.disconnect();
  const avgFps = elapsedMs > 0 ? (monitors.fps.frames * 1000) / elapsedMs : 0;
  const windowMin = monitors.fps.hasWindow ? monitors.fps.minWindowFps : avgFps;
  return {
    avgFps: round(avgFps, 1),
    minFps: round(Math.min(avgFps, windowMin), 1),
    longTasks: monitors.longTasks.count,
    longTaskMs: round(monitors.longTasks.totalMs, 1),
  };
}

function currentFps(monitors: MainMonitors): number {
  const elapsed = performance.now() - monitors.fps.startPerf;
  return elapsed > 0 ? (monitors.fps.frames * 1000) / elapsed : 0;
}

function p95FromSamples(values: readonly number[]): number {
  return values.length > 0 ? percentile(values, 95) : 0;
}

export interface BenchmarkLab {
  status: BenchmarkStatus;
  progress: BenchmarkProgress | null;
  result: BenchmarkRunResult | null;
  history: BenchmarkRunResult[];
  historyLoading: boolean;
  error: string | null;
  startBenchmark: (request: BenchmarkRequest) => void;
  stopBenchmark: () => void;
  resetBenchmark: () => void;
  clearHistory: () => Promise<void>;
  deleteRun: (id: string) => void;
}

export function useBenchmarkLab(): BenchmarkLab {
  const { pushToast } = useToast();
  const [status, setStatus] = useState<BenchmarkStatus>('idle');
  const [progress, setProgress] = useState<BenchmarkProgress | null>(null);
  const [result, setResult] = useState<BenchmarkRunResult | null>(null);
  const [history, setHistory] = useState<BenchmarkRunResult[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [, setNaiveNonce] = useState(0);

  const workerRef = useRef<Worker | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const stopRequestedRef = useRef(false);
  const optimizedRef = useRef<{
    request: BenchmarkRequest;
    startedAtEpoch: number;
    startedAtPerf: number;
    monitors: MainMonitors;
  } | null>(null);
  const naiveRef = useRef<NaiveRun | null>(null);
  const historyRef = useRef<BenchmarkRunResult[]>([]);
  const statusRef = useRef<BenchmarkStatus>('idle');
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const persistHistory = useCallback((next: BenchmarkRunResult[]) => {
    historyRef.current = next;
    setHistory(next);
    void idbSet(BENCHMARK_STORAGE_KEY, next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    idbGet<BenchmarkRunResult[]>(BENCHMARK_STORAGE_KEY).then((stored) => {
      if (cancelled) return;
      if (Array.isArray(stored) && stored.length > 0) {
        const valid = stored.filter((run) => run && typeof run.id === 'string' && typeof run.requestedRate === 'number');
        historyRef.current = valid;
        setHistory(valid);
      }
      setHistoryLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const cleanupOptimized = useCallback(() => {
    const worker = workerRef.current;
    workerRef.current = null;
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      try {
        worker.postMessage({ type: 'stop' } satisfies BenchmarkWorkerStop);
      } catch {
        // Ignore already-terminated workers.
      }
      worker.terminate();
    }
    if (optimizedRef.current) {
      // Monitors are stopped by finalize; disconnect quietly on error paths.
      optimizedRef.current.monitors.longTasks.observer?.disconnect();
      if (optimizedRef.current.monitors.fps.rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(optimizedRef.current.monitors.fps.rafId);
      }
    }
    optimizedRef.current = null;
  }, []);

  const cleanupNaive = useCallback(() => {
    const naive = naiveRef.current;
    if (!naive) return;
    if (naive.timer !== null) clearInterval(naive.timer);
    naive.timer = null;
    naive.monitors.longTasks.observer?.disconnect();
    if (naive.monitors.fps.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(naive.monitors.fps.rafId);
    }
    naiveRef.current = null;
  }, []);

  const commitResult = useCallback(
    (run: BenchmarkRunResult, wasStopped: boolean) => {
      activeRunIdRef.current = null;
      statusRef.current = wasStopped ? 'stopped' : 'completed';
      setStatus(statusRef.current);
      setResult(run);
      const next = [run, ...historyRef.current].slice(0, MAX_HISTORY);
      persistHistory(next);
      pushToast({
        title: wasStopped ? 'Benchmark stopped' : 'Benchmark completed',
        message: `${run.mode === 'optimized' ? 'Optimized worker' : 'Naive main-thread'} · requested ${run.requestedRate.toLocaleString('en-US')}/s · measured processed ${run.processedRate.toLocaleString('en-US')}/s.`,
        tone: 'success',
      });
    },
    [persistHistory, pushToast],
  );

  const failRun = useCallback(
    (message: string) => {
      cleanupOptimized();
      cleanupNaive();
      activeRunIdRef.current = null;
      statusRef.current = 'error';
      setStatus('error');
      setError(message);
      pushToast({ title: 'Benchmark failed', message, tone: 'error' });
    },
    [cleanupNaive, cleanupOptimized, pushToast],
  );

  const finalizeOptimized = useCallback(
    (
      workerResult: BenchmarkWorkerResult,
      runId: string,
      request: BenchmarkRequest,
      startedAtEpoch: number,
      monitors: MainMonitors,
      wasStopped: boolean,
    ) => {
      const elapsedMs = Math.max(1, workerResult.elapsedMs);
      const monitorMetrics = stopMonitors(monitors, elapsedMs);
      const displayAvg = monitors.displayLatencies.length > 0 ? monitors.displaySum / monitors.displayLatencies.length : 0;
      const displayP95 = p95FromSamples(monitors.displayLatencies);
      const heapEnd = readHeapMb();
      const memoryStartMb = monitors.heapStartMb;
      const memoryEndMb = heapEnd;
      const memoryDeltaMb =
        memoryStartMb !== null && memoryEndMb !== null ? round(memoryEndMb - memoryStartMb, 2) : null;
      const notes: string[] = [
        'Requested rate is the generator target. Generated, received and processed rates are measured independently.',
        'Per-event processing latency is amortised across 1,024-event windows inside the worker; Chrome clamps performance.now() near 100 µs.',
        'Publication → handler latency measures worker snapshot publication epoch to the main-thread message handler using shared epoch time. It excludes rendering and paint, so it is not a screen-presentation measurement.',
        'Frame cadence is measured from requestAnimationFrame callbacks (not paint duration); headless Chromium may emit frames at its own ~75 Hz cadence independent of application load.',
        'Coalesced events = processed events − aggregate snapshots emitted to the main thread.',
      ];
      if (memoryStartMb === null) {
        notes.push('performance.memory is unavailable in this browser; heap delta was not estimated.');
      }
      if (workerResult.droppedEvents > 0) {
        notes.push('Backpressure limits shed or dropped events during this run; see droppedEvents.');
      }
      if (wasStopped) notes.push('Run stopped early by the operator; rates use actual elapsed time.');

      const run: BenchmarkRunResult = {
        id: runId,
        mode: 'optimized',
        requestedRate: request.requestedRate,
        durationSec: request.durationSec,
        publicationMs: request.publicationMs,
        queueCapacity: request.queueCapacity,
        startedAt: startedAtEpoch,
        endedAt: startedAtEpoch + Math.round(elapsedMs),
        requestedEvents: Math.round((request.requestedRate * request.durationSec)),
        generatedEvents: workerResult.generatedEvents,
        receivedEvents: workerResult.receivedEvents,
        processedEvents: workerResult.processedEvents,
        aggregatedEvents: workerResult.aggregatedEvents,
        coalescedEvents: workerResult.coalescedEvents,
        droppedEvents: workerResult.droppedEvents,
        generatedRate: workerResult.generatedRate,
        receivedRate: workerResult.receivedRate,
        processedRate: workerResult.processedRate,
        aggregatedRate: workerResult.aggregatedRate,
        avgProcessingUs: workerResult.avgProcessingUs,
        p50ProcessingUs: workerResult.p50ProcessingUs,
        p95ProcessingUs: workerResult.p95ProcessingUs,
        p99ProcessingUs: workerResult.p99ProcessingUs,
        avgPublicationToHandlerMs: round(displayAvg, 3),
        p95PublicationToHandlerMs: round(displayP95, 3),
        avgFps: monitorMetrics.avgFps,
        minFps: monitorMetrics.minFps,
        longTasks: monitorMetrics.longTasks,
        longTaskMs: monitorMetrics.longTaskMs,
        memoryStartMb,
        memoryEndMb,
        memoryDeltaMb,
        bufferCapacity: request.queueCapacity,
        bufferPeakUtilization: workerResult.bufferPeakUtilization,
        samples: monitors.samples,
        notes,
        userAgent: navigator.userAgent,
      };
      cleanupOptimized();
      commitResult(run, wasStopped);
    },
    [cleanupOptimized, commitResult],
  );

  const startOptimized = useCallback(
    (request: BenchmarkRequest) => {
      const runId = randomToken('bench');
      activeRunIdRef.current = runId;
      stopRequestedRef.current = false;
      const startedAtEpoch = Date.now();
      const startedAtPerf = performance.now();
      const monitors = startMonitors();
      optimizedRef.current = { request, startedAtEpoch, startedAtPerf, monitors };

      try {
        const worker = new Worker(new URL('../../workers/benchmark.worker.ts', import.meta.url), {
          type: 'module',
        });
        workerRef.current = worker;

        worker.onmessage = (event: MessageEvent<BenchmarkWorkerMessage>) => {
          const message = event.data;
          if (!message || message.runId !== activeRunIdRef.current) return;
          const active = optimizedRef.current;
          if (!active) return;

          if (message.kind === 'progress') {
            const latency = Math.max(0, performance.timeOrigin + performance.now() - message.publishedAt);
            active.monitors.displayLatencies.push(latency);
            if (active.monitors.displayLatencies.length > 600) active.monitors.displayLatencies.shift();
            active.monitors.displaySum += latency;
            const fps = currentFps(active.monitors);
            const sample: BenchmarkSample = {
              ...message.sample,
              publicationToHandlerMs: round(latency, 2),
              fps: round(fps, 1),
            };
            active.monitors.samples.push(sample);
            if (active.monitors.samples.length > 240) active.monitors.samples.shift();
            const count = Math.max(1, active.monitors.displayLatencies.length);
            setProgress({
              ...message,
              avgPublicationToHandlerMs: round(active.monitors.displaySum / count, 3),
              p95PublicationToHandlerMs: round(p95FromSamples(active.monitors.displayLatencies), 3),
              sample,
            });
          } else if (message.kind === 'result') {
            finalizeOptimized(
              message.result,
              runId,
              active.request,
              active.startedAtEpoch,
              active.monitors,
              stopRequestedRef.current,
            );
          } else if (message.kind === 'error') {
            failRun(message.message);
          }
        };
        worker.onerror = () => {
          if (activeRunIdRef.current === runId) {
            failRun('The benchmark worker crashed. Try a lower rate or a longer publication interval.');
          }
        };
        worker.onmessageerror = () => {
          if (activeRunIdRef.current === runId) failRun('A malformed benchmark message was received.');
        };

        const startMessage: BenchmarkWorkerStart = {
          type: 'start',
          runId,
          requestedRate: request.requestedRate,
          durationMs: request.durationSec * 1000,
          publicationMs: request.publicationMs,
          queueCapacity: request.queueCapacity,
          seed: 0x51a7c0de ^ (Date.now() & 0xffff),
        };
        worker.postMessage(startMessage);
      } catch (startError) {
        failRun(
          startError instanceof Error
            ? `Could not start benchmark worker: ${startError.message}`
            : 'Could not start benchmark worker.',
        );
      }
    },
    [failRun, finalizeOptimized],
  );

  const postNaiveProgress = useCallback((naive: NaiveRun, now: number) => {
    if (naive.finished) return;
    const elapsedMs = Math.max(1, now - naive.startedAtPerf);
    const elapsedSec = elapsedMs / 1000;
    const deltaSec = Math.max(0.016, (now - naive.lastProgressPerf) / 1000);
    naive.aggregated += 1;
    const generatedRate = (naive.generated - naive.prevGenerated) / deltaSec;
    const receivedRate = (naive.received - naive.prevReceived) / deltaSec;
    const processedRate = (naive.processed - naive.prevProcessed) / deltaSec;
    const aggregatedRate = naive.aggregated / elapsedSec;
    if (naive.latencyAccumEvents > 0) {
      naive.latencies.push((naive.latencyAccumMs * 1000) / naive.latencyAccumEvents);
      naive.latencyAccumMs = 0;
      naive.latencyAccumEvents = 0;
    }
    const avgProcessingUs = naive.processed > 0 ? (naive.totalProcessMs * 1000) / naive.processed : 0;
    const p50 = naive.latencies.percentile(50);
    const p95 = naive.latencies.percentile(95);
    const p99 = naive.latencies.percentile(99);
    const bufferUtilization = round(naive.lastUtilization, 4);
    const fps = currentFps(naive.monitors);
    const isoTimestamp = Date.now();
    const latencyProxyMs = avgProcessingUs / 1000;
    const sample: BenchmarkSample = {
      t: round(elapsedMs, 0),
      generatedRate: round(generatedRate, 0),
      receivedRate: round(receivedRate, 0),
      processedRate: round(processedRate, 0),
      aggregatedRate: round(aggregatedRate, 2),
      p50Us: round(p50, 2),
      p95Us: round(p95, 2),
      bufferUtilization,
      dropped: naive.dropped,
      publicationToHandlerMs: round(latencyProxyMs, 3),
      fps: round(fps, 1),
    };
    naive.monitors.samples.push(sample);
    if (naive.monitors.samples.length > 240) naive.monitors.samples.shift();

    naive.prevGenerated = naive.generated;
    naive.prevReceived = naive.received;
    naive.prevProcessed = naive.processed;
    naive.lastProgressPerf = now;

    const progressMessage: BenchmarkProgress = {
      kind: 'progress',
      runId: naive.runId,
      publishedAt: isoTimestamp,
      elapsedMs: round(elapsedMs, 0),
      remainingMs: round(Math.max(0, naive.request.durationSec * 1000 - elapsedMs), 0),
      requestedRate: naive.request.requestedRate,
      generatedEvents: naive.generated,
      receivedEvents: naive.received,
      processedEvents: naive.processed,
      aggregatedEvents: naive.aggregated,
      coalescedEvents: Math.max(0, naive.processed - naive.aggregated),
      droppedEvents: naive.dropped,
      bufferUtilization,
      bufferPeakUtilization: round(naive.peakBufferUtilization, 4),
      avgProcessingUs: round(avgProcessingUs, 3),
      p50ProcessingUs: round(p50, 3),
      p95ProcessingUs: round(p95, 3),
      p99ProcessingUs: round(p99, 3),
      avgPublicationToHandlerMs: round(latencyProxyMs, 3),
      p95PublicationToHandlerMs: round(p95 / 1000, 3),
      generatedRate: round(generatedRate, 0),
      receivedRate: round(receivedRate, 0),
      processedRate: round(processedRate, 0),
      aggregatedRate: round(aggregatedRate, 2),
      sample,
    };
    setProgress(progressMessage);
  }, []);

  const finalizeNaive = useCallback(
    (naive: NaiveRun, wasStopped: boolean) => {
      if (naive.finished) return;
      naive.finished = true;
      if (naive.timer !== null) clearInterval(naive.timer);
      naive.timer = null;
      const elapsedMs = Math.max(1, Math.min(naive.request.durationSec * 1000, performance.now() - naive.startedAtPerf));
      const elapsedSec = elapsedMs / 1000;
      const monitors = naive.monitors;
      const monitorMetrics = stopMonitors(monitors, elapsedMs);
      const heapEnd = readHeapMb();
      const memoryStartMb = monitors.heapStartMb;
      const memoryEndMb = heapEnd;
      if (naive.latencyAccumEvents > 0) {
        naive.latencies.push((naive.latencyAccumMs * 1000) / naive.latencyAccumEvents);
        naive.latencyAccumMs = 0;
        naive.latencyAccumEvents = 0;
      }
      const avgProcessingUs = naive.processed > 0 ? (naive.totalProcessMs * 1000) / naive.processed : 0;
      const p50 = naive.latencies.percentile(50);
      const p95 = naive.latencies.percentile(95);
      const p99 = naive.latencies.percentile(99);
      const proxyMs = avgProcessingUs / 1000;
      const notes = [
        'Naive mode is capped at 2,000 events/sec by design to protect the browser main thread.',
        'Each event allocates an object, is queued on the main thread and triggers a React state update; React batches updates per timer tick.',
        'Naive mode reports a processing-time proxy (amortised per-event main-thread work over 256-event windows), not a publication → handler or screen-presentation latency.',
        'Buffer utilization reaches 100% when the bounded inbox is full; oldest records are evicted and counted as dropped.',
        'Frame cadence uses requestAnimationFrame callbacks (an approximation, not paint time); long tasks come from PerformanceObserver where supported.',
      ];
      if (memoryStartMb === null) {
        notes.push('performance.memory is unavailable in this browser; heap delta was not estimated.');
      }
      if (wasStopped) notes.push('Run stopped early by the operator; rates use actual elapsed time.');

      const run: BenchmarkRunResult = {
        id: naive.runId,
        mode: 'naive',
        requestedRate: naive.request.requestedRate,
        durationSec: naive.request.durationSec,
        publicationMs: naive.request.publicationMs,
        queueCapacity: naive.request.queueCapacity,
        startedAt: naive.startedAtEpoch,
        endedAt: naive.startedAtEpoch + Math.round(elapsedMs),
        requestedEvents: Math.round(naive.request.requestedRate * naive.request.durationSec),
        generatedEvents: naive.generated,
        receivedEvents: naive.received,
        processedEvents: naive.processed,
        aggregatedEvents: naive.aggregated,
        coalescedEvents: Math.max(0, naive.processed - naive.aggregated),
        droppedEvents: naive.dropped,
        generatedRate: round(naive.generated / elapsedSec, 0),
        receivedRate: round(naive.received / elapsedSec, 0),
        processedRate: round(naive.processed / elapsedSec, 0),
        aggregatedRate: round(naive.aggregated / elapsedSec, 2),
        avgProcessingUs: round(avgProcessingUs, 3),
        p50ProcessingUs: round(p50, 3),
        p95ProcessingUs: round(p95, 3),
        p99ProcessingUs: round(p99, 3),
        avgPublicationToHandlerMs: round(proxyMs, 3),
        p95PublicationToHandlerMs: round(p95 / 1000, 3),
        avgFps: monitorMetrics.avgFps,
        minFps: monitorMetrics.minFps,
        longTasks: monitorMetrics.longTasks,
        longTaskMs: monitorMetrics.longTaskMs,
        memoryStartMb,
        memoryEndMb,
        memoryDeltaMb:
          memoryStartMb !== null && memoryEndMb !== null ? round(memoryEndMb - memoryStartMb, 2) : null,
        bufferCapacity: naive.request.queueCapacity,
        bufferPeakUtilization: round(naive.peakBufferUtilization, 4),
        samples: monitors.samples,
        notes,
        userAgent: navigator.userAgent,
      };
      cleanupNaive();
      commitResult(run, wasStopped);
    },
    [cleanupNaive, commitResult],
  );

  const startNaive = useCallback(
    (request: BenchmarkRequest) => {
      const runId = randomToken('bench');
      activeRunIdRef.current = runId;
      stopRequestedRef.current = false;
      const now = performance.now();
      const naive: NaiveRun = {
        runId,
        request,
        startedAtEpoch: Date.now(),
        startedAtPerf: now,
        lastTickPerf: now,
        lastProgressPerf: now,
        timer: null,
        finished: false,
        requestedSoFar: 0,
        credit: 0,
        generated: 0,
        received: 0,
        processed: 0,
        aggregated: 0,
        dropped: 0,
        prevGenerated: 0,
        prevReceived: 0,
        prevProcessed: 0,
        queue: [],
        latencies: new NumericRingBuffer(4096),
        totalProcessMs: 0,
        latencyAccumMs: 0,
        latencyAccumEvents: 0,
        peakBufferUtilization: 0,
        lastUtilization: 0,
        eventCounter: 0,
        monitors: startMonitors(),
      };
      naiveRef.current = naive;

      const tick = () => {
        const current = naiveRef.current;
        if (!current || current.finished) return;
        const tickStart = performance.now();
        const elapsedTotal = tickStart - current.startedAtPerf;
        if (elapsedTotal >= current.request.durationSec * 1000) {
          postNaiveProgress(current, tickStart);
          finalizeNaive(current, stopRequestedRef.current);
          return;
        }

        const elapsedMs = Math.min(100, Math.max(0, tickStart - current.lastTickPerf));
        current.lastTickPerf = tickStart;
        current.credit += (current.request.requestedRate * elapsedMs) / 1000;
        const count = Math.floor(current.credit);
        current.credit -= count;
        current.generated += count;
        current.requestedSoFar += count;

        try {
          const loopStarted = performance.now();
          for (let i = 0; i < count; i += 1) {
            current.eventCounter += 1;
            // Deliberately naive: object allocation, validation, bounded inbox and setState per event.
            const event = {
              id: `naive_${current.eventCounter}`,
              timestamp: Date.now(),
              value: Math.random() * 100 - 50,
              source: 'naive-main-thread',
            };
            if (!Number.isFinite(event.value)) throw new Error('Invalid event generated');
            if (current.queue.length >= current.request.queueCapacity) {
              current.queue.shift();
              current.dropped += 1;
            }
            current.queue.push(event);
            current.received += 1;
            current.processed += 1;
            setNaiveNonce((value) => (value + 1) % 1_000_000);
          }
          if (count > 0) {
            const loopMs = performance.now() - loopStarted;
            current.totalProcessMs += loopMs;
            current.latencyAccumMs += loopMs;
            current.latencyAccumEvents += count;
            if (current.latencyAccumEvents >= 256) {
              current.latencies.push((current.latencyAccumMs * 1000) / current.latencyAccumEvents);
              current.latencyAccumMs = 0;
              current.latencyAccumEvents = 0;
            }
          }
        } catch (tickError) {
          failRun(tickError instanceof Error ? tickError.message : 'Naive benchmark failed.');
          return;
        }

        current.lastUtilization = Math.min(1, current.queue.length / current.request.queueCapacity);
        if (current.lastUtilization > current.peakBufferUtilization) {
          current.peakBufferUtilization = current.lastUtilization;
        }
        const after = performance.now();
        if (after - current.lastProgressPerf >= current.request.publicationMs) {
          postNaiveProgress(current, after);
        }
      };
      naive.timer = setInterval(tick, NAIVE_TICK_MS);
    },
    [failRun, finalizeNaive, postNaiveProgress],
  );

  const stopBenchmark = useCallback(() => {
    stopRequestedRef.current = true;
    if (naiveRef.current) {
      const naive = naiveRef.current;
      postNaiveProgress(naive, performance.now());
      finalizeNaive(naive, true);
      return;
    }
    const worker = workerRef.current;
    if (worker) {
      try {
        worker.postMessage({ type: 'stop' } satisfies BenchmarkWorkerStop);
      } catch {
        failRun('The benchmark worker did not acknowledge the stop request.');
      }
    }
  }, [failRun, finalizeNaive, postNaiveProgress]);

  const startBenchmark = useCallback(
    (request: BenchmarkRequest) => {
      if (statusRef.current === 'running') return;
      if (request.mode === 'naive' && request.requestedRate > NAIVE_RATE_CAP) {
        setError(`Naive mode is capped at ${NAIVE_RATE_CAP.toLocaleString('en-US')} events/sec to protect the main thread. Choose Optimized worker for higher targets.`);
        pushToast({
          title: 'Rate above naive safety cap',
          message: `Naive mode supports up to ${NAIVE_RATE_CAP.toLocaleString('en-US')} events/sec. Switch to optimized mode for heavier workloads.`,
          tone: 'warning',
        });
        return;
      }
      setError(null);
      setProgress(null);
      setResult(null);
      statusRef.current = 'running';
      setStatus('running');
      stopRequestedRef.current = false;
      if (request.mode === 'optimized') startOptimized(request);
      else startNaive(request);
    },
    [pushToast, startNaive, startOptimized],
  );

  const resetBenchmark = useCallback(() => {
    if (statusRef.current === 'running') return;
    activeRunIdRef.current = null;
    setProgress(null);
    setResult(null);
    setError(null);
    statusRef.current = 'idle';
    setStatus('idle');
  }, []);

  const clearHistory = useCallback(async () => {
    historyRef.current = [];
    setHistory([]);
    await idbSet(BENCHMARK_STORAGE_KEY, []);
  }, []);

  const deleteRun = useCallback(
    (id: string) => {
      const next = historyRef.current.filter((run) => run.id !== id);
      persistHistory(next);
    },
    [persistHistory],
  );

  useEffect(() => {
    return () => {
      activeRunIdRef.current = null;
      cleanupOptimized();
      cleanupNaive();
    };
  }, [cleanupNaive, cleanupOptimized]);

  return {
    status,
    progress,
    result,
    history,
    historyLoading,
    error,
    startBenchmark,
    stopBenchmark,
    resetBenchmark,
    clearHistory,
    deleteRun,
  };
}
