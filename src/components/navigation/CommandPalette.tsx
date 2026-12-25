import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BellRing,
  Command,
  Compass,
  Layers,
  Moon,
  Pause,
  Play,
  Search,
  Server,
  Siren,
  Sun,
  Activity,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ALL_NAV_ITEMS } from '../../app/navigation';
import { INSTRUMENTS, SERVICES } from '../../domain/catalog';
import type { AlertRecord } from '../../domain/types';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStream, useStreamService } from '../../stores/StreamProvider';
import { useToast } from '../../stores/ToastContext';
import { useUI, type PaletteScope } from '../../stores/UIContext';
import { useWorkspace } from '../../stores/WorkspaceProvider';
import { cx } from '../../utils/cn';
import { formatCurrency, formatElapsed, formatTime } from '../../utils/format';

const SCOPES: Array<{ value: PaletteScope; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'commands', label: 'Commands' },
  { value: 'instruments', label: 'Instruments' },
  { value: 'services', label: 'Services' },
  { value: 'alerts', label: 'Alerts' },
  { value: 'incidents', label: 'Incidents' },
  { value: 'events', label: 'Events' },
];

interface CommandEntry {
  id: string;
  title: string;
  subtitle: string;
  meta?: string;
  icon: LucideIcon;
  keywords?: string;
  run: () => void;
}

interface PaletteResult {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  meta: string;
  icon: LucideIcon;
  run: () => void;
}

function paletteAlertLink(alert: AlertRecord): string {
  if (alert.targetType === 'instrument') return `/markets?symbol=${encodeURIComponent(alert.targetId)}`;
  if (alert.targetType === 'service') return `/infrastructure/${encodeURIComponent(alert.targetId)}`;
  return '/infrastructure';
}

