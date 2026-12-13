import { create } from 'zustand';

interface QuickTagState {
  /** Entries the sheet already opened for this session: it never opens on its own for them again. */
  shown: ReadonlySet<string>;
  /** Bumped by "Tag now" (Activity), which opens the sheet even for entries shown before. */
  manualRequest: number;
  markShown: (ids: readonly string[]) => void;
  requestOpen: () => void;
}

export const useQuickTagStore = create<QuickTagState>((set) => ({
  shown: new Set<string>(),
  manualRequest: 0,
  markShown: (ids) => set((s) => ({ shown: new Set([...s.shown, ...ids]) })),
  requestOpen: () => set((s) => ({ manualRequest: s.manualRequest + 1 })),
}));
