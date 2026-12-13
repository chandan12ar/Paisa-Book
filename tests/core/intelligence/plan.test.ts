import { buildAdvice } from '../../../src/core/intelligence/advice';
import { planToCsv } from '../../../src/core/intelligence/csv';
import {
  buildPlan,
  project,
  type PlanCategory,
  type PlanInput,
  type PlanTxn,
} from '../../../src/core/intelligence/plan';
import { planRepayment, type Debt } from '../../../src/core/intelligence/repay';

const R = (rupees: number) => rupees * 100;
const fmt = (p: number) => `₹${Math.round(p / 100)}`;

let n = 0;
const tx = (o: Partial<PlanTxn>): PlanTxn => ({
  id: `t${n++}`,
  date: '2026-12-05',
  amount: R(100),
  direction: 'debit',
  kind: 'expense',
  categoryId: 'cat_food_self',
  merchantId: 'm_swiggy',
  merchantName: 'Swiggy',
  isPerson: false,
  spend: true,
  linked: false,
  ...o,
});

const cats: PlanCategory[] = [
  { id: 'cat_food_self', name: 'Food – Self', emoji: '🍜', group: 'Food & Drink', monthlyLimit: null },
  { id: 'cat_shopping', name: 'Shopping', emoji: '🛍️', group: 'Lifestyle', monthlyLimit: R(3000) },
  { id: 'cat_essentials', name: 'Daily Essentials', emoji: '🛒', group: 'Home & Bills', monthlyLimit: null },
];

const debt = (o: Partial<Debt>): Debt => ({
  id: `d${n++}`,
  person: 'Ravi',
  remaining: R(20000),
  dueDate: null,
  date: '2026-10-01',
  ...o,
});

/** The example from the brief: owes ₹40,000 to people, has ₹35,000 this month, EMIs and AI subscriptions. */
function chandanExample(over: Partial<PlanInput> = {}): PlanInput {
  const history: PlanTxn[] = [];
  for (const m of ['2026-09', '2026-10', '2026-11']) {
    history.push(
      tx({
        date: `${m}-10`,
        amount: R(12000),
        categoryId: 'cat_essentials',
        merchantId: 'm_dmart',
        merchantName: 'DMart',
      }),
    );
    history.push(tx({ date: `${m}-12`, amount: R(6000) }));
    history.push(
      tx({
        date: `${m}-01`,
        amount: R(60000),
        direction: 'credit',
        kind: 'income',
        categoryId: 'cat_income',
        spend: false,
      }),
    );
    // An AI subscription debit linked to its tracked subscription: not everyday spending.
    history.push(tx({ date: `${m}-05`, amount: R(2000), categoryId: 'cat_ai_subs', linked: true }));
  }
  return {
    today: '2026-12-13',
    txns: [
      ...history,
      tx({
        date: '2026-12-03',
        amount: R(5000),
        categoryId: 'cat_essentials',
        merchantId: 'm_dmart',
        merchantName: 'DMart',
      }),
      tx({ date: '2026-12-06', amount: R(2400) }),
    ],
    dues: [
      {
        obligationId: 'o1',
        name: 'Bike loan',
        type: 'emi',
        dueDate: '2026-12-05',
        amount: R(5000),
        paid: true,
        hasPaidTxn: true,
      },
      {
        obligationId: 'o2',
        name: 'Phone EMI',
        type: 'emi',
        dueDate: '2026-12-20',
        amount: R(3000),
        paid: false,
        hasPaidTxn: false,
      },
      {
        obligationId: 'o3',
        name: 'Claude Pro',
        type: 'subscription',
        dueDate: '2026-12-15',
        amount: R(2000),
        paid: false,
        hasPaidTxn: false,
      },
      {
        obligationId: 'o4',
        name: 'Card bill',
        type: 'credit_card',
        dueDate: '2026-12-18',
        amount: R(9000),
        paid: false,
        hasPaidTxn: false,
      },
      {
        obligationId: 'o1',
        name: 'Bike loan',
        type: 'emi',
        dueDate: '2027-01-05',
        amount: R(5000),
        paid: false,
        hasPaidTxn: false,
      },
    ],
    borrowed: [
      debt({ id: 'ravi', person: 'Ravi', remaining: R(25000) }),
      debt({ id: 'meena', person: 'Meena', remaining: R(15000) }),
    ],
    lent: [],
    categories: cats,
    moneyOverride: R(35000),
    incomeExpected: R(60000),
    budget: null,
    savingsGoalLeft: 0,
    ...over,
  };
}

