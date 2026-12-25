import {
  CANDLE_HISTORY_LENGTH,
  CANDLE_INTERVAL_SECONDS,
  INSTRUMENTS,
  MAX_CANDLE_HISTORY,
  SCENARIO_BY_ID,
  SCENARIO_DURATION_SECONDS,
  SERVICES,
} from '../catalog';
import type {
  AggregateValues,
  Candle,
  CandleUpdate,
  EngineFrame,
  EventCategory,
  EventSource,
  EventType,
  InstrumentDefinition,
  InstrumentQuote,
  ScenarioId,
  ServiceDefinition,
  ServiceSnapshot,
  ServiceStatus,
  Severity,
  StreamEvent,
} from '../types';
import { clamp, round } from '../../utils/math';
import { hashSeed, SeededRandom } from '../../utils/random';
import { formatCompact, formatCurrency, formatSignedPct } from '../../utils/format';
import { getScenarioEffects, type ScenarioEffects } from './scenarios';

const CANDLE_MS = CANDLE_INTERVAL_SECONDS * 1000;

export interface EngineOptions {
  seed: number;
  scenario: ScenarioId;
  nowMs?: number;
  requestedRate?: number;
  uiIntervalMs?: number;
  sampleLimit?: number;
}

interface InstrumentRuntime {
  definition: InstrumentDefinition;
  price: number;
  previousClose: number;
  open: number;
  dayHigh: number;
  dayLow: number;
  dayVolume: number;
  sparkline: number[];
  history: Candle[];
  current: Candle;
}

interface ServiceRuntime {
  definition: ServiceDefinition;
  snapshot: ServiceSnapshot;
  memoryCreep: number;
}

interface ServiceNoise {
  cpu: number;
  memory: number;
  latency: number;
  error: number;
  queue: number;
}

function roundCandle(candle: Candle): Candle {
  return {
    time: candle.time,
    open: round(candle.open, 2),
    high: round(candle.high, 2),
    low: round(candle.low, 2),
    close: round(candle.close, 2),
    volume: Math.round(candle.volume),
  };
}

function buildInitialInstrument(
  definition: InstrumentDefinition,
  nowMs: number,
  seed: number,
): InstrumentRuntime {
  const rng = new SeededRandom(seed ^ hashSeed(definition.symbol));
  const bucketNow = Math.floor(nowMs / CANDLE_MS);
  const raw: Candle[] = [];
  let price = 100;
  for (let bar = 0; bar < CANDLE_HISTORY_LENGTH; bar += 1) {
    const bucket = bucketNow - CANDLE_HISTORY_LENGTH + bar;
    const open = price;
    let high = price;
    let low = price;
    let volume = 0;
    const baseBarVolume = definition.baseVolume / (6.5 * 60 * 4);
    for (let tick = 0; tick < 4; tick += 1) {
      const shared = rng.gaussian() * 0.0014;
      const idiosyncratic = rng.gaussian() * 0.0019 * definition.volatility;
      price = Math.max(1, price * (1 + shared + idiosyncratic));
      if (price > high) high = price;
      if (price < low) low = price;
      volume += baseBarVolume * rng.range(0.55, 1.35);
    }
    raw.push({
      time: bucket * CANDLE_INTERVAL_SECONDS,
      open,
      high,
      low,
      close: price,
      volume: Math.round(volume),
    });
  }

  const rawLast = raw[raw.length - 1]?.close ?? 100;
  const scale = definition.basePrice / rawLast;
  const history = raw.map((candle) => ({
    time: candle.time,
    open: round(candle.open * scale, 2),
    high: round(candle.high * scale, 2),
    low: round(candle.low * scale, 2),
    close: round(candle.close * scale, 2),
    volume: candle.volume,
  }));
  const lastClose = history[history.length - 1]?.close ?? definition.basePrice;
  const gapPct = rng.range(-0.012, 0.012);
  const previousClose = round(definition.basePrice / (1 + gapPct), 2);
  const open = history[0]?.open ?? previousClose;

  let dayHigh = Number.NEGATIVE_INFINITY;
  let dayLow = Number.POSITIVE_INFINITY;
  let dayVolume = 0;
  for (const candle of history) {
    if (candle.high > dayHigh) dayHigh = candle.high;
    if (candle.low < dayLow) dayLow = candle.low;
    dayVolume += candle.volume;
  }

  const current: Candle = {
    time: bucketNow * CANDLE_INTERVAL_SECONDS,
    open: lastClose,
    high: lastClose,
    low: lastClose,
    close: lastClose,
    volume: 0,
  };
  const sparkline = history.slice(-23).map((candle) => candle.close);
  sparkline.push(lastClose);

  return {
    definition,
    price: lastClose,
    previousClose,
    open,
    dayHigh,
    dayLow,
    dayVolume,
    sparkline: sparkline.slice(-24),
    history,
    current,
  };
}

