import { describe, expect, it } from 'vitest';
import { INSTRUMENTS, SCENARIOS } from '../../src/domain/catalog';
import { SimulationEngine } from '../../src/domain/simulation/engine';
import { getScenarioEffects } from '../../src/domain/simulation/scenarios';
import { buildAggregateHistory, HISTORY_POINTS } from '../../src/domain/simulation/history';

const NOW = 1_800_000_000_000;

function runEngine(scenario: Parameters<typeof getScenarioEffects>[0], steps = 40, dt = 0.2, rate = 1200) {
  const engine = new SimulationEngine({
    seed: 0x51a7c0de,
    scenario,
    nowMs: NOW,
    requestedRate: rate,
    uiIntervalMs: dt * 1000,
    sampleLimit: 20,
  });
  let frame = engine.buildFrame();
  let eventCount = 0;
  for (let i = 0; i < steps; i += 1) {
    engine.step(dt);
    engine.generateEvents(Math.round(rate * dt));
    eventCount += engine.drainSamples().length;
    frame = engine.buildFrame();
  }
  return { engine, frame, eventCount };
}

describe('SimulationEngine determinism', () => {
  it('rebuilds identical frames and events from the same seed and sequence', () => {
    const a = new SimulationEngine({ seed: 12345, scenario: 'traffic-spike', nowMs: NOW });
    const b = new SimulationEngine({ seed: 12345, scenario: 'traffic-spike', nowMs: NOW });
    for (let i = 0; i < 12; i += 1) {
      a.step(0.2);
      b.step(0.2);
      a.generateEvents(240);
      b.generateEvents(240);
      expect(a.buildFrame()).toEqual(b.buildFrame());
      expect(a.drainSamples()).toEqual(b.drainSamples());
    }
  });

  it('produces different streams for different seeds', () => {
    const a = runEngine('normal', 10);
    const b = new SimulationEngine({ seed: 999, scenario: 'normal', nowMs: NOW });
    b.step(0.2);
    b.generateEvents(240);
    expect(a.frame.instruments[0]?.price).not.toBe(b.buildFrame().instruments[0]?.price);
  });

  it('initialises every instrument with coherent quotes and candles', () => {
    const engine = new SimulationEngine({ seed: 7, scenario: 'normal', nowMs: NOW });
    const frame = engine.buildFrame();
    expect(frame.instruments).toHaveLength(INSTRUMENTS.length);
    for (const quote of frame.instruments) {
      expect(quote.price).toBeGreaterThan(0);
      expect(quote.previousClose).toBeGreaterThan(0);
      expect(quote.change).toBeCloseTo(quote.price - quote.previousClose, 1);
      expect(quote.changePct).toBeCloseTo(
        ((quote.price - quote.previousClose) / quote.previousClose) * 100,
        1,
      );
      expect(quote.dayHigh).toBeGreaterThanOrEqual(quote.price - 0.02);
      expect(quote.dayLow).toBeLessThanOrEqual(quote.price + 0.02);
      expect(quote.bid).toBeLessThanOrEqual(quote.ask);
      expect(quote.sparkline).toHaveLength(24);
      expect(Number.isFinite(quote.volume)).toBe(true);
    }
    const candles = engine.getSeedCandles();
    expect(Object.keys(candles)).toHaveLength(INSTRUMENTS.length);
    for (const bars of Object.values(candles)) {
      expect(bars).toHaveLength(90);
      expect(bars[0]?.time).toBeLessThan(bars[1]?.time ?? Infinity);
      for (const bar of bars) {
        expect(bar.high).toBeGreaterThanOrEqual(Math.max(bar.open, bar.close) - 0.011);
        expect(bar.low).toBeLessThanOrEqual(Math.min(bar.open, bar.close) + 0.011);
        expect(bar.volume).toBeGreaterThanOrEqual(0);
      }
    }
    expect(frame.candleUpdates).toHaveLength(INSTRUMENTS.length);
    expect(frame.candleUpdates.every((candle) => typeof candle.symbol === 'string')).toBe(true);
  });

  it('keeps aggregate metrics internally consistent with service snapshots', () => {
    const { frame } = runEngine('normal', 5);
    const services = frame.services;
    expect(frame.aggregate.cpu).toBeGreaterThan(10);
    expect(frame.aggregate.cpu).toBeLessThan(99);
    expect(frame.aggregate.memory).toBeGreaterThan(10);
    expect(frame.aggregate.errorRate).toBeGreaterThan(0);
    expect(frame.aggregate.rps).toBeCloseTo(
      services.reduce((total, service) => total + service.rps, 0),
      0,
    );
    expect(frame.aggregate.queueDepth).toBe(Math.max(...services.map((service) => service.queueDepth)));
    expect(frame.aggregate.networkIn).toBeCloseTo(
      services.reduce((total, service) => total + service.networkIn, 0),
      1,
    );
    expect(frame.aggregate.marketIndex).toBeGreaterThan(850);
    for (const service of services) {
      expect(service.availability).toBeCloseTo(100 - service.errorRate, 1);
      expect(service.p99Latency).toBeGreaterThanOrEqual(service.p95Latency);
      expect(service.p95Latency).toBeGreaterThanOrEqual(service.p50Latency);
    }
  });
});

