import { SCENARIOS, SCENARIO_BY_ID } from '../../domain/catalog';
import { SimulationEngine } from '../../domain/simulation/engine';
import type {
  ReplayFrame,
  ReplayRecording,
  ReplaySessionSummary,
  ScenarioId,
} from '../../domain/types';
import { clamp, round } from '../../utils/math';
import { hashSeed, randomToken } from '../../utils/random';
import { idbGet, idbKeys, idbSet } from '../storage/db';

export const REPLAY_FRAME_MS = 200;
export const REPLAY_REQUESTED_RATE = 800;
export const REPLAY_SAMPLE_LIMIT = 14;
export const REPLAY_FRAME_COUNT = 300;

const IMPORT_PREFIX = 'pulsegrid.replay.imported.';
const recordingCache = new Map<string, ReplayRecording>();

/**
 * Materialises a deterministic session by stepping the same SimulationEngine that
 * powers live mode at 5 frames/second. Replay playback never generates new events:
 * it only selects slices of this recorded timeline.
 */
export function buildReplayRecording(
  scenarioId: ScenarioId,
  recordedAt = Date.now(),
): ReplayRecording {
  const scenario = SCENARIO_BY_ID.get(scenarioId) ?? SCENARIOS[0]!;
  const engine = new SimulationEngine({
    seed: scenario.seed,
    scenario: scenario.id,
    nowMs: recordedAt,
    requestedRate: REPLAY_REQUESTED_RATE,
    uiIntervalMs: REPLAY_FRAME_MS,
    sampleLimit: REPLAY_SAMPLE_LIMIT,
  });
  const initialCandles = engine.getSeedCandles();
  const eventsPerFrame = Math.round((REPLAY_REQUESTED_RATE * REPLAY_FRAME_MS) / 1000);
  const frames: ReplayFrame[] = [];

  for (let i = 0; i < REPLAY_FRAME_COUNT; i += 1) {
    const events = engine.advance(REPLAY_FRAME_MS / 1000, eventsPerFrame);
    const frame = engine.buildFrame();
    const dropped = engine.consumeSampleDrops();
    frames.push({
      t: i * REPLAY_FRAME_MS,
      simTimeSec: round((i + 1) * (REPLAY_FRAME_MS / 1000), 2),
      scenarioProgress: frame.scenarioProgress,
      instruments: frame.instruments,
      candleUpdates: frame.candleUpdates,
      services: frame.services,
      aggregate: frame.aggregate,
      events,
      generatedDelta: eventsPerFrame,
      deliveredDelta: events.length,
      coalescedDelta: Math.max(0, eventsPerFrame - events.length),
      droppedDelta: dropped,
    });
  }

  return {
    version: 1,
    id: `builtin:${scenario.id}`,
    name: scenario.replayName,
    scenarioId: scenario.id,
    scenarioLabel: scenario.label,
    description: scenario.description,
    seed: scenario.seed,
    durationMs: frames.length * REPLAY_FRAME_MS,
    frameMs: REPLAY_FRAME_MS,
    requestedRate: REPLAY_REQUESTED_RATE,
    recordedAt,
    imported: false,
    frames,
    initialCandles,
  };
}

export function builtInSessionSummaries(): ReplaySessionSummary[] {
  return SCENARIOS.map((scenario) => ({
    id: `builtin:${scenario.id}`,
    name: scenario.replayName,
    scenarioId: scenario.id,
    description: scenario.description,
    durationMs: REPLAY_FRAME_COUNT * REPLAY_FRAME_MS,
    frameCount: REPLAY_FRAME_COUNT,
    eventCount: REPLAY_FRAME_COUNT * REPLAY_SAMPLE_LIMIT,
    requestedRate: REPLAY_REQUESTED_RATE,
    imported: false,
  }));
}