function statusFromMetrics(
  cpu: number,
  errorRate: number,
  p95: number,
  queueDepth: number,
  failed: boolean,
): ServiceStatus {
  if (failed) return 'down';
  if (errorRate >= 25 || cpu >= 94 || p95 >= 1600) return 'critical';
  if (errorRate >= 4.5 || cpu >= 85 || p95 >= 480 || queueDepth >= 140) return 'degraded';
  return 'healthy';
}

/**
 * Derives every service KPI from a small set of shared pressures so metrics stay
 * causally coherent: traffic lifts CPU → CPU lifts latency → latency lifts queue depth.
 */
export function computeServiceSnapshot(
  definition: ServiceDefinition,
  effects: ScenarioEffects,
  simTimeSec: number,
  rng: SeededRandom,
  memoryCreep: number,
  nowMs: number,
): ServiceSnapshot {
  const wave =
    1 +
    0.055 * Math.sin(simTimeSec * 0.65 + definition.phase) +
    0.025 * Math.sin(simTimeSec * 1.7 + definition.phase * 2.1);
  const traffic = Math.max(0.25, effects.trafficMult * wave);
  const failed =
    effects.failureServiceId === definition.id && effects.failureStrength > 0.42;

  const noise: ServiceNoise = {
    cpu: rng.gaussian(),
    memory: rng.gaussian(),
    latency: clamp(rng.gaussian(), -2, 2),
    error: rng.gaussian(),
    queue: rng.gaussian(),
  };

  const memory = clamp(
    definition.baseMemory +
      memoryCreep +
      effects.memoryAdd +
      5.5 * (traffic - 1) +
      noise.memory * 0.55,
    8,
    98,
  );
  const disk = clamp(
    definition.baseDisk +
      effects.memoryAdd * 0.08 +
      memoryCreep * 0.1 +
      Math.sin(simTimeSec * 0.06 + definition.phase) * 1.4 +
      noise.memory * 0.15,
    5,
    97,
  );

  if (failed) {
    const errorRate = clamp(94 + noise.error * 1.2, 88, 99);
    const rps = Math.max(1, definition.baseRps * 0.06 * (1 + noise.error * 0.05));
    const cpu = clamp(definition.baseCpu * 0.3 + 8 + noise.cpu * 2, 4, 60);
    const p50 = round(clamp(definition.baseLatencyMs * 0.45 + 15, 8, 250), 1);
    const p95 = round(p50 * 2.1, 1);
    const p99 = round(p95 * 1.8, 1);
    const queueDepth = Math.round(
      clamp(130 + effects.failureStrength * 85 + noise.queue * 6, 90, 320),
    );
    const availability = round(100 - errorRate, 2);
    return {
      id: definition.id,
      status: 'down',
      rps: round(rps, 1),
      p50Latency: p50,
      p95Latency: p95,
      p99Latency: p99,
      errorRate: round(errorRate, 2),
      successRate: availability,
      cpu: round(cpu, 1),
      memory: round(memory, 1),
      disk: round(disk, 1),
      networkIn: round((rps * definition.payloadKb) / 1024, 2),
      networkOut: round((rps * definition.responseKb) / 1024, 2),
      activeConnections: Math.round(24 + rng.range(0, 18)),
      queueDepth,
      availability,
      throughput: 0,
      lastActivity: nowMs,
    };
  }

  const rps = Math.max(1, definition.baseRps * traffic * (1 + noise.error * 0.012));
  const loadPressure = Math.max(0, traffic - 0.95);
  const cpu = clamp(
    definition.baseCpu * (0.66 + 0.38 * traffic) + effects.cpuAdd + noise.cpu * 1.45,
    4,
    98.6,
  );
  const errorRate = clamp(
    definition.baseErrorRate * effects.errorMult * (1 + Math.pow(loadPressure, 2) * 0.35) +
      Math.max(0, effects.errorMult - 1) * 0.06 +
      Math.abs(noise.error) * 0.03,
    0.02,
    88,
  );
  const cpuPenalty = 1 + Math.pow(Math.max(0, cpu - 68) / 32, 1.4) * 0.55;
  const p50Raw =
    definition.baseLatencyMs *
    effects.latencyMult *
    cpuPenalty *
    clamp(1 + noise.latency * 0.04, 0.88, 1.12);
  const p50 = round(clamp(p50Raw, 4, 8000), 1);
  const spread = 1.68 + Math.min(0.7, loadPressure * 0.12) + (cpu > 82 ? 0.2 : 0);
  const p95 = round(p50 * spread, 1);
  const p99 = round(p95 * (1.54 + Math.min(0.32, loadPressure * 0.06)), 1);
  const queueDepth = Math.round(
    clamp(
      2.5 +
        (rps / 70) * (0.35 + loadPressure * 0.55) +
        Math.pow(loadPressure, 2) * 14 +
        noise.queue * 1.4,
      0,
      400,
    ),
  );
  const activeConnections = Math.round(
    Math.max(1, rps * (p50 / 1000) * (0.35 + loadPressure * 0.12)) + 6 + rng.next() * 4,
  );
  const status = statusFromMetrics(cpu, errorRate, p95, queueDepth, false);
  const availability = round(100 - errorRate, 2);

  return {
    id: definition.id,
    status,
    rps: round(rps, 1),
    p50Latency: p50,
    p95Latency: p95,
    p99Latency: p99,
    errorRate: round(errorRate, 2),
    successRate: availability,
    cpu: round(cpu, 1),
    memory: round(memory, 1),
    disk: round(disk, 1),
    networkIn: round((rps * definition.payloadKb) / 1024, 2),
    networkOut: round((rps * definition.responseKb) / 1024, 2),
    activeConnections,
    queueDepth,
    availability,
    throughput: round(rps * (availability / 100), 1),
    lastActivity: nowMs,
  };
}

