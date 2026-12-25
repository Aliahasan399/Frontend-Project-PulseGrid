export interface AlertEvaluationOutcome {
  triggered: boolean;
  conditionMet: boolean;
  value: number;
  changePct: number | null;
  heldMs: number | null;
}

interface RuleRuntime {
  samples: Array<{ t: number; value: number }>;
  aboveSince: number | null;
  lastTriggeredAt: number | null;
}

const MAX_SAMPLES_PER_RULE = 600;

/**
 * Stateful, clock-injected alert evaluator. Kept free of React and browser APIs so
 * cooldown, sustained-duration and change-by-window behaviour can be unit tested.
 */
export class AlertEvaluator {
  private readonly runtimes = new Map<string, RuleRuntime>();

  reset(ruleId?: string): void {
    if (ruleId) this.runtimes.delete(ruleId);
    else this.runtimes.clear();
  }

  evaluate(
    rule: {
      id: string;
      operator: 'gt' | 'lt' | 'eq' | 'changePct' | 'gtForDuration';
      threshold: number;
      durationMs: number;
      windowMs: number;
      cooldownSec: number;
      lastTriggeredAt: number | null;
    },
    value: number,
    now: number,
  ): AlertEvaluationOutcome {
    let runtime = this.runtimes.get(rule.id);
    if (!runtime) {
      runtime = { samples: [], aboveSince: null, lastTriggeredAt: rule.lastTriggeredAt };
      this.runtimes.set(rule.id, runtime);
    }
    if (runtime.lastTriggeredAt === null && rule.lastTriggeredAt !== null) {
      runtime.lastTriggeredAt = rule.lastTriggeredAt;
    }

    const windowMs = Math.max(1, rule.windowMs);
    const cutoff = now - windowMs;
    while (runtime.samples.length > 0 && (runtime.samples[0]?.t ?? now) < cutoff) {
      runtime.samples.shift();
    }
    const lastSample = runtime.samples[runtime.samples.length - 1];
    if (!lastSample || lastSample.t !== now) {
      runtime.samples.push({ t: now, value });
      if (runtime.samples.length > MAX_SAMPLES_PER_RULE) runtime.samples.shift();
    }

    let conditionMet = false;
    let changePct: number | null = null;
    let heldMs: number | null = null;

    switch (rule.operator) {
      case 'gt':
        conditionMet = value > rule.threshold;
        break;
      case 'lt':
        conditionMet = value < rule.threshold;
        break;
      case 'eq':
        conditionMet = Math.abs(value - rule.threshold) <= 0.001;
        break;
      case 'changePct': {
        const baseline = runtime.samples[0]?.value ?? value;
        changePct = baseline === 0 ? 0 : ((value - baseline) / Math.abs(baseline)) * 100;
        conditionMet = Math.abs(changePct) >= Math.abs(rule.threshold);
        break;
      }
      case 'gtForDuration': {
        if (value > rule.threshold) {
          if (runtime.aboveSince === null) runtime.aboveSince = now;
          heldMs = now - runtime.aboveSince;
          conditionMet = heldMs >= Math.max(0, rule.durationMs);
        } else {
          runtime.aboveSince = null;
          heldMs = 0;
        }
        break;
      }
      default:
        conditionMet = false;
    }

    const cooldownMs = Math.max(0, rule.cooldownSec) * 1000;
    const withinCooldown =
      runtime.lastTriggeredAt !== null && now - runtime.lastTriggeredAt < cooldownMs;
    const triggered = conditionMet && !withinCooldown;
    if (triggered) runtime.lastTriggeredAt = now;

    return { triggered, conditionMet, value, changePct, heldMs };
  }
}