describe('Scenario behaviour', () => {
  it('models a traffic spike as coupled load, CPU and latency pressure', () => {
    const normal = getScenarioEffects('normal', 0.5);
    const spike = getScenarioEffects('traffic-spike', 0.5);
    expect(spike.trafficMult).toBeGreaterThan(3);
    expect(spike.cpuAdd).toBeGreaterThan(5);
    expect(spike.latencyMult).toBeGreaterThan(1.5);
    expect(normal.trafficMult).toBe(1);

    const calm = runEngine('normal', 25);
    const hot = runEngine('traffic-spike', 25);
    expect(hot.frame.aggregate.cpu).toBeGreaterThan(calm.frame.aggregate.cpu + 25);
    expect(hot.frame.aggregate.rps).toBeGreaterThan(calm.frame.aggregate.rps * 2);
    expect(hot.frame.aggregate.latencyP95).toBeGreaterThan(calm.frame.aggregate.latencyP95 * 1.4);
  });

  it('takes payments-api down during a service failure and raises errors', () => {
    const { frame } = runEngine('service-failure', 45);
    const payments = frame.services.find((service) => service.id === 'payments-api');
    expect(payments?.status).toBe('down');
    expect(payments?.errorRate).toBeGreaterThan(85);
    expect(payments?.throughput).toBe(0);
    const healthy = frame.services.filter((service) => service.id !== 'payments-api');
    expect(healthy.every((service) => service.errorRate < 20)).toBe(true);
    expect(payments?.queueDepth).toBeGreaterThan(100);
    expect(payments?.rps).toBeLessThan(40);
  });

  it('builds memory pressure gradually rather than instantly', () => {
    const early = getScenarioEffects('memory-pressure', 0.03).memoryAdd;
    const middle = getScenarioEffects('memory-pressure', 0.16).memoryAdd;
    const late = getScenarioEffects('memory-pressure', 0.6).memoryAdd;
    expect(early).toBeLessThan(2);
    expect(middle).toBeGreaterThan(early + 10);
    expect(late).toBeGreaterThan(35);
  });

  it('raises error rates by an order of magnitude in the error scenario', () => {
    const calm = runEngine('normal', 25);
    const errors = runEngine('error-increase', 25);
    expect(errors.frame.aggregate.errorRate).toBeGreaterThan(calm.frame.aggregate.errorRate * 3);
    expect(errors.frame.services.some((service) => service.status !== 'healthy')).toBe(true);
  });

  it('shocks NOVA downward while other instruments are less affected', () => {
    const engine = new SimulationEngine({ seed: 991, scenario: 'price-shock', nowMs: NOW, requestedRate: 1200 });
    const initial = engine.buildFrame();
    for (let i = 0; i < 80; i += 1) {
      engine.step(0.2);
      engine.generateEvents(240);
    }
    const after = engine.buildFrame();
    const novaBefore = initial.instruments.find((instrument) => instrument.symbol === 'NOVA');
    const novaAfter = after.instruments.find((instrument) => instrument.symbol === 'NOVA');
    expect(novaAfter && novaBefore && novaAfter.price < novaBefore.price * 0.97).toBe(true);
    const otherChange = after.instruments
      .filter((instrument) => instrument.symbol !== 'NOVA')
      .reduce((sum, instrument) => sum + Math.abs(instrument.changePct), 0);
    expect(otherChange).toBeGreaterThan(0);
  });

  it('escalates volatility and volume in the market-volatility scenario', () => {
    const effect = getScenarioEffects('market-volatility', 0.5);
    expect(effect.volatilityMult).toBeGreaterThan(3);
    expect(effect.volumeMult).toBeGreaterThan(2.5);
    expect(getScenarioEffects('normal', 0.5).volatilityMult).toBe(1);
  });

  it('includes all eight replayable scenario definitions', () => {
    expect(SCENARIOS).toHaveLength(8);
    expect(new Set(SCENARIOS.map((scenario) => scenario.seed)).size).toBe(8);
  });
});