/**
 * Deterministic synthetic engine. The same seed + call sequence always produces the
 * same prices, services and events. Used by the live worker and the replay recorder.
 */
export class SimulationEngine {
  private readonly seed: number;
  private readonly rng: SeededRandom;
  private nowMs: number;
  private simTimeSec = 0;
  private scenarioElapsedSec = 0;
  private scenario: ScenarioId;
  private requestedRate: number;
  private uiIntervalMs: number;
  private sampleLimit: number;
  private regularSampleProbability = 0.05;
  private effects: ScenarioEffects;
  private readonly instruments = new Map<string, InstrumentRuntime>();
  private readonly services = new Map<string, ServiceRuntime>();
  private pendingImportant: StreamEvent[] = [];
  private pendingRegular: StreamEvent[] = [];
  private eventSequence = 0;
  private sampleDropCount = 0;

  constructor(options: EngineOptions) {
    this.seed = options.seed >>> 0;
    this.scenario = options.scenario;
    this.nowMs = options.nowMs ?? Date.now();
    this.requestedRate = clamp(options.requestedRate ?? 1200, 50, 100_000);
    this.uiIntervalMs = clamp(options.uiIntervalMs ?? 200, 20, 5000);
    this.sampleLimit = clamp(Math.round(options.sampleLimit ?? 20), 1, 200);
    this.rng = new SeededRandom(this.seed);
    this.effects = getScenarioEffects(this.scenario, 0);
    this.applySampling();

    for (const definition of INSTRUMENTS) {
      this.instruments.set(
        definition.symbol,
        buildInitialInstrument(definition, this.nowMs, this.seed),
      );
    }
    for (const definition of SERVICES) {
      this.services.set(definition.id, {
        definition,
        snapshot: computeServiceSnapshot(
          definition,
          this.effects,
          0,
          this.rng,
          0,
          this.nowMs,
        ),
        memoryCreep: 0,
      });
    }
  }

  get currentScenario(): ScenarioId {
    return this.scenario;
  }

  get currentTimeMs(): number {
    return this.nowMs;
  }

  get scenarioProgress(): number {
    const cycle = this.scenarioElapsedSec % SCENARIO_DURATION_SECONDS;
    return clamp(cycle / SCENARIO_DURATION_SECONDS, 0, 1);
  }

