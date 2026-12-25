import { useId } from 'react';

interface SparklineProps {
  values: readonly number[];
  width?: number;
  height?: number;
  color?: string;
  area?: boolean;
  strokeWidth?: number;
  className?: string;
}

/**
 * Lightweight SVG trend line. Decorative: callers always show the numeric value
 * alongside it, so the sparkline itself is hidden from assistive technology.
 */
export function Sparkline({
  values,
  width = 88,
  height = 28,
  color = 'currentColor',
  area = true,
  strokeWidth = 1.6,
  className,
}: SparklineProps) {
  const gradientId = useId().replace(/:/g, '');
  const clean = values.filter((value) => Number.isFinite(value));
  if (clean.length < 2) {
    return (
      <svg
        className={`sparkline ${className ?? ''}`}
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
      >
        <line
          x1="2"
          x2={width - 2}
          y1={height / 2}
          y2={height / 2}
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="3 3"
          opacity="0.35"
        />
      </svg>
    );
  }

  const padding = 2.5;
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const range = max - min || 1;
  const stepX = (width - padding * 2) / (clean.length - 1);
  const points = clean.map((value, index) => {
    const x = padding + index * stepX;
    const y = padding + (1 - (value - min) / range) * (height - padding * 2);
    return { x, y };
  });
  const linePath = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(' ');
  const areaPath = `${linePath} L${(points[points.length - 1]?.x ?? width - padding).toFixed(2)} ${height - padding} L${padding} ${height - padding} Z`;

  return (
    <svg
      className={`sparkline ${className ?? ''}`}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
    >
      {area ? (
        <>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.24" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill={`url(#${gradientId})`} />
        </>
      ) : null}
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={points[points.length - 1]?.x}
        cy={points[points.length - 1]?.y}
        r="1.9"
        fill={color}
      />
    </svg>
  );
}
