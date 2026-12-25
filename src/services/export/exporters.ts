import { toCsv } from '../../utils/csv';
import type {
  BenchmarkRunResult,
  Preferences,
  StreamEvent,
} from '../../domain/types';

const EVENT_HEADERS = [
  'id',
  'timestamp',
  'iso_time',
  'source',
  'category',
  'severity',
  'type',
  'entity',
  'metric',
  'value',
  'unit',
  'processing_status',
  'message',
  'payload',
] as const;

function eventRow(event: StreamEvent): unknown[] {
  return [
    event.id,
    event.timestamp,
    new Date(event.timestamp).toISOString(),
    event.source,
    event.category,
    event.severity,
    event.type,
    event.entity,
    event.metric,
    event.value,
    event.unit,
    event.status,
    event.message,
    event.payload,
  ];
}

export function buildEventsCsv(events: readonly StreamEvent[]): string {
  return toCsv(EVENT_HEADERS, events.map(eventRow));
}

export function buildEventsJson(events: readonly StreamEvent[]): string {
  return `${JSON.stringify({ exportedAt: new Date().toISOString(), count: events.length, events }, null, 2)}\n`;
}

const BENCHMARK_HEADERS = [
  'id',
  'mode',
  'started_at',
  'requested_rate',
  'duration_sec',
  'generated_rate',
  'received_rate',
  'processed_rate',
  'aggregated_rate',
  'generated_events',
  'processed_events',
  'dropped_events',
  'coalesced_events',
  'avg_processing_us',
  'p50_processing_us',
  'p95_processing_us',
  'p99_processing_us',
  'avg_publish_to_handler_ms',
  'p95_publish_to_handler_ms',
  'avg_fps',
  'min_fps',
  'long_tasks',
  'long_task_ms',
  'memory_start_mb',
  'memory_end_mb',
  'memory_delta_mb',
  'buffer_capacity',
  'buffer_peak_utilization',
] as const;

export function buildBenchmarksCsv(runs: readonly BenchmarkRunResult[]): string {
  return toCsv(
    BENCHMARK_HEADERS,
    runs.map((run) => [
      run.id,
      run.mode,
      new Date(run.startedAt).toISOString(),
      run.requestedRate,
      run.durationSec,
      run.generatedRate,
      run.receivedRate,
      run.processedRate,
      run.aggregatedRate,
      run.generatedEvents,
      run.processedEvents,
      run.droppedEvents,
      run.coalescedEvents,
      run.avgProcessingUs,
      run.p50ProcessingUs,
      run.p95ProcessingUs,
      run.p99ProcessingUs,
      run.avgPublicationToHandlerMs,
      run.p95PublicationToHandlerMs,
      run.avgFps,
      run.minFps,
      run.longTasks,
      run.longTaskMs,
      run.memoryStartMb,
      run.memoryEndMb,
      run.memoryDeltaMb,
      run.bufferCapacity,
      run.bufferPeakUtilization,
    ]),
  );
}

export function buildBenchmarksJson(runs: readonly BenchmarkRunResult[]): string {
  return `${JSON.stringify({ exportedAt: new Date().toISOString(), count: runs.length, runs }, null, 2)}\n`;
}

export function buildSettingsExport(preferences: Preferences): string {
  return `${JSON.stringify(
    {
      app: 'PulseGrid',
      kind: 'pulsegrid.preferences',
      exportedAt: new Date().toISOString(),
      preferences,
    },
    null,
    2,
  )}\n`;
}
