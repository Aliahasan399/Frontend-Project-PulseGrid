import type { AggregatePoint, ScenarioId } from '../types';
import { clamp, round } from '../../utils/math';
import { hashSeed, SeededRandom } from '../../utils/random';

const MINUTE_MS = 60_000;
export const HISTORY_POINTS = 1440;

/**
 * Generates 24 hours of one-minute synthetic aggregate history for dashboard
 * baseline context. Clearly separate from live measurements and labelled simulated
 * wherever it is rendered.
 */
export function buildAggregateHistory(
  nowMs: number,
  seed = 0x51a7c0de,
  points = HISTORY_POINTS,
): AggregatePoint[] {
  const rng = new SeededRandom((seed ^ hashSeed('aggregate-history')) >>> 0);
  const lastMinute = Math.floor(nowMs / MINUTE_MS) * MINUTE_MS;
  const firstMinute = lastMinute - (points - 1) * MINUTE_MS;
  const result: AggregatePoint[] = [];
  let marketIndex = 1000 + rng.gaussian() * 3;

  for (let i = 0; i < points; i += 1) {
    const t = firstMinute + i * MINUTE_MS;
    const hourOfDay = new Date(t).getHours() + new Date(t).getMinutes() / 60;
    const businessCycle = 0.5 + 0.5 * Math.cos(((hourOfDay - 15) / 24) * Math.PI * 2);
    const shortWave = Math.sin((i / points) * Math.PI * 2 * 7 + 0.8);
    const micro = rng.gaussian();

    // Occasional synthetic bursts keep the historical line from looking mathematically flat.
    const burstCenter = ((i + 137) % 211) / 211;
    const burst = Math.exp(-Math.pow((((i / points) % 1) - burstCenter) * 40, 2)) * 6;
    const throughput = clamp(
      760 + 330 * businessCycle + 95 * shortWave + 110 * burst + micro * 24,
      280,
      2600,
    );
    const cpu = clamp(43 + (throughput - 900) * 0.02 + 5 * Math.sin(i * 0.03) + rng.gaussian() * 1.8, 19, 88);
    const memory = clamp(54 + 3.5 * Math.sin(i * 0.008 + 0.4) + rng.gaussian() * 0.75, 40, 76);
    const latencyP95 = clamp(
      176 + 0.055 * Math.max(0, throughput - 850) + 34 * Math.sin(i * 0.041 + 1.1) + rng.gaussian() * 6,
      78,
      760,
    );
    const errorRate = clamp(
      0.72 + 7 * burst * 0.04 + 0.22 * Math.sin(i * 0.07) + Math.abs(rng.gaussian()) * 0.11,
      0.12,
      5.5,
    );
    marketIndex = clamp(
      marketIndex + rng.gaussian() * 1.35 + (1015 - marketIndex) * 0.004 + 0.16 * Math.sin(i * 0.017),
      890,
      1135,
    );
    const networkIn = round((throughput * 0.034 + 8.5) * (1 + rng.gaussian() * 0.025), 2);
    const networkOut = round((throughput * 0.048 + 12.2) * (1 + rng.gaussian() * 0.025), 2);

    result.push({
      t,
      throughput: round(throughput, 1),
      marketIndex: round(marketIndex, 2),
      cpu: round(cpu, 2),
      memory: round(memory, 2),
      latencyP95: round(latencyP95, 1),
      errorRate: round(errorRate, 2),
      networkIn,
      networkOut,
    });
  }

  return result;
}

/**
 * Builds a scenario-shaped historical aggregate series for a recorded replay.
 * It mirrors the live scenario so charts before the first live minute still look coherent.
 */
export function buildScenarioHistory(
  scenario: ScenarioId,
  nowMs: number,
  points = 180,
): AggregatePoint[] {
  const rng = new SeededRandom((hashSeed(scenario) ^ 0xa11ce) >>> 0);
  const start = nowMs - (points - 1) * 1000;
  const result: AggregatePoint[] = [];
  for (let i = 0; i < points; i += 1) {
    const pulse = Math.sin((i / Math.max(1, points - 1)) * Math.PI) * 0.5;
    const scenarioBias =
      scenario === 'traffic-spike' || scenario === 'error-increase' || scenario === 'latency-increase'
        ? pulse
        : 0;
    const throughput = 1180 + rng.gaussian() * 35 + scenarioBias * 420;
    const errorRate = clamp(0.8 + scenarioBias * 3.2 + Math.abs(rng.gaussian()) * 0.08, 0.2, 9);
    const latencyP95 = clamp(205 + scenarioBias * 240 + rng.gaussian() * 12, 90, 1100);
    result.push({
      t: start + i * 1000,
      throughput: round(throughput, 1),
      marketIndex: round(1000 + rng.gaussian() * 2 + pulse * (scenario === 'price-shock' || scenario === 'market-volatility' ? 18 : 3), 2),
      cpu: round(clamp(48 + scenarioBias * 28 + rng.gaussian() * 1.8, 20, 96), 2),
      memory: round(clamp(57 + (scenario === 'memory-pressure' ? pulse * 32 : 0) + rng.gaussian() * 1, 35, 96), 2),
      latencyP95: round(latencyP95, 1),
      errorRate: round(errorRate, 2),
      networkIn: round(42 + scenarioBias * 26 + rng.gaussian() * 1.4, 2),
      networkOut: round(58 + scenarioBias * 34 + rng.gaussian() * 1.8, 2),
    });
  }
  return result;
}
