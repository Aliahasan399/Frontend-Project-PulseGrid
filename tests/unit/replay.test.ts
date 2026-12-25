import { describe, expect, it } from 'vitest';
import {
  buildReplayRecording,
  exportReplayRecording,
  replayPosition,
  REPLAY_FRAME_COUNT,
  validateReplayRecording,
} from '../../src/services/replay/replayService';

const RECORDED_AT = 1_800_000_000_000;

describe('Replay recording and validation', () => {
  it('records a deterministic 60-second session at five frames per second', () => {
    const a = buildReplayRecording('traffic-spike', RECORDED_AT);
    const b = buildReplayRecording('traffic-spike', RECORDED_AT);
    expect(a.frames).toHaveLength(REPLAY_FRAME_COUNT);
    expect(a.durationMs).toBe(60_000);
    expect(a.frameMs).toBe(200);
    expect(a.initialCandles.NOVA).toHaveLength(90);
    expect(a).toEqual(b);
    expect(a.frames[0]?.generatedDelta).toBe(160);
    expect(a.frames[0]?.events.length).toBeLessThanOrEqual(14);
    expect(a.frames[0]?.events.every((event) => ['processed', 'sampled'].includes(event.status))).toBe(true);
    // Coalesced count is the difference between generated and forwarded samples.
    expect(a.frames[0]?.coalescedDelta).toBe(160 - (a.frames[0]?.events.length ?? 0));
    // Frames must be in non-decreasing timestamp order.
    for (let i = 1; i < a.frames.length; i += 1) {
      expect(a.frames[i]!.t).toBeGreaterThan(a.frames[i - 1]!.t);
    }
  });

  it('separates scenarios by seed and scenario curve', () => {
    const normal = buildReplayRecording('normal', RECORDED_AT);
    const spike = buildReplayRecording('traffic-spike', RECORDED_AT);
    expect(normal.seed).not.toBe(spike.seed);
    const normalPeakCpu = Math.max(...normal.frames.slice(20, 45).map((frame) => frame.aggregate.cpu));
    const spikePeakCpu = Math.max(...spike.frames.slice(20, 45).map((frame) => frame.aggregate.cpu));
    expect(spikePeakCpu).toBeGreaterThan(normalPeakCpu + 15);
  });

  it('exports a compact replay that round-trips through validation with a new safe id', () => {
    const recording = buildReplayRecording('service-failure', RECORDED_AT);
    recording.frames = recording.frames.slice(0, 30);
    recording.durationMs = 6_000;
    const exported = exportReplayRecording(recording);
    expect(exported.length).toBeGreaterThan(1000);
    expect(exported).not.toContain('\n');
    const parsed = JSON.parse(exported) as unknown;
    const result = validateReplayRecording(parsed);
    expect(result.ok).toBe(true);
    expect(result.recording?.imported).toBe(true);
    expect(result.recording?.id.startsWith('imp_')).toBe(true);
    expect(result.recording?.frames).toHaveLength(30);
    expect(result.recording?.scenarioId).toBe('service-failure');
    expect(result.recording?.durationMs).toBe(6_000);
  });

  it('rejects malformed, empty and oversized replays with readable errors', () => {
    expect(validateReplayRecording(null).ok).toBe(false);
    expect(validateReplayRecording({ version: 1, frames: [] }).errors.length).toBeGreaterThan(0);
    const valid = buildReplayRecording('normal', RECORDED_AT);
    valid.frames = valid.frames.slice(0, 4);
    valid.durationMs = 800;
    const broken = JSON.parse(exportReplayRecording(valid)) as { recording: { version: number; frames: Array<{ t: number }> } };
    broken.recording.version = 2;
    broken.recording.frames[2]!.t = -100;
    const result = validateReplayRecording(broken);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/version|out-of-order/);
  });

  it('rejects replays with more frames than the hard limit', () => {
    const valid = buildReplayRecording('normal', RECORDED_AT);
    const tooMany = {
      ...valid,
      frames: Array.from({ length: 1201 }, (_, index) => ({ ...valid.frames[index % valid.frames.length]!, t: index * 200 })),
    };
    const result = validateReplayRecording(tooMany);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('too long');
  });

  it('maps elapsed playback milliseconds onto the right recorded frame', () => {
    const frames = [{ t: 0 }, { t: 200 }, { t: 400 }, { t: 600 }];
    expect(replayPosition(frames, 200, 0)).toBe(0);
    expect(replayPosition(frames, 200, 199)).toBe(0);
    expect(replayPosition(frames, 200, 200)).toBe(1);
    expect(replayPosition(frames, 200, 575)).toBe(2);
    expect(replayPosition(frames, 200, 99_999)).toBe(3);
    expect(replayPosition(frames, 200, -500)).toBe(0);
    expect(replayPosition([], 200, 500)).toBe(0);
  });
});
