import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Preferences, ResolvedTheme } from '../domain/types';
import {
  createDefaultPreferences,
  loadPreferences,
  resolveTheme,
  savePreferences,
} from '../services/storage/preferences';

interface PreferencesContextValue {
  preferences: Preferences;
  resolvedTheme: ResolvedTheme;
  storageError: string | null;
  updatePreferences: (patch: Partial<Preferences> | ((current: Preferences) => Preferences)) => void;
  resetPreferences: () => void;
  replacePreferences: (next: Preferences) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function systemPrefersLight(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: light)').matches;
}

function applyRootAttributes(theme: ResolvedTheme, preferences: Preferences): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.accent = preferences.accent;
  root.dataset.density = preferences.density;
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#070a0a' : '#f1f3ed');
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>(() => {
    try {
      return loadPreferences();
    } catch {
      return createDefaultPreferences();
    }
  });
  const [systemLight, setSystemLight] = useState<boolean>(systemPrefersLight);
  const [storageError, setStorageError] = useState<string | null>(null);
  const resolvedTheme = resolveTheme(preferences.theme, systemLight);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const handleChange = (event: MediaQueryListEvent) => setSystemLight(event.matches);
    setSystemLight(query.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    applyRootAttributes(resolvedTheme, preferences);
  }, [resolvedTheme, preferences]);

  useEffect(() => {
    const result = savePreferences(preferences);
    setStorageError(result.ok ? null : (result.error ?? 'Preferences could not be saved.'));
  }, [preferences]);

  const updatePreferences = useCallback(
    (patch: Partial<Preferences> | ((current: Preferences) => Preferences)) => {
      setPreferences((current) =>
        typeof patch === 'function' ? patch(current) : { ...current, ...patch },
      );
    },
    [],
  );

  const resetPreferences = useCallback(() => {
    setPreferences(createDefaultPreferences());
  }, []);

  const replacePreferences = useCallback((next: Preferences) => {
    setPreferences(next);
  }, []);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      preferences,
      resolvedTheme,
      storageError,
      updatePreferences,
      resetPreferences,
      replacePreferences,
    }),
    [preferences, resolvedTheme, storageError, updatePreferences, resetPreferences, replacePreferences],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences must be used inside PreferencesProvider');
  return context;
}
