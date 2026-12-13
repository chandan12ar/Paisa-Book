import { create } from 'zustand';

export interface Toast {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastState {
  toast: Toast | null;
  show: (t: Omit<Toast, 'id'>) => void;
  hide: () => void;
}

let n = 0;
export const useToastStore = create<ToastState>((set) => ({
  toast: null,
  show: (t) => set({ toast: { ...t, id: ++n } }),
  hide: () => set({ toast: null }),
}));

export function showToast(message: string, action?: { label: string; onPress: () => void }): void {
  useToastStore.getState().show({ message, actionLabel: action?.label, onAction: action?.onPress });
}
