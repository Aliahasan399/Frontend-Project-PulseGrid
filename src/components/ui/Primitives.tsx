import type {
  ButtonHTMLAttributes,
  ReactNode,
} from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Minus, RefreshCw } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cx } from '../../utils/cn';
import { Sparkline } from '../charts/Sparkline';

export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="1" y="1" width="42" height="42" rx="11" fill="var(--sidebar-bg)" stroke="rgba(255,255,255,0.08)" />
      <rect x="7" y="7" width="13" height="13" rx="3.4" fill="var(--sidebar-accent)" />
      <rect x="24" y="7" width="13" height="13" rx="3.4" fill="rgba(255,255,255,0.09)" />
      <rect x="7" y="24" width="13" height="13" rx="3.4" fill="rgba(255,255,255,0.09)" />
      <rect x="24" y="24" width="13" height="13" rx="3.4" fill="#5fd8e8" />
      <path
        d="M8 29.5h5.4l2-5 3.3 9 2.7-7.5 1.9 3.5h12"
        stroke="var(--sidebar-accent)"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  icon?: LucideIcon;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  block = false,
  icon: Icon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  const variantClass = variant === 'secondary' ? '' : `btn-${variant}`;
  return (
    <button
      type={type}
      className={cx('btn', variantClass, size !== 'md' && `btn-${size}`, block && 'btn-block', className)}
      {...rest}
    >
      {Icon ? <Icon size={size === 'sm' ? 13 : 15} strokeWidth={2} aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: 'sm' | 'md';
  active?: boolean;
  icon: LucideIcon;
  iconSize?: number;
}

export function IconButton({
  label,
  size = 'md',
  active = false,
  icon: Icon,
  iconSize,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx('icon-btn', size === 'sm' && 'icon-btn-sm', active && 'is-active', className)}
      {...rest}
    >
      <Icon size={iconSize ?? (size === 'sm' ? 14 : 17)} strokeWidth={1.9} aria-hidden="true" />
    </button>
  );
}

interface PanelProps {
  title?: ReactNode;
  eyebrow?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  flush?: boolean;
  tight?: boolean;
  className?: string;
  id?: string;
  ariaLabel?: string;
}

