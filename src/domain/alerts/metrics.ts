import type { AlertMetric, AlertRule, EngineFrame } from '../types';
import { SERVICE_BY_ID } from '../catalog';
import { formatNumber } from '../../utils/format';

export interface MetricReading {
  value: number;
  metricLabel: string;
  targetLabel: string;
  targetType: 'instrument' | 'service' | 'global';
}

export function targetLabelFor(scope: AlertRule['scope'], targetId: string): string {
  if (scope === 'instrument') return targetId;
  if (scope === 'service') return SERVICE_BY_ID.get(targetId)?.name ?? targetId;
  return 'All services';
}

function readServiceMetric(
  frame: EngineFrame,
  rule: AlertRule,
  metric: AlertMetric,
): number | null {
  const services =
    rule.scope === 'service'
      ? frame.services.filter((service) => service.id === rule.targetId)
      : frame.services;
  if (services.length === 0) return null;

  if (rule.scope === 'service') {
    const service = services[0];
    if (!service) return null;
    switch (metric) {
      case 'cpu':
        return service.cpu;
      case 'memory':
        return service.memory;
      case 'apiLatency':
        return service.p95Latency;
      case 'apiErrorRate':
        return service.errorRate;
      case 'networkThroughput':
        return service.networkIn + service.networkOut;
      case 'serviceAvailability':
        return service.availability;
      case 'queueDepth':
        return service.queueDepth;
      default:
        return null;
    }
  }

  // Global aggregations are weighted by request share so one tiny service cannot
  // dominate fleet latency or error rate. Queue depth uses the hottest service.
  let weight = 0;
  let cpu = 0;
  let memory = 0;
  let p95 = 0;
  let error = 0;
  let availability = 0;
  let network = 0;
  let queue = 0;
  for (const service of services) {
    const w = Math.max(service.rps, 0.001);
    weight += w;
    cpu += service.cpu * w;
    memory += service.memory * w;
    p95 += service.p95Latency * w;
    error += service.errorRate * w;
    availability += service.availability * w;
    network += service.networkIn + service.networkOut;
    queue = Math.max(queue, service.queueDepth);
  }
  const denom = weight || 1;
  switch (metric) {
    case 'cpu':
      return cpu / denom;
    case 'memory':
      return memory / denom;
    case 'apiLatency':
      return p95 / denom;
    case 'apiErrorRate':
      return error / denom;
    case 'networkThroughput':
      return network;
    case 'serviceAvailability':
      return availability / denom;
    case 'queueDepth':
      return queue;
    default:
      return null;
  }
}

export function readAlertMetric(frame: EngineFrame, rule: AlertRule): MetricReading | null {
  const targetType = rule.scope;
  const targetLabel = targetLabelFor(rule.scope, rule.targetId);

  if (rule.scope === 'instrument') {
    const quote = frame.instruments.find((instrument) => instrument.symbol === rule.targetId);
    if (!quote) return null;
    if (rule.metric === 'price') {
      return { value: quote.price, metricLabel: 'Last price', targetLabel, targetType };
    }
    if (rule.metric === 'priceChangePct') {
      return { value: quote.changePct, metricLabel: 'Daily change %', targetLabel, targetType };
    }
    return null;
  }

  const value = readServiceMetric(frame, rule, rule.metric);
  if (value === null || !Number.isFinite(value)) return null;
  const labels: Record<AlertMetric, string> = {
    price: 'Last price',
    priceChangePct: 'Daily change %',
    cpu: rule.scope === 'global' ? 'Fleet CPU utilization' : 'CPU utilization',
    memory: rule.scope === 'global' ? 'Fleet memory utilization' : 'Memory utilization',
    apiLatency: rule.scope === 'global' ? 'Fleet P95 latency' : 'API P95 latency',
    apiErrorRate: rule.scope === 'global' ? 'Fleet error rate' : 'API error rate',
    networkThroughput: rule.scope === 'global' ? 'Total network throughput' : 'Network throughput',
    serviceAvailability:
      rule.scope === 'global' ? 'Fleet availability' : 'Service availability',
    queueDepth: rule.scope === 'global' ? 'Peak queue depth' : 'Queue depth',
  };
  return { value, metricLabel: labels[rule.metric], targetLabel, targetType };
}

export function formatMetricReading(metric: AlertMetric, value: number): string {
  const digits =
    metric === 'price' || metric === 'priceChangePct' || metric === 'apiErrorRate'
      ? 2
      : metric === 'serviceAvailability'
        ? 2
        : 1;
  const unit = {
    price: 'USD',
    priceChangePct: '%',
    cpu: '%',
    memory: '%',
    apiLatency: 'ms',
    apiErrorRate: '%',
    networkThroughput: 'MB/s',
    serviceAvailability: '%',
    queueDepth: 'msgs',
  }[metric];
  if (unit === 'USD') return `$${formatNumber(value, 2)}`;
  if (unit === '%') return `${formatNumber(value, digits)}%`;
  return `${formatNumber(value, digits)} ${unit}`;
}
