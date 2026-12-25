import { describe, expect, it } from 'vitest';
import {
  addIncidentNote,
  assignIncidentOwner,
  canTransitionIncident,
  createIncident,
  createIncidentFromAlert,
  reopenIncident,
  transitionIncident,
} from '../../src/domain/incidents/lifecycle';
import type { AlertRecord } from '../../src/domain/types';

const NOW = 1_800_000_000_000;

function sampleAlert(overrides: Partial<AlertRecord> = {}): AlertRecord {
  return {
    id: 'alrt_1',
    ruleId: 'rule_fleet_cpu',
    ruleName: 'Fleet CPU saturation',
    timestamp: NOW,
    severity: 'high',
    status: 'active',
    targetType: 'global',
    targetId: 'global',
    targetLabel: 'All services',
    metric: 'cpu',
    metricLabel: 'Fleet CPU utilization',
    value: 91.4,
    threshold: 82,
    operator: 'gtForDuration',
    unit: '%',
    message: 'All services: Fleet CPU utilization reached 91.4%.',
    acknowledgedAt: null,
    dismissedAt: null,
    ...overrides,
  };
}

describe('Incident lifecycle', () => {
  it('creates a manually reported incident in investigating state', () => {
    const incident = createIncident({
      title: '  Checkout errors rising  ',
      description: '  Payment provider reports timeouts.  ',
      severity: 'high',
      serviceId: 'payments-api',
      now: NOW,
    });
    expect(incident.title).toBe('Checkout errors rising');
    expect(incident.description).toBe('Payment provider reports timeouts.');
    expect(incident.status).toBe('investigating');
    expect(incident.owner).toBeNull();
    expect(incident.resolvedAt).toBeNull();
    expect(incident.timeline).toHaveLength(1);
    expect(incident.timeline[0]?.action).toBe('Incident opened');
  });

  it('rejects empty title or description', () => {
    expect(() => createIncident({ title: ' ', description: 'x', severity: 'low' })).toThrow();
    expect(() => createIncident({ title: 'x', description: ' ', severity: 'low' })).toThrow();
  });

  it('creates an auto-incident from an alert and links the source', () => {
    const incident = createIncidentFromAlert(sampleAlert(), NOW);
    expect(incident.status).toBe('investigating');
    expect(incident.alertId).toBe('alrt_1');
    expect(incident.ruleId).toBe('rule_fleet_cpu');
    expect(incident.title).toContain('Fleet CPU saturation');
    expect(incident.timeline).toHaveLength(2);
    expect(incident.timeline[1]?.action).toBe('Alert linked');
    expect(incident.severity).toBe('high');
  });

  it('links instrument alerts to a symbol instead of a service', () => {
    const incident = createIncidentFromAlert(
      sampleAlert({
        targetType: 'instrument',
        targetId: 'NOVA',
        targetLabel: 'NOVA',
        metric: 'priceChangePct',
        metricLabel: 'Daily change %',
      }),
      NOW,
    );
    expect(incident.symbol).toBe('NOVA');
    expect(incident.serviceId).toBeNull();
  });

  it('allows documented transitions and blocks invalid ones', () => {
    expect(canTransitionIncident('investigating', 'identified')).toBe(true);
    expect(canTransitionIncident('investigating', 'resolved')).toBe(true);
    expect(canTransitionIncident('identified', 'investigating')).toBe(true);
    expect(canTransitionIncident('monitoring', 'identified')).toBe(true);
    expect(canTransitionIncident('resolved', 'investigating')).toBe(true);
    expect(canTransitionIncident('investigating', 'investigating')).toBe(false);
    expect(canTransitionIncident('resolved', 'monitoring')).toBe(false);
    expect(canTransitionIncident('monitoring', 'investigating')).toBe(false);

    const incident = createIncident({
      title: 'Latency',
      description: 'P95 above SLO',
      severity: 'medium',
      now: NOW,
    });
    expect(() => transitionIncident(incident, 'monitoring', 'You', NOW)).toThrow();
    const identified = transitionIncident(incident, 'identified', 'Maya Chen', NOW + 60_000);
    expect(identified.status).toBe('identified');
    expect(identified.timeline).toHaveLength(2);
    expect(identified.updatedAt).toBe(NOW + 60_000);
    const resolved = transitionIncident(identified, 'resolved', 'Maya Chen', NOW + 120_000);
    expect(resolved.status).toBe('resolved');
    expect(resolved.resolvedAt).toBe(NOW + 120_000);
    expect(resolved.timeline[resolved.timeline.length - 1]?.action).toBe('Incident resolved');
  });

  it('supports assignment, notes, and reopening a resolved incident', () => {
    let incident = createIncident({
      title: 'Error spike',
      description: '5xx responses increasing',
      severity: 'critical',
      now: NOW,
    });
    incident = assignIncidentOwner(incident, 'Priya Nair', 'You', NOW + 1000);
    expect(incident.owner).toBe('Priya Nair');
    expect(incident.timeline[1]?.detail).toBe('Assigned to Priya Nair.');
    const same = assignIncidentOwner(incident, 'Priya Nair', 'You', NOW + 2000);
    expect(same).toBe(incident);

    incident = addIncidentNote(incident, '  Rolled back the synthetic deployment.  ', 'Priya Nair', NOW + 3000);
    expect(incident.timeline[incident.timeline.length - 1]?.detail).toBe(
      'Rolled back the synthetic deployment.',
    );
    expect(() => addIncidentNote(incident, '   ', 'Priya Nair', NOW + 4000)).toThrow();

    incident = transitionIncident(incident, 'resolved', 'Priya Nair', NOW + 5000);
    expect(incident.resolvedAt).toBe(NOW + 5000);
    const reopened = reopenIncident(incident, 'You', NOW + 9000);
    expect(reopened.status).toBe('investigating');
    expect(reopened.resolvedAt).toBeNull();
    expect(reopened.timeline[reopened.timeline.length - 1]?.detail).toContain('reopened');
    expect(() => reopenIncident(reopened, 'You', NOW + 10_000)).toThrow();
  });
});
