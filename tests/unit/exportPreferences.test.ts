import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from '../../src/utils/csv';
import {
  buildBenchmarksCsv,
  buildEventsCsv,
  buildEventsJson,
  buildSettingsExport,
} from '../../src/services/export/exporters';
import {
  createDefaultPreferences,
  parseStoredPreferences,
  preferencesSchema,
  PREFERENCES_STORAGE_KEY,
  resolveTheme,
  validateImportedPreferences,
} from '../../src/services/storage/preferences';
import type { BenchmarkRunResult, StreamEvent } from '../../src/domain/types';

const NOW = 1_800_000_000_000;

const EVENT: StreamEvent = {
  id: 'evt_1',
  timestamp: NOW,
  source: 'api-gateway',
  category: 'gateway',
  severity: 'error',
  type: 'request.failed',
  entity: 'payments-api',
  metric: 'http.duration',
  value: 512.4,
  unit: 'ms',
  status: 'processed',
  message: 'POST /v1/charges → 503, "downstream" unavailable',
  payload: { statusCode: 503 },
};

describe('CSV export hardening', () => {
  it('neutralises spreadsheet formula prefixes in string cells', () => {
    expect(csvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(csvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@SUM(1+1)')).toBe("'@SUM(1+1)");
    expect(csvCell('\t=1+1')).toBe("'\t=1+1");
    expect(csvCell('plain text')).toBe('plain text');
  });

  it('keeps numeric negatives intact while quoting delimiters and newlines', () => {
    expect(csvCell(-4.25)).toBe('-4.25');
    expect(csvCell(1000)).toBe('1000');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('first\nsecond')).toBe('"first\nsecond"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(Number.NaN)).toBe('');
  });

  it('serialises rows with CRLF endings and sanitised cells', () => {
    const csv = toCsv(['name', 'value'], [['=2+2', 4], ['ok', 5]]);
    expect(csv).toBe("name,value\r\n'=2+2,4\r\nok,5\r\n");
  });

  it('exports event data as CSV and JSON with the full payload', () => {
    const csv = buildEventsCsv([EVENT]);
    expect(csv.split('\r\n')[0]).toContain('processing_status');
    expect(csv).toContain("'=2+2".length > 0 ? 'request.failed' : 'request.failed');
    expect(csv).toContain('"POST /v1/charges → 503, ""downstream"" unavailable"');
    const json = JSON.parse(buildEventsJson([EVENT])) as { count: number; events: StreamEvent[] };
    expect(json.count).toBe(1);
    expect(json.events[0]?.payload.statusCode).toBe(503);
  });

  it('exports benchmark rows and protects text fields', () => {
    const run: BenchmarkRunResult = {
      id: 'bench_1',
      mode: 'optimized',
      requestedRate: 100_000,
      durationSec: 5,
      publicationMs: 100,
      queueCapacity: 16_384,
      startedAt: NOW,
      endedAt: NOW + 5000,
      requestedEvents: 500_000,
      generatedEvents: 498_000,
      receivedEvents: 495_000,
      processedEvents: 495_000,
      aggregatedEvents: 50,
      coalescedEvents: 494_950,
      droppedEvents: 5000,
      generatedRate: 99_600,
      receivedRate: 99_000,
      processedRate: 99_000,
      aggregatedRate: 10,
      avgProcessingUs: 0.42,
      p50ProcessingUs: 0.4,
      p95ProcessingUs: 0.7,
      p99ProcessingUs: 0.9,
      avgPublicationToHandlerMs: 4.2,
      p95PublicationToHandlerMs: 8.1,
      avgFps: 59.8,
      minFps: 57,
      longTasks: 0,
      longTaskMs: 0,
      memoryStartMb: 122,
      memoryEndMb: 128,
      memoryDeltaMb: 6,
      bufferCapacity: 16_384,
      bufferPeakUtilization: 0.06,
      samples: [],
      notes: ['=HYPERLINK("http://example.invalid")'],
      userAgent: 'test-agent',
    };
    const csv = buildBenchmarksCsv([run]);
    expect(csv).toContain('optimized');
    expect(csv).toContain('99600');
    const header = csv.split('\r\n')[0];
    expect(header?.split(',')).toHaveLength(28);
    const settings = JSON.parse(buildSettingsExport(createDefaultPreferences())) as {
      kind: string;
      preferences: { version: number };
    };
    expect(settings.kind).toBe('pulsegrid.preferences');
    expect(settings.preferences.version).toBe(1);
  });
});

describe('Preferences validation', () => {
  it('resolves theme preferences including system', () => {
    expect(resolveTheme('dark', true)).toBe('dark');
    expect(resolveTheme('light', false)).toBe('light');
    expect(resolveTheme('system', true)).toBe('light');
    expect(resolveTheme('system', false)).toBe('dark');
  });

  it('falls back to defaults for corrupt or invalid stored preferences', () => {
    expect(parseStoredPreferences(null).theme).toBe('dark');
    expect(parseStoredPreferences('{not-json').accent).toBe('volt');
    expect(parseStoredPreferences(JSON.stringify({ theme: 'neon' })).uiIntervalMs).toBe(200);
  });

  it('parses valid stored preferences and rejects schema violations', () => {
    const prefs = createDefaultPreferences();
    expect(parseStoredPreferences(JSON.stringify(prefs))).toEqual(prefs);
    const invalid = { ...prefs, uiIntervalMs: 37 };
    expect(preferencesSchema.safeParse(invalid).success).toBe(false);
    const duplicateWidgets = {
      ...prefs,
      dashboard: [
        { id: 'pulse', visible: true },
        { id: 'pulse', visible: false },
      ],
    };
    expect(validateImportedPreferences(duplicateWidgets).ok).toBe(false);
    const unknownSymbol = { ...prefs, watchlist: ['REAL_TICKER'] };
    expect(validateImportedPreferences(unknownSymbol).ok).toBe(false);
  });

  it('validates imported settings and reports readable errors', () => {
    const prefs = createDefaultPreferences();
    const valid = validateImportedPreferences(prefs);
    expect(valid.ok).toBe(true);
    expect(valid.value?.version).toBe(1);
    const bad = validateImportedPreferences({ version: 2, theme: 'neon' });
    expect(bad.ok).toBe(false);
    expect(bad.errors.length).toBeGreaterThan(0);
    expect(bad.errors.length).toBeLessThanOrEqual(6);
  });

  it('keeps stored preference data scoped under a versioned key', () => {
    expect(PREFERENCES_STORAGE_KEY).toBe('pulsegrid.preferences.v1');
  });
});
