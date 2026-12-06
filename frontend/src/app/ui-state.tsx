import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

type Panel = 'cart' | 'wishlist' | 'nav' | null;
type UiState = { panel: Panel; open: (p: Exclude<Panel, null>) => void; close: () => void };

const Ctx = createContext<UiState | null>(null);

export function UiStateProvider({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<Panel>(null);
  const open = useCallback((p: Exclude<Panel, null>) => setPanel(p), []);
  const close = useCallback(() => setPanel(null), []);
  const value = useMemo(() => ({ panel, open, close }), [panel, open, close]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useUi() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useUi must be used inside UiStateProvider');
  return v;
}
