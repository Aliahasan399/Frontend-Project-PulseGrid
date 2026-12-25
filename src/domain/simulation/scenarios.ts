import type { ScenarioId } from '../types';
import { pulseEnvelope, smoothstep } from '../../utils/math';

export interface ScenarioEffects {
  trafficMult: number;
  cpuAdd: number;
  memoryAdd: number;
  latencyMult: number;
  errorMult: number;
  failureServiceId: string | null;
  failureStrength: number;
  volatilityMult: number;
  volumeMult: number;
  shockSymbol: string | null;
  shockStrength: number;
  /** Short phase label shown next to the active scenario. */
  phase: string;
}

const NEUTRAL: ScenarioEffects = {
  trafficMult: 1,
  cpuAdd: 0,
  memoryAdd: 0,
  latencyMult: 1,
  errorMult: 1,
  failureServiceId: null,
  failureStrength: 0,
  volatilityMult: 1,
  volumeMult: 1,
  shockSymbol: null,
  shockStrength: 0,
  phase: 'baseline',
};

function phaseLabel(progress: number, peak = 1): string {
  if (progress >= 0.9) return 'recovery';
  if (progress >= 0.2 && progress <= 0.75 && peak > 0.25) return 'incident window';
  if (progress > 0.75) return 'easing';
  if (progress >= 0.05) return 'ramping';
  return 'baseline';
}

/** Pure scenario model. Progress is 0..1 over the 60-second scenario cycle. */
export function getScenarioEffects(scenario: ScenarioId, progress: number): ScenarioEffects {
  const p = Math.min(1, Math.max(0, progress));

  switch (scenario) {
    case 'normal':
      return { ...NEUTRAL };

    case 'traffic-spike': {
      const pulse = pulseEnvelope(p, 0.03, 0.12, 0.72, 0.96);
      return {
        ...NEUTRAL,
        trafficMult: 1 + 2.35 * pulse,
        cpuAdd: 9 * pulse,
        latencyMult: 1 + 0.85 * pulse,
        errorMult: 1 + 2.3 * pulse,
        phase: phaseLabel(p, pulse),
      };
    }

    case 'memory-pressure': {
      const rise = smoothstep(0.03, 0.3, p) * (1 - 0.78 * smoothstep(0.86, 0.995, p));
      return {
        ...NEUTRAL,
        trafficMult: 1 + 0.05 * rise,
        cpuAdd: 4.5 * rise,
        memoryAdd: 41 * rise,
        latencyMult: 1 + 0.38 * rise,
        errorMult: 1 + 0.5 * rise,
        phase: rise < 0.2 ? 'baseline' : rise < 0.85 ? 'heap climbing' : 'pressure high',
      };
    }

    case 'latency-increase': {
      const pulse = pulseEnvelope(p, 0.03, 0.12, 0.78, 0.97);
      return {
        ...NEUTRAL,
        trafficMult: 1 - 0.06 * pulse,
        cpuAdd: 3 * pulse,
        latencyMult: 1 + 2.7 * pulse,
        errorMult: 1 + 1.15 * pulse,
        phase: phaseLabel(p, pulse),
      };
    }

    case 'service-failure': {
      const strength = pulseEnvelope(p, 0.04, 0.12, 0.78, 0.94);
      return {
        ...NEUTRAL,
        trafficMult: 1 + 0.12 * strength,
        cpuAdd: 3.5 * strength,
        latencyMult: 1 + 0.22 * strength,
        errorMult: 1 + 0.75 * strength,
        failureServiceId: 'payments-api',
        failureStrength: strength,
        phase:
          strength > 0.42
            ? 'payments-api down'
            : p >= 0.04 && p <= 0.94
              ? 'failover'
              : 'baseline',
      };
    }

    case 'error-increase': {
      const pulse = pulseEnvelope(p, 0.03, 0.12, 0.75, 0.97);
      return {
        ...NEUTRAL,
        trafficMult: 1 - 0.05 * pulse,
        latencyMult: 1 + 0.22 * pulse,
        errorMult: 1 + 16 * pulse,
        phase: phaseLabel(p, pulse),
      };
    }

    case 'market-volatility': {
      const pulse = pulseEnvelope(p, 0.03, 0.12, 0.8, 0.98);
      return {
        ...NEUTRAL,
        volatilityMult: 1 + 3.0 * pulse,
        volumeMult: 1 + 2.3 * pulse,
        phase: phaseLabel(p, pulse),
      };
    }

    case 'price-shock': {
      const pulse = pulseEnvelope(p, 0.04, 0.1, 0.62, 0.96);
      return {
        ...NEUTRAL,
        volatilityMult: 1 + 1.6 * pulse,
        volumeMult: 1 + 1.8 * pulse,
        shockSymbol: 'NOVA',
        shockStrength: pulse,
        phase: pulse > 0.55 ? 'sell-off' : p > 0.9 ? 'stabilising' : phaseLabel(p, pulse),
      };
    }

    default:
      return { ...NEUTRAL };
  }
}
