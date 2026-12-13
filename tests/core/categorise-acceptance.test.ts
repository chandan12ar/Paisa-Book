/** Phase 3 acceptance: ≥ 80% of fixture merchants auto-categorised correctly by the shipped rules alone. */
import { AUTO_CONFIDENCE, categorise, type Rule } from '../../src/core/categorise/categorise';
import { SEED_RULES } from '../../src/core/categorise/defaults';

const rules: Rule[] = SEED_RULES.flatMap((r) =>
  r.patterns.map((p) => ({
    pattern: p,
    field: 'any' as const,
    categoryId: r.categoryId,
    priority: 0,
    createdBy: 'system' as const,
  })),
);

// Every shop/biller merchant string that appears in tests/fixtures/sms (people, ATMs and card-bill payments are handled by kind, not category).
const EXPECTED: [string, string][] = [
  ['AMAZON', 'cat_shopping'],
  ['Amazon', 'cat_shopping'],
  ['Amazon.in', 'cat_shopping'],
  ['MYNTRA', 'cat_shopping'],
  ['DECATHLON MYSURU', 'cat_shopping'],
  ['BAJAJ FINANCE LTD', 'cat_emi'],
  ['Bajaj Finance', 'cat_emi'],
  ['NACH-BAJAJ FINANCE LTD', 'cat_emi'],
  ['NACH SNAPMINT FINANCIAL', 'cat_emi'],
  ['SNAPMINT FIN', 'cat_emi'],
  ['SNAPMINT', 'cat_emi'],
  ['Snapmint', 'cat_emi'],
  ['CHAI POINT', 'cat_food_self'],
  ['CHAIWALA', 'cat_food_self'],
  ['chai.wala@ybl', 'cat_food_self'],
  ['coffee.day@icici', 'cat_food_self'],
  ['ramu.tea@ybl', 'cat_food_self'],
  ['tea.point@paytm', 'cat_food_self'],
  ['Ramu Tea Stall', 'cat_food_self'],
  ['SWIGGY', 'cat_food_self'],
  ['Swiggy', 'cat_food_self'],
  ['swiggy@axisbank', 'cat_food_self'],
  ['swiggy@icici', 'cat_food_self'],
  ['ZOMATO', 'cat_food_self'],
  ['DMART MYSURU', 'cat_essentials'],
  ['dmart@ybl', 'cat_essentials'],
  ['MORE RETAIL', 'cat_essentials'],
  ['MORE SUPERMARKET MYSURU', 'cat_essentials'],
  ['RELIANCE FRESH', 'cat_essentials'],
  ['blinkit@hdfcbank', 'cat_essentials'],
  ['SWIGGY INSTAMART', 'cat_essentials'],
  ['NANDINI MILK', 'cat_essentials'],
  ['Nandini Parlour', 'cat_essentials'],
  ['HDFC MUTUAL FUND SIP', 'cat_savings'],
  ['RELIANCE DIGITAL', 'cat_electronics'],
  ['SPOTIFY', 'cat_entertainment'],
  ['Spotify', 'cat_entertainment'],
  ['netflix@hdfcbank', 'cat_entertainment'],
  ['netflix@icici', 'cat_entertainment'],
];

test('shipped rules auto-categorise ≥ 80% of fixture merchants correctly', () => {
  const wrong: string[] = [];
  for (const [m, want] of EXPECTED) {
    const isVpa = m.includes('@');
    const g = categorise({ merchant: isVpa ? null : m, vpa: isVpa ? m : null, note: null, amount: 10000 }, { rules });
    if (g.categoryId !== want || g.confidence < AUTO_CONFIDENCE) wrong.push(`${m} → ${g.categoryId}`);
  }
  const rate = 1 - wrong.length / EXPECTED.length;
  if (rate < 0.8) throw new Error(`Only ${Math.round(rate * 100)}% right. Wrong: ${wrong.join(', ')}`);
  expect(wrong).toEqual([]); // currently 100%: keep it there
});
