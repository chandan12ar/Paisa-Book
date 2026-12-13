/**
 * Default categories (section 7), in the owner's own order (Dec 2026 category set). Ids never change: old
 * backups, v15 imports, rules and the learned model all point at them. A renamed category keeps its old
 * default names in `legacyNames`, so the v15 importer and the start-up upgrade still recognise them.
 */
export interface CategorySeed {
  id: string;
  name: string;
  emoji: string;
  color: string;
  group: string;
  /** Earlier default names (v15 and before Dec 2026), matched case-insensitively. */
  legacyNames?: string[];
  /** The earlier default colour: the upgrade only recolours a category still on it. */
  legacyColor?: string;
  /** Kept only so old data still resolves (folded into another category); not offered in pickers. */
  hidden?: boolean;
  /** Where its entries, rules and learning moved (Fuel → Vehicle). */
  mergedInto?: string;
}

export const CATEGORY_GROUPS = [
  'Food & Drink',
  'Home & Bills',
  'Family & Places',
  'Getting Around',
  'Lifestyle',
  'Health',
  'Tech',
  'Money',
  'Other',
] as const;

/*
 * Category ids are stored in every install's data, so they never change once shipped (a few older ids name
 * the places and people they were first made for). Names are only what a fresh install starts with; the
 * user renames them freely, and set-version upgrades rename only names still listed in legacyNames.
 */
export const DEFAULT_CATEGORIES: CategorySeed[] = [
  // Futsal is the sport (five-a-side football): court bookings and match fees.
  { id: 'cat_futsal', name: 'Futsal', emoji: '⚽', color: '#10B981', group: 'Lifestyle' },
  { id: 'cat_food_self', name: 'Food – Self', emoji: '🍜', color: '#FF9F0A', group: 'Food & Drink' },
  { id: 'cat_food_family', name: 'Food – Family', emoji: '🍛', color: '#FF8A3D', group: 'Food & Drink' },
  { id: 'cat_food_friends', name: 'Food – Friends', emoji: '🍕', color: '#FF6B6B', group: 'Food & Drink' },
  { id: 'cat_recharge', name: 'Mobile Recharge', emoji: '📱', color: '#40C8E0', group: 'Home & Bills' },
  {
    id: 'cat_ai_subs',
    name: 'AI & Tech Subscriptions',
    emoji: '🤖',
    color: '#7C6CFF',
    group: 'Tech',
    legacyNames: ['AI / Tech Subscriptions'],
  },
  { id: 'cat_bangalore', name: 'City Trips', emoji: '🏙️', color: '#8AB4F8', group: 'Family & Places' },
  { id: 'cat_rent', name: 'Rent', emoji: '🏠', color: '#5E5CE6', group: 'Home & Bills' },
  {
    id: 'cat_utilities',
    name: 'Utilities',
    emoji: '💡',
    color: '#FFD60A',
    group: 'Home & Bills',
    legacyNames: ['Utilities (Bills)'],
  },
  { id: 'cat_essentials', name: 'Daily Essentials', emoji: '🛒', color: '#32D74B', group: 'Home & Bills' },
  { id: 'cat_travel', name: 'Travel', emoji: '🚕', color: '#64D2FF', group: 'Getting Around' },
  { id: 'cat_shopping', name: 'Shopping', emoji: '🛍️', color: '#FF375F', group: 'Lifestyle' },
  { id: 'cat_entertainment', name: 'Entertainment', emoji: '🎬', color: '#BF5AF2', group: 'Lifestyle' },
  { id: 'cat_gifts', name: 'Gifts', emoji: '🎁', color: '#FF7AB8', group: 'Lifestyle', legacyColor: '#FF2D55' },
  {
    id: 'cat_health',
    name: 'Health & Medicine',
    emoji: '💊',
    color: '#5EEAD4',
    group: 'Health',
    legacyNames: ['Health / Medical'],
    legacyColor: '#30D158',
  },
  {
    id: 'cat_electronics',
    name: 'Electrical & Electronics',
    emoji: '🔌',
    color: '#E5C07B',
    group: 'Tech',
    legacyNames: ['Electrical / Electronics'],
    legacyColor: '#5AC8FA',
  },
  {
    id: 'cat_savings',
    name: 'Savings & Investment',
    emoji: '🏦',
    color: '#A3E635',
    group: 'Money',
    legacyNames: ['Savings / Investment'],
    legacyColor: '#34C759',
  },
  {
    id: 'cat_emi',
    name: 'Loans & EMIs',
    emoji: '🧾',
    color: '#AC8E68',
    group: 'Money',
    legacyNames: ['EMI & Loans'],
  },
  // "Fuel" was its own category until Dec 2026; old v15 files that say Fuel land here.
  {
    id: 'cat_vehicle',
    name: 'Vehicle',
    emoji: '🏍️',
    color: '#0A84FF',
    group: 'Getting Around',
    legacyNames: ['Fuel'],
  },
  { id: 'cat_gym', name: 'Gym', emoji: '🏋️', color: '#E879F9', group: 'Health' },
  { id: 'cat_mysore_home', name: 'Family Home', emoji: '🏡', color: '#CE93D8', group: 'Family & Places' },
  { id: 'cat_shimoga_home', name: 'Second Home', emoji: '🏘️', color: '#80CBC4', group: 'Family & Places' },
  { id: 'cat_appa', name: 'Family Support', emoji: '🤝', color: '#FFAB91', group: 'Family & Places' },
  // System categories: always present, always last.
  {
    id: 'cat_people',
    name: 'People',
    emoji: '🧑‍🤝‍🧑',
    color: '#9FA8DA',
    group: 'Other',
    legacyColor: '#FF9F0A',
  },
  { id: 'cat_income', name: 'Income', emoji: '💰', color: '#30D158', group: 'Money' },
  { id: 'cat_other', name: 'Other', emoji: '📦', color: '#8E8E93', group: 'Other' },
  // Folded into Vehicle (Dec 2026). The row stays, hidden, so old backups and imports still resolve.
  {
    id: 'cat_fuel',
    name: 'Fuel',
    emoji: '⛽',
    color: '#7D8FA8',
    group: 'Getting Around',
    legacyColor: '#0A84FF',
    hidden: true,
    mergedInto: 'cat_vehicle',
  },
];