export function CommandPalette() {
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const { paletteOpen, paletteSeed, closePalette, openGuide } = useUI();
  const { updatePreferences, resolvedTheme } = usePreferences();
  const stream = useStream();
  const streamService = useStreamService();
  const { alerts, incidents } = useWorkspace();

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<PaletteScope>('all');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!paletteOpen) return;
    setQuery(paletteSeed.query ?? '');
    setScope(paletteSeed.scope ?? 'all');
    setActiveIndex(0);
  }, [paletteOpen, paletteSeed]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (paletteOpen) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 20);
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        window.clearTimeout(timer);
        document.body.style.overflow = previousOverflow;
      };
    }
    if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
    return undefined;
  }, [paletteOpen]);

  useEffect(() => {
    if (!paletteOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [paletteOpen, scope]);

  const commands = useMemo<CommandEntry[]>(() => {
    const navCommands: CommandEntry[] = ALL_NAV_ITEMS.map((item) => ({
      id: `nav:${item.to}`,
      title: `Open ${item.label}`,
      subtitle: item.description,
      meta: 'Navigate',
      icon: item.icon,
      keywords: item.shortLabel,
      run: () => {
        navigate(item.to);
        closePalette();
      },
    }));

    const searchCommands: CommandEntry[] = [
      {
        id: 'action:search-instruments',
        title: 'Search instruments',
        subtitle: 'Filter the palette to simulated market instruments',
        meta: 'Scope',
        icon: Search,
        keywords: 'markets tickers symbols stocks',
        run: () => {
          setScope('instruments');
          setQuery('');
          setActiveIndex(0);
        },
      },
      {
        id: 'action:search-services',
        title: 'Search services',
        subtitle: 'Filter the palette to infrastructure services',
        meta: 'Scope',
        icon: Search,
        keywords: 'infra api latency',
        run: () => {
          setScope('services');
          setQuery('');
          setActiveIndex(0);
        },
      },
      {
        id: 'action:toggle-theme',
        title: `Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`,
        subtitle: `Current resolved theme is ${resolvedTheme}`,
        meta: 'Appearance',
        icon: resolvedTheme === 'dark' ? Sun : Moon,
        keywords: 'appearance dark light mode',
        run: () => {
          updatePreferences({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' });
          closePalette();
        },
      },
    ];

    if (stream.connection === 'live' || stream.connection === 'external') {
      searchCommands.push({
        id: 'action:pause-streams',
        title: 'Pause streams',
        subtitle: 'Freeze synthetic ingestion or buffer external events',
        meta: 'Stream',
        icon: Pause,
        keywords: 'stop freeze pause',
        run: () => {
          streamService.pause();
          closePalette();
          pushToast({ title: 'Streams paused', message: 'Resume from the top bar or command palette.', tone: 'info' });
        },
      });
    } else if (stream.connection === 'paused') {
      searchCommands.push({
        id: 'action:resume-streams',
        title: 'Resume streams',
        subtitle: 'Continue generating and aggregating events',
        meta: 'Stream',
        icon: Play,
        keywords: 'start continue resume',
        run: () => {
          streamService.resume();
          closePalette();
          pushToast({ title: 'Streams resumed', tone: 'success' });
        },
      });
    }

    searchCommands.push({
      id: 'action:open-tour',
      title: 'Open product tour',
      subtitle: 'A four-minute path through PulseGrid’s engineering capabilities',
      meta: 'Help',
      icon: Compass,
      keywords: 'guide walkthrough demo help',
      run: () => {
        closePalette();
        openGuide();
      },
    });

    return [...navCommands, ...searchCommands];
  }, [closePalette, navigate, openGuide, pushToast, resolvedTheme, stream.connection, streamService, updatePreferences]);

  const sections = useMemo(() => {
    const rawQuery = query.trim();
    const commandOnly = rawQuery.startsWith('>');
    const effectiveQuery = (commandOnly ? rawQuery.slice(1) : rawQuery).trim().toLowerCase();
    const matches = (text: string) => effectiveQuery.length === 0 || text.toLowerCase().includes(effectiveQuery);
    const groups: Array<{ label: string; items: Omit<PaletteResult, 'id'>[] }> = [];

    if (scope === 'all' || scope === 'commands' || commandOnly) {
      const matchedCommands = commands
        .filter((command) => matches(`${command.title} ${command.subtitle} ${command.keywords ?? ''}`))
        .slice(0, 9)
        .map((command) => ({
          group: 'Commands',
          title: command.title,
          subtitle: command.subtitle,
          meta: command.meta ?? 'Command',
          icon: command.icon,
          run: command.run,
        }));
      if (matchedCommands.length > 0) groups.push({ label: 'Commands', items: matchedCommands });
    }

    if (!commandOnly) {
      const includeInstruments = scope === 'all' || scope === 'instruments';
      const includeServices = scope === 'all' || scope === 'services';
      const includeAlerts = scope === 'all' || scope === 'alerts';
      const includeIncidents = scope === 'all' || scope === 'incidents';
      const includeEvents = scope === 'all' || scope === 'events';
      const allowEntityBrowsing = effectiveQuery.length > 0 || scope !== 'all';

      if (allowEntityBrowsing && includeInstruments) {
        const definitions = stream.seed?.instruments ?? INSTRUMENTS;
        const items = definitions
          .filter((instrument) => matches(`${instrument.symbol} ${instrument.name} ${instrument.sector} ${instrument.description}`))
          .slice(0, 6)
          .map((instrument) => {
            const quote = stream.snapshot?.frame.instruments.find((entry) => entry.symbol === instrument.symbol);
            return {
              group: 'Instruments',
              title: `${instrument.symbol} · ${instrument.name}`,
              subtitle: quote
                ? `${formatCurrency(quote.price)} · ${quote.changePct >= 0 ? '+' : ''}${quote.changePct.toFixed(2)}% · ${instrument.sector}`
                : `${instrument.sector} · simulated instrument`,
              meta: instrument.sector,
              icon: Activity,
              run: () => {
                navigate(`/markets?symbol=${encodeURIComponent(instrument.symbol)}`);
                closePalette();
              },
            };
          });
        if (items.length > 0) groups.push({ label: 'Instruments', items });
      }

      if (allowEntityBrowsing && includeServices) {
        const definitions = stream.seed?.services ?? SERVICES;
        const items = definitions
          .filter((service) => matches(`${service.name} ${service.shortName} ${service.description} ${service.team} ${service.region}`))
          .slice(0, 6)
          .map((service) => {
            const status = stream.snapshot?.frame.services.find((entry) => entry.id === service.id)?.status;
            return {
              group: 'Services',
              title: service.name,
              subtitle: `${service.shortName} · ${service.region} · ${service.team}`,
              meta: status ?? 'Service',
              icon: Server,
              run: () => {
                navigate(`/infrastructure/${encodeURIComponent(service.id)}`);
                closePalette();
              },
            };
          });
        if (items.length > 0) groups.push({ label: 'Services', items });
      }

      if (allowEntityBrowsing && includeAlerts) {
        const items = alerts
          .filter((alert) => matches(`${alert.ruleName} ${alert.targetLabel} ${alert.message} ${alert.status}`))
          .slice(0, 5)
          .map((alert) => ({
            group: 'Alerts',
            title: alert.ruleName,
            subtitle: `${alert.targetLabel} · ${alert.message}`,
            meta: `Alert · ${alert.status}`,
            icon: BellRing,
            run: () => {
              navigate(paletteAlertLink(alert));
              closePalette();
            },
          }));
        if (items.length > 0) groups.push({ label: 'Alerts', items });
      }

      if (allowEntityBrowsing && includeIncidents) {
        const items = incidents
          .filter((incident) => matches(`${incident.title} ${incident.description} ${incident.owner ?? ''} ${incident.status}`))
          .slice(0, 5)
          .map((incident) => ({
            group: 'Incidents',
            title: incident.title,
            subtitle: `${incident.status} · ${incident.severity}${incident.owner ? ` · ${incident.owner}` : ' · unassigned'}`,
            meta: 'Incident',
            icon: Siren,
            run: () => {
              navigate(`/incidents?incident=${encodeURIComponent(incident.id)}`);
              closePalette();
            },
          }));
        if (items.length > 0) groups.push({ label: 'Incidents', items });
      }

      if (includeEvents && effectiveQuery.length > 0) {
        const items = [...stream.events]
          .reverse()
          .filter((event) =>
            matches(
              `${event.id} ${event.entity} ${event.type} ${event.source} ${event.severity} ${event.message} ${event.metric}`,
            ),
          )
          .slice(0, 8)
          .map((event) => ({
            group: 'Retained events',
            title: `${event.entity} · ${event.type}`,
            subtitle: event.message,
            meta: `${event.severity} · ${formatTime(event.timestamp)}`,
            icon: Layers,
            run: () => {
              navigate(`/stream?event=${encodeURIComponent(event.id)}`);
              closePalette();
            },
          }));
        if (items.length > 0) groups.push({ label: 'Retained events', items });
      }
    }

    let counter = 0;
    const indexed = groups.map((group) => ({
      label: group.label,
      items: group.items.map((item) => ({ ...item, id: `palette-item-${counter++}` })),
    }));
    const flat = indexed.flatMap((group) => group.items);
    return { sections: indexed, flat };
    // stream.events identity changes on each snapshot; palette results refresh accordingly.
  }, [alerts, closePalette, commands, incidents, navigate, query, scope, stream.events, stream.seed, stream.snapshot]);

  const { sections: groupedResults, flat: flatResults } = sections;
  const safeActive = flatResults.length === 0 ? -1 : Math.min(activeIndex, flatResults.length - 1);

  useEffect(() => {
    if (safeActive < 0) return;
    const element = document.getElementById(`palette-item-${safeActive}`);
    element?.scrollIntoView({ block: 'nearest' });
  }, [safeActive]);

  const runActive = () => {
    if (safeActive < 0) return;
    const item = flatResults[safeActive];
    if (item) item.run();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (flatResults.length > 0) setActiveIndex((safeActive + 1) % flatResults.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (flatResults.length > 0) setActiveIndex((safeActive - 1 + flatResults.length) % flatResults.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runActive();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closePalette();
    }
  };

  const totalText = `${flatResults.length} result${flatResults.length === 1 ? '' : 's'}`;
  const liveElapsed =
    stream.snapshot && stream.connection === 'live'
      ? formatElapsed(stream.snapshot.counters.processed)
      : '';

  return (
    <dialog
      ref={dialogRef}
      className="dialog palette-dialog"
      aria-label="Command palette and global search"
      onCancel={(event) => {
        event.preventDefault();
        closePalette();
      }}
      onMouseDown={(event) => {
        if (event.target === dialogRef.current) closePalette();
      }}
    >
      <div className="palette-surface">
        <div className="palette-input-row">
          <Search size={17} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="palette-input"
            placeholder="Jump to a page, search instruments, services, events… (type > for commands)"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-listbox"
            aria-autocomplete="list"
            aria-activedescendant={safeActive >= 0 ? `palette-item-${safeActive}` : undefined}
            aria-label="Search commands and workspace entities"
            autoComplete="off"
            spellCheck={false}
          />
          <span className="kbd">Esc</span>
        </div>

        <div className="palette-scopes" role="group" aria-label="Filter palette scope">
          {SCOPES.map((option) => (
            <button
              key={option.value}
              type="button"
              className="chip"
              aria-pressed={scope === option.value}
              onClick={() => {
                setScope(option.value);
                setActiveIndex(0);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="palette-list" id="palette-listbox" role="listbox" aria-label="Search results" ref={listRef}>
          {flatResults.length === 0 ? (
            <div className="palette-empty">
              <div className="empty-state" style={{ minHeight: 120, padding: '20px 12px' }}>
                <span className="empty-icon">
                  <Command size={18} aria-hidden="true" />
                </span>
                <h3>No matches for “{query.trim() || SCOPES.find((item) => item.value === scope)?.label}”</h3>
                <p>
                  Try a ticker like NOVA, a service like payments-api, an event type like request.failed, or clear the
                  scope filter.
                </p>
              </div>
            </div>
          ) : (
            groupedResults.map((group) => (
              <div className="palette-group" key={group.label}>
                <div className="palette-group-label">
                  {group.label} · {group.items.length}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const index = Number(item.id.replace('palette-item-', ''));
                  const active = index === safeActive;
                  return (
                    <button
                      key={item.id}
                      id={item.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={cx('palette-item', active && 'is-active')}
                      onMouseEnter={() => setActiveIndex(index)}
                      onMouseMove={() => {
                        if (activeIndex !== index) setActiveIndex(index);
                      }}
                      onClick={() => item.run()}
                    >
                      <span className="palette-item-icon">
                        <Icon size={15} aria-hidden="true" />
                      </span>
                      <span className="palette-item-copy">
                        <span className="palette-item-title">{item.title}</span>
                        <span className="palette-item-sub">{item.subtitle}</span>
                      </span>
                      <span className="palette-item-meta">{item.meta}</span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="palette-foot">
          <span>
            <span className="kbd">↑</span>
            <span className="kbd">↓</span> navigate
          </span>
          <span>
            <span className="kbd">↵</span> open
          </span>
          <span>
            <span className="kbd">Esc</span> close
          </span>
          <span className="sr-only" aria-live="polite">
            {totalText}
          </span>
          <span className="palette-foot-brand">
            {stream.connection === 'live' ? `PulseGrid · live${liveElapsed ? ` · ${liveElapsed}` : ''}` : 'PulseGrid · local-first'}
          </span>
        </div>
      </div>
    </dialog>
  );
}
