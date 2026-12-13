/**
 * Icon names used by the Intelligence tab. Pure data (no React), so a design test can check every name is
 * in the icon font that ships with Expo Go.
 */
export type SectionKey = 'overview' | 'spending' | 'people' | 'trends' | 'payees' | 'plan';

export const SECTIONS: readonly { key: SectionKey; label: string; icon: string }[] = [
  { key: 'overview', label: 'Overview', icon: 'sparkles' },
  { key: 'spending', label: 'Spending', icon: 'pie-chart' },
  { key: 'people', label: 'People', icon: 'people' },
  { key: 'trends', label: 'Trends', icon: 'trending-up' },
  { key: 'payees', label: 'Payees', icon: 'storefront' },
  { key: 'plan', label: 'Plan', icon: 'calendar' },
];

/** Icon for a Spotted finding or an advice card, by its id (or id prefix). */
const FINDING_ICON: [prefix: string, icon: string][] = [
  ['food_delivery', 'fast-food'],
  ['small_food', 'fast-food'],
  ['small_spends', 'layers'],
  ['weekend', 'calendar-number'],
  ['late_night', 'moon'],
  ['limit_', 'speedometer'],
  ['spike_', 'trending-up'],
  ['cat_', 'trending-up'],
  ['subs', 'repeat'],
  ['repeat_', 'repeat'],
  ['over_income', 'alert-circle'],
  ['short', 'alert-circle'],
  ['budget_', 'wallet'],
  ['lent_', 'people'],
  ['repay_', 'hand-left'],
  ['front_loaded', 'hourglass'],
  ['merchant_', 'storefront'],
  ['who_', 'people'],
  ['emi_share', 'receipt'],
  ['savings_goal', 'flag'],
  ['kept', 'checkmark-circle'],
  ['need_money', 'cash'],
];
export const FALLBACK_FINDING_ICON = 'bulb';

export function findingIcon(id: string): string {
  for (const [p, icon] of FINDING_ICON) if (id === p || id.startsWith(p)) return icon;
  return FALLBACK_FINDING_ICON;
}

/** Icons the screen draws directly. */
export const SCREEN_ICONS = [
  'arrow-up',
  'arrow-down',
  'remove',
  'checkmark-circle',
  'close-circle',
  'information-circle',
  'warning',
  'compass',
  'person',
  'trophy',
  'cash',
  'ellipsis-horizontal',
  'help-circle',
  'receipt',
  'arrow-forward',
  'eye',
  'swap-horizontal',
  'bulb',
  'chevron-forward',
  'list',
  'podium',
  'storefront',
  'calendar-clear',
  'stats-chart',
  'time',
];

export function allIntelligenceIcons(): string[] {
  return [...SECTIONS.map((s) => s.icon), ...FINDING_ICON.map(([, i]) => i), FALLBACK_FINDING_ICON, ...SCREEN_ICONS];
}
