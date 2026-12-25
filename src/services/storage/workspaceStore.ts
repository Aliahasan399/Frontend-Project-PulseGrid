import type { AppNotification, Incident } from '../../domain/types';
import type { AlertRecord, AlertRule } from '../../domain/types';
import { createDefaultAlertRules } from '../../domain/alerts/defaults';
import { randomToken } from '../../utils/random';
import { idbGet, idbSet } from './db';

const WORKSPACE_STORAGE_KEY = 'pulsegrid.workspace.v1';

export interface WorkspaceState {
  version: 1;
  rules: AlertRule[];
  alerts: AlertRecord[];
  incidents: Incident[];
  notifications: AppNotification[];
}

function seededHistoricalIncidents(now: number): Incident[] {
  const firstOpened = now - 3_600_000 * 5;
  const secondOpened = now - 3_600_000 * 28;
  return [
    {
      id: 'inc_seed_search_lag',
      title: 'Search index lag during scheduled reindex',
      description:
        'Historical synthetic incident retained for demonstration. Reindex workers fell behind by two index generations; search freshness recovered after workers were scaled out.',
      severity: 'medium',
      status: 'resolved',
      owner: 'Priya Nair',
      serviceId: 'search-service',
      symbol: null,
      alertId: null,
      ruleId: null,
      createdAt: secondOpened,
      updatedAt: secondOpened + 3_900_000,
      resolvedAt: secondOpened + 3_900_000,
      timeline: [
        {
          id: 'tl_seed_search_1',
          timestamp: secondOpened,
          actor: 'PulseGrid automation',
          action: 'Incident opened',
          detail: 'Synthetic historical incident generated with the local workspace seed.',
        },
        {
          id: 'tl_seed_search_2',
          timestamp: secondOpened + 900_000,
          actor: 'Priya Nair',
          action: 'Status updated',
          detail: 'Moved from Investigating to Identified. Reindex concurrency was capped at 2.',
        },
        {
          id: 'tl_seed_search_3',
          timestamp: secondOpened + 2_700_000,
          actor: 'Priya Nair',
          action: 'Status updated',
          detail: 'Moved from Identified to Monitoring while index freshness caught up.',
        },
        {
          id: 'tl_seed_search_4',
          timestamp: secondOpened + 3_900_000,
          actor: 'Priya Nair',
          action: 'Incident resolved',
          detail: 'Index lag returned below 30 seconds; concurrency limit reverted.',
        },
      ],
    },
    {
      id: 'inc_seed_image_latency',
      title: 'Elevated transform latency on image-pipeline',
      description:
        'Historical synthetic incident retained for demonstration. A noisy-neighbour batch job saturated the transform pool; latency returned to baseline after the batch window closed.',
      severity: 'low',
      status: 'resolved',
      owner: 'Jon Bell',
      serviceId: 'image-pipeline',
      symbol: null,
      alertId: null,
      ruleId: null,
      createdAt: firstOpened,
      updatedAt: firstOpened + 2_400_000,
      resolvedAt: firstOpened + 2_400_000,
      timeline: [
        {
          id: 'tl_seed_image_1',
          timestamp: firstOpened,
          actor: 'PulseGrid automation',
          action: 'Incident opened',
          detail: 'Synthetic historical incident generated with the local workspace seed.',
        },
        {
          id: 'tl_seed_image_2',
          timestamp: firstOpened + 1_200_000,
          actor: 'Jon Bell',
          action: 'Note added',
          detail: 'Batch window overlapped with a regional image upload surge. No customer-visible timeouts.',
        },
        {
          id: 'tl_seed_image_3',
          timestamp: firstOpened + 2_400_000,
          actor: 'Jon Bell',
          action: 'Incident resolved',
          detail: 'P95 latency back under 480 ms for three consecutive minutes.',
        },
      ],
    },
  ];
}

export function createInitialWorkspace(now = Date.now()): WorkspaceState {
  const notifications: AppNotification[] = [
    {
      id: randomToken('ntf'),
      category: 'system',
      severity: 'info',
      title: 'Local workspace ready',
      message:
        'Synthetic streams, persisted preferences and the alert engine are running in this browser. All market and infrastructure data is simulated.',
      timestamp: now,
      read: false,
      link: '/engineering',
      entity: null,
    },
  ];
  return {
    version: 1,
    rules: createDefaultAlertRules(now),
    alerts: [],
    incidents: seededHistoricalIncidents(now),
    notifications,
  };
}

function isWorkspaceShape(value: unknown): value is WorkspaceState {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<WorkspaceState>;
  return (
    candidate.version === 1 &&
    Array.isArray(candidate.rules) &&
    Array.isArray(candidate.alerts) &&
    Array.isArray(candidate.incidents) &&
    Array.isArray(candidate.notifications)
  );
}

export async function loadWorkspace(): Promise<WorkspaceState | null> {
  const stored = await idbGet<unknown>(WORKSPACE_STORAGE_KEY);
  return isWorkspaceShape(stored) ? stored : null;
}

export async function saveWorkspace(state: WorkspaceState): Promise<boolean> {
  return idbSet(WORKSPACE_STORAGE_KEY, state);
}
