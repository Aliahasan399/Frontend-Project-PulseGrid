import {
  BellRing,
  Boxes,
  CandlestickChart,
  Cpu,
  FlaskConical,
  Gauge,
  History,
  LayoutDashboard,
  ListFilter,
  Settings,
  Siren,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { LandingPage } from '../domain/types';

export interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
  end?: boolean;
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    label: 'Monitor',
    items: [
      {
        to: '/command-center',
        label: 'Command Center',
        shortLabel: 'Overview',
        description: 'Fleet health, markets and live activity at a glance',
        icon: LayoutDashboard,
      },
      {
        to: '/markets',
        label: 'Market Intelligence',
        shortLabel: 'Markets',
        description: 'Simulated watchlist, candles, comparisons and portfolio',
        icon: CandlestickChart,
      },
      {
        to: '/infrastructure',
        label: 'Infrastructure Observatory',
        shortLabel: 'Infrastructure',
        description: 'Service mesh telemetry, latency and resource pressure',
        icon: Boxes,
      },
      {
        to: '/stream',
        label: 'Stream Explorer',
        shortLabel: 'Stream',
        description: 'Virtualised event explorer with a live worker pipeline',
        icon: ListFilter,
      },
    ],
  },
  {
    label: 'Respond',
    items: [
      {
        to: '/alerts',
        label: 'Alert Center',
        shortLabel: 'Alerts',
        description: 'Rule management, active alerts and notification triggers',
        icon: BellRing,
      },
      {
        to: '/incidents',
        label: 'Incident Management',
        shortLabel: 'Incidents',
        description: 'Triage, ownership, notes and resolution timelines',
        icon: Siren,
      },
    ],
  },
  {
    label: 'Analyze',
    items: [
      {
        to: '/replay',
        label: 'Session Replay',
        shortLabel: 'Replay',
        description: 'Deterministic recorded scenarios with timeline scrubbing',
        icon: History,
      },
      {
        to: '/performance',
        label: 'Performance Laboratory',
        shortLabel: 'Performance',
        description: 'Measured throughput benchmarks, naive vs optimised',
        icon: Gauge,
      },
      {
        to: '/engineering',
        label: 'Engineering Showcase',
        shortLabel: 'Engineering',
        description: 'Architecture, pipeline diagrams and honest limits',
        icon: Cpu,
      },
    ],
  },
];

export const SETTINGS_NAV: NavItem = {
  to: '/settings',
  label: 'Settings',
  shortLabel: 'Settings',
  description: 'Appearance, workspace, alerts and data controls',
  icon: Settings,
};

export const ALL_NAV_ITEMS: NavItem[] = [...NAV_SECTIONS.flatMap((section) => section.items), SETTINGS_NAV];

export const LANDING_ROUTES: Record<LandingPage, string> = {
  'command-center': '/command-center',
  markets: '/markets',
  infrastructure: '/infrastructure',
  stream: '/stream',
  alerts: '/alerts',
  incidents: '/incidents',
  replay: '/replay',
  performance: '/performance',
  engineering: '/engineering',
};

export function pageLabelForPath(pathname: string): string {
  if (pathname === '/' || pathname === '') return 'Command Center';
  if (pathname.startsWith('/infrastructure/')) {
    const serviceId = pathname.split('/')[2] ?? '';
    const label = serviceId
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
    return `Infrastructure / ${label}`;
  }
  const match = ALL_NAV_ITEMS.find((item) =>
    item.to === '/' ? pathname === '/' : pathname === item.to || pathname.startsWith(`${item.to}/`),
  );
  return match?.label ?? 'Workspace';
}

export const ENGINEERING_ICON = FlaskConical;