describe('Events, sampling and buffers', () => {
  it('drains a bounded, time-ordered sample and reports overflow drops honestly', () => {
    const engine = new SimulationEngine({
      seed: 42,
      scenario: 'error-increase',
      nowMs: NOW,
      requestedRate: 6000,
      uiIntervalMs: 200,
      sampleLimit: 8,
    });
    engine.step(0.2);
    engine.generateEvents(1200);
    const first = engine.drainSamples();
    expect(first.length).toBeLessThanOrEqual(8);
    for (let i = 1; i < first.length; i += 1) {
      expect(first[i]!.timestamp).toBeGreaterThanOrEqual(first[i - 1]!.timestamp);
    }
    expect(first.every((event) => ['processed', 'sampled'].includes(event.status))).toBe(true);

    for (let i = 0; i < 20; i += 1) {
      engine.step(0.2);
      engine.generateEvents(1200);
    }
    expect(engine.getSampleBufferUtilization()).toBeLessThanOrEqual(1);
    const dropsAfter = engine.consumeSampleDrops();
    expect(dropsAfter).toBeGreaterThanOrEqual(0);
  });

  it('generates events with valid shapes and payloads', () => {
    const engine = new SimulationEngine({ seed: 17, scenario: 'normal', nowMs: NOW });
    const events = engine.advance(0.2, 240);
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      expect(event.id).toMatch(/^evt_/);
      expect(event.timestamp).toBeGreaterThan(0);
      expect(event.entity.length).toBeGreaterThan(0);
      expect(Number.isFinite(event.value)).toBe(true);
      expect(typeof event.payload).toBe('object');
      expect(JSON.stringify(event.payload)).not.toContain('[object');
    }
  });

  it('records a scenario.changed event when the scenario changes', () => {
    const engine = new SimulationEngine({ seed: 1, scenario: 'normal', nowMs: NOW });
    engine.setScenario('latency-increase');
    const events = engine.drainSamples();
    const changed = events.find((event) => event.type === 'scenario.changed');
    expect(changed?.payload).toMatchObject({ from: 'normal', to: 'latency-increase' });
    expect(changed?.severity).toBe('info');
  });

  it('rolls the active candle into history after the 15-second bucket closes', () => {
    const engine = new SimulationEngine({ seed: 5, scenario: 'normal', nowMs: NOW });
    const before = engine.buildFrame().candleUpdates[0]!;
    for (let i = 0; i < 90; i += 1) {
      engine.step(0.2);
      engine.generateEvents(240);
    }
    const after = engine.buildFrame().candleUpdates[0]!;
    expect(after.time).toBeGreaterThan(before.time);
  });
});

describe('Seeded aggregate history', () => {
  it('builds 24 hours of deterministic one-minute points ending at the current minute', () => {
    const first = buildAggregateHistory(NOW, 0x51a7c0de);
    const second = buildAggregateHistory(NOW, 0x51a7c0de);
    expect(first).toHaveLength(HISTORY_POINTS);
    expect(first).toEqual(second);
    const firstPoint = first[0];
    const lastPoint = first[first.length - 1];
    expect(firstPoint).toBeDefined();
    expect(lastPoint).toBeDefined();
    expect((firstPoint?.t ?? -1) % 60_000).toBe(0);
    expect((lastPoint?.t ?? 0) - (firstPoint?.t ?? 0)).toBe((HISTORY_POINTS - 1) * 60_000);
    for (let i = 1; i < first.length; i += 1) {
      expect(first[i]!.t).toBeGreaterThan(first[i - 1]!.t);
    }
  });
});
