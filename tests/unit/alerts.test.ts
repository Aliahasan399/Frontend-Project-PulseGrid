import { describe, expect, it } from 'vitest';
import { AlertEvaluator } from '../../src/domain/alerts/evaluator';
import { createDefaultAlertRules } from '../../src/domain/alerts/defaults';
import { readAlertMetric, formatMetricReading } from '../../src/domain/alerts/metrics';
import { describeRuleCondition } from '../../src/domain/alerts/catalog';
import { SimulationEngine } from '../../src/domain/simulation/engine';
import type { AlertRule } from '../../src/domain/types';

const NOW = 1_800_000_000_000;

function thresholdRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return {
    id: 'rule_test',
    name: 'Test rule',
    description: '',
    scope: 'global',
    targetId: 'global',
    metric: 'cpu',
    operator: 'gt',
    threshold: 80,
    durationMs: 0,
    windowMs: 10_000,
    severity: 'high',
    cooldownSec: 10,
    autoIncident: false,
    enabled: true,
    createdAt: NOW,
    lastTriggeredAt: null,
    ...overrides,
  };
}

describe('AlertEvaluator comparison operators', () => {
  it('fires on greater-than and respects cooldown', () => {
    const evaluator = new AlertEvaluator();
    const rule = thresholdRule({ threshold: 80, cooldownSec: 10 });
    expect(evaluator.evaluate(rule, 70, NOW).triggered).toBe(false);
    const first = evaluator.evaluate(rule, 85, NOW + 1000);
    expect(first.triggered).toBe(true);
    expect(first.conditionMet).toBe(true);
    const duringCooldown = evaluator.evaluate(rule, 90, NOW + 5000);
    expect(duringCooldown.conditionMet).toBe(true);
    expect(duringCooldown.triggered).toBe(false);
    const afterCooldown = evaluator.evaluate(rule, 90, NOW + 11_001);
    expect(afterCooldown.triggered).toBe(true);
  });

  it('supports less-than and approximate equality', () => {
    const evaluator = new AlertEvaluator();
    const lt = thresholdRule({ id: 'lt', operator: 'lt', threshold: -4, cooldownSec: 0 });
    expect(evaluator.evaluate(lt, -4.2, NOW).triggered).toBe(true);
    expect(evaluator.evaluate(lt, -3.9, NOW + 1000).triggered).toBe(false);
    const eq = thresholdRule({ id: 'eq', operator: 'eq', threshold: 50, cooldownSec: 0 });
    expect(evaluator.evaluate(eq, 50.0005, NOW).triggered).toBe(true);
    expect(evaluator.evaluate(eq, 50.1, NOW + 1000).triggered).toBe(false);
  });

  it('fires only after the threshold is held for the sustained duration', () => {
    const evaluator = new AlertEvaluator();
    const rule = thresholdRule({ operator: 'gtForDuration', threshold: 80, durationMs: 4000 });
    expect(evaluator.evaluate(rule, 84, NOW).triggered).toBe(false);
    expect(evaluator.evaluate(rule, 86, NOW + 2000).triggered).toBe(false);
    expect(evaluator.evaluate(rule, 82, NOW + 3500).triggered).toBe(false);
    expect(evaluator.evaluate(rule, 88, NOW + 4000).triggered).toBe(true);
    expect(evaluator.evaluate(rule, 88, NOW + 5000).triggered).toBe(false);
  });

  it('resets the sustained timer when the metric drops below the threshold', () => {
    const evaluator = new AlertEvaluator();
    const rule = thresholdRule({ operator: 'gtForDuration', threshold: 80, durationMs: 4000 });
    evaluator.evaluate(rule, 85, NOW);
    evaluator.evaluate(rule, 86, NOW + 3000);
    const reset = evaluator.evaluate(rule, 78, NOW + 3500);
    expect(reset.conditionMet).toBe(false);
    expect(reset.heldMs).toBe(0);
    expect(evaluator.evaluate(rule, 90, NOW + 4000).triggered).toBe(false);
    expect(evaluator.evaluate(rule, 90, NOW + 8000).triggered).toBe(true);
  });

  it('computes percent change against the oldest sample inside the window', () => {
    const evaluator = new AlertEvaluator();
    const rule = thresholdRule({ operator: 'changePct', threshold: 5, windowMs: 10_000 });
    expect(evaluator.evaluate(rule, 100, NOW).triggered).toBe(false);
    expect(evaluator.evaluate(rule, 103, NOW + 3000).triggered).toBe(false);
    const changed = evaluator.evaluate(rule, 106, NOW + 6000);
    expect(changed.triggered).toBe(true);
    expect(changed.changePct).toBeCloseTo(6, 4);
    // After every older sample falls out of the window, the baseline is the current value.
    const later = evaluator.evaluate(rule, 106, NOW + 20_000);
    expect(later.changePct).toBeCloseTo(0, 4);
  });

  it('removes runtime state when a rule is edited', () => {
    const evaluator = new AlertEvaluator();
    const rule = thresholdRule({ operator: 'gtForDuration', threshold: 80, durationMs: 4000 });
    evaluator.evaluate(rule, 90, NOW);
    evaluator.reset(rule.id);
    expect(evaluator.evaluate(rule, 90, NOW + 1000).triggered).toBe(false);
  });
});

