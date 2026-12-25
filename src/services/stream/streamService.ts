import {
  MAX_CANDLE_HISTORY,
  STREAM_SEED,
} from '../../domain/catalog';
import { BoundedQueue } from '../../domain/buffers/ringBuffer';
import type {
  AggregatePoint,
  Candle,
  CandleUpdate,
  ConnectionState,
  ExternalConnectionInfo,
  ScenarioId,
  ServiceHistoryPoint,
  StreamEvent,
  StreamMessage,
  StreamSeed,
  StreamUiState,
  StreamWorkerCommand,
} from '../../domain/types';
import {
  ExternalStreamClient,
  validateWebSocketUrl,
  type ExternalStateInfo,
} from './externalClient';

export interface StreamConfig {
  requestedRate: number;
  scenario: ScenarioId;
  uiIntervalMs: number;
  sampleLimit: number;
  seed: number;
}

export interface ConnectExternalResult {
  ok: boolean;
  error?: string;
}

const EMPTY_EXTERNAL: ExternalConnectionInfo = {
  url: null,
  attempt: 0,
  maxRetries: 5,
  invalidMessages: 0,
  received: 0,
  appDropped: 0,
  pending: 0,
  connectedAt: null,
};

const LIVE_HISTORY_LIMIT = 300;
const SERVICE_HISTORY_LIMIT = 240;
const EXTERNAL_PENDING_CAPACITY = 2000;
const EXTERNAL_FLUSH_MS = 100;

const INITIAL_STATE: StreamUiState = {
  ready: false,
  connection: 'connecting',
  connectionMessage: null,
  source: 'simulated',
  seed: null,
  snapshot: null,
  events: [],
  liveHistory: [],
  retainedLimit: 5000,
  external: EMPTY_EXTERNAL,
};

export class StreamService {
  private state: StreamUiState = INITIAL_STATE;
  private readonly listeners = new Set<() => void>();
  private worker: Worker | null = null;
  private config: StreamConfig = {
    requestedRate: 1200,
    scenario: 'normal',
    uiIntervalMs: 200,
    sampleLimit: 20,
    seed: STREAM_SEED,
  };
  private readonly candleBooks = new Map<string, Candle[]>();
  private readonly serviceBooks = new Map<string, ServiceHistoryPoint[]>();
  private readonly externalClient: ExternalStreamClient;
  private externalQueue = new BoundedQueue<StreamEvent>(EXTERNAL_PENDING_CAPACITY, 'drop-oldest');
  private externalFlushTimer: ReturnType<typeof setInterval> | null = null;
  private externalPaused = false;
  private simulatedRunningBeforeExternal = true;
  private disposed = false;

  constructor() {
    this.externalClient = new ExternalStreamClient({
      onEvent: (event) => this.handleExternalEvent(event),
      onState: (info) => this.handleExternalState(info),
    });
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): StreamUiState => this.state;

