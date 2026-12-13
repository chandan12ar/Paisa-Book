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
  /** Brand gold (coin): fills, rings and accents. Not for small text on light surfaces. */
  gold: string;
  /** Gold that reads as text on surface (4.5:1). */
  goldText: string;
  /** Pale gold tint behind gold icons and highlights. */
  goldSoft: string;
  /** Text on a gold fill. */
  onGold: string;
  /** Pale purple tint behind purple icons and highlights. */
  primarySoft: string;
  /** Hero gradient (budget card), top-left to bottom-right; white text sits on it. */
  hero: readonly [string, string, string];
  /** Heat map: empty day, then levels 1–4 (one ramp from gold to purple, lighter to darker in light mode). */
  heat: readonly [string, string, string, string, string];
  /** Text on each heat level. */
  onHeat: readonly [string, string, string, string, string];
}

export const dark: ColorTokens = {
  bg: '#0B0814',
  surface: '#16112A',
  surface2: '#1F1838',
  surface3: '#2A2148',
  border: '#2C2350',
  text: '#F7F4FF',
  text2: '#BDB5D6',
  text3: '#968DB3',
  primary: '#B39BFF',
  primaryFill: '#7C3AED',
  onPrimary: '#FFFFFF',
  success: '#3DDC84',
  warning: '#FFC94D',
  danger: '#FF6B6B',
  dangerFill: '#D93A3A',
  fieldBorder: '#857BA6',
  info: '#64D2FF',
  series: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
  seriesMuted: '#5E5678',
  gold: '#F5C542',
  goldText: '#F5C542',
  goldSoft: '#3A2E14',
  onGold: '#1E1404',
  primarySoft: '#2B1F55',
  hero: ['#5B21B6', '#7C3AED', '#A23CC9'],
  heat: ['#211A3B', '#3D2B78', '#7C3AED', '#D9A11E', '#FFD45C'],
  onHeat: ['#968DB3', '#E9E3FF', '#FFFFFF', '#1E1404', '#1E1404'],
};

export const light: ColorTokens = {
  bg: '#F6F3FC',
  surface: '#FFFFFF',
  surface2: '#F5F1FC',
  surface3: '#ECE6F8',
  border: '#E6DFF3',
  text: '#1B1530',
  text2: '#463E60',
  text3: '#686081',
  primary: '#6D28D9',
  primaryFill: '#6D28D9',
  onPrimary: '#FFFFFF',
  success: '#1B7A33',
  warning: '#A54A00',
  danger: '#D70015',
  dangerFill: '#D70015',
  fieldBorder: '#8A82A3',
  info: '#0071A4',
  series: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  seriesMuted: '#A9A2BD',
  gold: '#E0A82E',
  goldText: '#8A5F00',
  goldSoft: '#FBF0D2',
  onGold: '#1E1404',
  primarySoft: '#EFE8FD',
  hero: ['#4C1D95', '#6D28D9', '#9333C7'],
  heat: ['#F0ECF8', '#FBE7A8', '#F2B93B', '#B4489C', '#5B21B6'],
  onHeat: ['#686081', '#3D2C00', '#2A1B00', '#FFFFFF', '#FFFFFF'],
};
