/**
 * Which Ionicons glyph stands for what. Pure data, so a test can check every name exists in the icon font
 * that ships with Expo Go (@expo/vector-icons). One family everywhere keeps the look consistent.
 */

/** Icons for the default categories, by id. */
export const CATEGORY_ICON: Record<string, string> = {
  cat_futsal: 'football',
  cat_food_self: 'fast-food',
  cat_food_family: 'restaurant',
  cat_food_friends: 'pizza',
  cat_recharge: 'phone-portrait',
  cat_ai_subs: 'sparkles',
  cat_bangalore: 'business',
  cat_rent: 'key',
  cat_utilities: 'flash',
  cat_essentials: 'cart',
  cat_travel: 'car',
  cat_shopping: 'bag-handle',
  cat_entertainment: 'film',
  cat_gifts: 'gift',
  cat_health: 'medkit',
  cat_electronics: 'hardware-chip',
  cat_savings: 'trending-up',
  cat_emi: 'receipt',
  cat_vehicle: 'car-sport',
  cat_gym: 'barbell',
  cat_mysore_home: 'home',
  cat_shimoga_home: 'home-outline',
  cat_appa: 'person-circle',
  cat_people: 'people',
  cat_income: 'cash',
  cat_other: 'cube',
  // Folded into Vehicle (Dec 2026); kept for old entries and backups.
  cat_fuel: 'speedometer',
};

/** For categories the user made: first keyword found in the name wins. */
const KEYWORD_ICON: [RegExp, string][] = [
  [/food|eat|meal|lunch|dinner|swiggy|zomato|snack/i, 'restaurant'],
  [/coffee|tea|cafe|chai/i, 'cafe'],
  [/drink|bar|beer|party/i, 'beer'],
  [/grocer|essential|kirana|veg|fruit|milk/i, 'basket'],
  [/rent|house|home|maintenance/i, 'home'],
  [/electric|power|bill|utilit/i, 'flash'],
  [/water/i, 'water'],
  [/internet|wifi|broadband/i, 'wifi'],
  [/mobile|recharge|phone/i, 'phone-portrait'],
  [/fuel|petrol|diesel/i, 'speedometer'],
  [/cab|taxi|uber|ola|auto|car|bike|travel|transport/i, 'car'],
  [/bus/i, 'bus'],
  [/train|metro/i, 'train'],
  [/flight|trip|holiday|vacation/i, 'airplane'],
  [/shop|cloth|fashion|amazon|flipkart/i, 'bag-handle'],
  [/movie|film|netflix|entertain|ott/i, 'film'],
  [/game/i, 'game-controller'],
  [/music|spotify/i, 'musical-notes'],
  [/gift/i, 'gift'],
  [/health|medic|doctor|hospital|pharma/i, 'medkit'],
  [/gym|fitness|sport/i, 'barbell'],
  [/school|college|course|education|fees|book/i, 'school'],
  [/pet|dog|cat\b/i, 'paw'],
  [/ai|subscription|saas|software|cloud/i, 'sparkles'],
  [/electron|gadget|laptop|computer/i, 'laptop'],
  [/saving|invest|sip|mutual|stock/i, 'trending-up'],
  [/emi|loan|credit card/i, 'receipt'],
  [/salary|income|bonus/i, 'cash'],
  [/insurance/i, 'umbrella'],
  [/friend|family|people|lend|borrow/i, 'people'],
  [/work|office|business/i, 'briefcase'],
  [/donat|charity|temple/i, 'heart'],
];

export const FALLBACK_CATEGORY_ICON = 'pricetag';

export function categoryIconName(cat: { id: string; name?: string | null } | null | undefined): string {
  if (!cat) return 'help-circle';
  const known = CATEGORY_ICON[cat.id];
  if (known) return known;
  const name = cat.name ?? '';
  for (const [re, icon] of KEYWORD_ICON) if (re.test(name)) return icon;
  return FALLBACK_CATEGORY_ICON;
}

/** Who a payment was for (Quick tag). */
export const FOR_WHOM_ICON: Record<string, string> = {
  self: 'person',
  family: 'home',
  friends: 'people',
  other: 'ellipsis-horizontal',
  untagged: 'help-circle',
};

/** Account types. */
export const ACCOUNT_ICON: Record<string, string> = {
  savings: 'business',
  current: 'briefcase',
  credit: 'card',
  credit_card: 'card',
  wallet: 'wallet',
  cash: 'cash',
  upi: 'phone-portrait',
  loan: 'receipt',
};

/** EMI and bill types (EMIs tab). */
export const OBLIGATION_ICON: Record<string, string> = {
  emi: 'receipt',
  credit_card: 'card',
  subscription: 'repeat',
  bill: 'flash',
  rent: 'home',
  sip: 'trending-up',
};

/** Every glyph name this file uses, for the design check. */
export function allIconNames(): string[] {
  return [
    ...Object.values(CATEGORY_ICON),
    ...KEYWORD_ICON.map(([, i]) => i),
    FALLBACK_CATEGORY_ICON,
    'help-circle',
    ...Object.values(FOR_WHOM_ICON),
    ...Object.values(ACCOUNT_ICON),
    ...Object.values(OBLIGATION_ICON),
  ];
}
