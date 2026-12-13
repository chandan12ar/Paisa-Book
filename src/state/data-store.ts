import { create } from 'zustand';

interface DataState {
  /** Bumped after every write so screens reload their queries. */
  version: number;
  bump: () => void;
}

export const useDataStore = create<DataState>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));

export function notifyDataChanged(): void {
  useDataStore.getState().bump();
}