  getEffects(): ScenarioEffects {
    return this.effects;
  }

  setScenario(next: ScenarioId): void {
    if (next === this.scenario) return;
    const previous = this.scenario;
    this.scenario = next;
    this.scenarioElapsedSec = 0;
    this.effects = getScenarioEffects(next, 0);
    const labelFor = (id: ScenarioId) => SCENARIO_BY_ID.get(id)?.label ?? id;
    const event = this.makeEvent({
      source: 'scheduler',
      category: 'system',
      severity: 'info',
      type: 'scenario.changed',
      entity: 'pulsegrid-engine',
      metric: 'scenario',
      value: 0,
      unit: 'mode',
      message: `Scenario switched from ${labelFor(previous)} to ${labelFor(next)}`,
      payload: { from: previous, to: next },
    });
    this.queueImportant({ ...event, status: 'processed' });
  }

  setSampling(requestedRate: number, uiIntervalMs: number, sampleLimit: number): void {
    this.requestedRate = clamp(requestedRate, 50, 100_000);
    this.uiIntervalMs = clamp(uiIntervalMs, 20, 5000);
    this.sampleLimit = clamp(Math.round(sampleLimit), 1, 200);
    this.applySampling();
  }

  private applySampling(): void {
    const eventsPerSnapshot = Math.max(1, (this.requestedRate * this.uiIntervalMs) / 1000);
    this.regularSampleProbability =
      eventsPerSnapshot <= this.sampleLimit
        ? 0.95
        : clamp(this.sampleLimit / eventsPerSnapshot, 0.0004, 0.85);
  }

  consumeSampleDrops(): number {
    const drops = this.sampleDropCount;
    this.sampleDropCount = 0;
    return drops;
  }

  /** Bounded sample staging buffer fill (regular + priority queues) at read time. */
  getSampleBufferUtilization(): number {
    const capacity = Math.max(1, this.sampleLimit * 2);
    return clamp((this.pendingRegular.length + this.pendingImportant.length) / capacity, 0, 1);
  }

  /** Advances scenario time, services and scenario-specific price drifts. */
  step(dtSec: number): void {
    if (!Number.isFinite(dtSec) || dtSec <= 0) return;
    const dt = Math.min(dtSec, 5);
    this.nowMs += dt * 1000;
    this.simTimeSec += dt;
    this.scenarioElapsedSec += dt;
    this.effects = getScenarioEffects(this.scenario, this.scenarioProgress);

    for (const instrument of this.instruments.values()) {
      this.rollCandleIfNeeded(instrument);
    }

    if (this.effects.shockSymbol && this.effects.shockStrength > 0) {
      const target = this.instruments.get(this.effects.shockSymbol);
      if (target) {
        const shockReturn = -0.003 * this.effects.shockStrength * dt;
        target.price = Math.max(0.5, target.price * (1 + shockReturn));
        if (target.price > target.dayHigh) target.dayHigh = target.price;
        if (target.price < target.dayLow) target.dayLow = target.price;
        this.updateCurrentCandle(target, target.price, 0);
      }
    }

    for (const runtime of this.services.values()) {
      const traffic = Math.max(1, this.effects.trafficMult);
      runtime.memoryCreep = Math.min(
        16,
        runtime.memoryCreep + dt * (0.018 + 0.03 * Math.max(0, traffic - 1)),
      );
      runtime.snapshot = computeServiceSnapshot(
        runtime.definition,
        this.effects,
        this.simTimeSec,
        this.rng,
        runtime.memoryCreep,
        Math.round(this.nowMs),
      );
    }
  }

  /** Generates and processes `count` synthetic events, updating live state as it goes. */
  generateEvents(count: number): void {
    const total = clamp(Math.floor(count), 0, 50_000);
    for (let i = 0; i < total; i += 1) {
      this.generateOneEvent();
    }
  }

  /** One worker-style frame step: advance time, emit a bounded event count, drain a sample. */
  advance(dtSec: number, eventCount: number): StreamEvent[] {
    this.step(dtSec);
    this.generateEvents(eventCount);
    return this.drainSamples();
  }

