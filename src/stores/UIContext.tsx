import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type PaletteScope = 'all' | 'commands' | 'instruments' | 'services' | 'alerts' | 'incidents' | 'events';

export interface PaletteSeed {
  query?: string;
  scope?: PaletteScope;
}

interface UIContextValue {
  paletteOpen: boolean;
  paletteSeed: PaletteSeed;
  openPalette: (seed?: PaletteSeed) => void;
  closePalette: () => void;
  guideOpen: boolean;
  openGuide: () => void;
  closeGuide: () => void;
}

const UIContext = createContext<UIContextValue | null>(null);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function UIProvider({ children }: { children: ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteSeed, setPaletteSeed] = useState<PaletteSeed>({});
  const [guideOpen, setGuideOpen] = useState(false);

  const openPalette = useCallback((seed: PaletteSeed = {}) => {
    setPaletteSeed({ query: seed.query ?? '', scope: seed.scope ?? 'all' });
    setPaletteOpen(true);
  }, []);

  const closePalette = useCallback(() => setPaletteOpen(false), []);
  const openGuide = useCallback(() => setGuideOpen(true), []);
  const closeGuide = useCallback(() => setGuideOpen(false), []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteSeed((current) => (paletteOpen ? current : { query: '', scope: 'all' }));
        setPaletteOpen((open) => !open);
        return;
      }
      if (event.key === '/' && !isTypingTarget(event.target) && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (paletteOpen || document.querySelector('dialog[open]')) return;
        event.preventDefault();
        setPaletteSeed({ query: '', scope: 'all' });
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [paletteOpen]);

  const value = useMemo<UIContextValue>(
    () => ({
      paletteOpen,
      paletteSeed,
      openPalette,
      closePalette,
      guideOpen,
      openGuide,
      closeGuide,
    }),
    [paletteOpen, paletteSeed, openPalette, closePalette, guideOpen, openGuide, closeGuide],
  );

  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useUI(): UIContextValue {
  const context = useContext(UIContext);
  if (!context) throw new Error('useUI must be used inside UIProvider');
  return context;
}
