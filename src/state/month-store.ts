import { create } from 'zustand';

import { todayIST } from '../core/dates';
import { addMonths } from '../core/emi/schedule';

/**
 * The month being looked at, shared by Home, Activity and Intelligence, so moving to October on one tab
 * shows October on the others. null means "this month", which rolls over by itself at midnight on the 1st.
 */
interface MonthState {
  month: string | null;
  setMonth: (month: string | null) => void;
}

export const useMonthStore = create<MonthState>((set) => ({
  month: null,
  setMonth: (month) => set({ month: month && month >= todayIST().slice(0, 7) ? null : month }),
}));

export function currentMonth(): string {
  return todayIST().slice(0, 7);
}

/** The month on screen as YYYY-MM, plus helpers to move it. */
export function useSelectedMonth(): {
  month: string;
  isCurrent: boolean;
  setMonth: (m: string) => void;
  prev: () => void;
  next: () => void;
  reset: () => void;
} {
  const stored = useMonthStore((s) => s.month);
  const set = useMonthStore((s) => s.setMonth);
  const now = currentMonth();
  const month = stored ?? now;
  return {
    month,
    isCurrent: month === now,
    setMonth: (m) => set(m),
    prev: () => set(addMonths(month, -1)),
    next: () => set(addMonths(month, 1)),
    reset: () => set(null),
  };
}
