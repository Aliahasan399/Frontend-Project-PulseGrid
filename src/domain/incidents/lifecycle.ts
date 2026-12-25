import type {
  AlertRecord,
  Incident,
  IncidentSeverity,
  IncidentStatus,
  IncidentTimelineEntry,
} from '../types';
import { randomToken } from '../../utils/random';

export const INCIDENT_STATUS_ORDER: IncidentStatus[] = [
  'investigating',
  'identified',
  'monitoring',
  'resolved',
];

export const INCIDENT_STATUS_LABEL: Record<IncidentStatus, string> = {
  investigating: 'Investigating',
  identified: 'Identified',
  monitoring: 'Monitoring',
  resolved: 'Resolved',
};

const ALLOWED_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  investigating: ['identified', 'resolved'],
  identified: ['investigating', 'monitoring', 'resolved'],
  monitoring: ['identified', 'resolved'],
  resolved: ['investigating'],
};

export function canTransitionIncident(from: IncidentStatus, to: IncidentStatus): boolean {
  if (from === to) return false;
  return ALLOWED_TRANSITIONS[from].includes(to);
}

function timelineEntry(
  timestamp: number,
  actor: string,
  action: string,
  detail: string,
): IncidentTimelineEntry {
  return { id: randomToken('tl'), timestamp, actor, action, detail };
}

export interface CreateIncidentInput {
  title: string;
  description: string;
  severity: IncidentSeverity;
  owner?: string | null;
  serviceId?: string | null;
  symbol?: string | null;
  alertId?: string | null;
  ruleId?: string | null;
  actor?: string;
  now?: number;
  origin?: string;
}

export function createIncident(input: CreateIncidentInput): Incident {
  const now = input.now ?? Date.now();
  const actor = input.actor ?? 'You';
  const title = input.title.trim();
  const description = input.description.trim();
  if (!title) throw new Error('An incident needs a title');
  if (!description) throw new Error('An incident needs a description');

  return {
    id: randomToken('inc'),
    title,
    description,
    severity: input.severity,
    status: 'investigating',
    owner: input.owner ?? null,
    serviceId: input.serviceId ?? null,
    symbol: input.symbol ?? null,
    alertId: input.alertId ?? null,
    ruleId: input.ruleId ?? null,
    createdAt: now,
    updatedAt: now,
    resolvedAt: null,
    timeline: [
      timelineEntry(
        now,
        actor,
        'Incident opened',
        input.origin ?? 'Created manually from Incident Management',
      ),
    ],
  };
}

export function createIncidentFromAlert(alert: AlertRecord, now: number): Incident {
  const description = `${alert.message} This incident was opened automatically by rule “${alert.ruleName}”.`;
  const incident = createIncident({
    title: `${alert.ruleName} — ${alert.targetLabel}`,
    description,
    severity: alert.severity,
    serviceId: alert.targetType === 'service' ? alert.targetId : null,
    symbol: alert.targetType === 'instrument' ? alert.targetId : null,
    alertId: alert.id,
    ruleId: alert.ruleId,
    actor: 'PulseGrid automation',
    origin: 'Auto-opened from a firing alert rule',
    now,
  });
  incident.timeline.push(
    timelineEntry(
      now,
      'PulseGrid automation',
      'Alert linked',
      `${alert.metricLabel} measured at ${alert.value}; rule threshold ${alert.threshold}.`,
    ),
  );
  return incident;
}

export function transitionIncident(
  incident: Incident,
  nextStatus: IncidentStatus,
  actor: string,
  now = Date.now(),
  detail?: string,
): Incident {
  if (!canTransitionIncident(incident.status, nextStatus)) {
    throw new Error(`Invalid incident transition: ${incident.status} → ${nextStatus}`);
  }
  const fromLabel = INCIDENT_STATUS_LABEL[incident.status];
  const toLabel = INCIDENT_STATUS_LABEL[nextStatus];
  return {
    ...incident,
    status: nextStatus,
    updatedAt: now,
    resolvedAt: nextStatus === 'resolved' ? now : null,
    timeline: [
      ...incident.timeline,
      timelineEntry(
        now,
        actor,
        nextStatus === 'resolved' ? 'Incident resolved' : 'Status updated',
        detail ?? `Moved from ${fromLabel} to ${toLabel}.`,
      ),
    ],
  };
}

export function assignIncidentOwner(
  incident: Incident,
  owner: string | null,
  actor = 'You',
  now = Date.now(),
): Incident {
  if (incident.owner === owner) return incident;
  const detail = owner ? `Assigned to ${owner}.` : 'Owner cleared; incident is unassigned.';
  return {
    ...incident,
    owner,
    updatedAt: now,
    timeline: [...incident.timeline, timelineEntry(now, actor, 'Owner changed', detail)],
  };
}

export function addIncidentNote(
  incident: Incident,
  note: string,
  actor = 'You',
  now = Date.now(),
): Incident {
  const trimmed = note.trim();
  if (!trimmed) throw new Error('A note cannot be empty');
  return {
    ...incident,
    updatedAt: now,
    timeline: [...incident.timeline, timelineEntry(now, actor, 'Note added', trimmed)],
  };
}

export function reopenIncident(incident: Incident, actor = 'You', now = Date.now()): Incident {
  if (incident.status !== 'resolved') throw new Error('Only resolved incidents can be reopened');
  return transitionIncident(incident, 'investigating', actor, now, 'Incident reopened for follow-up.');
}

export function isIncidentOpen(incident: Incident): boolean {
  return incident.status !== 'resolved';
}
