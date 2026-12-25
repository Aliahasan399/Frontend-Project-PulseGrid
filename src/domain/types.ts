export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';
export type AccentId = 'volt' | 'cyan' | 'amber' | 'rose' | 'violet';
export type Density = 'compact' | 'comfortable';
export type TimeRange = '15m' | '1h' | '6h' | '24h';
export type ScenarioId =
  | 'normal'
  | 'traffic-spike'
  | 'memory-pressure'
  | 'latency-increase'
  | 'service-failure'
  | 'error-increase'
  | 'market-volatility'
  | 'price-shock';

export type ConnectionState =
  | 'connecting'
  | 'live'
  | 'paused'
  | 'reconnecting'
  | 'error'
  | 'external';

export type Severity = 'debug' | 'info' | 'warn' | 'error' | 'critical';
export type EventSource = 'market-sim' | 'infra-agent' | 'api-gateway' | 'alert-engine' | 'scheduler';
export type EventCategory = 'market' | 'infrastructure' | 'gateway' | 'system' | 'alert';
export type EventType =
  | 'market.tick'
  | 'market.volume_spike'
  | 'market.volatility'
  | 'infra.cpu'
  | 'infra.memory'
  | 'infra.latency'
  | 'infra.network'
  | 'infra.queue'
  | 'request.completed'
  | 'request.failed'
  | 'service.status'
  | 'system.heartbeat'
  | 'alert.triggered'
  | 'scenario.changed';
export type EventProcessingStatus = 'processed' | 'aggregated' | 'sampled' | 'dropped';

export interface StreamEvent {
  id: string;
  timestamp: number;
  source: EventSource;
  category: EventCategory;
  severity: Severity;
  type: EventType;
  entity: string;
  metric: string;
  value: number;
  unit: string;
  status: EventProcessingStatus;
  message: string;
  payload: Record<string, string | number | boolean | null>;
}

export interface InstrumentDefinition {
  symbol: string;
  name: string;
  sector: string;
  basePrice: number;
  volatility: number;
  baseVolume: number;
  description: string;
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CandleUpdate extends Candle {
  symbol: string;
}

export interface InstrumentQuote {
  symbol: string;
  price: number;
  previousClose: number;
  open: number;
  change: number;
  changePct: number;
  dayHigh: number;
  dayLow: number;
  bid: number;
  ask: number;
  volume: number;
  sparkline: number[];
}

export type ServiceStatus = 'healthy' | 'degraded' | 'critical' | 'down';

export interface ServiceDefinition {
  id: string;
  name: string;
  shortName: string;
  description: string;
  team: string;
  region: string;
  runtime: string;
  replicas: number;
  baseRps: number;
  baseLatencyMs: number;
  baseErrorRate: number;
  baseCpu: number;
  baseMemory: number;
  baseDisk: number;
  payloadKb: number;
  responseKb: number;
  phase: number;
  endpoints: string[];
}

export interface ServiceSnapshot {
  id: string;
  status: ServiceStatus;
  rps: number;
  p50Latency: number;
  p95Latency: number;
  p99Latency: number;
  errorRate: number;
  successRate: number;
  cpu: number;
  memory: number;
  disk: number;
  networkIn: number;
  networkOut: number;
  activeConnections: number;
  queueDepth: number;
  availability: number;
  throughput: number;
  lastActivity: number;
}

export interface ServiceHistoryPoint {
  t: number;
  rps: number;
  p50: number;
  p95: number;
  p99: number;
  errorRate: number;
  cpu: number;
  memory: number;
  queueDepth: number;
  networkIn: number;
  networkOut: number;
}

export interface AggregateValues {
  marketIndex: number;
  cpu: number;
  memory: number;
  disk: number;
  latencyP50: number;
  latencyP95: number;
  latencyP99: number;
  errorRate: number;
  networkIn: number;
  networkOut: number;
  rps: number;
  throughput: number;
  queueDepth: number;
}

export interface AggregatePoint {
  t: number;
  throughput: number;
  marketIndex: number;
  cpu: number;
  memory: number;
  latencyP95: number;
  errorRate: number;
  networkIn: number;
  networkOut: number;
}

export interface StreamCounters {
  generated: number;
  delivered: number;
  processed: number;
  coalesced: number;
  dropped: number;
}

export interface StreamRates {
  generated: number;
  received: number;
  processed: number;
  aggregated: number;
}

export interface StreamSeed {
  instruments: InstrumentDefinition[];
  services: ServiceDefinition[];
  candles: Record<string, Candle[]>;
}

export type StreamMessage =
  | { kind: 'seed'; seed: StreamSeed; timestamp: number }
  | {
      kind: 'snapshot';
      seq: number;
      timestamp: number;
      running: boolean;
      requestedRate: number;
      rates: StreamRates;
      counters: StreamCounters;
      sampleCount: number;
      bufferUtilization: number;
      frame: EngineFrame;
      events: StreamEvent[];
    }
  | { kind: 'error'; message: string };

export interface EngineFrame {
  timestamp: number;
  simTimeSec: number;
  scenario: ScenarioId;
  scenarioProgress: number;
  instruments: InstrumentQuote[];
  candleUpdates: CandleUpdate[];
  services: ServiceSnapshot[];
  aggregate: AggregateValues;
}

export type StreamWorkerCommand =
  | {
      type: 'start';
      seed: number;
      requestedRate: number;
      scenario: ScenarioId;
      uiIntervalMs: number;
      sampleLimit: number;
      nowMs: number;
    }
  | {
      type: 'configure';
      requestedRate?: number;
      scenario?: ScenarioId;
      uiIntervalMs?: number;
      sampleLimit?: number;
    }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'flush' }
  | { type: 'stop' };

