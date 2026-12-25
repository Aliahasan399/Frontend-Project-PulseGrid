import { INSTRUMENTS, SERVICES } from '../domain/catalog';
import { SimulationEngine } from '../domain/simulation/engine';
import type {
  ScenarioId,
  StreamCounters,
  StreamMessage,
  StreamRates,
  StreamWorkerCommand,
} from '../domain/types';

const ctx = self as unknown as {
  postMessage(message: StreamMessage): void;
  onmessage: ((event: MessageEvent<StreamWorkerCommand>) => void) | null;
};

const TICK_MS = 20;
const MAX_LIVE_RATE = 20_000;

interface WorkerConfig {
  requestedRate: number;
  scenario: ScenarioId;
  uiIntervalMs: number;
  sampleLimit: number;
}

let engine: SimulationEngine | null = null;
let config: WorkerConfig = {
  requestedRate: 1200,
  scenario: 'normal',
  uiIntervalMs: 200,
  sampleLimit: 20,
};
let timer: ReturnType<typeof setInterval> | null = null;
let running = false;
let lastTickAt = 0;
let lastSnapshotAt = 0;
let credit = 0;
let seq = 0;
let counters: StreamCounters = { generated: 0, delivered: 0, processed: 0, coalesced: 0, dropped: 0 };
let previousCounters: StreamCounters = { ...counters };

function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1200;
  return Math.min(MAX_LIVE_RATE, Math.max(100, Math.round(rate)));
}

function postSnapshot(forcePaused = false): void {
  if (!engine) return;
  const nowPerf = performance.now();
  const elapsedSec = Math.max(0.02, (nowPerf - lastSnapshotAt) / 1000);
  const active = running && !forcePaused;
  let rates: StreamRates = { generated: 0, received: 0, processed: 0, aggregated: 0 };
  let bufferUtilization = engine.getSampleBufferUtilization();
  let samples: ReturnType<SimulationEngine['drainSamples']> = [];

  if (active) {
    counters.dropped += engine.consumeSampleDrops();
    samples = engine.drainSamples(config.sampleLimit);
    counters.delivered += samples.length;
    counters.coalesced = Math.max(0, counters.processed - counters.delivered);
    rates = {
      generated: Math.max(0, (counters.generated - previousCounters.generated) / elapsedSec),
      received: Math.max(0, (counters.delivered - previousCounters.delivered) / elapsedSec),
      processed: Math.max(0, (counters.processed - previousCounters.processed) / elapsedSec),
      aggregated: Math.max(0, (counters.coalesced - previousCounters.coalesced) / elapsedSec),
    };
    previousCounters = { ...counters };
  } else {
    bufferUtilization = engine.getSampleBufferUtilization();
  }

  seq += 1;
  lastSnapshotAt = nowPerf;
  ctx.postMessage({
    kind: 'snapshot',
    seq,
    timestamp: Date.now(),
    running: active,
    requestedRate: config.requestedRate,
    rates,
    counters: { ...counters },
    sampleCount: samples.length,
    bufferUtilization,
    frame: engine.buildFrame(),
    events: samples,
  });
}

function tick(): void {
  if (!engine || !running) return;
  try {
    const nowPerf = performance.now();
    const elapsedMs = Math.min(250, Math.max(0, nowPerf - lastTickAt));
    lastTickAt = nowPerf;
    const dtSec = elapsedMs / 1000;

    credit += config.requestedRate * dtSec;
    const backlogCap = Math.max(1, config.requestedRate * 0.25);
    if (credit > backlogCap) {
      counters.dropped += Math.floor(credit - backlogCap);
      credit = backlogCap;
    }
    const count = Math.floor(credit);
    credit -= count;

    engine.step(dtSec);
    if (count > 0) {
      engine.generateEvents(count);
      counters.generated += count;
      counters.processed += count;
    }

    if (nowPerf - lastSnapshotAt >= config.uiIntervalMs) {
      postSnapshot(false);
    }
  } catch (error) {
    ctx.postMessage({
      kind: 'error',
      message: error instanceof Error ? error.message : 'Stream worker failed unexpectedly',
    });
  }
}

function startTimer(): void {
  if (timer !== null) clearInterval(timer);
  timer = setInterval(tick, TICK_MS);
}

function handleStart(message: Extract<StreamWorkerCommand, { type: 'start' }>): void {
  config = {
    requestedRate: clampRate(message.requestedRate),
    scenario: message.scenario,
    uiIntervalMs: Math.max(50, message.uiIntervalMs),
    sampleLimit: Math.max(1, message.sampleLimit),
  };
  engine = new SimulationEngine({
    seed: message.seed,
    scenario: config.scenario,
    nowMs: message.nowMs,
    requestedRate: config.requestedRate,
    uiIntervalMs: config.uiIntervalMs,
    sampleLimit: config.sampleLimit,
  });
  counters = { generated: 0, delivered: 0, processed: 0, coalesced: 0, dropped: 0 };
  previousCounters = { ...counters };
  credit = 0;
  seq = 0;
  running = true;
  lastTickAt = performance.now();
  // Allow the first snapshot to land within ~40 ms so the shell fills quickly.
  lastSnapshotAt = performance.now() - config.uiIntervalMs + 50;

  ctx.postMessage({
    kind: 'seed',
    timestamp: Date.now(),
    seed: {
      instruments: INSTRUMENTS,
      services: SERVICES,
      candles: engine.getSeedCandles(),
    },
  });
  startTimer();
}

function handleConfigure(message: Extract<StreamWorkerCommand, { type: 'configure' }>): void {
  if (!engine) return;
  const previousScenario = config.scenario;
  if (typeof message.requestedRate === 'number') {
    config.requestedRate = clampRate(message.requestedRate);
  }
  if (typeof message.uiIntervalMs === 'number') {
    config.uiIntervalMs = Math.max(50, message.uiIntervalMs);
  }
  if (typeof message.sampleLimit === 'number') {
    config.sampleLimit = Math.max(1, message.sampleLimit);
  }
  if (typeof message.scenario === 'string' && message.scenario !== previousScenario) {
    config.scenario = message.scenario;
    engine.setScenario(message.scenario);
    credit = 0;
    lastTickAt = performance.now();
  }
  engine.setSampling(config.requestedRate, config.uiIntervalMs, config.sampleLimit);
}

ctx.onmessage = (event: MessageEvent<StreamWorkerCommand>) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;

  switch (message.type) {
    case 'start':
      handleStart(message);
      break;
    case 'configure':
      handleConfigure(message);
      break;
    case 'pause':
      if (engine && running) {
        running = false;
        postSnapshot(true);
      }
      break;
    case 'resume':
      if (engine && !running) {
        running = true;
        credit = 0;
        lastTickAt = performance.now();
        lastSnapshotAt = performance.now() - config.uiIntervalMs + 40;
      }
      break;
    case 'flush':
      postSnapshot(!running);
      break;
    case 'stop':
      running = false;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      engine = null;
      break;
    default:
      break;
  }
};
