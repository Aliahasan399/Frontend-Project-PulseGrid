import { z } from 'zod';
import {
  DEFAULT_EVENT_BUFFER,
  DEFAULT_STREAM_RATE,
  EVENT_BUFFER_OPTIONS,
  INSTRUMENTS,
  SCENARIOS,
  UI_INTERVAL_OPTIONS,
} from '../../domain/catalog';
import type {
  AccentId,
  DashboardWidgetId,
  LandingPage,
  Preferences,
  ResolvedTheme,
  ScenarioId,
  Severity,
  ThemePreference,
  TimeRange,
} from '../../domain/types';

export const PREFERENCES_STORAGE_KEY = 'pulsegrid.preferences.v1';

export const DASHBOARD_WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  pulse: 'System pulse',
  markets: 'Market overview',
  health: 'Service health',
  network: 'Network activity',
  events: 'Recent important events',
  activity: 'Live activity timeline',
};

export const DASHBOARD_WIDGET_IDS: DashboardWidgetId[] = [
  'pulse',
  'markets',
  'health',
  'network',
  'events',
  'activity',
];

export const LANDING_PAGE_LABELS: Record<LandingPage, string> = {
  'command-center': 'Command Center',
  markets: 'Market Intelligence',
  infrastructure: 'Infrastructure Observatory',
  stream: 'Stream Explorer',
  alerts: 'Alert Center',
  incidents: 'Incident Management',
  replay: 'Session Replay',
  performance: 'Performance Laboratory',
  engineering: 'Engineering Showcase',
};

export const ACCENT_LABELS: Record<AccentId, string> = {
  volt: 'Volt lime',
  cyan: 'Signal cyan',
  amber: 'Amber',
  rose: 'Rose',
  violet: 'Violet',
};

const scenarioIds = SCENARIOS.map((scenario) => scenario.id) as [ScenarioId, ...ScenarioId[]];
const instrumentSymbols = INSTRUMENTS.map((instrument) => instrument.symbol) as [string, ...string[]];

const widgetSchema = z
  .object({
    id: z.enum(['pulse', 'markets', 'health', 'network', 'events', 'activity']),
    visible: z.boolean(),
  })
  .strict();

const positionSchema = z
  .object({
    symbol: z.enum(instrumentSymbols),
    quantity: z.number().positive().max(1_000_000),
    averagePrice: z.number().positive().max(1_000_000),
  })
  .strict();

const savedFilterSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().trim().min(1).max(48),
    search: z.string().max(120),
    severity: z.enum(['all', 'debug', 'info', 'warn', 'error', 'critical']),
    source: z.enum(['all', 'market-sim', 'infra-agent', 'api-gateway', 'alert-engine', 'scheduler']),
    type: z.enum([
      'all',
      'market.tick',
      'market.volume_spike',
      'market.volatility',
      'infra.cpu',
      'infra.memory',
      'infra.latency',
      'infra.network',
      'infra.queue',
      'request.completed',
      'request.failed',
      'service.status',
      'system.heartbeat',
      'alert.triggered',
      'scenario.changed',
    ]),
    timeWindow: z.enum(['15s', '1m', '5m', 'all']),
  })
  .strict();

export const preferencesSchema = z
  .object({
    version: z.literal(1),
    theme: z.enum(['dark', 'light', 'system']),
    accent: z.enum(['volt', 'cyan', 'amber', 'rose', 'violet']),
    density: z.enum(['compact', 'comfortable']),
    sidebarCollapsed: z.boolean(),
    defaultLanding: z.enum([
      'command-center',
      'markets',
      'infrastructure',
      'stream',
      'alerts',
      'incidents',
      'replay',
      'performance',
      'engineering',
    ]),
    defaultTimeRange: z.enum(['15m', '1h', '6h', '24h']),
    uiIntervalMs: z.union([z.literal(100), z.literal(200), z.literal(250), z.literal(500)]),
    eventBufferSize: z.union([z.literal(1000), z.literal(2500), z.literal(5000), z.literal(8000)]),
    chartAnimations: z.boolean(),
    chartGrid: z.boolean(),
    desktopNotifications: z.boolean(),
    notifyMinSeverity: z.enum(['info', 'warn', 'error', 'critical']),
    watchlist: z.array(z.enum(instrumentSymbols)).max(20),
    portfolio: z.array(positionSchema).max(30),
    dashboard: z.array(widgetSchema).max(12),
    savedFilters: z.array(savedFilterSchema).max(30),
    streamRate: z.number().int().min(100).max(10_000),
    streamScenario: z.enum(scenarioIds),
    guideDismissed: z.boolean(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    for (const widget of value.dashboard) {
      if (seen.has(widget.id)) {
        ctx.addIssue({ code: 'custom', path: ['dashboard'], message: 'Duplicate dashboard widget' });
      }
      seen.add(widget.id);
    }
    const symbols = new Set<string>();
    for (const position of value.portfolio) {
      if (symbols.has(position.symbol)) {
        ctx.addIssue({ code: 'custom', path: ['portfolio'], message: 'Duplicate portfolio symbol' });
      }
      symbols.add(position.symbol);
    }
  });

export function createDefaultPreferences(): Preferences {
  return {
    version: 1,
    theme: 'dark',
    accent: 'volt',
    density: 'comfortable',
    sidebarCollapsed: false,
    defaultLanding: 'command-center',
    defaultTimeRange: '1h',
    uiIntervalMs: 200,
    eventBufferSize: DEFAULT_EVENT_BUFFER,
    chartAnimations: true,
    chartGrid: true,
    desktopNotifications: false,
    notifyMinSeverity: 'warn',
    watchlist: ['NOVA', 'AXIS', 'ARCL', 'ZPHR'],
    portfolio: [
      { symbol: 'NOVA', quantity: 42, averagePrice: 171.4 },
      { symbol: 'AXIS', quantity: 16, averagePrice: 229.1 },
      { symbol: 'LUMN', quantity: 90, averagePrice: 49.25 },
      { symbol: 'KRON', quantity: 60, averagePrice: 74.8 },
    ],
    dashboard: DASHBOARD_WIDGET_IDS.map((id) => ({ id, visible: true })),
    savedFilters: [],
    streamRate: DEFAULT_STREAM_RATE,
    streamScenario: 'normal',
    guideDismissed: false,
  };
}

export function parseStoredPreferences(raw: string | null): Preferences {
  if (!raw) return createDefaultPreferences();
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = preferencesSchema.safeParse(parsed);
    if (result.success) return result.data;
  } catch {
    // Corrupt JSON falls through to defaults.
  }
  return createDefaultPreferences();
}