describe('intelligence: month plan', () => {
  it('works out free money and what to pay people, with every step kept', () => {
    const p = buildPlan(chandanExample());
    expect(p.money).toEqual({ amount: R(35000), source: 'set' });
    // EMIs 5,000 + 3,000; Claude 2,000; card bill left out (its spending is already everyday spending).
    expect(p.commitments).toMatchObject({ emis: R(8000), subscriptions: R(2000), bills: 0, total: R(10000) });
    expect(p.commitments.lines.map((l) => l.name)).toEqual(['Bike loan', 'Claude Pro', 'Phone EMI']);
    // Everyday: 12,000 + 6,000 a month; the linked subscription isn't counted twice.
    expect(p.everyday).toMatchObject({
      usual: R(18000),
      need: R(18000),
      source: 'average',
      monthsUsed: 3,
      soFar: R(7400),
    });
    expect(p.cushion).toBe(R(1700)); // 5% of 35,000, rounded down to ₹100
    expect(p.free).toBe(R(35000 - 10000 - 18000 - 1700)); // 5,300
    // ₹5,300 free, shared by what each is owed (25k : 15k → 3,312 : 1,987), each rounded down to ₹100,
    // and the spare ₹100 goes to the bigger balance.
    expect(p.repay.thisMonth).toBe(R(5300));
    expect(p.repay.lines).toEqual([
      expect.objectContaining({ person: 'Ravi', pay: R(3400), remaining: R(25000) }),
      expect.objectContaining({ person: 'Meena', pay: R(1900), remaining: R(15000) }),
    ]);
    expect(p.repay.monthsToClear).toBe(8); // 40,000 / 5,300
    expect(p.repay.scenarios).toEqual([
      { months: 3, monthly: R(13400), fits: false },
      { months: 6, monthly: R(6700), fits: false },
      { months: 12, monthly: R(3400), fits: true },
    ]);
    // Everyday money left this month: 18,000 − 7,400 over 19 days (13th to 31st).
    expect(p.daysLeft).toBe(19);
    expect(p.everyday.left).toBe(R(10600));
    expect(p.everyday.perDayLeft).toBe(Math.floor(R(10600) / 19));
  });

  it('falls back to expected income, then average income, then asks', () => {
    expect(buildPlan(chandanExample({ moneyOverride: null })).money).toEqual({ amount: R(60000), source: 'income' });
    expect(buildPlan(chandanExample({ moneyOverride: null, incomeExpected: null })).money).toEqual({
      amount: R(60000),
      source: 'average',
    });
    const none = buildPlan(chandanExample({ moneyOverride: null, incomeExpected: null, txns: [] }));
    expect(none.money.source).toBe('none');
    expect(none.free).toBeNull();
    expect(none.repay.thisMonth).toBe(0);
    expect(buildAdvice(none, fmt).map((a) => a.id)).toContain('need_money');
  });

  it('plans with this month’s pace when it is above usual', () => {
    const input = chandanExample();
    input.txns = [
      ...input.txns,
      tx({
        date: '2026-12-10',
        amount: R(10000),
        categoryId: 'cat_shopping',
        merchantId: 'm_amz',
        merchantName: 'Amazon',
      }),
    ];
    const p = buildPlan(input);
    // 17,400 everyday by the 13th → 41,492 on pace for 31 days.
    expect(p.everyday.soFar).toBe(R(17400));
    expect(p.everyday.need).toBe(project(R(17400), 13, 31));
    expect(p.free!).toBeLessThan(0);
    expect(p.repay.thisMonth).toBe(0);
    const advice = buildAdvice(p, fmt);
    expect(advice[0]!.tone).toBe('warn');
    expect(advice.map((a) => a.id)).toEqual(expect.arrayContaining(['short', 'repay_none', 'cat_cat_shopping']));
    const shop = advice.find((a) => a.id === 'cat_cat_shopping')!;
    expect(shop.title).toBe('Shopping is over its limit');
    expect(shop.body).toContain('₹7000 over the ₹3000 limit');
    expect(shop.saving).toBe(R(7000));
  });

  it('flags a category running well above its usual month, with the saving', () => {
    const input = chandanExample();
    input.txns = [...input.txns, tx({ date: '2026-12-11', amount: R(3000) })];
    const p = buildPlan(input);
    const food = p.flags.find((f) => f.categoryId === 'cat_food_self')!;
    // 5,400 by the 13th → on pace for 12,877 against a usual 6,000.
    expect(food).toMatchObject({ reason: 'above_usual', spent: R(5400), usual: R(6000) });
    expect(food.projected).toBe(project(R(5400), 13, 31));
    expect(food.excess).toBe(food.projected - R(6000));
    const a = buildAdvice(p, fmt).find((x) => x.id === 'cat_cat_food_self')!;
    expect(a.title).toBe("You're spending more on Food – Self");
    expect(a.body).toMatch(/on pace for ₹\d+, against your usual ₹6000 a month/);
  });

  it('does not flag small or normal changes', () => {
    const p = buildPlan(chandanExample());
    expect(p.flags).toEqual([]);
  });

  it('counts small food orders and suggests halving them', () => {
    const input = chandanExample();
    for (let i = 0; i < 7; i++) input.txns = [...input.txns, tx({ date: '2026-12-0' + (i + 1), amount: R(300) })];
    const p = buildPlan(input);
    expect(p.smallFood).toEqual({ count: 7, total: R(2100) });
    const a = buildAdvice(p, fmt).find((x) => x.id === 'small_food')!;
    expect(a.saving).toBe(R(1050));
  });

  it('warns when EMIs take over 40% of the money', () => {
    const p = buildPlan(chandanExample({ moneyOverride: R(18000) }));
    const a = buildAdvice(p, fmt).find((x) => x.id === 'emi_share')!;
    expect(a.title).toBe('EMIs take 44% of your money');
  });

  it('keeps titles free of amounts, so privacy mode can show them', () => {
    const input = chandanExample();
    for (let i = 0; i < 7; i++) input.txns = [...input.txns, tx({ date: '2026-12-0' + (i + 1), amount: R(300) })];
    input.lent = [debt({ person: 'Arun', remaining: R(4000), dueDate: '2026-11-30' })];
    input.savingsGoalLeft = R(2000);
    for (const a of buildAdvice(buildPlan(input), fmt)) expect(a.title).not.toMatch(/₹|\d{3}/);
  });

  it('notes notable spending for other people inside a category, without amounts in the title', () => {
    const withFriends: PlanCategory[] = [
      ...cats,
      { id: 'cat_food_friends', name: 'Food – Friends', emoji: '🍕', group: 'Food & Drink', monthlyLimit: null },
    ];
    const input = chandanExample({
      categories: withFriends,
      txns: [
        ...chandanExample().txns,
        tx({ date: '2026-12-08', amount: R(1500), categoryId: 'cat_food_friends', forWhom: 'friends' }),
        tx({ date: '2026-12-09', amount: R(900), categoryId: 'cat_essentials', forWhom: 'family' }),
      ],
    });
    const p = buildPlan(input);
    // Food this month: 2,400 (self, untagged) + 1,500 for friends = 3,900 → friends 38%.
    expect(p.forWhom.notable).toEqual([
      { category: 'Food', who: 'friends', amount: R(1500), categoryTotal: R(3900), pct: 38 },
    ]);
    expect(p.forWhom.byWho.find((w) => w.who === 'friends')?.amount).toBe(R(1500));
    const a = buildAdvice(p, fmt).find((x) => x.id.startsWith('who_'))!;
    expect(a.title).toBe('Food for friends adds up');
    expect(a.title).not.toMatch(/₹|\d/);
    expect(a.body).toContain('You spent ₹1500 on food for friends this month, 38% of the ₹3900 on food.');
  });

  it('does not note small or minor spending for others', () => {
    const p = buildPlan(
      chandanExample({
        txns: [
          ...chandanExample().txns,
          tx({ date: '2026-12-08', amount: R(800), forWhom: 'friends' }),
          tx({ date: '2026-12-09', amount: R(1200), categoryId: 'cat_essentials', forWhom: 'family' }),
        ],
      }),
    );
    // ₹800 is under ₹1,000; ₹1,200 of ₹6,200 essentials is under 25%.
    expect(p.forWhom.notable).toEqual([]);
  });

  it('reports money people owe you, and overdue ones', () => {
    const p = buildPlan(
      chandanExample({
        lent: [
          debt({ person: 'Arun', remaining: R(4000), dueDate: '2026-11-30' }),
          debt({ person: 'Sam', remaining: R(1000) }),
        ],
      }),
    );
    expect(p.lent.total).toBe(R(5000));
    expect(p.lent.overdue.map((d) => d.person)).toEqual(['Arun']);
  });

  it('exports the plan as CSV with the working', () => {
    const p = buildPlan(chandanExample());
    const csv = planToCsv(p, buildAdvice(p, fmt));
    expect(csv.split('\r\n')[0]).toBe('Month,Section,Item,Amount (INR),Note');
    expect(csv).toContain('2026-12,Plan,Free money,5300,');
    expect(csv).toContain('2026-12,Repay,Ravi,3400,owed 25000\r\n');
    expect(csv).toContain('2026-12,Commitments,Subscription: Claude Pro,2000,due 2026-12-15');
    expect(csv).toContain('2026-12,This month,Kept,-7400,');
  });
});