export function summarizeRecording(recording: ReplayRecording): ReplaySessionSummary {
  let eventCount = 0;
  for (const frame of recording.frames) eventCount += frame.events.length;
  return {
    id: recording.id,
    name: recording.name,
    scenarioId: recording.scenarioId,
    description: recording.description,
    durationMs: recording.durationMs,
    frameCount: recording.frames.length,
    eventCount,
    requestedRate: recording.requestedRate,
    imported: recording.imported,
  };
}

export async function loadReplayRecording(sessionId: string): Promise<ReplayRecording> {
  const cached = recordingCache.get(sessionId);
  if (cached) return cached;

  if (sessionId.startsWith('builtin:')) {
    const scenarioId = sessionId.slice('builtin:'.length) as ScenarioId;
    const recording = buildReplayRecording(scenarioId);
    recordingCache.set(sessionId, recording);
    return recording;
  }

  const stored = await idbGet<ReplayRecording>(`${IMPORT_PREFIX}${sessionId}`);
  if (stored) {
    recordingCache.set(sessionId, stored);
    return stored;
  }
  throw new Error('That replay session could not be found in local storage.');
}

export function buildReplayRecordingFrom(recording: ReplayRecording): ReplayRecording {
  recordingCache.set(recording.id, recording);
  return recording;
}

export async function listImportedSessions(): Promise<ReplaySessionSummary[]> {
  const keys = await idbKeys(IMPORT_PREFIX);
  const summaries: ReplaySessionSummary[] = [];
  for (const key of keys) {
    const recording = await idbGet<ReplayRecording>(key);
    if (recording) summaries.push(summarizeRecording(recording));
  }
  return summaries.sort((a, b) => b.durationMs - a.durationMs).slice(0, 12);
}

export function exportReplayRecording(recording: ReplayRecording): string {
  // Compact JSON keeps full 60-second exports comfortably inside the 12 MB import limit.
  return JSON.stringify({ app: 'PulseGrid', kind: 'pulsegrid.replay', recording });
}