export function Panel({
  title,
  eyebrow,
  subtitle,
  actions,
  children,
  footer,
  flush = false,
  tight = false,
  className,
  id,
  ariaLabel,
}: PanelProps) {
  const hasHead = Boolean(title || eyebrow || subtitle || actions);
  return (
    <section className={cx('panel', className)} id={id} aria-label={ariaLabel ?? (typeof title === 'string' ? title : undefined)}>
      {hasHead ? (
        <div className="panel-head">
          <div className="panel-title-wrap">
            {eyebrow ? <p className="panel-eyebrow">{eyebrow}</p> : null}
            {title ? <h2 className="panel-title">{title}</h2> : null}
            {subtitle ? <p className="panel-sub">{subtitle}</p> : null}
          </div>
          {actions ? <div className="panel-actions">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cx('panel-body', flush && 'flush', tight && 'tight')}>{children}</div>
      {footer ? <div className="panel-foot">{footer}</div> : null}
    </section>
  );
}

export type BadgeTone =
  | 'neutral'
  | 'accent'
  | 'success'
  | 'info'
  | 'warning'
  | 'high'
  | 'critical';

export function Badge({
  tone = 'neutral',
  children,
  dot = false,
  className,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span className={cx('badge', `badge-${tone}`, className)}>
      {dot ? <span className="badge-dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

const SEVERITY_TONE: Record<string, BadgeTone> = {
  debug: 'neutral',
  info: 'info',
  low: 'info',
  warn: 'warning',
  medium: 'warning',
  warning: 'warning',
  error: 'high',
  high: 'high',
  critical: 'critical',
};

export function SeverityBadge({ severity, label }: { severity: string; label?: string }) {
  return (
    <Badge tone={SEVERITY_TONE[severity] ?? 'neutral'} dot>
      {label ?? severity}
    </Badge>
  );
}

export function HealthBadge({ status }: { status: string }) {
  const tone: BadgeTone =
    status === 'healthy'
      ? 'success'
      : status === 'degraded'
        ? 'warning'
        : status === 'critical' || status === 'down'
          ? 'critical'
          : 'neutral';
  return (
    <Badge tone={tone} dot>
      {status}
    </Badge>
  );
}

interface SegmentedProps<T extends string> {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  accent?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  accent = false,
  size = 'md',
  className,
}: SegmentedProps<T>) {
  return (
    <div
      className={cx('segmented', accent && 'segmented-accent', size === 'sm' && 'segmented-sm', className)}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  hideLabel?: boolean;
}

export function Switch({ checked, onChange, label, description, disabled = false, hideLabel = false }: SwitchProps) {
  if (hideLabel) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className="switch"
        onClick={() => onChange(!checked)}
      />
    );
  }
  return (
    <div className="switch-row">
      <div className="switch-copy">
        <span className="switch-label">{label}</span>
        {description ? <span className="switch-desc">{description}</span> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className="switch"
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

interface MetricCardProps {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  icon?: LucideIcon;
  accent?: boolean;
  trend?: {
    label: string;
    direction: 'up' | 'down' | 'flat';
    tone?: 'success' | 'critical' | 'neutral';
  };
  sparkline?: readonly number[];
  sparkColor?: string;
  className?: string;
}

export function MetricCard({
  label,
  value,
  unit,
  hint,
  icon: Icon,
  accent = false,
  trend,
  sparkline,
  sparkColor,
  className,
}: MetricCardProps) {
  const TrendIcon =
    trend?.direction === 'up' ? ArrowUpRight : trend?.direction === 'down' ? ArrowDownRight : Minus;
  const trendTone = trend?.tone ?? (trend?.direction === 'up' ? 'success' : trend?.direction === 'down' ? 'critical' : 'neutral');
  return (
    <article className={cx('metric-card', className)}>
      <div className="metric-head">
        <span className="metric-label">{label}</span>
        {Icon ? (
          <span className={cx('metric-icon', accent && 'is-accent')}>
            <Icon size={14} strokeWidth={2} aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <div className="metric-value-row">
        <span className="metric-value">{value}</span>
        {unit ? <span className="metric-unit">{unit}</span> : null}
      </div>
      <div className="metric-foot">
        <div className="metric-hint">
          {trend ? (
            <span
              className={cx(
                'trend',
                trendTone === 'success' && 'trend-up',
                trendTone === 'critical' && 'trend-down',
                trendTone === 'neutral' && 'trend-flat',
              )}
            >
              <TrendIcon size={11} aria-hidden="true" />
              {trend.label}
            </span>
          ) : null}
          {hint ? <div>{hint}</div> : null}
        </div>
        {sparkline && sparkline.length > 1 ? (
          <span className="metric-spark" style={{ color: sparkColor ?? 'var(--accent)' }}>
            <Sparkline values={sparkline} width={82} height={28} color="currentColor" />
          </span>
        ) : null}
      </div>
    </article>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      {Icon ? (
        <span className="empty-icon">
          <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
        </span>
      ) : null}
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Retry',
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div className="error-state" role="alert">
      <AlertTriangle size={16} aria-hidden="true" />
      <div className="grow">
        <h3>{title}</h3>
        <p>{message}</p>
        {onRetry ? (
          <Button size="sm" icon={RefreshCw} onClick={onRetry} style={{ marginTop: 8 }}>
            {retryLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function ProgressBar({
  value,
  tone = 'accent',
  label,
}: {
  value: number;
  tone?: 'accent' | 'warning' | 'critical';
  label: string;
}) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div
      className={cx('progress', tone === 'warning' && 'is-warning', tone === 'critical' && 'is-critical')}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function LiveStatusPill({
  connection,
  rate,
  compact = false,
}: {
  connection: 'connecting' | 'live' | 'paused' | 'reconnecting' | 'error' | 'external';
  rate?: number;
  compact?: boolean;
}) {
  const label =
    connection === 'live'
      ? 'Live'
      : connection === 'paused'
        ? 'Paused'
        : connection === 'external'
          ? 'External'
          : connection === 'connecting'
            ? 'Connecting'
            : connection === 'reconnecting'
              ? 'Reconnecting'
              : 'Stream error';
  const cls = cx(
    'status-pill',
    connection === 'live' && 'is-live',
    connection === 'paused' && 'is-paused',
    (connection === 'error' || connection === 'reconnecting') && 'is-error',
    connection === 'external' && 'is-external',
  );
  return (
    <span className={cls}>
      <span className="live-dot" aria-hidden="true" />
      {label}
      {!compact && typeof rate === 'number' && connection === 'live' ? (
        <span className="status-rate">{Math.round(rate).toLocaleString('en-US')}/s</span>
      ) : null}
    </span>
  );
}