describe('Alert metrics and default rules', () => {
  it('maps instrument, service and global rules to snapshot values', () => {
    const engine = new SimulationEngine({ seed: 1, scenario: 'normal', nowMs: NOW });
    const frame = engine.buildFrame();
    const priceRule = thresholdRule({
      scope: 'instrument',
      targetId: 'NOVA',
      metric: 'price',
    });
    expect(readAlertMetric(frame, priceRule)?.value).toBe(
      frame.instruments.find((instrument) => instrument.symbol === 'NOVA')?.price,
    );

    const serviceRule = thresholdRule({
      scope: 'service',
      targetId: 'payments-api',
      metric: 'apiLatency',
    });
    expect(readAlertMetric(frame, serviceRule)?.value).toBe(
      frame.services.find((service) => service.id === 'payments-api')?.p95Latency,
    );

    const globalRule = thresholdRule({ scope: 'global', targetId: 'global', metric: 'cpu' });
    const reading = readAlertMetric(frame, globalRule);
    expect(reading?.value).toBeCloseTo(frame.aggregate.cpu, 1);
    expect(reading?.targetLabel).toBe('All services');

    const wrongScope = thresholdRule({ scope: 'service', targetId: 'missing', metric: 'cpu' });
    expect(readAlertMetric(frame, wrongScope)).toBeNull();
  });

  it('creates five sensible default rules and describes them readably', () => {
    const rules = createDefaultAlertRules(NOW);
    expect(rules).toHaveLength(6);
    expect(rules.every((rule) => rule.enabled && rule.autoIncident)).toBe(true);
    expect(describeRuleCondition(rules[0]!)).toBe('CPU utilization > 82% for 4s');
    expect(describeRuleCondition(rules.find((rule) => rule.id === 'rule_nova_selloff')!)).toBe(
      'Daily change % < -4%',
    );
    expect(formatMetricReading('price', 184.236)).toBe('$184.24');
    expect(formatMetricReading('apiLatency', 512.34)).toBe('512.3 ms');
  });

  it('does not fire default alert rules during calm baseline operation', () => {
    const engine = new SimulationEngine({ seed: 0x51a7c0de, scenario: 'normal', nowMs: NOW });
    const rules = createDefaultAlertRules(NOW);
    const evaluator = new AlertEvaluator();
    let fired = 0;
    for (let i = 0; i < 60; i += 1) {
      engine.step(0.2);
      engine.generateEvents(240);
      const frame = engine.buildFrame();
      const now = NOW + i * 200;
      for (const rule of rules) {
        const reading = readAlertMetric(frame, rule);
        if (reading && evaluator.evaluate(rule, reading.value, now).triggered) fired += 1;
      }
    }
    expect(fired).toBe(0);
  });

  it('fires the CPU rule during a sustained traffic spike', () => {
    const engine = new SimulationEngine({ seed: 0x51a7c0de, scenario: 'traffic-spike', nowMs: NOW });
    const rule = createDefaultAlertRules(NOW)[0]!;
    const evaluator = new AlertEvaluator();
    let firedAt: number | null = null;
    for (let i = 0; i < 150; i += 1) {
      engine.step(0.2);
      engine.generateEvents(240);
      const frame = engine.buildFrame();
      const reading = readAlertMetric(frame, rule);
      if (reading && evaluator.evaluate(rule, reading.value, NOW + i * 200).triggered) {
        firedAt = i;
        break;
      }
    }
    expect(firedAt).not.toBeNull();
  });

  it('fires the NOVA rule during a price shock', () => {
    const engine = new SimulationEngine({ seed: 0x1d0d5eed, scenario: 'price-shock', nowMs: NOW });
    const rule = createDefaultAlertRules(NOW).find((candidate) => candidate.id === 'rule_nova_selloff')!;
    const evaluator = new AlertEvaluator();
    let fired = false;
    for (let i = 0; i < 220; i += 1) {
      engine.step(0.2);
      engine.generateEvents(240);
      const reading = readAlertMetric(engine.buildFrame(), rule);
      if (reading && evaluator.evaluate(rule, reading.value, NOW + i * 200).triggered) {
        fired = true;
        break;
      }
    }
    expect(fired).toBe(true);
  });
});
