import { NumericRingBuffer } from '../domain/buffers/ringBuffer';
import type {
  BenchmarkProgress,
  BenchmarkSample,
  BenchmarkWorkerMessage,
  BenchmarkWorkerResult,
  BenchmarkWorkerStart,
  BenchmarkWorkerStop,
} from '../domain/types';

const ctx = self as unknown as {
  postMessage(message: BenchmarkWorkerMessage): void;
  onmessage: ((event: MessageEvent<BenchmarkWorkerStart | BenchmarkWorkerStop>) => void) | null;
};

const TICK_MS = 8;
const LATENCY_WINDOW_EVENTS = 1024;
const MAX_SAMPLES = 240;
const VALUE_RING_CAPACITY = 4096;
const LATENCY_RING_CAPACITY = 4096;

interface ActiveRun {
  runId: string;
  requestedRate: number;
  durationMs: number;
  publicationMs: number;
  queueCapacity: number;
  seed: number;
  timer: ReturnType<typeof setInterval> | null;
  startedAt: number;
  lastTickAt: number;
  lastProgressAt: number;
  finished: boolean;
  rngState: number;

  credit: number;
  generated: number;
  received: number;
  processed: number;
  dropped: number;
  aggregated: number;

  prevGenerated: number;
  prevReceived: number;
  prevProcessed: number;

  queue: Float64Array;
  processedValues: NumericRingBuffer;
  latencies: NumericRingBuffer;
  latestByKey: Float64Array;
  windowSum: number;
  windowMax: number;
  sum: number;
  count: number;

  totalProcessMs: number;
  latencyAccumMs: number;
  latencyAccumEvents: number;
  peakBufferUtilization: number;
  lastTickPeakUtilization: number;
  samples: BenchmarkSample[];
}

let active: ActiveRun | null = null;

function createRun(message: BenchmarkWorkerStart): ActiveRun {
  return {
    runId: message.runId,
    requestedRate: Math.max(100, Math.round(message.requestedRate)),
    durationMs: Math.max(500, message.durationMs),
    publicationMs: Math.max(50, message.publicationMs),
    queueCapacity: Math.max(64, Math.floor(message.queueCapacity)),
    seed: message.seed >>> 0 || 0x1234567,
    timer: null,
    startedAt: performance.now(),
    lastTickAt: performance.now(),
    lastProgressAt: performance.now(),
    finished: false,
    rngState: (message.seed >>> 0) || 0x9e3779b9,
    credit: 0,
    generated: 0,
    received: 0,
    processed: 0,
    dropped: 0,
    aggregated: 0,
    prevGenerated: 0,
    prevReceived: 0,
    prevProcessed: 0,
    queue: new Float64Array(Math.max(64, Math.floor(message.queueCapacity))),
    processedValues: new NumericRingBuffer(VALUE_RING_CAPACITY),
    latencies: new NumericRingBuffer(LATENCY_RING_CAPACITY),
    latestByKey: new Float64Array(64),
    windowSum: 0,
    windowMax: 0,
    sum: 0,
    count: 0,
    totalProcessMs: 0,
    latencyAccumMs: 0,
    latencyAccumEvents: 0,
    peakBufferUtilization: 0,
    lastTickPeakUtilization: 0,
    samples: [],
  };
}

/**
 * performance.now() is quantised (~100 µs in Chrome without cross-origin isolation),
 * so timing one short tick directly produces noisy zeros. We accumulate tick
 * processing time across a fixed 1,024-event window and record the amortised cost.
 */
function flushLatencyWindow(run: ActiveRun): void {
  if (run.latencyAccumEvents <= 0) return;
  run.latencies.push((run.latencyAccumMs * 1000) / run.latencyAccumEvents);
  run.latencyAccumMs = 0;
  run.latencyAccumEvents = 0;
}

