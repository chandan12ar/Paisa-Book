/** Data hooks for the Intelligence tab, kept in one module so screens and tests share one seam. */
import { todayIST } from '../../core/dates';
import type { MonthPlan } from '../../core/intelligence/plan';
import { loadPlan } from '../../data/services/intelligence';
import { useData, type DataResult } from '../../hooks/useData';
import { loadIntelligence, type IntelligenceData } from './load';

/** The selected month's figures; re-runs when the month changes or any entry changes. */
export function useIntelligence(month: string): DataResult<IntelligenceData> {
  const today = todayIST();
  return useData((ctx) => loadIntelligence(ctx, month, today), [month, today]);
}

/** This month's plan (the plan is always for the current month); skipped for a past month. */
export function usePlanAdviceData(enabled: boolean): DataResult<MonthPlan | null> {
  const today = todayIST();
  return useData(async (ctx) => (enabled ? loadPlan(ctx, today) : null), [enabled, today]);
}