  drainSamples(limit = this.sampleLimit): StreamEvent[] {
    const cap = Math.max(0, Math.floor(limit));
    const important = this.pendingImportant.splice(
      0,
      Math.min(cap, this.pendingImportant.length),
    );
    const remaining = cap - important.length;
    const regular =
      remaining > 0 ? this.pendingRegular.splice(0, Math.min(remaining, this.pendingRegular.length)) : [];
    return [...important, ...regular].sort(
      (a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id),
    );
  }

  getSeedCandles(): Record<string, Candle[]> {
    const result: Record<string, Candle[]> = {};
    for (const [symbol, runtime] of this.instruments) {
      result[symbol] = runtime.history.map((candle) => ({ ...candle }));
    }
    return result;
  }

  buildFrame(): EngineFrame {
    const timestamp = Math.round(this.nowMs);
    const instruments: InstrumentQuote[] = [];
    const candleUpdates: CandleUpdate[] = [];

    for (const runtime of this.instruments.values()) {
      const price = round(runtime.price, 2);
      const change = round(runtime.price - runtime.previousClose, 2);
      const changePct = round(((runtime.price - runtime.previousClose) / runtime.previousClose) * 100, 2);
      const spread = runtime.price * (0.0004 + runtime.definition.volatility * 0.0001);
      runtime.sparkline.push(price);
      if (runtime.sparkline.length > 24) runtime.sparkline.splice(0, runtime.sparkline.length - 24);

      instruments.push({
        symbol: runtime.definition.symbol,
        price,
        previousClose: runtime.previousClose,
        open: runtime.open,
        change,
        changePct,
        dayHigh: round(Math.max(runtime.dayHigh, runtime.price), 2),
        dayLow: round(Math.min(runtime.dayLow, runtime.price), 2),
        bid: round(runtime.price - spread, 2),
        ask: round(runtime.price + spread, 2),
        volume: Math.round(runtime.dayVolume),
        sparkline: [...runtime.sparkline],
      });
      candleUpdates.push({ ...roundCandle(runtime.current), symbol: runtime.definition.symbol });
    }

    const services: ServiceSnapshot[] = [];
    for (const runtime of this.services.values()) {
      services.push({ ...runtime.snapshot });
    }

    return {
      timestamp,
      simTimeSec: round(this.simTimeSec, 2),
      scenario: this.scenario,
      scenarioProgress: round(this.scenarioProgress, 4),
      instruments,
      candleUpdates,
      services,
      aggregate: this.aggregateValues(instruments, services),
    };
  }

  /** Exposed for tests and charts that need the full event-complete frame. */
  snapshotWithEvents(dtSec: number, eventCount: number): { frame: EngineFrame; events: StreamEvent[] } {
    this.step(dtSec);
    this.generateEvents(eventCount);
    return { frame: this.buildFrame(), events: this.drainSamples() };
  }

  private aggregateValues(
    instruments: InstrumentQuote[],
    services: ServiceSnapshot[],
  ): AggregateValues {
    let weightedRps = 0;
    let cpu = 0;
    let memory = 0;
    let disk = 0;
    let latencyP50 = 0;
    let latencyP95 = 0;
    let latencyP99 = 0;
    let errorRate = 0;
    let networkIn = 0;
    let networkOut = 0;
    let queueDepth = 0;
    let throughput = 0;
    let totalRps = 0;

    for (const service of services) {
      const weight = Math.max(service.rps, 0.001);
      weightedRps += weight;
      totalRps += service.rps;
      throughput += service.throughput;
      cpu += service.cpu * weight;
      memory += service.memory * weight;
      disk += service.disk * weight;
      latencyP50 += service.p50Latency * weight;
      latencyP95 += service.p95Latency * weight;
      latencyP99 += service.p99Latency * weight;
      errorRate += service.errorRate * weight;
      networkIn += service.networkIn;
      networkOut += service.networkOut;
      queueDepth = Math.max(queueDepth, service.queueDepth);
    }

    const denominator = weightedRps || 1;
    let marketSum = 0;
    for (const instrument of instruments) {
      marketSum += (instrument.price / instrument.previousClose) * 1000;
    }

    return {
      marketIndex: round(instruments.length > 0 ? marketSum / instruments.length : 1000, 2),
      cpu: round(cpu / denominator, 2),
      memory: round(memory / denominator, 2),
      disk: round(disk / denominator, 2),
      latencyP50: round(latencyP50 / denominator, 1),
      latencyP95: round(latencyP95 / denominator, 1),
      latencyP99: round(latencyP99 / denominator, 1),
      errorRate: round(errorRate / denominator, 2),
      networkIn: round(networkIn, 2),
      networkOut: round(networkOut, 2),
      rps: round(totalRps, 1),
      throughput: round(throughput, 1),
      queueDepth: Math.round(queueDepth),
    };
  }