export const OTHER_CATEGORY_ID = 'cat_other';
export const INCOME_CATEGORY_ID = 'cat_income';
export const PEOPLE_CATEGORY_ID = 'cat_people';
export const EMI_CATEGORY_ID = 'cat_emi';
export const VEHICLE_CATEGORY_ID = 'cat_vehicle';
export const FUEL_CATEGORY_ID = 'cat_fuel';

/** Categories the app relies on by id: they always exist and are never folded away. */
export const SYSTEM_CATEGORY_IDS = [PEOPLE_CATEGORY_ID, INCOME_CATEGORY_ID, OTHER_CATEGORY_ID] as const;

/** Seed rules: lowercase substrings → category (section 7). */
export const SEED_RULES: { categoryId: string; patterns: string[] }[] = [
  {
    categoryId: 'cat_food_self',
    patterns: [
      'swiggy',
      'zomato',
      'eatsure',
      'dominos',
      'mcdonald',
      'kfc',
      'starbucks',
      'chai',
      'cafe',
      'bakery',
      'tea',
      'coffee',
      'chaayos',
      'haldiram',
      'darshini',
      'restaurant',
      'hotel',
    ],
  },
  {
    categoryId: 'cat_essentials',
    patterns: [
      'bigbasket',
      'blinkit',
      'zepto',
      'instamart',
      'dmart',
      'jiomart',
      'reliance fresh',
      'more retail',
      'supermarket',
      'nandini',
      'milk',
      'kirana',
      'provision',
    ],
  },
  { categoryId: 'cat_travel', patterns: ['uber', 'ola', 'rapido', 'irctc', 'redbus', 'metro'] },
  {
    categoryId: 'cat_vehicle',
    patterns: [
      // Fuel (was the Fuel category)
      'indian oil',
      'iocl',
      'hpcl',
      'bpcl',
      'shell',
      'petrol',
      'diesel',
      'fuel',
      'bharat petroleum',
      'hindustan petroleum',
      'nayara',
      // Tolls, servicing and parts
      'fastag',
      'service centre',
      'service center',
      'bike service',
      'car service',
      'car wash',
      'puncture',
      'tyre',
      'two wheeler',
      'apollo tyres',
      'mrf',
      'ceat',
      'royal enfield',
      'hero motocorp',
      'tvs motor',
      'bajaj auto',
      'honda motor',
      'maruti',
    ],
  },
  { categoryId: 'cat_futsal', patterns: ['futsal', 'turf', 'playo', 'hudle', 'football'] },
  {
    categoryId: 'cat_gym',
    patterns: ['gym', 'cultfit', 'cult fit', 'curefit', 'fitness', 'golds gym', "gold's gym", 'crossfit', 'workout'],
  },
  { categoryId: 'cat_recharge', patterns: ['jio', 'airtel', 'vi ', 'vodafone', 'bsnl'] },
  {
    categoryId: 'cat_utilities',
    patterns: ['bescom', 'cesc', 'electricity', 'water', 'gas', 'broadband', 'act fibernet'],
  },
  {
    categoryId: 'cat_shopping',
    patterns: [
      'amazon',
      'flipkart',
      'myntra',
      'ajio',
      'meesho',
      'nykaa',
      'decathlon',
      'ikea',
      'westside',
      'trends',
      'zudio',
    ],
  },
  {
    categoryId: 'cat_entertainment',
    patterns: ['netflix', 'hotstar', 'prime video', 'spotify', 'bookmyshow', 'pvr', 'inox'],
  },
  {
    categoryId: 'cat_ai_subs',
    patterns: ['openai', 'chatgpt', 'anthropic', 'claude', 'github', 'google one', 'icloud', 'notion', 'cursor'],
  },
  {
    categoryId: 'cat_electronics',
    patterns: ['reliance digital', 'croma', 'vijay sales', 'sangeetha mobiles', 'poorvika'],
  },
  { categoryId: 'cat_health', patterns: ['apollo', 'pharmeasy', '1mg', 'netmeds', 'hospital', 'clinic', 'pharmacy'] },
  { categoryId: 'cat_savings', patterns: ['zerodha', 'groww', 'coin', 'mutual fund', 'sip', 'ppf', 'nps'] },
  {
    categoryId: 'cat_emi',
    patterns: ['bajaj finance', 'snapmint', 'home credit', 'hdb financial', 'tata capital', 'loan', 'emi'],
  },
];

/** The stable id a seed rule row gets (content-derived, so adding patterns later never collides). */
export function seedRuleId(categoryId: string, pattern: string): string {
  return `rule_sys_${categoryId}_${pattern.trim().replace(/[^a-z0-9]+/gi, '_')}`;
}

/** The categories pickers offer by default (the folded-away ones are left out). */
export function visibleDefaults(): CategorySeed[] {
  return DEFAULT_CATEGORIES.filter((c) => !c.hidden);
}
