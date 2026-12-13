import { create } from 'zustand';

export type ThemePref = 'system' | 'light' | 'dark';

export interface UiPrefs {
  themePref: ThemePref;
  privacyMode: boolean;
  lockEnabled: boolean;
}

export const UI_PREFS_KEY = 'ui_prefs';

/** Only known values get through; anything else keeps the safe default. */
export function cleanPrefs(raw: unknown): Partial<UiPrefs> {
  const o = (raw ?? {}) as Record<string, unknown>;
  const out: Partial<UiPrefs> = {};
  if (o.themePref === 'system' || o.themePref === 'light' || o.themePref === 'dark') out.themePref = o.themePref;
  if (typeof o.privacyMode === 'boolean') out.privacyMode = o.privacyMode;
  if (typeof o.lockEnabled === 'boolean') out.lockEnabled = o.lockEnabled;
  return out;
}

interface UiState {
  themePref: ThemePref;
  /** Shows ₹•••• instead of amounts. */
  privacyMode: boolean;
  /** True while the app-lock gate is up. */
  locked: boolean;
  /** Ask for the phone passcode on open (default on). */
  lockEnabled: boolean;
  setLockEnabled: (v: boolean) => void;
  hydrate: (p: Partial<UiPrefs>) => void;
  setThemePref: (p: ThemePref) => void;
  togglePrivacy: () => void;
  setLocked: (v: boolean) => void;
}

export const useUiStore = create<UiState>((set) => ({
  themePref: 'system',
  privacyMode: false,
  locked: true,
  lockEnabled: true,
  setLockEnabled: (lockEnabled) => set({ lockEnabled }),
  hydrate: (p) => set(p),
  setThemePref: (themePref) => set({ themePref }),
  togglePrivacy: () => set((s) => ({ privacyMode: !s.privacyMode })),
  setLocked: (locked) => set({ locked }),
}));