export interface StreamUiState {
  ready: boolean;
  connection: ConnectionState;
  connectionMessage: string | null;
  source: 'simulated' | 'external';
  seed: StreamSeed | null;
  snapshot: Extract<StreamMessage, { kind: 'snapshot' }> | null;
  events: StreamEvent[];
  liveHistory: AggregatePoint[];
  retainedLimit: number;
  external: ExternalConnectionInfo;
}

export interface ExternalConnectionInfo {
  url: string | null;
  attempt: number;
  maxRetries: number;
  invalidMessages: number;
  received: number;
  appDropped: number;
  pending: number;
  connectedAt: number | null;
}

/* ── Alerts ──────────────────────────────────────────────────────────────── */
export type AlertScope = 'instrument' | 'service' | 'global';
export type AlertMetric =
  | 'price'
  | 'priceChangePct'
  | 'cpu'
  | 'memory'
  | 'apiLatency'
  | 'apiErrorRate'
  | 'networkThroughput'
  | 'serviceAvailability'
  | 'queueDepth';
export type AlertOperator = 'gt' | 'lt' | 'eq' | 'changePct' | 'gtForDuration';
export type AlertSeverity = 'low' | 'medium' | 'high' | 'critical';
export type AlertStatus = 'active' | 'acknowledged' | 'dismissed';

export interface AlertRule {
  id: string;
  name: string;
  description: string;
  scope: AlertScope;
  targetId: string;
  metric: AlertMetric;
  operator: AlertOperator;
  threshold: number;
  durationMs: number;
  windowMs: number;
  severity: AlertSeverity;
  cooldownSec: number;
  autoIncident: boolean;
  enabled: boolean;
  createdAt: number;
  lastTriggeredAt: number | null;
}

export interface AlertRecord {
  id: string;
  ruleId: string;
  ruleName: string;
  timestamp: number;
  severity: AlertSeverity;
  status: AlertStatus;
  targetType: 'instrument' | 'service' | 'global';
  targetId: string;
  targetLabel: string;
  metric: AlertMetric;
  metricLabel: string;
  value: number;
  threshold: number;
  operator: AlertOperator;
  unit: string;
  message: string;
  acknowledgedAt: number | null;
  dismissedAt: number | null;
}

