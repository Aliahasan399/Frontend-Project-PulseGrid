import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  Clipboard,
  Columns3,
  Filter,
  History,
  Info,
  Pause,
  Play,
  Radio,
  Save,
  Search,
  Trash2,
  Unplug,
  X,
} from 'lucide-react';
import { Modal, SideDrawer } from '../../components/ui/Overlays';
import {
  Badge,
  Button,
  EmptyState,
  Panel,
  SeverityBadge,
} from '../../components/ui/Primitives';
import { INSTRUMENTS, SERVICES } from '../../domain/catalog';
import type {
  EventSource,
  EventTimeWindow,
  EventType,
  SavedFilter,
  Severity,
  StreamEvent,
} from '../../domain/types';
import { buildEventsCsv, buildEventsJson } from '../../services/export/exporters';
import { validateWebSocketUrl } from '../../services/stream/externalClient';
import { downloadCsv, downloadJson, timestampSlug } from '../../utils/download';
import { SEVERITY_ORDER } from '../../services/storage/preferences';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStream, useStreamService } from '../../stores/StreamProvider';
import { useToast } from '../../stores/ToastContext';
import { clamp } from '../../utils/math';
import { cx } from '../../utils/cn';
import { formatDateTime, formatNumber, formatRate, formatTime } from '../../utils/format';
import { randomToken } from '../../utils/random';
import './stream-explorer.css';

type ColumnId = 'timestamp' | 'severity' | 'source' | 'type' | 'entity' | 'message' | 'value' | 'status' | 'id';
type SortMode = 'newest' | 'oldest' | 'severity' | 'value';

interface ColumnDefinition {
  id: ColumnId;
  label: string;
  min: number;
  max: number;
  defaultWidth: number;
  align?: 'right';
}

const COLUMNS: ColumnDefinition[] = [
  { id: 'timestamp', label: 'Time', min: 82, max: 180, defaultWidth: 86 },
  { id: 'severity', label: 'Severity', min: 74, max: 120, defaultWidth: 80 },
  { id: 'source', label: 'Source', min: 86, max: 170, defaultWidth: 98 },
  { id: 'type', label: 'Type', min: 108, max: 220, defaultWidth: 134 },
  { id: 'entity', label: 'Entity', min: 86, max: 180, defaultWidth: 112 },
  { id: 'message', label: 'Message', min: 180, max: 620, defaultWidth: 280 },
  { id: 'value', label: 'Value', min: 80, max: 150, defaultWidth: 92, align: 'right' },
  { id: 'status', label: 'Status', min: 80, max: 120, defaultWidth: 88 },
  { id: 'id', label: 'Event ID', min: 96, max: 160, defaultWidth: 112 },
];

const DEFAULT_WIDTHS: Record<ColumnId, number> = COLUMNS.reduce(
  (accumulator, column) => ({ ...accumulator, [column.id]: column.defaultWidth }),
  {} as Record<ColumnId, number>,
);
const DEFAULT_VISIBLE: Record<ColumnId, boolean> = {
  ...COLUMNS.reduce(
    (accumulator, column) => ({ ...accumulator, [column.id]: true }),
    {} as Record<ColumnId, boolean>,
  ),
  // Event ID stays available as an optional column; it is always visible in the detail drawer.
  id: false,
};

const SEVERITIES: Severity[] = ['debug', 'info', 'warn', 'error', 'critical'];
const SOURCES: EventSource[] = ['market-sim', 'infra-agent', 'api-gateway', 'alert-engine', 'scheduler'];
const EVENT_TYPES: EventType[] = [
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
const TIME_WINDOWS: Array<{ value: EventTimeWindow; label: string; ms: number | null }> = [
  { value: '15s', label: 'Last 15s', ms: 15_000 },
  { value: '1m', label: 'Last 1m', ms: 60_000 },
  { value: '5m', label: 'Last 5m', ms: 300_000 },
  { value: 'all', label: 'All retained', ms: null },
];
const SORT_OPTIONS: Array<{ value: SortMode; label: string }> = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'severity', label: 'Severity high → low' },
  { value: 'value', label: 'Numeric value high → low' },
];

function filterEvents(
  events: readonly StreamEvent[],
  filters: {
    search: string;
    severity: Severity | 'all';
    source: EventSource | 'all';
    type: EventType | 'all';
    windowMs: number | null;
    sort: SortMode;
    now: number;
  },
): StreamEvent[] {
  const query = filters.search.trim().toLowerCase();
  const cutoff = filters.windowMs === null ? null : filters.now - filters.windowMs;
  const matched = events.filter((event) => {
    if (cutoff !== null && event.timestamp < cutoff) return false;
    if (filters.severity !== 'all' && event.severity !== filters.severity) return false;
    if (filters.source !== 'all' && event.source !== filters.source) return false;
    if (filters.type !== 'all' && event.type !== filters.type) return false;
    if (!query) return true;
    return `${event.id} ${event.entity} ${event.type} ${event.source} ${event.category} ${event.severity} ${event.message} ${event.metric} ${event.value} ${event.unit}`
      .toLowerCase()
      .includes(query);
  });
  matched.sort((a, b) => {
    switch (filters.sort) {
      case 'oldest':
        return a.timestamp - b.timestamp || a.id.localeCompare(b.id);
      case 'severity':
        return SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity] || b.timestamp - a.timestamp;
      case 'value':
        return b.value - a.value || b.timestamp - a.timestamp;
      case 'newest':
      default:
        return b.timestamp - a.timestamp || b.id.localeCompare(a.id);
    }
  });
  return matched;
}

