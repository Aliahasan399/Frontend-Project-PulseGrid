import type {
  ConnectionState,
  EventCategory,
  EventSource,
  EventType,
  Severity,
  StreamEvent,
} from '../../domain/types';

const VALID_SEVERITIES: Severity[] = ['debug', 'info', 'warn', 'error', 'critical'];
const VALID_SOURCES: EventSource[] = [
  'market-sim',
  'infra-agent',
  'api-gateway',
  'alert-engine',
  'scheduler',
];
const VALID_CATEGORIES: EventCategory[] = [
  'market',
  'infrastructure',
  'gateway',
  'system',
  'alert',
];
const VALID_TYPES: EventType[] = [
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
];

export interface UrlValidation {
  ok: boolean;
  error?: string;
  normalized?: string;
}

/**
 * Accept only ws:// and wss:// endpoints without embedded credentials. Credentials
 * (user:pass@host) are rejected because they could end up in browser storage/logs.
 */
export function validateWebSocketUrl(raw: string): UrlValidation {
  const input = raw.trim();
  if (!input) return { ok: false, error: 'Enter a WebSocket endpoint.' };
  if (input.length > 512) return { ok: false, error: 'Endpoint is too long (max 512 characters).' };
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return { ok: false, error: 'That is not a valid URL. Example: ws://localhost:8787/stream' };
  }
  if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
    return { ok: false, error: 'Only ws:// and wss:// endpoints are supported.' };
  }
  if (url.username || url.password) {
    return { ok: false, error: 'Remove credentials from the URL. PulseGrid does not store secrets.' };
  }
  return { ok: true, normalized: url.toString() };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fallbackCategory(source: EventSource): EventCategory {
  if (source === 'market-sim') return 'market';
  if (source === 'infra-agent') return 'infrastructure';
  if (source === 'api-gateway') return 'gateway';
  if (source === 'alert-engine') return 'alert';
  return 'system';
}

/**
 * Normalises an inbound WebSocket JSON message into a StreamEvent. Returns null for
 * structurally invalid messages so callers can count and surface them.
 */
export function parseExternalEvent(raw: unknown, fallbackId: string, now = Date.now()): StreamEvent | null {
  if (!isRecord(raw)) return null;
  const entity = typeof raw.entity === 'string' ? raw.entity.trim() : '';
  if (!entity) return null;

  const severity = VALID_SEVERITIES.includes(raw.severity as Severity)
    ? (raw.severity as Severity)
    : null;
  if (!severity) return null;

  const source = VALID_SOURCES.includes(raw.source as EventSource)
    ? (raw.source as EventSource)
    : 'api-gateway';
  const category = VALID_CATEGORIES.includes(raw.category as EventCategory)
    ? (raw.category as EventCategory)
    : fallbackCategory(source);
  const type = VALID_TYPES.includes(raw.type as EventType)
    ? (raw.type as EventType)
    : 'request.completed';

  let timestamp = now;
  if (typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp)) {
    timestamp = raw.timestamp > 1e12 ? Math.round(raw.timestamp) : Math.round(raw.timestamp * 1000);
  } else if (typeof raw.timestamp === 'string') {
    const parsed = Date.parse(raw.timestamp);
    if (Number.isFinite(parsed)) timestamp = parsed;
  }

  const value = typeof raw.value === 'number' && Number.isFinite(raw.value) ? raw.value : 0;
  const metric = typeof raw.metric === 'string' && raw.metric.trim() ? raw.metric.trim().slice(0, 80) : 'value';
  const unit = typeof raw.unit === 'string' ? raw.unit.slice(0, 24) : '';
  const message =
    typeof raw.message === 'string' && raw.message.trim()
      ? raw.message.trim().slice(0, 300)
      : `${entity} reported ${metric}=${value}${unit ? ` ${unit}` : ''}`;

  const payload: StreamEvent['payload'] = {};
  if (isRecord(raw.payload)) {
    let count = 0;
    for (const [key, entry] of Object.entries(raw.payload)) {
      if (count >= 20) break;
      const safeKey = key.slice(0, 48);
      if (
        typeof entry === 'string' ||
        typeof entry === 'number' ||
        typeof entry === 'boolean' ||
        entry === null
      ) {
        payload[safeKey] = typeof entry === 'string' ? entry.slice(0, 200) : entry;
        count += 1;
      }
    }
  }
  payload.origin = 'external-websocket';

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim().slice(0, 80)
        : fallbackId,
    timestamp,
    source,
    category,
    severity,
    type,
    entity: entity.slice(0, 80),
    metric,
    value,
    unit,
    status: 'processed',
    message,
    payload,
  };
}