export interface ReplayImportResult {
  ok: boolean;
  recording?: ReplayRecording;
  errors: string[];
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Structural validation for imported replay JSON. Rejects oversized or malformed
 * sessions instead of trusting file contents.
 */
export function validateReplayRecording(input: unknown): ReplayImportResult {
  const errors: string[] = [];
  if (typeof input !== 'object' || input === null) {
    return { ok: false, errors: ['File does not contain a replay object.'] };
  }
  const wrapper = input as { kind?: unknown; recording?: unknown };
  const candidate = (wrapper.kind === 'pulsegrid.replay' ? wrapper.recording : input) as Record<
    string,
    unknown
  > | null;
  if (!candidate || typeof candidate !== 'object') {
    return { ok: false, errors: ['Expected a PulseGrid replay export.'] };
  }
  if (candidate.version !== 1) errors.push('Unsupported replay version (expected 1).');
  if (typeof candidate.name !== 'string' || candidate.name.trim().length < 2) {
    errors.push('Replay name is missing or too short.');
  }
  const scenarioId = candidate.scenarioId;
  if (typeof scenarioId !== 'string' || !SCENARIO_BY_ID.has(scenarioId as ScenarioId)) {
    errors.push('Unknown scenarioId.');
  }
  if (!isFiniteNumber(candidate.frameMs) || candidate.frameMs < 50 || candidate.frameMs > 2000) {
    errors.push('frameMs must be between 50 and 2000.');
  }
  if (!isFiniteNumber(candidate.seed)) errors.push('seed must be a finite number.');
  if (!isFiniteNumber(candidate.requestedRate) || candidate.requestedRate <= 0 || candidate.requestedRate > 100_000) {
    errors.push('requestedRate is out of range.');
  }
  const frames = candidate.frames;
  if (!Array.isArray(frames) || frames.length < 2) {
    errors.push('Replay must contain at least two frames.');
    return { ok: false, errors };
  }
  if (frames.length > 1200) {
    errors.push('Replay is too long (max 1200 frames).');
    return { ok: false, errors };
  }
  const initialCandles = candidate.initialCandles;
  if (typeof initialCandles !== 'object' || initialCandles === null) {
    errors.push('initialCandles must be an object.');
  }

  let previousT = -1;
  let eventCount = 0;
  let totalDelivered = 0;
  for (let i = 0; i < frames.length; i += 1) {
    const frame = frames[i] as Partial<ReplayFrame> | null;
    if (!frame || typeof frame !== 'object') {
      errors.push(`Frame ${i} is not an object.`);
      break;
    }
    if (!isFiniteNumber(frame.t) || frame.t < previousT) {
      errors.push(`Frame ${i} has an invalid or out-of-order timestamp.`);
      break;
    }
    previousT = frame.t;
    if (!Array.isArray(frame.instruments) || !Array.isArray(frame.services) || !Array.isArray(frame.events)) {
      errors.push(`Frame ${i} is missing instruments, services or events.`);
      break;
    }
    if (!Array.isArray(frame.candleUpdates) || !frame.aggregate || typeof frame.aggregate !== 'object') {
      errors.push(`Frame ${i} is missing candle updates or aggregates.`);
      break;
    }
    eventCount += frame.events.length;
    totalDelivered += frame.deliveredDelta ?? 0;
    if (eventCount > 50_000) {
      errors.push('Replay contains too many retained events (max 50,000).');
      break;
    }
  }
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 6) };

  const builtinIds = new Set(SCENARIOS.map((scenario) => `builtin:${scenario.id}`));
  const rawId = typeof candidate.id === 'string' && candidate.id.trim() ? candidate.id.trim() : '';
  const id = rawId.startsWith('builtin:') || builtinIds.has(rawId) || rawId === ''
    ? `imp_${randomToken('sess')}`
    : rawId.slice(0, 64);
  const frameMs = candidate.frameMs as number;
  const lastFrame = frames[frames.length - 1] as ReplayFrame;
  const firstFrame = frames[0] as ReplayFrame;
  const normalizedFrames = frames.map((entry, index) => {
    const frame = entry as ReplayFrame;
    return {
      ...frame,
      t: Math.max(0, Math.round(isFiniteNumber(frame.t) ? frame.t : index * frameMs)),
      events: frame.events.slice(0, 200),
    };
  });
  const initialT = firstFrame.t;
  if (initialT !== 0) {
    for (const frame of normalizedFrames) frame.t = Math.max(0, frame.t - initialT);
  }

  const recording: ReplayRecording = {
    version: 1,
    id,
    name: String(candidate.name).trim().slice(0, 80),
    scenarioId: scenarioId as ScenarioId,
    scenarioLabel: SCENARIO_BY_ID.get(scenarioId as ScenarioId)?.label ?? 'Imported scenario',
    description:
      typeof candidate.description === 'string' && candidate.description.trim()
        ? candidate.description.trim().slice(0, 300)
        : 'Imported replay session.',
    seed: candidate.seed as number,
    durationMs: Math.max(frameMs, (lastFrame.t - initialT) + frameMs),
    frameMs,
    requestedRate: candidate.requestedRate as number,
    recordedAt: isFiniteNumber(candidate.recordedAt) ? candidate.recordedAt : Date.now(),
    imported: true,
    frames: normalizedFrames,
    initialCandles: (initialCandles ?? {}) as ReplayRecording['initialCandles'],
  };
  void totalDelivered;
  return { ok: true, recording, errors: [] };
}

export async function saveImportedRecording(recording: ReplayRecording): Promise<boolean> {
  recordingCache.set(recording.id, recording);
  return idbSet(`${IMPORT_PREFIX}${recording.id}`, recording);
}

export function replayPosition(
  frames: ReadonlyArray<{ t: number }>,
  frameMs: number,
  elapsedMs: number,
): number {
  if (frames.length === 0) return 0;
  const target = Math.max(0, elapsedMs);
  const first = frames[0]?.t ?? 0;
  const raw = Math.floor((target - first) / frameMs);
  return clamp(raw, 0, frames.length - 1);
}

export function replaySeedForSession(id: string): number {
  return hashSeed(id);
}