  start(): void {
    this.disposed = false;
    if (this.worker) {
      this.retryWorker();
      return;
    }
    this.spawnWorker();
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  private setState(patch: Partial<StreamUiState>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  private spawnWorker(): void {
    this.terminateWorker();
    this.setState({ ready: false, connection: 'connecting', connectionMessage: null });
    try {
      const worker = new Worker(new URL('../../workers/stream.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker = worker;
      worker.onmessage = (event: MessageEvent<StreamMessage>) => {
        if (this.worker !== worker) return;
        this.handleWorkerMessage(event.data);
      };
      worker.onerror = () => {
        if (this.worker !== worker) return;
        this.setState({
          connection: 'error',
          connectionMessage:
            'The stream worker stopped unexpectedly. Retry to restart synthetic ingestion.',
        });
      };
      worker.onmessageerror = () => {
        if (this.worker !== worker) return;
        this.setState({
          connection: 'error',
          connectionMessage: 'A malformed message arrived from the stream worker.',
        });
      };
      const command: StreamWorkerCommand = {
        type: 'start',
        seed: this.config.seed,
        requestedRate: this.config.requestedRate,
        scenario: this.config.scenario,
        uiIntervalMs: this.config.uiIntervalMs,
        sampleLimit: this.config.sampleLimit,
        nowMs: Date.now(),
      };
      worker.postMessage(command);
    } catch (error) {
      this.setState({
        connection: 'error',
        connectionMessage:
          error instanceof Error
            ? `Could not start the stream worker: ${error.message}`
            : 'Could not start the stream worker.',
      });
    }
  }

  retryWorker(): void {
    if (this.state.source === 'external') return;
    this.spawnWorker();
  }

  private terminateWorker(): void {
    if (!this.worker) return;
    const worker = this.worker;
    this.worker = null;
    worker.onmessage = null;
    worker.onerror = null;
    worker.onmessageerror = null;
    try {
      worker.postMessage({ type: 'stop' } satisfies StreamWorkerCommand);
    } catch {
      // Worker may already be gone.
    }
    worker.terminate();
  }

  private handleWorkerMessage(message: StreamMessage): void {
    if (!message || typeof message !== 'object') return;
    if (this.state.source === 'external') return;

    if (message.kind === 'error') {
      this.setState({ connection: 'error', connectionMessage: message.message });
      return;
    }

    if (message.kind === 'seed') {
      this.applySeed(message.seed);
      this.setState({ ready: true, seed: message.seed });
      return;
    }

    if (message.kind === 'snapshot') {
      for (const candle of message.frame.candleUpdates) {
        this.mergeCandle(candle);
      }
      this.mergeServiceHistory(message.timestamp, message.frame.services);

      const now = message.frame.aggregate;
      const point: AggregatePoint = {
        t: message.timestamp,
        throughput: message.rates.processed > 0 ? message.rates.processed : now.rps,
        marketIndex: now.marketIndex,
        cpu: now.cpu,
        memory: now.memory,
        latencyP95: now.latencyP95,
        errorRate: now.errorRate,
        networkIn: now.networkIn,
        networkOut: now.networkOut,
      };
      const history = this.state.liveHistory.concat(point);
      if (history.length > LIVE_HISTORY_LIMIT) history.splice(0, history.length - LIVE_HISTORY_LIMIT);

      const events =
        message.events.length > 0
          ? this.appendBounded(this.state.events, message.events, this.state.retainedLimit)
          : this.state.events;

      this.setState({
        ready: true,
        snapshot: message,
        events,
        liveHistory: history,
        connection: message.running ? 'live' : 'paused',
        connectionMessage: message.running
          ? null
          : 'Synthetic ingestion is paused. Resume from the top bar or command palette.',
      });
    }
  }

  private applySeed(seed: StreamSeed): void {
    this.candleBooks.clear();
    for (const [symbol, candles] of Object.entries(seed.candles)) {
      this.candleBooks.set(
        symbol,
        candles.slice(-MAX_CANDLE_HISTORY).map((candle) => ({ ...candle })),
      );
    }
    this.serviceBooks.clear();
  }

  private mergeCandle(update: CandleUpdate): void {
    const book = this.candleBooks.get(update.symbol);
    if (!book) return;
    const { symbol: _symbol, ...candle } = update;
    const last = book[book.length - 1];
    if (!last || candle.time > last.time) {
      book.push({ ...candle });
      if (book.length > MAX_CANDLE_HISTORY) book.splice(0, book.length - MAX_CANDLE_HISTORY);
    } else if (candle.time === last.time) {
      book[book.length - 1] = { ...candle };
    }
  }

  private mergeServiceHistory(
    timestamp: number,
    services: Extract<StreamMessage, { kind: 'snapshot' }>['frame']['services'],
  ): void {
    for (const service of services) {
      const book = this.serviceBooks.get(service.id) ?? [];
      book.push({
        t: timestamp,
        rps: service.rps,
        p50: service.p50Latency,
        p95: service.p95Latency,
        p99: service.p99Latency,
        errorRate: service.errorRate,
        cpu: service.cpu,
        memory: service.memory,
        queueDepth: service.queueDepth,
        networkIn: service.networkIn,
        networkOut: service.networkOut,
      });
      if (book.length > SERVICE_HISTORY_LIMIT) book.splice(0, book.length - SERVICE_HISTORY_LIMIT);
      this.serviceBooks.set(service.id, book);
    }
  }

  private appendBounded(
    existing: readonly StreamEvent[],
    incoming: readonly StreamEvent[],
    limit: number,
  ): StreamEvent[] {
    if (incoming.length === 0) return existing as StreamEvent[];
    const next = existing.concat(incoming);
    if (next.length > limit) next.splice(0, next.length - limit);
    return next;
  }

  getCandles(symbol: string): readonly Candle[] {
    return this.candleBooks.get(symbol) ?? [];
  }

  getServiceHistory(serviceId: string): readonly ServiceHistoryPoint[] {
    return this.serviceBooks.get(serviceId) ?? [];
  }

  pause(): void {
    if (this.state.source === 'external') {
      this.externalPaused = true;
      this.setState({
        connection: 'paused',
        connectionMessage:
          'External stream is paused in the UI. Bounded queue keeps the latest events; overflow is counted.',
      });
      return;
    }
    if (!this.worker || this.state.connection !== 'live') return;
    this.worker.postMessage({ type: 'pause' } satisfies StreamWorkerCommand);
    this.setState({
      connection: 'paused',
      connectionMessage: 'Synthetic ingestion is paused. Resume to continue generating events.',
    });
  }

  resume(): void {
    if (this.state.source === 'external') {
      this.externalPaused = false;
      this.flushExternalQueue();
      const connected = this.externalClient.isConnected;
      this.setState({
        connection: connected ? 'external' : 'reconnecting',
        connectionMessage: connected
          ? 'External WebSocket source active.'
          : 'Waiting for the external WebSocket connection.',
      });
      return;
    }
    if (!this.worker || this.state.connection !== 'paused') return;
    this.worker.postMessage({ type: 'resume' } satisfies StreamWorkerCommand);
    this.setState({
      connection: 'live',
      connectionMessage: null,
    });
  }

  refresh(): void {
    if (this.state.source === 'external') {
      this.flushExternalQueue();
      return;
    }
    this.worker?.postMessage({ type: 'flush' } satisfies StreamWorkerCommand);
  }

  configure(partial: Partial<Pick<StreamConfig, 'requestedRate' | 'scenario' | 'uiIntervalMs' | 'sampleLimit'>>): void {
    const next = { ...this.config, ...partial };
    if (next.requestedRate === this.config.requestedRate && next.scenario === this.config.scenario && next.uiIntervalMs === this.config.uiIntervalMs && next.sampleLimit === this.config.sampleLimit) {
      return;
    }
    const command: StreamWorkerCommand = {
      type: 'configure',
      requestedRate: next.requestedRate,
      scenario: next.scenario,
      uiIntervalMs: next.uiIntervalMs,
      sampleLimit: next.sampleLimit,
    };
    this.config = next;
    this.worker?.postMessage(command);
  }

  setRetainedLimit(limit: number): void {
    const safeLimit = Math.max(500, Math.min(20_000, Math.round(limit)));
    if (safeLimit === this.state.retainedLimit) return;
    const events =
      this.state.events.length > safeLimit
        ? this.state.events.slice(this.state.events.length - safeLimit)
        : this.state.events;
    this.setState({ retainedLimit: safeLimit, events });
  }

  clearEvents(): number {
    const cleared = this.state.events.length;
    this.setState({ events: [] });
    return cleared;
  }

  /** Injects a high-priority event (used by the alert engine on trigger). */
  pushEvent(event: StreamEvent): void {
    if (this.state.source === 'external') return;
    this.setState({
      events: this.appendBounded(this.state.events, [event], this.state.retainedLimit),
    });
  }

  retryExternal(): void {
    const url = this.state.external.url;
    if (!url || this.state.source !== 'external') return;
    this.externalQueue.clear();
    this.externalClient.connect(url, this.state.external.maxRetries);
  }

  connectExternal(rawUrl: string, maxRetries = 5): ConnectExternalResult {
    const validation = validateWebSocketUrl(rawUrl);
    if (!validation.ok || !validation.normalized) {
      return { ok: false, error: validation.error ?? 'Invalid WebSocket endpoint.' };
    }
    if (this.disposed) return { ok: false, error: 'Stream service has been disposed.' };

    this.simulatedRunningBeforeExternal = this.state.connection !== 'paused';
    this.worker?.postMessage({ type: 'pause' } satisfies StreamWorkerCommand);
    this.externalQueue.clear();
    this.externalPaused = false;
    this.startExternalFlushTimer();
    this.setState({
      source: 'external',
      connection: 'connecting',
      connectionMessage: 'Opening external WebSocket endpoint…',
      external: {
        ...EMPTY_EXTERNAL,
        url: validation.normalized,
        maxRetries: Math.max(0, Math.min(10, maxRetries)),
      },
    });
    this.externalClient.connect(validation.normalized, maxRetries);
    return { ok: true };
  }

  disconnectExternal(): void {
    this.externalClient.disconnect();
    this.stopExternalFlushTimer();
    this.externalPaused = false;
    const buffered = this.externalQueue.drain();
    this.externalQueue = new BoundedQueue<StreamEvent>(EXTERNAL_PENDING_CAPACITY, 'drop-oldest');
    const events =
      buffered.length > 0
        ? this.appendBounded(this.state.events, buffered, this.state.retainedLimit)
        : this.state.events;

    if (this.simulatedRunningBeforeExternal) {
      this.worker?.postMessage({ type: 'resume' } satisfies StreamWorkerCommand);
    }
    this.setState({
      source: 'simulated',
      connection: this.simulatedRunningBeforeExternal ? 'live' : 'paused',
      connectionMessage: null,
      events,
      external: EMPTY_EXTERNAL,
    });
  }

  private startExternalFlushTimer(): void {
    this.stopExternalFlushTimer();
    this.externalFlushTimer = setInterval(() => this.flushExternalQueue(), EXTERNAL_FLUSH_MS);
  }

  private stopExternalFlushTimer(): void {
    if (this.externalFlushTimer !== null) {
      clearInterval(this.externalFlushTimer);
      this.externalFlushTimer = null;
    }
  }

  private flushExternalQueue(): void {
    if (this.state.source !== 'external' || this.externalPaused) return;
    const pending = this.externalQueue.drain();
    if (pending.length === 0) return;
    const events = this.appendBounded(this.state.events, pending, this.state.retainedLimit);
    this.setState({
      events,
      external: { ...this.state.external, pending: 0 },
    });
  }

  private handleExternalEvent(event: StreamEvent): void {
    if (this.state.source !== 'external') return;
    const result = this.externalQueue.offer(event);
    const dropped = result === 'accepted' ? 0 : 1;
    this.setState({
      external: {
        ...this.state.external,
        received: this.state.external.received + 1,
        appDropped: this.state.external.appDropped + dropped,
        pending: this.externalQueue.size,
      },
    });
  }

  private handleExternalState(info: ExternalStateInfo): void {
    if (this.state.source !== 'external') return;
    if (info.state === 'paused') return;
    let connection: ConnectionState = info.state;
    if (this.externalPaused && (info.state === 'external' || info.state === 'reconnecting')) {
      connection = 'paused';
    }
    this.setState({
      connection,
      connectionMessage: info.message,
      external: {
        ...this.state.external,
        attempt: info.attempt,
        maxRetries: info.maxRetries,
        invalidMessages: info.invalidMessages,
        connectedAt: info.connectedAt,
      },
    });
  }

  dispose(): void {
    this.disposed = true;
    this.stopExternalFlushTimer();
    this.externalClient.disconnect();
    this.terminateWorker();
    if (this.state.source === 'external') {
      this.state = { ...this.state, source: 'simulated', external: EMPTY_EXTERNAL };
    }
  }
}