/* ── Incidents ───────────────────────────────────────────────────────────── */
export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low';
export type IncidentStatus = 'investigating' | 'identified' | 'monitoring' | 'resolved';

export interface IncidentTimelineEntry {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  detail: string;
}

export interface Incident {
  id: string;
  title: string;
  description: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  owner: string | null;
  serviceId: string | null;
  symbol: string | null;
  alertId: string | null;
  ruleId: string | null;
  createdAt: number;
  updatedAt: number;
  resolvedAt: number | null;
  timeline: IncidentTimelineEntry[];
}

export const ONCALL_ENGINEERS = ['Maya Chen', 'Jon Bell', 'Priya Nair', 'Tomasz Kowalski'] as const;

/* ── Notifications ───────────────────────────────────────────────────────── */
export type NotificationCategory = 'alert' | 'incident' | 'system' | 'benchmark';
export type NotificationTone = AlertSeverity | 'info';

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  severity: NotificationTone;
  title: string;
  message: string;
  timestamp: number;
  read: boolean;
  link: string | null;
  entity: string | null;
}

/* ── Preferences ─────────────────────────────────────────────────────────── */
export type LandingPage =
  | 'command-center'
  | 'markets'
  | 'infrastructure'
  | 'stream'
  | 'alerts'
  | 'incidents'
  | 'replay'
  | 'performance'
  | 'engineering';
export type DashboardWidgetId = 'pulse' | 'markets' | 'health' | 'network' | 'events' | 'activity';

export interface WidgetConfig {
  id: DashboardWidgetId;
  visible: boolean;
}

export interface PortfolioPosition {
  symbol: string;
  quantity: number;
  averagePrice: number;
}

export type EventTimeWindow = '15s' | '1m' | '5m' | 'all';

export interface SavedFilter {
  id: string;
  name: string;
  search: string;
  severity: Severity | 'all';
  source: EventSource | 'all';
  type: EventType | 'all';
  timeWindow: EventTimeWindow;
}

export interface Preferences {
  version: 1;
  theme: ThemePreference;
  accent: AccentId;
  density: Density;
  sidebarCollapsed: boolean;
  defaultLanding: LandingPage;
  defaultTimeRange: TimeRange;
  uiIntervalMs: number;
  eventBufferSize: number;
  chartAnimations: boolean;
  chartGrid: boolean;
  desktopNotifications: boolean;
  notifyMinSeverity: 'info' | 'warn' | 'error' | 'critical';
  watchlist: string[];
  portfolio: PortfolioPosition[];
  dashboard: WidgetConfig[];
  savedFilters: SavedFilter[];
  streamRate: number;
  streamScenario: ScenarioId;
  guideDismissed: boolean;
}

/* ── Replay ──────────────────────────────────────────────────────────────── */
export interface ReplayFrame {
  t: number;
  simTimeSec: number;
  scenarioProgress: number;
  instruments: InstrumentQuote[];
  candleUpdates: CandleUpdate[];
  services: ServiceSnapshot[];
  aggregate: AggregateValues;
  events: StreamEvent[];
  generatedDelta: number;
  deliveredDelta: number;
  coalescedDelta: number;
  droppedDelta: number;
}

export interface ReplayRecording {
  version: 1;
  id: string;
  name: string;
  scenarioId: ScenarioId;
  scenarioLabel: string;
  description: string;
  seed: number;
  durationMs: number;
  frameMs: number;
  requestedRate: number;
  recordedAt: number;
  imported: boolean;
  frames: ReplayFrame[];
  initialCandles: Record<string, Candle[]>;
}