  private rollCandleIfNeeded(instrument: InstrumentRuntime): void {
    const targetTime = Math.floor(this.nowMs / CANDLE_MS) * CANDLE_INTERVAL_SECONDS;
    if (targetTime <= instrument.current.time) return;
    const completed = instrument.current;
    instrument.history.push(completed);
    if (instrument.history.length > MAX_CANDLE_HISTORY) {
      instrument.history.splice(0, instrument.history.length - MAX_CANDLE_HISTORY);
    }
    instrument.current = {
      time: targetTime,
      open: completed.close,
      high: completed.close,
      low: completed.close,
      close: completed.close,
      volume: 0,
    };
  }

  private updateCurrentCandle(instrument: InstrumentRuntime, price: number, volumeDelta: number): void {
    const current = instrument.current;
    if (price > current.high) current.high = price;
    if (price < current.low) current.low = price;
    current.close = price;
    current.volume += volumeDelta;
  }

  private makeEvent(input: {
    source: EventSource;
    category: EventCategory;
    severity: Severity;
    type: EventType;
    entity: string;
    metric: string;
    value: number;
    unit: string;
    message: string;
    payload: Record<string, string | number | boolean | null>;
  }): StreamEvent {
    this.eventSequence += 1;
    return {
      id: `evt_${this.eventSequence.toString(36).padStart(6, '0')}`,
      timestamp: Math.round(this.nowMs),
      status: 'aggregated',
      ...input,
    };
  }

  private queueImportant(event: StreamEvent): void {
    const cap = this.sampleLimit * 3;
    if (this.pendingImportant.length >= cap) {
      this.pendingImportant.shift();
      this.sampleDropCount += 1;
    }
    this.pendingImportant.push(event);
  }

  private considerSample(event: StreamEvent): void {
    const important =
      event.severity === 'warn' || event.severity === 'error' || event.severity === 'critical';
    if (important) {
      this.queueImportant({ ...event, status: 'processed' });
      return;
    }
    if (this.rng.next() < this.regularSampleProbability) {
      const cap = this.sampleLimit * 2;
      if (this.pendingRegular.length >= cap) this.pendingRegular.shift();
      this.pendingRegular.push({ ...event, status: 'sampled' });
    }
  }

  private generateOneEvent(): void {
    const roll = this.rng.next();
    if (roll < 0.38) {
      this.emitMarketTick();
    } else if (roll < 0.72) {
      this.emitInfraMetric();
    } else if (roll < 0.96) {
      this.emitRequest();
    } else if (roll < 0.978) {
      this.emitServiceStatus();
    } else {
      this.emitHeartbeat();
    }
  }

