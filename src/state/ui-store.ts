import { create } from 'zustand';

export type ThemePref = 'system' | 'light' | 'dark';

interface UiState {
  themePref: ThemePref;
  /** Shows ₹•••• instead of amounts. */
  privacyMode: boolean;
  /** True while the app-lock gate is up. */
  locked: boolean;
  setThemePref: (p: ThemePref) => void;
  togglePrivacy: () => void;
  setLocked: (v: boolean) => void;
}

export const useUiStore = create<UiState>((set) => ({
  themePref: 'system',
  privacyMode: false,
  locked: true,
  setThemePref: (themePref) => set({ themePref }),
  togglePrivacy: () => set((s) => ({ privacyMode: !s.privacyMode })),
  setLocked: (locked) => set({ locked }),
}));
