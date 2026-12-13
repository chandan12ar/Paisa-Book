/** Default categories (section 7). v15 names kept exactly for import compatibility. */
export interface CategorySeed {
  id: string;
  name: string;
  emoji: string;
  color: string;
  group: string;
}

export const CATEGORY_GROUPS = [
  'Food & Drink',
  'Home & Bills',
  'Getting Around',
  'Lifestyle',
  'Health',
  'Tech',
  'Money',
  'Other',
] as const;

export const DEFAULT_CATEGORIES: CategorySeed[] = [
  { id: 'cat_food_self', name: 'Food – Self', emoji: '🍜', color: '#FF9F0A', group: 'Food & Drink' },
  { id: 'cat_food_family', name: 'Food – Family', emoji: '🍛', color: '#FF8A3D', group: 'Food & Drink' },
  { id: 'cat_food_friends', name: 'Food – Friends', emoji: '🍕', color: '#FF6B6B', group: 'Food & Drink' },
  { id: 'cat_rent', name: 'Rent', emoji: '🏠', color: '#5E5CE6', group: 'Home & Bills' },
  { id: 'cat_utilities', name: 'Utilities (Bills)', emoji: '💡', color: '#FFD60A', group: 'Home & Bills' },
  { id: 'cat_essentials', name: 'Daily Essentials', emoji: '🛒', color: '#32D74B', group: 'Home & Bills' },
  { id: 'cat_travel', name: 'Travel', emoji: '🚕', color: '#64D2FF', group: 'Getting Around' },
  { id: 'cat_fuel', name: 'Fuel', emoji: '⛽', color: '#0A84FF', group: 'Getting Around' },
  { id: 'cat_recharge', name: 'Mobile Recharge', emoji: '📱', color: '#40C8E0', group: 'Home & Bills' },
  { id: 'cat_shopping', name: 'Shopping', emoji: '🛍️', color: '#FF375F', group: 'Lifestyle' },
  { id: 'cat_entertainment', name: 'Entertainment', emoji: '🎬', color: '#BF5AF2', group: 'Lifestyle' },
  { id: 'cat_gifts', name: 'Gifts', emoji: '🎁', color: '#FF2D55', group: 'Lifestyle' },
  { id: 'cat_health', name: 'Health / Medical', emoji: '💊', color: '#30D158', group: 'Health' },
  { id: 'cat_ai_subs', name: 'AI / Tech Subscriptions', emoji: '🤖', color: '#7C6CFF', group: 'Tech' },
  { id: 'cat_electronics', name: 'Electrical / Electronics', emoji: '🔌', color: '#5AC8FA', group: 'Tech' },
  { id: 'cat_savings', name: 'Savings / Investment', emoji: '🏦', color: '#34C759', group: 'Money' },
  { id: 'cat_emi', name: 'EMI & Loans', emoji: '🧾', color: '#AC8E68', group: 'Money' },
  { id: 'cat_income', name: 'Income', emoji: '💰', color: '#30D158', group: 'Money' },
  { id: 'cat_people', name: 'People', emoji: '🧑‍🤝‍🧑', color: '#FF9F0A', group: 'Other' },
  { id: 'cat_other', name: 'Other', emoji: '📦', color: '#8E8E93', group: 'Other' },
];

export const OTHER_CATEGORY_ID = 'cat_other';
export const INCOME_CATEGORY_ID = 'cat_income';
export const PEOPLE_CATEGORY_ID = 'cat_people';
export const EMI_CATEGORY_ID = 'cat_emi';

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
  { categoryId: 'cat_travel', patterns: ['uber', 'ola', 'rapido', 'irctc', 'redbus', 'metro', 'fastag'] },
  { categoryId: 'cat_fuel', patterns: ['indian oil', 'iocl', 'hpcl', 'bpcl', 'shell', 'petrol'] },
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