  private emitMarketTick(): void {
    const definition = this.rng.pick(INSTRUMENTS);
    const runtime = this.instruments.get(definition.symbol);
    if (!runtime) return;

    const tickScale = Math.sqrt(1200 / clamp(this.requestedRate, 100, 12_000));
    const sharedShock = this.rng.gaussian() * 0.5;
    const idiosyncratic = this.rng.gaussian();
    const tickReturn =
      (sharedShock * 0.00013 + idiosyncratic * definition.volatility * 0.00027) *
      tickScale *
      this.effects.volatilityMult;
    const nextPrice = Math.max(0.5, runtime.price * (1 + tickReturn));
    const perInstrumentRate = Math.max(1, (0.38 * this.requestedRate) / INSTRUMENTS.length);
    const volumeDelta = Math.max(
      0.001,
      ((definition.baseVolume / (6.5 * 3600)) / perInstrumentRate) *
        this.effects.volumeMult *
        this.rng.range(0.45, 1.5),
    );

    runtime.price = nextPrice;
    runtime.dayVolume += volumeDelta;
    if (nextPrice > runtime.dayHigh) runtime.dayHigh = nextPrice;
    if (nextPrice < runtime.dayLow) runtime.dayLow = nextPrice;
    this.updateCurrentCandle(runtime, nextPrice, volumeDelta);

    if (this.rng.bool(0.014)) {
      const event = this.makeEvent({
        source: 'market-sim',
        category: 'market',
        severity: 'info',
        type: 'market.volume_spike',
        entity: definition.symbol,
        metric: 'volume',
        value: Math.round(runtime.dayVolume),
        unit: 'shares',
        message: `${definition.symbol} volume acceleration — ${formatCompact(runtime.dayVolume, 1)} shares traded`,
        payload: {
          tickReturnBps: round(tickReturn * 10_000, 2),
          volumeFactor: round(this.effects.volumeMult, 2),
          scenario: this.scenario,
        },
      });
      this.considerSample(event);
      return;
    }

    const event = this.makeEvent({
      source: 'market-sim',
      category: 'market',
      severity: this.rng.bool(0.18) ? 'debug' : 'info',
      type: 'market.tick',
      entity: definition.symbol,
      metric: 'price',
      value: round(nextPrice, 2),
      unit: 'USD',
      message: `${definition.symbol} printed ${formatCurrency(round(nextPrice, 2))} · ${formatSignedPct(tickReturn * 100, 2)} on the tick`,
      payload: {
        returnBps: round(tickReturn * 10_000, 2),
        volume: Math.round(runtime.dayVolume),
        scenario: this.scenario,
      },
    });
    this.considerSample(event);
  }

  private emitInfraMetric(): void {
    const definition = this.rng.pick(SERVICES);
    const runtime = this.services.get(definition.id);
    if (!runtime) return;
    const snapshot = runtime.snapshot;
    const choice = this.rng.next();
    const payload = {
      region: definition.region,
      runtime: definition.runtime,
      replicas: definition.replicas,
    };

    if (choice < 0.3) {
      const value = round(snapshot.cpu, 1);
      const severity: Severity =
        value >= 94 ? 'critical' : value >= 85 ? 'warn' : this.rng.bool(0.4) ? 'debug' : 'info';
      this.considerSample(
        this.makeEvent({
          source: 'infra-agent',
          category: 'infrastructure',
          severity,
          type: 'infra.cpu',
          entity: definition.id,
          metric: 'cpu.usage',
          value,
          unit: '%',
          message: `${definition.shortName} CPU at ${value}% across ${definition.replicas} replicas`,
          payload,
        }),
      );
      return;
    }
    if (choice < 0.54) {
      const value = round(snapshot.memory, 1);
      const severity: Severity =
        value >= 94 ? 'critical' : value >= 85 ? 'warn' : this.rng.bool(0.4) ? 'debug' : 'info';
      this.considerSample(
        this.makeEvent({
          source: 'infra-agent',
          category: 'infrastructure',
          severity,
          type: 'infra.memory',
          entity: definition.id,
          metric: 'memory.usage',
          value,
          unit: '%',
          message: `${definition.shortName} heap usage at ${value}% (${definition.replicas} replicas)`,
          payload,
        }),
      );
      return;
    }
    if (choice < 0.68) {
      const value = round(snapshot.p95Latency, 1);
      const severity: Severity =
        value >= 900 ? 'critical' : value >= 450 ? 'warn' : this.rng.bool(0.35) ? 'debug' : 'info';
      this.considerSample(
        this.makeEvent({
          source: 'infra-agent',
          category: 'infrastructure',
          severity,
          type: 'infra.latency',
          entity: definition.id,
          metric: 'latency.p95',
          value,
          unit: 'ms',
          message: `${definition.shortName} P95 latency recorded at ${value} ms`,
          payload: { ...payload, p99: round(snapshot.p99Latency, 1) },
        }),
      );
      return;
    }
    if (choice < 0.84) {
      const inbound = this.rng.bool(0.55);
      const value = round(inbound ? snapshot.networkIn : snapshot.networkOut, 2);
      this.considerSample(
        this.makeEvent({
          source: 'infra-agent',
          category: 'infrastructure',
          severity: this.rng.bool(0.45) ? 'debug' : 'info',
          type: 'infra.network',
          entity: definition.id,
          metric: inbound ? 'network.in' : 'network.out',
          value,
          unit: 'MB/s',
          message: `${definition.shortName} ${inbound ? 'ingress' : 'egress'} at ${value} MB/s`,
          payload: { ...payload, direction: inbound ? 'in' : 'out' },
        }),
      );
      return;
    }
    const value = snapshot.queueDepth;
    const severity: Severity =
      value >= 180 ? 'critical' : value >= 120 ? 'warn' : this.rng.bool(0.35) ? 'debug' : 'info';
    this.considerSample(
      this.makeEvent({
        source: 'infra-agent',
        category: 'infrastructure',
        severity,
        type: 'infra.queue',
        entity: definition.id,
        metric: 'queue.depth',
        value,
        unit: 'msgs',
        message: `${definition.shortName} queue depth at ${value} pending messages`,
        payload,
      }),
    );
  }

