import type { AccentId, ResolvedTheme } from '../domain/types';

const ACCENT_COLORS: Record<ResolvedTheme, Record<AccentId, string>> = {
  dark: {
    volt: '#c7f56a',
    cyan: '#5fd8e8',
    amber: '#f5b955',
    rose: '#ff8ea8',
    violet: '#b2a4ff',
  },
  light: {
    volt: '#4d7500',
    cyan: '#077282',
    amber: '#8a5300',
    rose: '#a62e53',
    violet: '#5140b5',
  },
};

export interface ChartPalette {
  accent: string;
  accentSoft: string;
  series: string[];
  text: string;
  muted: string;
  grid: string;
  border: string;
  surface: string;
  tooltipBg: string;
  tooltipBorder: string;
  success: string;
  warning: string;
  critical: string;
  info: string;
  isLight: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '');
  const value = Number.parseInt(normalized, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function chartPalette(theme: ResolvedTheme, accentId: AccentId): ChartPalette {
  const accent = ACCENT_COLORS[theme][accentId];
  if (theme === 'light') {
    return {
      accent,
      accentSoft: hexToRgba(accent, 0.14),
      series: [accent, '#0a7f8d', '#9a5d00', '#5d4cc4', '#c53434', '#2f63c9'],
      text: '#111a16',
      muted: '#697a72',
      grid: 'rgba(31, 55, 36, 0.09)',
      border: '#dde4d8',
      surface: '#ffffff',
      tooltipBg: '#ffffff',
      tooltipBorder: '#c4cfbf',
      success: '#0f7a51',
      warning: '#9a5d00',
      critical: '#c53434',
      info: '#0a7f8d',
      isLight: true,
    };
  }
  return {
    accent,
    accentSoft: hexToRgba(accent, 0.16),
    series: [accent, '#5fd8e8', '#f5b955', '#b2a4ff', '#ff6b6b', '#7aa7ff'],
    text: '#edf4ef',
    muted: '#758680',
    grid: 'rgba(255, 255, 255, 0.055)',
    border: '#1b2726',
    surface: '#0f1515',
    tooltipBg: '#131b1b',
    tooltipBorder: '#2a3937',
    success: '#4ade9c',
    warning: '#f5b955',
    critical: '#ff6b6b',
    info: '#5fd8e8',
    isLight: false,
  };
}

export function baseTooltip(palette: ChartPalette) {
  return {
    trigger: 'axis' as const,
    confine: true,
    backgroundColor: palette.tooltipBg,
    borderColor: palette.tooltipBorder,
    borderWidth: 1,
    padding: [8, 10] as [number, number],
    textStyle: {
      color: palette.text,
      fontSize: 11,
      fontFamily: 'JetBrains Mono Variable, monospace',
    },
    axisPointer: {
      type: 'line' as const,
      lineStyle: { color: palette.muted, width: 1, type: 'dashed' as const },
    },
  };
}

export function baseAxis(palette: ChartPalette) {
  return {
    axisLine: { lineStyle: { color: palette.border } },
    axisTick: { show: false },
    axisLabel: {
      color: palette.muted,
      fontSize: 9.5,
      fontFamily: 'JetBrains Mono Variable, monospace',
      margin: 10,
    },
    splitLine: { lineStyle: { color: palette.grid, type: 'dashed' as const } },
  };
}
