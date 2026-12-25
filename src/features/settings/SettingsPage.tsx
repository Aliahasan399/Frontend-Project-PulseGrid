import { useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  Check,
  Database,
  Download,
  Info,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ui/Overlays';
import { Badge, Button, Panel, Segmented, Switch } from '../../components/ui/Primitives';
import {
  EVENT_BUFFER_OPTIONS,
  SCENARIOS,
  STREAM_RATE_OPTIONS,
  UI_INTERVAL_OPTIONS,
} from '../../domain/catalog';
import type { AccentId, Density, LandingPage, ScenarioId, TimeRange, ThemePreference } from '../../domain/types';
import { buildSettingsExport } from '../../services/export/exporters';
import {
  ACCENT_LABELS,
  LANDING_PAGE_LABELS,
  THEME_OPTIONS,
  TIME_RANGE_OPTIONS,
  validateImportedPreferences,
} from '../../services/storage/preferences';
import { usePreferences } from '../../stores/PreferencesContext';
import { useStreamService } from '../../stores/StreamProvider';
import { useToast } from '../../stores/ToastContext';
import { useWorkspace } from '../../stores/WorkspaceProvider';
import { cx } from '../../utils/cn';
import { downloadJson, readJsonFile, timestampSlug } from '../../utils/download';
import { formatNumber } from '../../utils/format';
import './settings.css';

const ACCENTS: Array<{ id: AccentId; swatch: string }> = [
  { id: 'volt', swatch: '#c7f56a' },
  { id: 'cyan', swatch: '#5fd8e8' },
  { id: 'amber', swatch: '#f5b955' },
  { id: 'rose', swatch: '#ff8ea8' },
  { id: 'violet', swatch: '#b2a4ff' },
];
const DENSITY_OPTIONS: Array<{ value: Density; label: string }> = [
  { value: 'comfortable', label: 'Comfortable' },
  { value: 'compact', label: 'Compact' },
];

export default function SettingsPage() {
  const {
    preferences,
    updatePreferences,
    resetPreferences,
    replacePreferences,
    storageError,
    resolvedTheme,
  } = usePreferences();
  const { pushToast } = useToast();
  const streamService = useStreamService();
  const { resetWorkspace, rules, alerts, incidents } = useWorkspace();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImport, setPendingImport] = useState<{ fileName: string; value: ReturnType<typeof validateImportedPreferences>['value'] } | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [resetPrefsOpen, setResetPrefsOpen] = useState(false);
  const [resetWorkspaceOpen, setResetWorkspaceOpen] = useState(false);

  const exportSettings = () => {
    try {
      downloadJson(`pulsegrid-settings-${timestampSlug()}.json`, JSON.parse(buildSettingsExport(preferences)));
      pushToast({ title: 'Settings exported', message: 'Validated preferences written to a local JSON download.', tone: 'success' });
    } catch {
      pushToast({ title: 'Settings export failed', message: 'The browser could not create the download.', tone: 'error' });
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportErrors([]);
    const read = await readJsonFile(file, 1024 * 1024);
    if (!read.ok) {
      setImportErrors([read.error]);
      pushToast({ title: 'Settings import failed', message: read.error, tone: 'error' });
      return;
    }
    const raw = read.value as { kind?: unknown; preferences?: unknown } | null;
    const candidate = raw && raw.kind === 'pulsegrid.preferences' && raw.preferences !== undefined ? raw.preferences : raw;
    const validation = validateImportedPreferences(candidate);
    if (!validation.ok || !validation.value) {
      setImportErrors(validation.errors);
      pushToast({ title: 'Settings file rejected', message: validation.errors[0] ?? 'Invalid settings structure.', tone: 'error' });
      return;
    }
    setPendingImport({ fileName: file.name, value: validation.value });
  };

  const applyImported = () => {
    if (!pendingImport?.value) return;
    replacePreferences(pendingImport.value);
    pushToast({ title: 'Settings imported', message: `Preferences from ${pendingImport.fileName} are now active and saved locally.`, tone: 'success' });
    setPendingImport(null);
  };

  const landingOptions = Object.entries(LANDING_PAGE_LABELS) as Array<[LandingPage, string]>;

  return (
    <div className="page page-enter">
      <header className="page-head">
        <div className="page-head-main">
          <p className="page-kicker">PulseGrid <span className="sep">/</span> Settings</p>
          <h1 className="page-title">Workspace settings</h1>
          <p className="page-sub">
            Personalise appearance, stream cadence, retention, notifications and default views. Changes apply instantly and persist
            in this browser only.
          </p>
        </div>
        <div className="page-head-actions">
          {storageError ? <Badge tone="critical" dot>Storage warning</Badge> : <Badge tone="success" dot><Check size={11} aria-hidden="true" /> Saved locally</Badge>}
          <Button icon={Download} onClick={exportSettings}>Export settings</Button>
          <input ref={fileInputRef} type="file" accept=".json,application/json" className="sr-only" onChange={(event) => void handleImportFile(event)} aria-label="Import settings JSON" />
          <Button icon={Upload} onClick={() => fileInputRef.current?.click()}>Import settings</Button>
        </div>
      </header>

      {storageError ? (
        <div className="banner banner-critical" role="alert">
          <Info size={15} aria-hidden="true" />
          <div><strong>Preferences are not being saved.</strong> {storageError}</div>
        </div>
      ) : null}

      {importErrors.length > 0 ? (
        <div className="banner banner-critical" role="alert">
          <Info size={15} aria-hidden="true" />
          <div>
            <strong>Imported JSON did not pass validation.</strong> No preferences were changed.
            <ul style={{ marginTop: 4, paddingLeft: 16, listStyle: 'disc' }}>
              {importErrors.map((error) => <li key={error}>{error}</li>)}
            </ul>
          </div>
        </div>
      ) : null}

      <div className="settings-grid">
        <Panel eyebrow="Appearance" title="Theme, accent and density" subtitle="Dark-first, with a tuned light theme and five signal accents.">
          <div className="settings-section">
            <div className="field">
              <span className="field-label">Theme</span>
              <Segmented
                options={THEME_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
                value={preferences.theme}
                onChange={(theme: ThemePreference) => updatePreferences({ theme })}
                ariaLabel="Color theme"
                accent
              />
              <span className="field-hint">Resolved theme: <strong className="tone-accent">{resolvedTheme}</strong>. System follows your OS color-scheme preference live.</span>
            </div>
            <div className="field">
              <span className="field-label">Accent color</span>
              <div className="accent-options" role="group" aria-label="Accent color">
                {ACCENTS.map((accent) => (
                  <button
                    key={accent.id}
                    type="button"
                    className={cx('accent-option', preferences.accent === accent.id && 'is-active')}
                    aria-pressed={preferences.accent === accent.id}
                    onClick={() => updatePreferences({ accent: accent.id })}
                  >
                    <span className="accent-dot" style={{ background: accent.swatch }} aria-hidden="true" />
                    {ACCENT_LABELS[accent.id]}
                  </button>
                ))}
              </div>
              <span className="field-hint">Accent affects navigation highlights, primary buttons, focus rings and chart series one.</span>
            </div>
            <div className="field">
              <span className="field-label">Density</span>
              <Segmented options={DENSITY_OPTIONS} value={preferences.density} onChange={(density: Density) => updatePreferences({ density })} ariaLabel="Interface density" />
              <span className="field-hint">Compact reduces event-table row height and control padding.</span>
            </div>
          </div>
        </Panel>

        <Panel eyebrow="Layout & navigation" title="Workspace defaults" subtitle="Decide where PulseGrid opens and how the shell behaves.">
          <div className="settings-section">
            <Switch
              checked={preferences.sidebarCollapsed}
              onChange={(sidebarCollapsed) => updatePreferences({ sidebarCollapsed })}
              label="Collapse sidebar"
              description="Keep navigation as a narrow icon rail with hover tooltips. Also available from the top bar."
            />
            <label className="field">
              <span className="field-label">Default landing page</span>
              <select className="select" value={preferences.defaultLanding} onChange={(event) => updatePreferences({ defaultLanding: event.target.value as LandingPage })}>
                {landingOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <span className="field-hint">Applied when PulseGrid opens at the root URL (/). Direct links always win.</span>
            </label>
            <label className="field">
              <span className="field-label">Default dashboard time range</span>
              <select className="select" value={preferences.defaultTimeRange} onChange={(event) => updatePreferences({ defaultTimeRange: event.target.value as TimeRange })}>
                {TIME_RANGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label} · {option.minutes} minutes</option>)}
              </select>
              <span className="field-hint">Initial range used by Command Center when no override is selected in the current view.</span>
            </label>
            <Switch
              checked={!preferences.guideDismissed}
              onChange={(show) => updatePreferences({ guideDismissed: !show })}
              label="Show tour hint on Command Center"
              description="A small dismissible banner links to the four-minute product walkthrough."
            />
          </div>
        </Panel>

        <Panel eyebrow="Charts" title="Visualization behaviour" subtitle="Charts update in place; ECharts animations respect this preference.">
          <div className="settings-section">
            <Switch
              checked={preferences.chartAnimations}
              onChange={(chartAnimations) => updatePreferences({ chartAnimations })}
              label="Chart transitions"
              description="Animate ECharts series when data or options change. Turn off for an instant redraw; system reduced-motion still applies to CSS."
            />
            <Switch
              checked={preferences.chartGrid}
              onChange={(chartGrid) => updatePreferences({ chartGrid })}
              label="Show chart grid lines"
              description="Display faint horizontal and vertical guides in the market chart and analytical charts."
            />
            <div className="banner">
              <Info size={14} aria-hidden="true" />
              <div>Market candles update with <span className="mono">series.update()</span> on a stable chart instance. ECharts canvases receive only compact snapshot options, never one update per event.</div>
            </div>
          </div>
        </Panel>

        <Panel eyebrow="Streaming & retention" title="Processing cadence" subtitle="These settings control presentation and bounded history, not the requested event rate shown in benchmarks.">
          <div className="settings-section">
            <div className="form-grid">
              <label className="field">
                <span className="field-label">Synthetic ingestion rate</span>
                <select className="select" value={preferences.streamRate} onChange={(event) => updatePreferences({ streamRate: Number(event.target.value) })}>
                  {STREAM_RATE_OPTIONS.map((option) => <option key={option} value={option}>{formatNumber(option, 0)} events/sec (requested)</option>)}
                </select>
                <span className="field-hint">Live worker target. Actual processed rate is reported from measured deltas.</span>
              </label>
              <label className="field">
                <span className="field-label">UI publication interval</span>
                <select className="select" value={preferences.uiIntervalMs} onChange={(event) => updatePreferences({ uiIntervalMs: Number(event.target.value) })}>
                  {UI_INTERVAL_OPTIONS.map((option) => <option key={option} value={option}>{option} ms · {Math.round(1000 / option)} snapshots/s</option>)}
                </select>
                <span className="field-hint">How often the worker may publish compact snapshots to React and canvases.</span>
              </label>
              <label className="field">
                <span className="field-label">Retained event buffer</span>
                <select className="select" value={preferences.eventBufferSize} onChange={(event) => updatePreferences({ eventBufferSize: Number(event.target.value) })}>
                  {EVENT_BUFFER_OPTIONS.map((option) => <option key={option} value={option}>{formatNumber(option, 0)} events</option>)}
                </select>
                <span className="field-hint">Older rows are evicted first. Lower buffers fill faster; higher buffers retain more for search.</span>
              </label>
              <label className="field">
                <span className="field-label">Default scenario</span>
                <select className="select" value={preferences.streamScenario} onChange={(event) => updatePreferences({ streamScenario: event.target.value as ScenarioId })}>
                  {SCENARIOS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
                <span className="field-hint">Persisted and applied when the stream worker (re)starts.</span>
              </label>
            </div>
            <div className="settings-actions">
              <Button
                size="sm"
                variant="ghost"
                icon={RotateCcw}
                onClick={() => {
                  streamService.clearEvents();
                  pushToast({ title: 'Retained event buffer cleared', tone: 'info' });
                }}
              >
                Clear retained event buffer
              </Button>
              <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>Max 8,000 UI events · service history 240 snapshots · 140 candles</span>
            </div>
          </div>
        </Panel>

        <Panel eyebrow="Notifications" title="Desktop delivery" subtitle="In-app notifications are always recorded in the local inbox.">
          <div className="settings-section">
            <div className="settings-readout">
              <div>
                <span className="eyebrow">Desktop notifications</span>
                <strong>{preferences.desktopNotifications ? 'Enabled' : 'Disabled'}</strong>
              </div>
              <div>
                <span className="eyebrow">Minimum severity</span>
                <strong style={{ textTransform: 'capitalize' }}>{preferences.notifyMinSeverity}</strong>
              </div>
            </div>
            <p className="field-hint">
              Browser permission is requested only when you explicitly enable desktop notifications in the Alert Center. PulseGrid
              never asks at startup and never sends notification content to a server.
            </p>
            <Link to="/alerts" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
              <BellRing size={13} aria-hidden="true" /> Manage in Alert Center
            </Link>
          </div>
        </Panel>

        <Panel eyebrow="Backup & reset" title="Local data controls" subtitle="Everything lives in this browser origin. Export before resetting if you want a copy.">
          <div className="settings-section">
            <div className="backup-row">
              <span className="backup-icon"><SlidersHorizontal size={16} aria-hidden="true" /></span>
              <div className="grow">
                <strong>Preferences</strong>
                <p>Theme, accent, density, default views, watchlist, simulated portfolio, dashboard layout and saved filters.</p>
              </div>
              <div className="btn-group">
                <Button size="sm" icon={Download} onClick={exportSettings}>Export</Button>
                <Button size="sm" icon={Upload} onClick={() => fileInputRef.current?.click()}>Import</Button>
                <Button size="sm" variant="danger" icon={Trash2} onClick={() => setResetPrefsOpen(true)}>Reset</Button>
              </div>
            </div>
            <div className="backup-row">
              <span className="backup-icon"><Database size={16} aria-hidden="true" /></span>
              <div className="grow">
                <strong>Workspace data</strong>
                <p>{rules.length} alert rules · {alerts.length} alerts · {incidents.length} incidents · notifications. Stored in IndexedDB.</p>
              </div>
              <div className="btn-group">
                <Button size="sm" variant="danger" icon={Trash2} onClick={() => setResetWorkspaceOpen(true)}>Reset workspace</Button>
              </div>
            </div>
            <div className="banner">
              <Info size={14} aria-hidden="true" />
              <div>Watchlist and portfolio are parts of preferences, so resetting preferences restores the seeded simulated watchlist and holdings. Resetting workspace data restores the six starter alert rules, seeded historical incidents and the initial notification.</div>
            </div>
          </div>
        </Panel>
      </div>

      <ConfirmDialog
        open={pendingImport !== null}
        onClose={() => setPendingImport(null)}
        title="Replace local preferences with imported settings?"
        description={
          pendingImport ? (
            <>
              <p><strong>{pendingImport.fileName}</strong> passed validation. Importing will replace your current theme, accent, watchlist, portfolio, saved filters, dashboard layout and stream defaults.</p>
              <p style={{ marginTop: 8 }}>Alerts, rules, incidents and benchmark history are stored separately and will not be changed.</p>
            </>
          ) : ''
        }
        confirmLabel="Apply imported settings"
        cancelLabel="Cancel"
        tone="default"
        onConfirm={applyImported}
      />

      <ConfirmDialog
        open={resetPrefsOpen}
        onClose={() => setResetPrefsOpen(false)}
        title="Reset all preferences?"
        description="Theme returns to dark, accent to Volt lime, dashboard widgets to default order, watchlist to NOVA/AXIS/ARCL/ZPHR, and the simulated portfolio to the seeded holdings. Workspace alerts and incidents are untouched."
        confirmLabel="Reset preferences"
        onConfirm={() => {
          resetPreferences();
          pushToast({ title: 'Preferences reset to defaults', tone: 'info' });
        }}
      />

      <ConfirmDialog
        open={resetWorkspaceOpen}
        onClose={() => setResetWorkspaceOpen(false)}
        title="Reset local workspace data?"
        description="This deletes all alert rules, alerts, incidents and notifications in IndexedDB and restores the starter configuration and seeded historical incidents. Benchmark history, replays and preferences are kept."
        confirmLabel="Reset workspace data"
        onConfirm={() => {
          resetWorkspace();
          pushToast({ title: 'Workspace data reset', message: 'Starter alert rules and seeded history restored.', tone: 'info' });
        }}
      />
    </div>
  );
}
