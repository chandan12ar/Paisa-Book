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
}

export const dark: ColorTokens = {
  bg: '#000000',
  surface: '#111113',
  surface2: '#1C1C1F',
  border: '#2A2A2E',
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
};

export const light: ColorTokens = {
  bg: '#F2F2F7',
  surface: '#FFFFFF',
  surface2: '#F7F7FA',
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
};