describe('intelligence: review fixes', () => {
  it('leaves a part month out of "usual" (tracking started mid-month)', () => {
    // Tracking started on 18 September: September is a part month, so only October and November count.
    const input = chandanExample();
    input.txns = input.txns.map((t) => (t.date.startsWith('2026-09') ? { ...t, date: '2026-09-18' } : t));
    const p = buildPlan(input);
    // Counting September would not change this example's average, but a light part month would pull it
    // down: keep only one 2,000 debit there and "usual" still comes from the two full months.
    input.txns = input.txns.filter((t) => !t.date.startsWith('2026-09') || t.amount === R(2000));
    expect(buildPlan(input).everyday).toMatchObject({ usual: R(18000), monthsUsed: 2 });
    expect(p.everyday).toMatchObject({ usual: R(18000), monthsUsed: 2 });
  });

  it('counts the first month when tracking started by day 5, and never months before it', () => {
    const input = chandanExample();
    input.txns = input.txns.map((t) => (t.date.startsWith('2026-09') ? { ...t, date: '2026-09-05' } : t));
    expect(buildPlan(input).everyday.monthsUsed).toBe(3);
    // Tracking started on 20 October: September has nothing and October is a part month.
    const late = chandanExample();
    late.txns = late.txns.filter((t) => !t.date.startsWith('2026-09'));
    late.txns = late.txns.map((t) => (t.date.startsWith('2026-10') ? { ...t, date: '2026-10-20' } : t));
    expect(buildPlan(late).everyday.monthsUsed).toBe(1);
    // The whole ledger goes back further than the months loaded: October is then a full month.
    expect(buildPlan({ ...late, trackingSince: '2026-08-01' }).everyday.monthsUsed).toBe(2);
  });

  it('a month with only a salary credit is not history', () => {
    const input = chandanExample();
    input.txns = input.txns.filter((t) => !t.date.startsWith('2026-11') || t.kind === 'income');
    const p = buildPlan(input);
    expect(p.everyday).toMatchObject({ usual: R(18000), monthsUsed: 2 });
  });

  it('leaves a paid instalment with no matched debit out of the commitment totals', () => {
    const input = chandanExample();
    input.dues = input.dues.map((d) => (d.name === 'Bike loan' ? { ...d, hasPaidTxn: false } : d));
    const p = buildPlan(input);
    // Bike loan 5,000 was marked paid by hand: its debit is in everyday spending, so it isn't counted twice.
    expect(p.commitments).toMatchObject({ emis: R(3000), total: R(5000) });
    expect(p.commitments.lines.find((l) => l.name === 'Bike loan')).toMatchObject({ paid: true, counted: false });
    expect(p.free).toBe(R(35000 - 5000 - 18000 - 1700));
    expect(planToCsv(p, [])).toContain('not counted: already in everyday spending');
    // Unpaid ones always count, whatever hasPaidTxn says.
    expect(p.commitments.lines.find((l) => l.name === 'Phone EMI')).toMatchObject({ paid: false, counted: true });
  });

  it('never flags "above your usual ₹0"', () => {
    const input = chandanExample();
    // Shopping: nothing in earlier months (usual 0), 1,000 this month, no limit.
    input.categories = cats.map((c) => (c.id === 'cat_shopping' ? { ...c, monthlyLimit: null } : c));
    input.txns = [...input.txns, tx({ date: '2026-12-10', amount: R(1000), categoryId: 'cat_shopping' })];
    const p = buildPlan(input);
    expect(p.flags.find((f) => f.categoryId === 'cat_shopping')).toBeUndefined();
  });

  it('only subtracts refunds of everyday payments from everyday spending', () => {
    const input = chandanExample();
    const sub = tx({ id: 'sub_dec', date: '2026-12-05', amount: R(2000), categoryId: 'cat_ai_subs', linked: true });
    input.txns = [
      ...input.txns,
      sub,
      tx({
        date: '2026-12-07',
        amount: R(2000),
        direction: 'credit',
        kind: 'refund',
        spend: false,
        refundOf: 'sub_dec',
      }),
      tx({ date: '2026-12-08', amount: R(400), direction: 'credit', kind: 'refund', spend: false, refundOf: null }),
    ];
    // 7,400 everyday; the subscription refund doesn't come off it (the subscription was never in it),
    // the unmatched 400 refund does.
    expect(buildPlan(input).everyday.soFar).toBe(R(7000));
  });

  it('keys merchant advice by payee id, so two payees with the same name stay apart', () => {
    const input = chandanExample();
    for (const [id, d] of [
      ['m_a', '12'],
      ['m_b', '13'],
    ] as const) {
      input.txns = [
        ...input.txns,
        tx({ date: `2026-11-${d}`, amount: R(1000), merchantId: id, merchantName: 'Cafe' }),
        tx({ date: `2026-12-${d}`, amount: R(3000), merchantId: id, merchantName: 'Cafe' }),
      ];
    }
    const p = buildPlan(input);
    expect(p.merchantJumps.map((j) => j.merchantId).sort()).toEqual(['m_a', 'm_b']);
    const ids = buildAdvice(p, fmt)
      .filter((a) => a.id.startsWith('merchant_'))
      .map((a) => a.id);
    expect(ids.sort()).toEqual(['merchant_m_a', 'merchant_m_b']);
  });
});