function formatEventValue(event: StreamEvent): string {
  const value = Math.abs(event.value) >= 1000 ? formatNumber(event.value, 0) : formatNumber(event.value, Math.abs(event.value) < 10 ? 2 : 1);
  if (event.unit === 'USD') return `$${formatNumber(event.value, 2)}`;
  if (event.unit === '%') return `${value}%`;
  return event.unit ? `${value} ${event.unit}` : value;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

export default function StreamExplorerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { preferences, updatePreferences } = usePreferences();
  const { pushToast } = useToast();
  const stream = useStream();
  const streamService = useStreamService();

  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [severity, setSeverity] = useState<Severity | 'all'>('all');
  const [source, setSource] = useState<EventSource | 'all'>('all');
  const [type, setType] = useState<EventType | 'all'>('all');
  const [timeWindow, setTimeWindow] = useState<EventTimeWindow>('all');
  const [sort, setSort] = useState<SortMode>('newest');
  const [visibleColumns, setVisibleColumns] = useState<Record<ColumnId, boolean>>(DEFAULT_VISIBLE);
  const [columnWidths, setColumnWidths] = useState<Record<ColumnId, number>>(DEFAULT_WIDTHS);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [followLive, setFollowLive] = useState(true);
  const [clearOpen, setClearOpen] = useState(false);
  const [saveFilterOpen, setSaveFilterOpen] = useState(false);
  const [filterName, setFilterName] = useState('');
  const [filterError, setFilterError] = useState<string | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [wsUrl, setWsUrl] = useState('ws://localhost:8787/stream');
  const [wsRetries, setWsRetries] = useState('5');
  const [wsError, setWsError] = useState<string | null>(null);

  const parentRef = useRef<HTMLDivElement | null>(null);
  const selectedEventId = searchParams.get('event');
  const selectedEvent = selectedEventId
    ? stream.events.find((event) => event.id === selectedEventId) ?? null
    : null;
  const externalMode = stream.source === 'external';

  useEffect(() => {
    const queryParam = searchParams.get('q');
    if (queryParam !== null) setSearch(queryParam);
  }, [searchParams]);

  useEffect(() => {
    if (selectedEventId) setFollowLive(false);
  }, [selectedEventId]);

  const now = stream.snapshot?.timestamp ?? Date.now();
  const windowMs = TIME_WINDOWS.find((option) => option.value === timeWindow)?.ms ?? null;
  const filtered = useMemo(
    () => filterEvents(stream.events, { search, severity, source, type, windowMs, sort, now }),
    // `now` moves with every snapshot; that is the intended filter clock.
    [stream.events, search, severity, source, type, windowMs, sort, now],
  );

  const rowHeight = preferences.density === 'compact' ? 32 : 38;
  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 14,
  });

  useEffect(() => {
    rowVirtualizer.measure();
  }, [rowHeight, rowVirtualizer]);

  const visibleDefs = COLUMNS.filter((column) => visibleColumns[column.id]);
  const gridTemplate = `36px ${visibleDefs.map((column) => `${columnWidths[column.id]}px`).join(' ')} 60px`;

  const scrollToLatest = useCallback(() => {
    const parent = parentRef.current;
    if (!parent) return;
    parent.scrollTop = parent.scrollHeight;
    setFollowLive(true);
  }, []);

  useEffect(() => {
    if (!followLive || sort !== 'newest' || selectedEventId) return;
    const parent = parentRef.current;
    if (parent) parent.scrollTop = parent.scrollHeight;
  }, [filtered.length, followLive, selectedEventId, sort]);

  const handleScroll = () => {
    const parent = parentRef.current;
    if (!parent || sort !== 'newest' || selectedEventId) return;
    const distanceFromBottom = parent.scrollHeight - parent.scrollTop - parent.clientHeight;
    const atBottom = distanceFromBottom < 44;
    if (atBottom !== followLive) setFollowLive(atBottom);
  };

  const openEvent = (id: string) => {
    setFollowLive(false);
    setSearchParams({ event: id }, { replace: true });
  };

  const closeEvent = () => {
    setSearchParams({}, { replace: true });
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFilteredSelected = filtered.length > 0 && filtered.every((event) => selectedIds.has(event.id));
  const toggleSelectAll = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allFilteredSelected) {
        for (const event of filtered) next.delete(event.id);
      } else {
        for (const event of filtered) next.add(event.id);
      }
      return next;
    });
  };
  const selectedEvents = stream.events.filter((event) => selectedIds.has(event.id));

  const activeFilterCount =
    (search.trim() ? 1 : 0) + (severity !== 'all' ? 1 : 0) + (source !== 'all' ? 1 : 0) + (type !== 'all' ? 1 : 0) + (timeWindow !== 'all' ? 1 : 0);
  const clearFilters = () => {
    setSearch('');
    setSeverity('all');
    setSource('all');
    setType('all');
    setTimeWindow('all');
  };

  const exportSelected = (format: 'csv' | 'json') => {
    if (selectedEvents.length === 0) {
      pushToast({ title: 'Nothing selected', message: 'Tick events or use the header checkbox before exporting.', tone: 'warning' });
      return;
    }
    const base = `pulsegrid-events-selected-${timestampSlug()}`;
    try {
      if (format === 'csv') downloadCsv(`${base}.csv`, buildEventsCsv(selectedEvents));
      else downloadJson(`${base}.json`, JSON.parse(buildEventsJson(selectedEvents)));
      pushToast({ title: `Exported ${selectedEvents.length} selected event${selectedEvents.length === 1 ? '' : 's'}`, message: `Local ${format.toUpperCase()} download generated.`, tone: 'success' });
    } catch {
      pushToast({ title: 'Export failed', message: 'The browser could not generate the download.', tone: 'error' });
    }
  };

  const exportFiltered = (format: 'csv' | 'json') => {
    if (filtered.length === 0) {
      pushToast({ title: 'No filtered events to export', tone: 'warning' });
      return;
    }
    const base = `pulsegrid-events-filtered-${timestampSlug()}`;
    try {
      if (format === 'csv') downloadCsv(`${base}.csv`, buildEventsCsv(filtered));
      else downloadJson(`${base}.json`, JSON.parse(buildEventsJson(filtered)));
      pushToast({ title: `Exported ${filtered.length.toLocaleString('en-US')} filtered event${filtered.length === 1 ? '' : 's'}`, message: `Local ${format.toUpperCase()} download generated (${selectedIds.size} selected events untouched).`, tone: 'success' });
    } catch {
      pushToast({ title: 'Export failed', message: 'The browser could not generate the download.', tone: 'error' });
    }
  };

  const saveFilter = () => {
    const name = filterName.trim();
    if (name.length < 2) {
      setFilterError('Give the saved filter a name of at least 2 characters.');
      return;
    }
    if (preferences.savedFilters.length >= 20) {
      setFilterError('Saved filter limit reached (20). Delete one before adding another.');
      return;
    }
    const saved: SavedFilter = {
      id: randomToken('flt'),
      name: name.slice(0, 48),
      search: search.slice(0, 120),
      severity,
      source,
      type,
      timeWindow,
    };
    updatePreferences((current) => ({ ...current, savedFilters: [saved, ...current.savedFilters] }));
    setSaveFilterOpen(false);
    setFilterName('');
    setFilterError(null);
    pushToast({ title: `Saved filter · ${saved.name}`, message: 'Apply it any time from the saved filter row.', tone: 'success' });
  };

  const applySavedFilter = (saved: SavedFilter) => {
    setSearch(saved.search);
    setSeverity(saved.severity);
    setSource(saved.source);
    setType(saved.type);
    setTimeWindow(saved.timeWindow);
    setSaveFilterOpen(false);
    pushToast({ title: `Applied filter · ${saved.name}`, tone: 'info', durationMs: 2000 });
  };

  const deleteSavedFilter = (id: string) => {
    updatePreferences((current) => ({ ...current, savedFilters: current.savedFilters.filter((filter) => filter.id !== id) }));
    pushToast({ title: 'Saved filter removed', tone: 'info', durationMs: 2000 });
  };

  const toggleColumn = (id: ColumnId, visible: boolean) => {
    setVisibleColumns((current) => {
      const next = { ...current, [id]: visible };
      const visibleCount = Object.values(next).filter(Boolean).length;
      if (visibleCount === 0) {
        pushToast({ title: 'Keep at least one column visible', tone: 'warning', durationMs: 2200 });
        return current;
      }
      return next;
    });
  };

  const startResize = (event: React.PointerEvent<HTMLSpanElement>, column: ColumnDefinition) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = columnWidths[column.id];
    const handleMove = (moveEvent: PointerEvent) => {
      const next = clamp(startWidth + (moveEvent.clientX - startX), column.min, column.max);
      setColumnWidths((current) => ({ ...current, [column.id]: Math.round(next) }));
    };
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const connectExternal = () => {
    const validation = validateWebSocketUrl(wsUrl);
    if (!validation.ok) {
      setWsError(validation.error ?? 'Invalid endpoint.');
      return;
    }
    const retries = clamp(Number(wsRetries) || 0, 0, 10);
    const result = streamService.connectExternal(wsUrl, retries);
    if (!result.ok) {
      setWsError(result.error ?? 'Could not open the endpoint.');
      return;
    }
    setWsError(null);
    setConnectOpen(false);
    pushToast({ title: 'Connecting external WebSocket', message: 'Synthetic ingestion is paused while the external source is active.', tone: 'info' });
  };

  const external = stream.external;
  const snapshot = stream.snapshot;
  const externalStats = externalMode;

  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">PulseGrid <span className="sep">/</span> Stream Explorer</p>
          <h1 className="page-title">Stream Explorer</h1>
          <p className="page-sub">
            A virtualised view over the bounded event sample delivered by the worker. Filter, inspect, save views and export
            without ever mounting thousands of rows in the DOM.
          </p>
        </div>
        <div className="page-head-actions">
          <span className={cx('status-pill', stream.connection === 'live' && 'is-live', stream.connection === 'paused' && 'is-paused', externalMode && stream.connection === 'external' && 'is-external', stream.connection === 'error' && 'is-error')}>
            <span className="live-dot" aria-hidden="true" />
            {externalMode ? 'External source' : stream.connection === 'live' ? 'Simulated live' : stream.connection}
          </span>
          <Button size="sm" icon={externalMode ? Unplug : Radio} onClick={() => { setWsError(null); setConnectOpen(true); }}>
            {externalMode ? 'Manage WebSocket' : 'Connect WebSocket'}
          </Button>
          <Button
            size="sm"
            variant={stream.connection === 'paused' ? 'primary' : 'secondary'}
            icon={stream.connection === 'paused' ? Play : Pause}
            onClick={() => (stream.connection === 'paused' ? streamService.resume() : streamService.pause())}
          >
            {stream.connection === 'paused' ? 'Resume' : 'Pause'}
          </Button>
        </div>
      </header>

      {externalMode ? (
        <div className={cx('banner', stream.connection === 'error' ? 'banner-critical' : stream.connection === 'paused' ? 'banner-warning' : 'banner-info')} role="status">
          <Info size={15} aria-hidden="true" />
          <div className="grow">
            <strong>External WebSocket mode · {external.url}</strong>
            <div>
              {stream.connectionMessage ?? 'Waiting for endpoint state.'} Received {external.received.toLocaleString('en-US')} valid events ·{' '}
              {external.invalidMessages} invalid ignored · {external.appDropped} dropped by bounded UI queue · {external.pending} pending.
              The browser WebSocket API has no transport backpressure; overload protection is application-level only.
            </div>
            <div className="banner-actions">
              {stream.connection === 'error' ? <Button size="sm" onClick={() => streamService.retryExternal()}>Retry connection</Button> : null}
              <Button size="sm" variant="ghost" onClick={() => { streamService.disconnectExternal(); pushToast({ title: 'External source disconnected', message: 'Synthetic stream resumed.', tone: 'info' }); }}>
                Disconnect &amp; resume simulation
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="banner" role="note">
          <Info size={15} aria-hidden="true" />
          <div>
            <strong>Sampled event transfer, honest counters.</strong> The worker processes every generated event but forwards only a
            bounded sample to the UI thread. Generated, delivered, coalesced and dropped counters are reported separately.
          </div>
        </div>
      )}

      <div className="stream-stats" aria-label="Stream processing counters">
        <div className="stream-stat">
          <span className="eyebrow">Retained · filtered</span>
          <strong className="mono">{formatNumber(filtered.length, 0)} <span className="muted">/ {formatNumber(stream.events.length, 0)}</span></strong>
          <small>buffer cap {formatNumber(stream.retainedLimit, 0)}</small>
        </div>
        {externalStats ? (
          <>
            <div className="stream-stat"><span className="eyebrow">External received</span><strong className="mono">{formatNumber(external.received, 0)}</strong><small>valid normalised events</small></div>
            <div className="stream-stat"><span className="eyebrow">Invalid ignored</span><strong className={cx('mono', external.invalidMessages > 0 && 'tone-warning')}>{formatNumber(external.invalidMessages, 0)}</strong><small>malformed payloads dropped</small></div>
            <div className="stream-stat"><span className="eyebrow">App-queue drops</span><strong className={cx('mono', external.appDropped > 0 && 'tone-critical')}>{formatNumber(external.appDropped, 0)}</strong><small>drop-oldest at 2,000 pending</small></div>
            <div className="stream-stat"><span className="eyebrow">Queue pending</span><strong className="mono">{formatNumber(external.pending, 0)}</strong><small>flushed every 100 ms</small></div>
            <div className="stream-stat"><span className="eyebrow">Connection</span><strong className="mono">{stream.connection}</strong><small>attempt {external.attempt}/{external.maxRetries}</small></div>
          </>
        ) : snapshot ? (
          <>
            <div className="stream-stat"><span className="eyebrow">Generated/s</span><strong className="mono">{formatRate(snapshot.rates.generated, 0)}</strong><small>requested {formatNumber(snapshot.requestedRate, 0)}/s</small></div>
            <div className="stream-stat"><span className="eyebrow">Processed/s</span><strong className="mono">{formatRate(snapshot.rates.processed, 0)}</strong><small>{formatNumber(snapshot.counters.processed, 0)} total processed</small></div>
            <div className="stream-stat"><span className="eyebrow">Delivered/s</span><strong className="mono">{formatRate(snapshot.rates.received, 0)}</strong><small>{snapshot.sampleCount} sampled this snapshot</small></div>
            <div className="stream-stat"><span className="eyebrow">Coalesced</span><strong className="mono">{formatNumber(snapshot.counters.coalesced, 0)}</strong><small>folded into aggregates</small></div>
            <div className="stream-stat"><span className="eyebrow">Dropped</span><strong className={cx('mono', snapshot.counters.dropped > 0 && 'tone-critical')}>{formatNumber(snapshot.counters.dropped, 0)}</strong><small>buffer {Math.round(snapshot.bufferUtilization * 100)}% utilized</small></div>
          </>
        ) : (
          <div className="stream-stat"><span className="eyebrow">Worker</span><strong className="mono">Starting…</strong><small>waiting for first snapshot</small></div>
        )}
      </div>

      <Panel className="stream-panel" flush>
        <div className="stream-toolbar">
          <div className="stream-toolbar-row">
            <div className="input-wrap stream-search">
              <Search size={14} aria-hidden="true" />
              <input
                className="input input-sm"
                type="search"
                placeholder="Search entity, message, type, ID, value…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Search retained events"
              />
            </div>
            <div className="stream-filter-grid">
              <label className="sr-only" htmlFor="stream-severity">Severity filter</label>
              <select id="stream-severity" className="select input-sm" value={severity} onChange={(event) => setSeverity(event.target.value as Severity | 'all')}>
                <option value="all">All severities</option>
                {SEVERITIES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              <label className="sr-only" htmlFor="stream-source">Source filter</label>
              <select id="stream-source" className="select input-sm" value={source} onChange={(event) => setSource(event.target.value as EventSource | 'all')}>
                <option value="all">All sources</option>
                {SOURCES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              <label className="sr-only" htmlFor="stream-type">Event type filter</label>
              <select id="stream-type" className="select input-sm" value={type} onChange={(event) => setType(event.target.value as EventType | 'all')}>
                <option value="all">All event types</option>
                {EVENT_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
              <label className="sr-only" htmlFor="stream-window">Time window filter</label>
              <select id="stream-window" className="select input-sm" value={timeWindow} onChange={(event) => setTimeWindow(event.target.value as EventTimeWindow)}>
                {TIME_WINDOWS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              <label className="sr-only" htmlFor="stream-sort">Sort events</label>
              <select id="stream-sort" className="select input-sm" value={sort} onChange={(event) => setSort(event.target.value as SortMode)}>
                {SORT_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </div>
          </div>
          <div className="stream-toolbar-row stream-toolbar-actions">
            <div className="btn-group">
              <Button size="sm" icon={Save} onClick={() => { setFilterName(''); setFilterError(null); setSaveFilterOpen(true); }}>
                Save filter {activeFilterCount > 0 ? <span className="count-badge" style={{ background: 'var(--surface-3)', color: 'var(--text-secondary)' }}>{activeFilterCount}</span> : null}
              </Button>
              {activeFilterCount > 0 ? <Button size="sm" variant="ghost" icon={X} onClick={clearFilters}>Clear filters</Button> : null}
              <details className="dropdown">
                <summary className="btn btn-sm"><Columns3 size={13} aria-hidden="true" /> Columns <ChevronDown size={12} aria-hidden="true" /></summary>
                <div className="dropdown-panel">
                  <div className="dropdown-title">Visible columns</div>
                  {COLUMNS.map((column) => (
                    <label className="checkbox dropdown-check" key={column.id}>
                      <input type="checkbox" checked={visibleColumns[column.id]} onChange={(event) => toggleColumn(column.id, event.target.checked)} />
                      <span>{column.label}</span>
                    </label>
                  ))}
                  <button type="button" className="link-btn dropdown-reset" onClick={() => { setColumnWidths(DEFAULT_WIDTHS); setVisibleColumns(DEFAULT_VISIBLE); }}>Reset columns</button>
                </div>
              </details>
            </div>
            <div className="btn-group">
              <Button size="sm" icon={ArrowDownToLine} disabled={selectedIds.size === 0} onClick={() => exportSelected('csv')}>Selected CSV</Button>
              <Button size="sm" icon={ArrowDownToLine} disabled={selectedIds.size === 0} onClick={() => exportSelected('json')}>Selected JSON</Button>
              <Button size="sm" icon={ArrowDownToLine} disabled={filtered.length === 0} onClick={() => exportFiltered('csv')}>Filtered CSV</Button>
              <Button size="sm" icon={ArrowDownToLine} disabled={filtered.length === 0} onClick={() => exportFiltered('json')}>Filtered JSON</Button>
              <Button size="sm" variant="danger" icon={Trash2} disabled={stream.events.length === 0} onClick={() => setClearOpen(true)}>Clear history</Button>
            </div>
          </div>
          {preferences.savedFilters.length > 0 ? (
            <div className="saved-row" aria-label="Saved filters">
              <span className="eyebrow"><Filter size={11} aria-hidden="true" style={{ display: 'inline', marginRight: 4 }} />Saved views</span>
              <div className="chip-row">
                {preferences.savedFilters.map((saved) => (
                  <span className="chip chip-removable" key={saved.id}>
                    <button type="button" className="saved-apply" onClick={() => applySavedFilter(saved)} title={`Apply ${saved.name}`} style={{ border: 0, background: 'transparent', color: 'inherit', fontSize: 'inherit', fontWeight: 'inherit', padding: '0 2px' }}>
                      {saved.name}
                    </button>
                    <button type="button" aria-label={`Delete saved filter ${saved.name}`} onClick={() => deleteSavedFilter(saved.id)}>
                      <X size={11} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="stream-table-shell">
          <div
            ref={parentRef}
            className="stream-scroll"
            onScroll={handleScroll}
            role="table"
            aria-label="Retained event stream"
            aria-rowcount={filtered.length + 1}
            aria-colcount={visibleDefs.length + 2}
            tabIndex={0}
          >
            <div className="stream-grid stream-head" style={{ gridTemplateColumns: gridTemplate }} role="row">
              <div className="stream-cell stream-check" role="columnheader">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleSelectAll}
                  aria-label={allFilteredSelected ? 'Deselect all filtered events' : 'Select all filtered events'}
                  disabled={filtered.length === 0}
                />
              </div>
              {visibleDefs.map((column) => (
                <div key={column.id} className={cx('stream-cell stream-th', column.align === 'right' && 'is-right')} role="columnheader" aria-sort={column.id === 'timestamp' && sort === 'newest' ? 'descending' : column.id === 'timestamp' && sort === 'oldest' ? 'ascending' : 'none'}>
                  <span>{column.label}</span>
                  <span
                    className="col-resizer"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`Resize ${column.label} column`}
                    onPointerDown={(event) => startResize(event, column)}
                  />
                </div>
              ))}
              <div className="stream-cell stream-th" role="columnheader"><span className="sr-only">Inspect</span></div>
            </div>

            {filtered.length === 0 ? (
              <div className="stream-empty">
                <EmptyState
                  icon={Search}
                  title={stream.events.length === 0 ? 'No retained events yet' : 'No events match these filters'}
                  description={
                    stream.events.length === 0
                      ? stream.connection === 'paused'
                        ? 'Ingestion is paused. Resume the stream to collect a sample of events.'
                        : 'The worker will deliver sampled events on its next snapshot.'
                      : 'Adjust the search text, severity, source, type or time window. Saved filters are reusable.'
                  }
                  action={activeFilterCount > 0 ? <Button size="sm" onClick={clearFilters}>Clear filters</Button> : undefined}
                />
              </div>
            ) : (
              <div className="stream-body" style={{ height: `${rowVirtualizer.getTotalSize()}px` }} role="rowgroup">
                {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                  const event = filtered[virtualRow.index];
                  if (!event) return null;
                  const selected = selectedIds.has(event.id);
                  const inspected = selectedEventId === event.id;
                  return (
                    <div
                      key={event.id}
                      className={cx('stream-grid', 'stream-row', selected && 'is-selected', inspected && 'is-inspected')}
                      style={{ transform: `translateY(${virtualRow.start}px)`, height: `${virtualRow.size}px`, gridTemplateColumns: gridTemplate }}
                      role="row"
                      aria-rowindex={virtualRow.index + 2}
                    >
                      <div className="stream-cell stream-check" role="cell">
                        <input type="checkbox" checked={selected} onChange={() => toggleSelected(event.id)} aria-label={`Select event ${event.id}`} />
                      </div>
                      {visibleDefs.map((column) => {
                        if (column.id === 'timestamp') return <div key={column.id} className="stream-cell mono" role="cell" title={formatDateTime(event.timestamp)}>{formatTime(event.timestamp)}</div>;
                        if (column.id === 'severity') return <div key={column.id} className="stream-cell" role="cell"><SeverityBadge severity={event.severity} /></div>;
                        if (column.id === 'source') return <div key={column.id} className="stream-cell mono stream-muted" role="cell">{event.source}</div>;
                        if (column.id === 'type') return <div key={column.id} className="stream-cell mono stream-type" role="cell" title={event.type}>{event.type}</div>;
                        if (column.id === 'entity') return <div key={column.id} className="stream-cell mono stream-entity" role="cell" title={event.entity}>{event.entity}</div>;
                        if (column.id === 'message') return <div key={column.id} className="stream-cell stream-message" role="cell" title={event.message}>{event.message}</div>;
                        if (column.id === 'value') return <div key={column.id} className="stream-cell mono is-right" role="cell">{formatEventValue(event)}</div>;
                        if (column.id === 'status') return (
                          <div key={column.id} className="stream-cell" role="cell">
                            <Badge tone={event.status === 'processed' ? 'success' : event.status === 'sampled' ? 'info' : event.status === 'dropped' ? 'critical' : 'neutral'}>{event.status}</Badge>
                          </div>
                        );
                        return <div key={column.id} className="stream-cell mono stream-id" role="cell" title={event.id}>{event.id}</div>;
                      })}
                      <div className="stream-cell stream-open" role="cell">
                        <button type="button" className="link-btn" onClick={() => openEvent(event.id)} aria-label={`Inspect event ${event.id}`}>Inspect</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          {followLive && sort === 'newest' && !selectedEventId ? (
            <span className="stream-following"><span className="live-dot" aria-hidden="true" /> Following live</span>
          ) : (
            <button type="button" className="stream-jump" onClick={scrollToLatest}>
              <ArrowDownToLine size={13} aria-hidden="true" /> Jump to latest
            </button>
          )}
        </div>
        <div className="stream-foot">
          <span>Rendered rows: {Math.min(rowVirtualizer.getVirtualItems().length, filtered.length)} of {formatNumber(filtered.length, 0)} filtered · {formatNumber(stream.events.length, 0)} retained</span>
          <span className="mono">Row height {rowHeight}px · virtualised with @tanstack/react-virtual</span>
        </div>
      </Panel>

      <SideDrawer
        open={selectedEvent !== null}
        onClose={closeEvent}
        width="wide"
        eyebrow={selectedEvent ? `Event · ${selectedEvent.id}` : 'Event'}
        title={selectedEvent?.type ?? 'Event detail'}
        description={selectedEvent?.message}
        footer={
          selectedEvent ? (
            <>
              <Button variant="ghost" onClick={closeEvent}>Close</Button>
              <Button
                icon={Clipboard}
                onClick={async () => {
                  const ok = await copyText(JSON.stringify(selectedEvent, null, 2));
                  pushToast({ title: ok ? 'Event JSON copied' : 'Copy unavailable', message: ok ? selectedEvent.id : 'Clipboard access was blocked by the browser.', tone: ok ? 'success' : 'warning' });
                }}
              >
                Copy JSON
              </Button>
            </>
          ) : null
        }
      >
        {selectedEvent ? (
          <div className="event-detail">
            <div className="row row-wrap">
              <SeverityBadge severity={selectedEvent.severity} />
              <Badge tone="neutral">{selectedEvent.source}</Badge>
              <Badge tone="neutral">{selectedEvent.category}</Badge>
              <Badge tone={selectedEvent.status === 'processed' ? 'success' : 'info'}>{selectedEvent.status}</Badge>
            </div>
            <dl className="event-detail-grid">
              <div><dt>Event ID</dt><dd className="mono">{selectedEvent.id}</dd></div>
              <div><dt>Timestamp</dt><dd className="mono">{formatDateTime(selectedEvent.timestamp)}</dd></div>
              <div><dt>Entity</dt><dd className="mono">{selectedEvent.entity}</dd></div>
              <div><dt>Metric</dt><dd className="mono">{selectedEvent.metric}</dd></div>
              <div><dt>Value</dt><dd className="mono">{formatNumber(selectedEvent.value, 2)} {selectedEvent.unit}</dd></div>
              <div><dt>Processing status</dt><dd className="mono">{selectedEvent.status}</dd></div>
            </dl>
            <div className="event-detail-actions">
              {SERVICES.some((service) => service.id === selectedEvent.entity) ? (
                <Link to={`/infrastructure/${selectedEvent.entity}`} className="btn btn-sm btn-outline" onClick={closeEvent}>Open service</Link>
              ) : null}
              {INSTRUMENTS.some((instrument) => instrument.symbol === selectedEvent.entity) ? (
                <Link to={`/markets?symbol=${selectedEvent.entity}`} className="btn btn-sm btn-outline" onClick={closeEvent}>Open instrument</Link>
              ) : null}
              <Button size="sm" icon={Check} onClick={() => { void copyText(selectedEvent.id).then((ok) => pushToast({ title: ok ? 'Event ID copied' : 'Copy unavailable', message: selectedEvent.id, tone: ok ? 'success' : 'warning' })); }}>Copy ID</Button>
            </div>
            <div>
              <div className="event-detail-label">Raw JSON inspection</div>
              <pre className="json-block" tabIndex={0} aria-label="Raw event JSON">{JSON.stringify(selectedEvent, null, 2)}</pre>
            </div>
          </div>
        ) : null}
      </SideDrawer>

      <Modal
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title="Clear retained event history?"
        description="This clears the UI-side event buffer only. Worker counters and the live stream keep running."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setClearOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              icon={Trash2}
              onClick={() => {
                const cleared = streamService.clearEvents();
                setSelectedIds(new Set());
                setSearchParams({}, { replace: true });
                setClearOpen(false);
                pushToast({ title: `Cleared ${cleared.toLocaleString('en-US')} retained events`, message: 'New snapshots will refill the buffer.', tone: 'info' });
              }}
            >
              Clear {stream.events.length.toLocaleString('en-US')} events
            </Button>
          </>
        }
      >
        <p className="secondary" style={{ fontSize: 13, lineHeight: 1.6 }}>
          {formatNumber(stream.events.length, 0)} events are currently retained (limit {formatNumber(stream.retainedLimit, 0)}).
          Saved filters, alert rules and stream processing counters are not affected.
        </p>
      </Modal>

      <Modal
        open={saveFilterOpen}
        onClose={() => setSaveFilterOpen(false)}
        title="Save current filter"
        description="Saved views live in Preferences and persist in this browser."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSaveFilterOpen(false)}>Cancel</Button>
            <Button variant="primary" icon={Save} onClick={saveFilter}>Save filter</Button>
          </>
        }
      >
        <form onSubmit={(event) => { event.preventDefault(); saveFilter(); }} className="form-section">
          <label className="field">
            <span className="field-label">Filter name</span>
            <input className="input" value={filterName} onChange={(event) => { setFilterName(event.target.value); if (filterError) setFilterError(null); }} placeholder="e.g. Payment failures" maxLength={48} autoFocus aria-invalid={Boolean(filterError)} />
            {filterError ? <span className="field-error" role="alert">{filterError}</span> : null}
          </label>
          <div className="banner">
            <History size={14} aria-hidden="true" />
            <div>
              Captures: search “{search || '—'}”, severity {severity}, source {source}, type {type}, window {timeWindow}.
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        title={externalMode ? 'External WebSocket source' : 'Connect external WebSocket'}
        description="Optional. Synthetic ingestion pauses while an external endpoint is active. No endpoint is contacted until you connect."
        size="md"
      >
        <div className="form-section">
          <div className="form-grid">
            <label className="field span-2">
              <span className="field-label">WebSocket endpoint</span>
              <input className="input mono" value={wsUrl} onChange={(event) => { setWsUrl(event.target.value); setWsError(null); }} placeholder="wss://your-relay.example/stream" aria-invalid={Boolean(wsError)} spellCheck={false} />
              <span className="field-hint">Only ws:// and wss:// URLs. Credentials in the URL are rejected and nothing is stored.</span>
            </label>
            <label className="field">
              <span className="field-label">Reconnect retries</span>
              <input className="input mono" type="number" min={0} max={10} value={wsRetries} onChange={(event) => setWsRetries(event.target.value)} />
              <span className="field-hint">Exponential backoff with jitter, 0–10 attempts.</span>
            </label>
            <div className="field" style={{ justifyContent: 'flex-end' }}>
              <Button variant="primary" icon={Radio} onClick={connectExternal}>Connect endpoint</Button>
            </div>
          </div>
          {wsError ? <p className="field-error" role="alert">{wsError}</p> : null}
          {externalMode ? (
            <div className="banner banner-info">
              <Info size={14} aria-hidden="true" />
              <div>
                <strong>Active endpoint:</strong>{' '}
                <span className="mono">{external.url}</span> · state {stream.connection} · {external.received} received · {external.invalidMessages} invalid · {external.appDropped} app-dropped.
                <div className="banner-actions">
                  <Button size="sm" variant="ghost" onClick={() => { streamService.disconnectExternal(); setConnectOpen(false); pushToast({ title: 'External source disconnected', message: 'Synthetic stream resumed.', tone: 'info' }); }}>Disconnect &amp; resume simulation</Button>
                </div>
              </div>
            </div>
          ) : null}
          <div>
            <div className="event-detail-label">Expected message protocol · one JSON object per frame</div>
            <pre className="json-block" tabIndex={0}>{`{
  "entity": "edge-gateway-3",       // required
  "severity": "warn",               // debug|info|warn|error|critical, required
  "type": "request.failed",         // optional, known event type
  "source": "api-gateway",          // optional, known source
  "timestamp": 1800000000000,       // optional, ms or seconds
  "metric": "http.duration",
  "value": 512.4,
  "unit": "ms",
  "message": "optional human-readable message",
  "payload": { "statusCode": 503 }  // optional primitive fields
}`}</pre>
          </div>
          <div className="banner">
            <Unplug size={14} aria-hidden="true" />
            <div>
              Invalid or malformed frames are counted and ignored. Valid events pass through a bounded 2,000-event UI queue flushed
              every 100 ms. This is application-level overload protection, not transport backpressure.
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
