import { create } from 'zustand';

/** True once the bundled fonts are loaded; until then text uses the system font. */
export const useFontsStore = create<{ ready: boolean; setReady: (v: boolean) => void }>((set) => ({
  ready: false,
  setReady: (ready) => set({ ready }),
}));

export const useFontsReady = () => useFontsStore((s) => s.ready);