describe('intelligence: repayment planner', () => {
  const today = '2026-12-13';

  it('pays overdue and due-this-month first', () => {
    const plan = planRepayment(
      [
        debt({ id: 'a', person: 'A', remaining: R(10000) }),
        debt({ id: 'b', person: 'B', remaining: R(3000), dueDate: '2026-12-01' }),
        debt({ id: 'c', person: 'C', remaining: R(2000), dueDate: '2026-12-28' }),
      ],
      R(4000),
      today,
    );
    const pay = Object.fromEntries(plan.lines.map((l) => [l.person, l.pay]));
    expect(pay).toEqual({ A: 0, B: R(3000), C: R(1000) });
    expect(plan.lines.find((l) => l.person === 'B')).toMatchObject({ overdue: true, clears: true });
    expect(plan.urgentShort).toBe(R(1000));
  });

  it('smallest first clears people one by one', () => {
    const plan = planRepayment(
      [debt({ id: 'a', person: 'A', remaining: R(25000) }), debt({ id: 'b', person: 'B', remaining: R(4000) })],
      R(6000),
      today,
      'smallest',
    );
    const pay = Object.fromEntries(plan.lines.map((l) => [l.person, l.pay]));
    expect(pay).toEqual({ A: R(2000), B: R(4000) });
  });

  it('never pays more than owed or more than spare, and rounds to ₹100', () => {
    const plan = planRepayment([debt({ remaining: R(1234) + 50 })], R(99999), today);
    expect(plan.thisMonth).toBe(R(1234) + 50);
    expect(plan.monthsToClear).toBe(1);
    const tight = planRepayment([debt({ remaining: R(9000) }), debt({ remaining: R(1000) })], R(1050) + 99, today);
    expect(tight.thisMonth).toBe(R(1000));
    expect(tight.thisMonth % 10_000).toBe(0);
  });

  it('nothing spare means no payment and no months-to-clear', () => {
    const plan = planRepayment([debt({ remaining: R(5000) })], 0, today);
    expect(plan.thisMonth).toBe(0);
    expect(plan.monthsToClear).toBeNull();
  });

  it('nothing owed is an empty plan', () => {
    expect(planRepayment([], R(5000), today)).toMatchObject({
      strategy: 'share',
      owedTotal: 0,
      thisMonth: 0,
      monthsToClear: 0,
      scenarios: [],
    });
  });
});
