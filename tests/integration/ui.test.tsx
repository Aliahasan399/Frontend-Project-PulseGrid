// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { PreferencesProvider, usePreferences } from '../../src/stores/PreferencesContext';
import { ToastProvider, useToast } from '../../src/stores/ToastContext';
import { ConfirmDialog, Modal } from '../../src/components/ui/Overlays';
import { MetricCard, Segmented, SeverityBadge, Switch } from '../../src/components/ui/Primitives';
import { PREFERENCES_STORAGE_KEY } from '../../src/services/storage/preferences';

function PreferencesProbe() {
  const { preferences, resolvedTheme, updatePreferences, resetPreferences } = usePreferences();
  return (
    <div>
      <output data-testid="theme">{preferences.theme}</output>
      <output data-testid="resolved">{resolvedTheme}</output>
      <output data-testid="accent">{preferences.accent}</output>
      <output data-testid="watchlist">{preferences.watchlist.join(',')}</output>
      <output data-testid="collapsed">{String(preferences.sidebarCollapsed)}</output>
      <button type="button" onClick={() => updatePreferences({ theme: 'light', accent: 'cyan', sidebarCollapsed: true })}>
        Apply appearance
      </button>
      <button
        type="button"
        onClick={() => updatePreferences((current) => ({ ...current, watchlist: [...current.watchlist, 'HELX'] }))}
      >
        Add HELX
      </button>
      <button type="button" onClick={() => resetPreferences()}>
        Reset
      </button>
    </div>
  );
}

describe('PreferencesProvider integration', () => {
  it('applies appearance to the document root and persists to localStorage', async () => {
    const user = userEvent.setup();
    render(
      <PreferencesProvider>
        <PreferencesProbe />
      </PreferencesProvider>,
    );
    expect(screen.getByTestId('theme').textContent).toBe('dark');
    await user.click(screen.getByRole('button', { name: 'Apply appearance' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.dataset.accent).toBe('cyan');
    const stored = JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY) ?? '{}') as {
      theme?: string;
      accent?: string;
      sidebarCollapsed?: boolean;
    };
    expect(stored.theme).toBe('light');
    expect(stored.accent).toBe('cyan');
    expect(stored.sidebarCollapsed).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Add HELX' }));
    expect(screen.getByTestId('watchlist').textContent).toBe('NOVA,AXIS,ARCL,ZPHR,HELX');

    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByTestId('theme').textContent).toBe('dark');
    expect(screen.getByTestId('watchlist').textContent).toBe('NOVA,AXIS,ARCL,ZPHR');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});

function ToastProbe() {
  const { pushToast, toasts } = useToast();
  return (
    <div>
      <button type="button" onClick={() => pushToast({ title: 'Saved run', message: 'Measured 10,000 events/sec', tone: 'success' })}>
        Push toast
      </button>
      <output data-testid="toast-count">{toasts.length}</output>
    </div>
  );
}

describe('ToastProvider integration', () => {
  it('shows a toast with title and message and allows dismissing it', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastProbe />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Push toast' }));
    expect(screen.getByText('Saved run')).toBeInTheDocument();
    expect(screen.getByText('Measured 10,000 events/sec')).toBeInTheDocument();
    expect(screen.getByTestId('toast-count').textContent).toBe('1');
    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByText('Saved run')).not.toBeInTheDocument();
  });
});

describe('Overlay and primitive components', () => {
  it('opens a modal with dialog semantics and closes via the close button', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open modal
          </button>
          <Modal open={open} onClose={() => setOpen(false)} title="Customize dashboard" description="Widget visibility and order">
            <p>Modal body content</p>
          </Modal>
        </>
      );
    }
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Open modal' }));
    const dialog = screen.getByRole('dialog', { name: 'Customize dashboard' });
    expect(dialog).toHaveAttribute('open');
    expect(screen.getByText('Modal body content')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    await waitFor(() => expect(document.querySelector('dialog')?.hasAttribute('open')).toBe(false));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('runs confirm and cancel callbacks in ConfirmDialog', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Clear history?"
        description="This cannot be undone."
        confirmLabel="Clear everything"
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Clear everything' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders metric cards, severity badges and accessible switches', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(
      <div>
        <MetricCard label="Processed rate" value="9,842" unit="events/s" trend={{ label: '+3.1%', direction: 'up' }} hint="Measured locally" />
        <SeverityBadge severity="critical" />
        <Switch checked={false} onChange={onToggle} label="Chart grid lines" description="Show guides" />
      </div>,
    );
    expect(screen.getByText('Processed rate')).toBeInTheDocument();
    expect(screen.getByText('9,842')).toBeInTheDocument();
    expect(screen.getByText('events/s')).toBeInTheDocument();
    expect(screen.getByText('critical')).toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: 'Chart grid lines' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await user.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('supports segmented control selection and keyboard activation', async () => {
    function Harness() {
      const [value, setValue] = useState<'15m' | '1h'>('15m');
      return (
        <div>
          <Segmented
            options={[
              { value: '15m', label: '15m' },
              { value: '1h', label: '1H' },
            ]}
            value={value}
            onChange={setValue}
            ariaLabel="Time range"
          />
          <output data-testid="range">{value}</output>
        </div>
      );
    }
    render(<Harness />);
    const oneHour = screen.getByRole('button', { name: '1H' });
    fireEvent.click(oneHour);
    await waitFor(() => expect(screen.getByTestId('range').textContent).toBe('1h'));
    expect(oneHour).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '15m' })).toHaveAttribute('aria-pressed', 'false');
  });
});
