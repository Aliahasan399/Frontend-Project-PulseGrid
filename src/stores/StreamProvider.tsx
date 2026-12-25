import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { StreamService } from '../services/stream/streamService';
import type { StreamUiState } from '../domain/types';
import { usePreferences } from './PreferencesContext';

const StreamContext = createContext<StreamService | null>(null);

interface StreamProviderProps {
  children: ReactNode;
  /** Dev-only Lighthouse hook. Not compiled into production because callers pass undefined. */
  auditHooks?: { disableStream: boolean };
}

export function StreamProvider({ children, auditHooks }: StreamProviderProps) {
  const [service] = useState(() => new StreamService());
  const { preferences } = usePreferences();

  useEffect(() => {
    if (auditHooks?.disableStream) return undefined;
    service.start();
    return () => service.dispose();
  }, [service, auditHooks?.disableStream]);

  useEffect(() => {
    service.configure({
      requestedRate: preferences.streamRate,
      scenario: preferences.streamScenario,
      uiIntervalMs: preferences.uiIntervalMs,
    });
  }, [service, preferences.streamRate, preferences.streamScenario, preferences.uiIntervalMs]);

  useEffect(() => {
    service.setRetainedLimit(preferences.eventBufferSize);
  }, [service, preferences.eventBufferSize]);

  const value = useMemo(() => service, [service]);
  return <StreamContext.Provider value={value}>{children}</StreamContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStreamService(): StreamService {
  const context = useContext(StreamContext);
  if (!context) throw new Error('useStreamService must be used inside StreamProvider');
  return context;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStream(): StreamUiState {
  const service = useStreamService();
  return useSyncExternalStore(service.subscribe, service.getSnapshot, service.getSnapshot);
}
