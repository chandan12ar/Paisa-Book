/** Semantic colour tokens (section 14.1). Dark is the base; light uses the same names. */
export interface ColorTokens {
  bg: string;
  surface: string;
  surface2: string;
  border: string;
  text: string;
  text2: string;
  text3: string;
  primary: string;
  /** Fill behind white text (buttons); darker than primary in dark mode for 4.5:1 contrast. */
  primaryFill: string;
  onPrimary: string;
  success: string;
  warning: string;
  danger: string;
  /** Fill behind white text on destructive buttons (4.5:1 in both modes). */
  dangerFill: string;
  /** Edges of text fields and other controls (3:1 against their fill, WCAG 1.4.11). */
  fieldBorder: string;
  info: string;
  /** Raised fill inside a card (chips on a card, chart tracks). */
  surface3: string;
  /** Chart series in fixed order: categorical slots validated for colour-blind separation (dataviz palette). */
  series: readonly string[];
  /** Neutral "Other" / "not tagged" chart fill. */
  seriesMuted: string;
}

export const dark: ColorTokens = {
  bg: '#0A0A0D',
  surface: '#15151A',
  surface2: '#1F1F26',
  surface3: '#2A2A33',
  border: '#2A2A33',
  text: '#F5F5F7',
  text2: '#A1A1A6',
  text3: '#8E8E93',
  primary: '#8B7DFF',
  primaryFill: '#6B5BFF',
  onPrimary: '#FFFFFF',
  success: '#30D158',
  warning: '#FFD60A',
  danger: '#FF453A',
  dangerFill: '#D93A30',
  fieldBorder: '#7C7C80',
  info: '#64D2FF',
  series: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
  seriesMuted: '#5A5A63',
};

export const light: ColorTokens = {
  bg: '#F2F2F7',
  surface: '#FFFFFF',
  surface2: '#F7F7FA',
  surface3: '#E9E9EF',
  border: '#E5E5EA',
  text: '#1C1C1E',
  text2: '#3C3C43',
  text3: '#6E6E73',
  primary: '#5E4BFF',
  primaryFill: '#5E4BFF',
  onPrimary: '#FFFFFF',
  success: '#1B7A33',
  warning: '#B25000',
  danger: '#D70015',
  dangerFill: '#D70015',
  fieldBorder: '#8A8A8E',
  info: '#0071A4',
  series: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  seriesMuted: '#A1A1A8',
};