  private emitRequest(): void {
    const definition = this.rng.pick(SERVICES);
    const runtime = this.services.get(definition.id);
    if (!runtime) return;
    const snapshot = runtime.snapshot;
    const endpoint = this.rng.pick(definition.endpoints);
    const [method = 'GET', path = '/'] = endpoint.split(' ');
    const failed = this.rng.next() < clamp(snapshot.errorRate / 100, 0, 0.85);
    const failedRatio = failed ? this.rng.range(0.9, 1.85) : this.rng.range(0.55, 1.15);
    const latency = round(
      failed ? snapshot.p95Latency * failedRatio : snapshot.p50Latency * failedRatio,
      1,
    );

    if (failed) {
      const statusCode =
        snapshot.status === 'down' ? 503 : this.rng.pick([500, 502, 503, 504] as const);
      const severity: Severity =
        snapshot.status === 'down' && this.rng.bool(0.22) ? 'critical' : 'error';
      this.considerSample(
        this.makeEvent({
          source: 'api-gateway',
          category: 'gateway',
          severity,
          type: 'request.failed',
          entity: definition.id,
          metric: 'http.duration',
          value: latency,
          unit: 'ms',
          message: `${method} ${path} → ${statusCode} on ${definition.shortName} after ${latency} ms`,
          payload: {
            method,
            path,
            statusCode,
            region: definition.region,
            serviceErrorRate: round(snapshot.errorRate, 2),
          },
        }),
      );
      return;
    }

    const statusCode = this.rng.pick([200, 200, 200, 201, 204] as const);
    this.considerSample(
      this.makeEvent({
        source: 'api-gateway',
        category: 'gateway',
        severity: this.rng.bool(0.55) ? 'debug' : 'info',
        type: 'request.completed',
        entity: definition.id,
        metric: 'http.duration',
        value: latency,
        unit: 'ms',
        message: `${method} ${path} → ${statusCode} on ${definition.shortName} in ${latency} ms`,
        payload: {
          method,
          path,
          statusCode,
          region: definition.region,
          replica: this.rng.int(definition.replicas) + 1,
        },
      }),
    );
  }

  private emitServiceStatus(): void {
    const definition = this.rng.pick(SERVICES);
    const runtime = this.services.get(definition.id);
    if (!runtime) return;
    const snapshot = runtime.snapshot;
    const severity: Severity =
      snapshot.status === 'down'
        ? 'critical'
        : snapshot.status === 'critical'
          ? 'error'
          : snapshot.status === 'degraded'
            ? 'warn'
            : 'info';
    this.considerSample(
      this.makeEvent({
        source: 'scheduler',
        category: 'infrastructure',
        severity,
        type: 'service.status',
        entity: definition.id,
        metric: 'error.rate',
        value: round(snapshot.errorRate, 2),
        unit: '%',
        message: `${definition.shortName} health is ${snapshot.status} · error rate ${snapshot.errorRate}% · P95 ${snapshot.p95Latency} ms`,
        payload: {
          status: snapshot.status,
          availability: snapshot.availability,
          replicas: definition.replicas,
        },
      }),
    );
  }

  private emitHeartbeat(): void {
    this.considerSample(
      this.makeEvent({
        source: 'scheduler',
        category: 'system',
        severity: 'debug',
        type: 'system.heartbeat',
        entity: 'pulsegrid-engine',
        metric: 'heartbeat',
        value: 1,
        unit: 'tick',
        message: `Scheduler checkpoint committed · scenario ${this.scenario}`,
        payload: {
          scenario: this.scenario,
          simTimeSec: round(this.simTimeSec, 1),
          seed: this.seed,
        },
      }),
    );
  }
}
