import type { AlertMetric, AlertOperator, AlertRule, AlertScope, AlertSeverity } from '../types';

export interface AlertMetricOption {
  value: AlertMetric;
  label: string;
  shortLabel: string;
  unit: string;
  scopes: AlertScope[];
  defaultThreshold: number;
  defaultOperator: AlertOperator;
}

export const ALERT_METRICS: AlertMetricOption[] = [
  {
    value: 'price',
    label: 'Last price',
    shortLabel: 'Price',
    unit: 'USD',
    scopes: ['instrument'],
    defaultThreshold: 200,
    defaultOperator: 'gt',
  },
  {
    value: 'priceChangePct',
    label: 'Daily change %',
    shortLabel: 'Change %',
    unit: '%',
    scopes: ['instrument'],
    defaultThreshold: 3,
    defaultOperator: 'changePct',
  },
  {
    value: 'cpu',
    label: 'CPU utilization',
    shortLabel: 'CPU',
    unit: '%',
    scopes: ['service', 'global'],
    defaultThreshold: 85,
    defaultOperator: 'gtForDuration',
  },
  {
    value: 'memory',
    label: 'Memory utilization',
    shortLabel: 'Memory',
    unit: '%',
    scopes: ['service', 'global'],
    defaultThreshold: 86,
    defaultOperator: 'gtForDuration',
  },
  {
    value: 'apiLatency',
    label: 'API P95 latency',
    shortLabel: 'P95 latency',
    unit: 'ms',
    scopes: ['service', 'global'],
    defaultThreshold: 480,
    defaultOperator: 'gt',
  },
  {
    value: 'apiErrorRate',
    label: 'API error rate',
    shortLabel: 'Error rate',
    unit: '%',
    scopes: ['service', 'global'],
    defaultThreshold: 4,
    defaultOperator: 'gt',
  },
  {
    value: 'networkThroughput',
    label: 'Network throughput',
    shortLabel: 'Network',
    unit: 'MB/s',
    scopes: ['service', 'global'],
    defaultThreshold: 90,
    defaultOperator: 'gt',
  },
  {
    value: 'serviceAvailability',
    label: 'Service availability',
    shortLabel: 'Availability',
    unit: '%',
    scopes: ['service', 'global'],
    defaultThreshold: 97,
    defaultOperator: 'lt',
  },
  {
    value: 'queueDepth',
    label: 'Queue depth',
    shortLabel: 'Queue depth',
    unit: 'msgs',
    scopes: ['service', 'global'],
    defaultThreshold: 120,
    defaultOperator: 'gt',
  },
];

export const ALERT_METRIC_BY_ID: ReadonlyMap<AlertMetric, AlertMetricOption> = new Map(
  ALERT_METRICS.map((metric) => [metric.value, metric]),
);

export const ALERT_OPERATORS: Array<{ value: AlertOperator; label: string; description: string }> = [
  { value: 'gt', label: 'Greater than', description: 'Fires when the metric exceeds the threshold.' },
  { value: 'lt', label: 'Less than', description: 'Fires when the metric falls below the threshold.' },
  { value: 'eq', label: 'Equal to', description: 'Fires when the metric matches the threshold (±0.001).' },
  {
    value: 'changePct',
    label: 'Changes by % in window',
    description: 'Fires when the absolute percentage change versus the window start reaches the threshold.',
  },
  {
    value: 'gtForDuration',
    label: 'Remains above for duration',
    description: 'Fires only when the metric stays above the threshold for the sustained duration.',
  },
];

export const ALERT_OPERATOR_LABEL: ReadonlyMap<AlertOperator, string> = new Map(
  ALERT_OPERATORS.map((operator) => [operator.value, operator.label]),
);

export const ALERT_SEVERITIES: AlertSeverity[] = ['low', 'medium', 'high', 'critical'];

export const WINDOW_OPTIONS = [
  { value: 5_000, label: '5 seconds' },
  { value: 10_000, label: '10 seconds' },
  { value: 15_000, label: '15 seconds' },
  { value: 30_000, label: '30 seconds' },
  { value: 60_000, label: '60 seconds' },
];

export const DURATION_OPTIONS = [
  { value: 2_000, label: '2 seconds' },
  { value: 4_000, label: '4 seconds' },
  { value: 6_000, label: '6 seconds' },
  { value: 10_000, label: '10 seconds' },
  { value: 15_000, label: '15 seconds' },
];

export function metricLabel(metric: AlertMetric): string {
  return ALERT_METRIC_BY_ID.get(metric)?.label ?? metric;
}

export function metricUnit(metric: AlertMetric): string {
  return ALERT_METRIC_BY_ID.get(metric)?.unit ?? '';
}

function formatThreshold(metric: AlertMetric, threshold: number): string {
  const option = ALERT_METRIC_BY_ID.get(metric);
  const unit = option?.unit ?? '';
  const formatted = Number.isInteger(threshold) ? String(threshold) : threshold.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  if (unit === 'USD') return `$${formatted}`;
  if (unit === '%') return `${formatted}%`;
  return `${formatted} ${unit}`.trim();
}

export function describeRuleCondition(
  rule: Pick<AlertRule, 'operator' | 'threshold' | 'durationMs' | 'windowMs' | 'metric'>,
): string {
  const label = metricLabel(rule.metric);
  const threshold = formatThreshold(rule.metric, rule.threshold);
  switch (rule.operator) {
    case 'gt':
      return `${label} > ${threshold}`;
    case 'lt':
      return `${label} < ${threshold}`;
    case 'eq':
      return `${label} = ${threshold}`;
    case 'changePct':
      return `${label} changes ≥ ${Math.abs(rule.threshold)}% within ${Math.round(rule.windowMs / 1000)}s window`;
    case 'gtForDuration':
      return `${label} > ${threshold} for ${Math.round(rule.durationMs / 1000)}s`;
    default:
      return label;
  }
}

export function ruleSummary(rule: AlertRule, targetLabel: string): string {
  return `${targetLabel} · ${describeRuleCondition(rule)}`;
}