function nextRandom(state: ActiveRun): number {
  let x = state.rngState;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  state.rngState = x >>> 0;
  return state.rngState / 4294967296;
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function buildProgress(run: ActiveRun, now: number): BenchmarkProgress {
  const elapsedMs = Math.max(1, now - run.startedAt);
  const elapsedSec = elapsedMs / 1000;
  const deltaSec = Math.max(0.016, (now - run.lastProgressAt) / 1000);

  // Count the aggregate snapshot emitted by this publication. Individual events
  // are folded into window statistics and never sent one-by-one to the UI thread.
  run.aggregated += 1;
  // The aggregate window is intentionally folded into a single snapshot. The next
  // window starts empty; the ring buffers retain the bounded history for percentiles.
  run.windowSum = 0;
  run.windowMax = 0;
  run.count = 0;

  const generatedDelta = run.generated - run.prevGenerated;
  const receivedDelta = run.received - run.prevReceived;
  const processedDelta = run.processed - run.prevProcessed;
  const generatedRate = generatedDelta / deltaSec;
  const receivedRate = receivedDelta / deltaSec;
  const processedRate = processedDelta / deltaSec;
  const aggregatedRate = run.aggregated / elapsedSec;
  const avgProcessingUs = run.processed > 0 ? (run.totalProcessMs * 1000) / run.processed : 0;
  flushLatencyWindow(run);
  const p50 = run.latencies.percentile(50);
  const p95 = run.latencies.percentile(95);
  const p99 = run.latencies.percentile(99);

  const sample: BenchmarkSample = {
    t: round(elapsedMs, 0),
    generatedRate: round(generatedRate, 0),
    receivedRate: round(receivedRate, 0),
    processedRate: round(processedRate, 0),
    aggregatedRate: round(aggregatedRate, 2),
    p50Us: round(p50, 2),
    p95Us: round(p95, 2),
    bufferUtilization: round(run.lastTickPeakUtilization, 4),
    dropped: run.dropped,
    publicationToHandlerMs: 0,
    fps: 0,
  };
  if (run.samples.length < MAX_SAMPLES) run.samples.push(sample);
  else run.samples[run.samples.length - 1] = sample;

  run.prevGenerated = run.generated;
  run.prevReceived = run.received;
  run.prevProcessed = run.processed;
  run.lastProgressAt = now;

  return {
    kind: 'progress',
    runId: run.runId,
    // Worker and window do not share performance.now() zero, but both share epoch time.
    publishedAt: performance.timeOrigin + performance.now(),
    elapsedMs: round(elapsedMs, 0),
    remainingMs: round(Math.max(0, run.durationMs - elapsedMs), 0),
    requestedRate: run.requestedRate,
    generatedEvents: run.generated,
    receivedEvents: run.received,
    processedEvents: run.processed,
    aggregatedEvents: run.aggregated,
    coalescedEvents: Math.max(0, run.processed - run.aggregated),
    droppedEvents: run.dropped,
    bufferUtilization: round(run.lastTickPeakUtilization, 4),
    bufferPeakUtilization: round(run.peakBufferUtilization, 4),
    avgProcessingUs: round(avgProcessingUs, 3),
    p50ProcessingUs: round(p50, 3),
    p95ProcessingUs: round(p95, 3),
    p99ProcessingUs: round(p99, 3),
    avgPublicationToHandlerMs: 0,
    p95PublicationToHandlerMs: 0,
    generatedRate: round(generatedRate, 0),
    receivedRate: round(receivedRate, 0),
    processedRate: round(processedRate, 0),
    aggregatedRate: round(aggregatedRate, 2),
    sample,
  };
}

function finish(run: ActiveRun): void {
  if (run.finished) return;
  run.finished = true;
  if (run.timer !== null) {
    clearInterval(run.timer);
    run.timer = null;
  }

  const now = performance.now();
  const elapsedMs = Math.min(run.durationMs, Math.max(1, now - run.startedAt));
  const elapsedSec = elapsedMs / 1000;
  flushLatencyWindow(run);
  const result: BenchmarkWorkerResult = {
    runId: run.runId,
    elapsedMs: round(elapsedMs, 0),
    requestedRate: run.requestedRate,
    generatedEvents: run.generated,
    receivedEvents: run.received,
    processedEvents: run.processed,
    aggregatedEvents: run.aggregated,
    coalescedEvents: Math.max(0, run.processed - run.aggregated),
    droppedEvents: run.dropped,
    generatedRate: round(run.generated / elapsedSec, 0),
    receivedRate: round(run.received / elapsedSec, 0),
    processedRate: round(run.processed / elapsedSec, 0),
    aggregatedRate: round(run.aggregated / elapsedSec, 2),
    avgProcessingUs: round(run.processed > 0 ? (run.totalProcessMs * 1000) / run.processed : 0, 3),
    p50ProcessingUs: round(run.latencies.percentile(50), 3),
    p95ProcessingUs: round(run.latencies.percentile(95), 3),
    p99ProcessingUs: round(run.latencies.percentile(99), 3),
    bufferPeakUtilization: round(run.peakBufferUtilization, 4),
    samples: run.samples,
  };
  ctx.postMessage({ kind: 'result', runId: run.runId, result });
  if (active === run) active = null;
}

function tick(run: ActiveRun): void {
  if (run.finished) return;
  try {
    const now = performance.now();
    const elapsedTotal = now - run.startedAt;
    if (elapsedTotal >= run.durationMs) {
      finish(run);
      return;
    }

    const elapsedMs = Math.min(200, Math.max(0, now - run.lastTickAt));
    run.lastTickAt = now;
    const dtSec = elapsedMs / 1000;

    // Accumulate a virtual event budget. When the worker cannot keep up, the
    // backlog cap bounds memory and sheds the excess instead of growing forever.
    run.credit += run.requestedRate * dtSec;
    const backlogCap = Math.max(1, run.requestedRate * 0.25);
    if (run.credit > backlogCap) {
      run.dropped += Math.floor(run.credit - backlogCap);
      run.credit = backlogCap;
    }
    const requestedCount = Math.floor(run.credit);
    run.credit -= requestedCount;
    run.generated += requestedCount;

    if (requestedCount > 0) {
      const admitted = Math.min(requestedCount, run.queueCapacity);
      run.dropped += requestedCount - admitted;
      run.received += admitted;
      const utilization = admitted / run.queueCapacity;
      run.lastTickPeakUtilization = utilization;
      if (utilization > run.peakBufferUtilization) run.peakBufferUtilization = utilization;

      for (let i = 0; i < admitted; i += 1) {
        run.queue[i] = nextRandom(run) * 100 - 50;
      }

      const processingStarted = performance.now();
      for (let i = 0; i < admitted; i += 1) {
        const raw = run.queue[i] ?? 0;
        const normalized = Number.isFinite(raw) ? raw * 0.5 + 25 : 0;
        run.processedValues.push(normalized);
        run.latestByKey[i & 63] = normalized;
        run.sum += normalized;
        run.windowSum += Math.abs(normalized);
        if (normalized > run.windowMax) run.windowMax = normalized;
        run.count += 1;
      }
      const processMs = performance.now() - processingStarted;
      run.totalProcessMs += processMs;
      run.latencyAccumMs += processMs;
      run.latencyAccumEvents += admitted;
      if (run.latencyAccumEvents >= LATENCY_WINDOW_EVENTS) flushLatencyWindow(run);
      run.processed += admitted;
    }

    const current = performance.now();
    if (current - run.lastProgressAt >= run.publicationMs) {
      ctx.postMessage(buildProgress(run, current));
    }
    if (current - run.startedAt >= run.durationMs) {
      finish(run);
    }
  } catch (error) {
    if (run.timer !== null) clearInterval(run.timer);
    run.finished = true;
    ctx.postMessage({
      kind: 'error',
      runId: run.runId,
      message: error instanceof Error ? error.message : 'Benchmark worker failed',
    });
    if (active === run) active = null;
  }
}

ctx.onmessage = (event: MessageEvent<BenchmarkWorkerStart | BenchmarkWorkerStop>) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;

  if (message.type === 'start') {
    if (active?.timer != null) clearInterval(active.timer);
    active = createRun(message);
    const run = active;
    run.timer = setInterval(() => tick(run), TICK_MS);
  } else if (message.type === 'stop') {
    if (active) finish(active);
  }
};