export function loadPreferences(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Preferences {
  if (!storage) return createDefaultPreferences();
  try {
    return parseStoredPreferences(storage.getItem(PREFERENCES_STORAGE_KEY));
  } catch {
    return createDefaultPreferences();
  }
}

export function savePreferences(
  preferences: Preferences,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): { ok: boolean; error?: string } {
  if (!storage) return { ok: false, error: 'Local storage is unavailable in this browser context.' };
  try {
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
    return { ok: true };
  } catch {
    return { ok: false, error: 'Preferences could not be saved. Browser storage may be full or disabled.' };
  }
}

export interface ImportValidation<T> {
  ok: boolean;
  value?: T;
  errors: string[];
}

export function validateImportedPreferences(input: unknown): ImportValidation<Preferences> {
  const parsed = preferencesSchema.safeParse(input);
  if (parsed.success) {
    return { ok: true, value: parsed.data, errors: [] };
  }
  return {
    ok: false,
    errors: parsed.error.issues.slice(0, 6).map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
      return `${path}${issue.message}`;
    }),
  };
}

export function validateImportedAlertRule(input: unknown): ImportValidation<unknown> {
  const schema = z
    .object({
      name: z.string().trim().min(3, 'Name must be at least 3 characters').max(64),
      description: z.string().trim().max(240),
      scope: z.enum(['instrument', 'service', 'global']),
      targetId: z.string().min(1, 'Choose a target'),
      metric: z.enum([
        'price',
        'priceChangePct',
        'cpu',
        'memory',
        'apiLatency',
        'apiErrorRate',
        'networkThroughput',
        'serviceAvailability',
        'queueDepth',
      ]),
      operator: z.enum(['gt', 'lt', 'eq', 'changePct', 'gtForDuration']),
      threshold: z.number().finite(),
      durationMs: z.number().int().min(0).max(600_000),
      windowMs: z.number().int().min(1_000).max(3_600_000),
      severity: z.enum(['low', 'medium', 'high', 'critical']),
      cooldownSec: z.number().int().min(0).max(86_400),
      autoIncident: z.boolean(),
      enabled: z.boolean(),
    })
    .strict();
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data, errors: [] };
  return {
    ok: false,
    errors: parsed.error.issues.slice(0, 6).map((issue) => `${issue.path.join('.')}: ${issue.message}`),
  };
}

export function resolveTheme(theme: ThemePreference, systemPrefersLight: boolean): ResolvedTheme {
  if (theme === 'system') return systemPrefersLight ? 'light' : 'dark';
  return theme;
}

export const THEME_OPTIONS: Array<{ value: ThemePreference; label: string }> = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
];

export const TIME_RANGE_OPTIONS: Array<{ value: TimeRange; label: string; minutes: number }> = [
  { value: '15m', label: '15m', minutes: 15 },
  { value: '1h', label: '1H', minutes: 60 },
  { value: '6h', label: '6H', minutes: 360 },
  { value: '24h', label: '24H', minutes: 1440 },
];

export const UI_INTERVAL_SET = new Set(UI_INTERVAL_OPTIONS);
export const EVENT_BUFFER_SET = new Set(EVENT_BUFFER_OPTIONS);
export const SEVERITY_ORDER: Record<Severity, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
  critical: 4,
};