export interface ExternalStateInfo {
  state: ConnectionState;
  message: string;
  attempt: number;
  maxRetries: number;
  invalidMessages: number;
  connectedAt: number | null;
}

export interface ExternalClientCallbacks {
  onEvent: (event: StreamEvent) => void;
  onState: (info: ExternalStateInfo) => void;
}

/**
 * Optional user-supplied WebSocket adapter. The browser WebSocket API has no
 * transport-level backpressure, so retry, validation and queue limits live here and
 * in the stream provider. No endpoint is contacted unless the user connects one.
 */
export class ExternalStreamClient {
  private socket: WebSocket | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private desiredUrl: string | null = null;
  private manualClose = false;
  private attempt = 0;
  private maxRetries = 5;
  private invalidMessages = 0;
  private connectedAt: number | null = null;
  private eventCounter = 0;
  private disposed = false;

  constructor(private readonly callbacks: ExternalClientCallbacks) {}

  get isConnected(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  connect(url: string, maxRetries = 5): void {
    const validation = validateWebSocketUrl(url);
    if (!validation.ok || !validation.normalized) {
      this.emitState('error', validation.error ?? 'Invalid WebSocket endpoint.');
      return;
    }
    if (this.disposed) return;
    this.closeSocket();
    this.clearRetry();
    this.desiredUrl = validation.normalized;
    this.manualClose = false;
    this.attempt = 0;
    this.maxRetries = Math.max(0, Math.min(10, Math.floor(maxRetries)));
    this.invalidMessages = 0;
    this.connectedAt = null;
    this.openSocket();
  }

  disconnect(): void {
    this.manualClose = true;
    this.desiredUrl = null;
    this.clearRetry();
    this.closeSocket();
    this.attempt = 0;
    this.connectedAt = null;
    this.emitState('paused', 'External source disconnected. Synthetic stream resumed.');
  }

  dispose(): void {
    this.disposed = true;
    this.manualClose = true;
    this.desiredUrl = null;
    this.clearRetry();
    this.closeSocket();
  }

  private openSocket(): void {
    if (!this.desiredUrl) return;
    this.emitState(this.attempt === 0 ? 'connecting' : 'reconnecting', this.attempt === 0 ? 'Opening WebSocket endpoint…' : `Reconnecting (attempt ${this.attempt} of ${this.maxRetries})…`);

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.desiredUrl);
    } catch {
      this.scheduleReconnect('The browser rejected that WebSocket endpoint.');
      return;
    }
    this.socket = socket;

    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.attempt = 0;
      this.connectedAt = Date.now();
      this.emitState('external', 'Connected to external WebSocket source.');
    };
    socket.onmessage = (event: MessageEvent<unknown>) => {
      if (this.socket !== socket) return;
      this.eventCounter += 1;
      let raw: unknown;
      try {
        raw = typeof event.data === 'string' ? JSON.parse(event.data) : null;
      } catch {
        raw = null;
      }
      const parsed = parseExternalEvent(raw, `ext_${Date.now().toString(36)}_${this.eventCounter}`);
      if (!parsed) {
        this.invalidMessages += 1;
        this.emitState('external', `Connected · ${this.invalidMessages} invalid message${this.invalidMessages === 1 ? '' : 's'} ignored.`);
        return;
      }
      this.callbacks.onEvent(parsed);
    };
    socket.onerror = () => {
      // The close handler performs retry/backoff; browsers do not expose error detail.
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.connectedAt = null;
      if (this.manualClose || this.disposed) return;
      this.scheduleReconnect('The WebSocket connection closed.');
    };
  }

  private scheduleReconnect(reason: string): void {
    if (this.manualClose || !this.desiredUrl) return;
    if (this.attempt >= this.maxRetries) {
      this.emitState('error', `${reason} Retry limit reached (${this.maxRetries}).`);
      return;
    }
    this.attempt += 1;
    const baseDelay = Math.min(8000, 500 * 2 ** (this.attempt - 1));
    const jitter = baseDelay * (0.8 + Math.random() * 0.4);
    const seconds = (jitter / 1000).toFixed(1);
    this.emitState(
      'reconnecting',
      `${reason} Retrying in ${seconds}s (attempt ${this.attempt} of ${this.maxRetries}).`,
    );
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.openSocket();
    }, jitter);
  }

  private emitState(state: ConnectionState, message: string): void {
    this.callbacks.onState({
      state,
      message,
      attempt: this.attempt,
      maxRetries: this.maxRetries,
      invalidMessages: this.invalidMessages,
      connectedAt: this.connectedAt,
    });
  }

  private closeSocket(): void {
    if (!this.socket) return;
    const socket = this.socket;
    this.socket = null;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    try {
      socket.close();
    } catch {
      // Socket may already be closing.
    }
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }
}
