import { describe, expect, it } from 'vitest';
import {
  parseExternalEvent,
  validateWebSocketUrl,
} from '../../src/services/stream/externalClient';

describe('WebSocket URL validation', () => {
  it('accepts ws and wss endpoints', () => {
    const ws = validateWebSocketUrl('ws://localhost:8787/stream');
    expect(ws.ok).toBe(true);
    expect(ws.normalized).toBe('ws://localhost:8787/stream');
    expect(validateWebSocketUrl('wss://example.com/feed').ok).toBe(true);
  });

  it('rejects other protocols, empty input and embedded credentials', () => {
    expect(validateWebSocketUrl('').ok).toBe(false);
    expect(validateWebSocketUrl('https://example.com').error).toContain('ws://');
    expect(validateWebSocketUrl('not a url').ok).toBe(false);
    expect(validateWebSocketUrl('ws://user:secret@example.com/feed').error).toContain('credentials');
    expect(validateWebSocketUrl(`ws://example.com/${'a'.repeat(600)}`).ok).toBe(false);
  });
});

describe('External event normalisation', () => {
  const NOW = 1_800_000_000_000;

  it('normalises a valid minimal message with sensible defaults', () => {
    const event = parseExternalEvent(
      { entity: 'edge-gateway-3', severity: 'warn', value: 42.5, metric: 'cpu.usage' },
      'ext_1',
      NOW,
    );
    expect(event).not.toBeNull();
    expect(event?.id).toBe('ext_1');
    expect(event?.timestamp).toBe(NOW);
    expect(event?.source).toBe('api-gateway');
    expect(event?.category).toBe('gateway');
    expect(event?.type).toBe('request.completed');
    expect(event?.unit).toBe('');
    expect(event?.status).toBe('processed');
    expect(event?.payload.origin).toBe('external-websocket');
    expect(event?.message).toContain('cpu.usage=42.5');
  });

  it('accepts seconds and ISO timestamps', () => {
    const seconds = parseExternalEvent(
      { entity: 'svc', severity: 'info', timestamp: 1_800_000_000 },
      'ext_a',
      NOW,
    );
    expect(seconds?.timestamp).toBe(1_800_000_000_000);
    const iso = parseExternalEvent(
      { entity: 'svc', severity: 'info', timestamp: '2026-12-25T10:00:00.000Z' },
      'ext_b',
      NOW,
    );
    expect(iso?.timestamp).toBe(Date.parse('2026-12-25T10:00:00.000Z'));
  });

  it('only keeps primitive payload entries and bounds oversized strings', () => {
    const event = parseExternalEvent(
      {
        entity: 'svc',
        severity: 'error',
        message: 'x'.repeat(500),
        payload: {
          region: 'eu-west-1',
          retries: 3,
          ok: true,
          nothing: null,
          nested: { should: 'be dropped' },
          list: [1, 2, 3],
          long: 'y'.repeat(300),
        },
      },
      'ext_c',
      NOW,
    );
    expect(event?.message.length).toBe(300);
    expect(event?.payload.region).toBe('eu-west-1');
    expect(event?.payload.retries).toBe(3);
    expect(event?.payload.ok).toBe(true);
    expect(event?.payload.nothing).toBeNull();
    expect(event?.payload.nested).toBeUndefined();
    expect(event?.payload.list).toBeUndefined();
    expect((event?.payload.long as string).length).toBe(200);
  });

  it('rejects non-objects, missing entity and invalid severity', () => {
    expect(parseExternalEvent(null, 'x', NOW)).toBeNull();
    expect(parseExternalEvent('hello', 'x', NOW)).toBeNull();
    expect(parseExternalEvent([], 'x', NOW)).toBeNull();
    expect(parseExternalEvent({ severity: 'info' }, 'x', NOW)).toBeNull();
    expect(parseExternalEvent({ entity: '   ', severity: 'info' }, 'x', NOW)).toBeNull();
    expect(parseExternalEvent({ entity: 'svc', severity: 'catastrophic' }, 'x', NOW)).toBeNull();
  });
});