export interface ReplaySessionSummary {
  id: string;
  name: string;
  scenarioId: ScenarioId;
  description: string;
  durationMs: number;
  frameCount: number;
  eventCount: number;
  requestedRate: number;
  imported: boolean;
}

/* ── Benchmarks ──────────────────────────────────────────────────────────── */
export type BenchmarkMode = 'optimized' | 'naive';
export type BenchmarkStatus = 'idle' | 'running' | 'completed' | 'stopped' | 'error';

export interface BenchmarkSample {
  t: number;
  generatedRate: number;
  receivedRate: number;
  processedRate: number;
  aggregatedRate: number;
  p50Us: number;
  p95Us: number;
  bufferUtilization: number;
  dropped: number;
  publicationToHandlerMs: number;
  fps: number;
}

export interface BenchmarkRequest {
  mode: BenchmarkMode;
  requestedRate: number;
  durationSec: number;
  publicationMs: number;
  queueCapacity: number;
}

export interface BenchmarkProgress {
  kind: 'progress';
  runId: string;
  publishedAt: number;
  elapsedMs: number;
  remainingMs: number;
  requestedRate: number;
  generatedEvents: number;
  receivedEvents: number;
  processedEvents: number;
  aggregatedEvents: number;
  coalescedEvents: number;
  droppedEvents: number;
  bufferUtilization: number;
  bufferPeakUtilization: number;
  avgProcessingUs: number;
  p50ProcessingUs: number;
  p95ProcessingUs: number;
  p99ProcessingUs: number;
  avgPublicationToHandlerMs: number;
  p95PublicationToHandlerMs: number;
  generatedRate: number;
  receivedRate: number;
  processedRate: number;
  aggregatedRate: number;
  sample: BenchmarkSample;
}

export interface BenchmarkRunResult {
  id: string;
  mode: BenchmarkMode;
  requestedRate: number;
  durationSec: number;
  publicationMs: number;
  queueCapacity: number;
  startedAt: number;
  endedAt: number;
  requestedEvents: number;
  generatedEvents: number;
  receivedEvents: number;
  processedEvents: number;
  aggregatedEvents: number;
  coalescedEvents: number;
  droppedEvents: number;
  generatedRate: number;
  receivedRate: number;
  processedRate: number;
  aggregatedRate: number;
  avgProcessingUs: number;
  p50ProcessingUs: number;
  p95ProcessingUs: number;
  p99ProcessingUs: number;
  avgPublicationToHandlerMs: number;
  p95PublicationToHandlerMs: number;
  avgFps: number;
  minFps: number;
  longTasks: number;
  longTaskMs: number;
  memoryStartMb: number | null;
  memoryEndMb: number | null;
  memoryDeltaMb: number | null;
  bufferCapacity: number;
  bufferPeakUtilization: number;
  samples: BenchmarkSample[];
  notes: string[];
  userAgent: string;
}

export interface BenchmarkWorkerStart {
  type: 'start';
  runId: string;
  requestedRate: number;
  durationMs: number;
  publicationMs: number;
  queueCapacity: number;
  seed: number;
}

export interface BenchmarkWorkerStop {
  type: 'stop';
}

export interface BenchmarkWorkerResult {
  runId: string;
  elapsedMs: number;
  requestedRate: number;
  generatedEvents: number;
  receivedEvents: number;
  processedEvents: number;
  aggregatedEvents: number;
  coalescedEvents: number;
  droppedEvents: number;
  generatedRate: number;
  receivedRate: number;
  processedRate: number;
  aggregatedRate: number;
  avgProcessingUs: number;
  p50ProcessingUs: number;
  p95ProcessingUs: number;
  p99ProcessingUs: number;
  bufferPeakUtilization: number;
  samples: BenchmarkSample[];
}

export type BenchmarkWorkerMessage =
  | BenchmarkProgress
  | { kind: 'result'; runId: string; result: BenchmarkWorkerResult }
  | { kind: 'error'; runId: string; message: string };
