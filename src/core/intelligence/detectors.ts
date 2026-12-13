/**
 * Spotted: automatic checks that run on a month's entries and say, in plain words with the numbers, where
 * money went that is easy to miss. No setup and no guessing: each check has a documented threshold, states
 * what it saw and gives one practical suggestion. Never shames.
 *
 * Titles never hold an amount (safe in privacy mode); amounts in `detail` go through `fmt`, so the screen can
 * mask them on screen and say "hidden" to VoiceOver.
 *
 * Thresholds (all in paise):
 * - Food delivery: 5+ orders from delivery apps (Swiggy, Zomato and the like) and ₹1,000+ in the month.
 * - Small spends: 15+ payments under ₹200 that add up to ₹1,500+.
 * - Weekends: spending per weekend day at least 1.5× a weekday, and ₹2,000+ on weekends (2+ of each seen).
 * - Late night: 4+ payments between 10 pm and 5 am adding up to ₹1,000+ (only entries with a time).
 * - Limits: over a category's monthly limit, or (this month, from day 3) more than 15% and ₹300 ahead of the
 *   limit's share for the day of the month.
 * - Repeating payments: the same payee charging within 2% of the same amount (₹50+) three months running,
 *   not already tracked as a subscription.
 * - Spent more than came in: spending + EMIs above income (only when income was recorded).
 * - Lent, not back yet: open money lent (this month's view only).
 * - Category jump: a category on pace for 1.5× its usual (last 3 months with data) and ₹1,000+ above it.
 * - Front-loaded month: share of everyday spending in days 1–10 at least 20 points above an even spread,
 *   with ₹5,000+ spent (from day 11).
 */
import { daysInMonth, diffDays, type ISODate } from '../dates';
import { addMonths } from '../emi/schedule';
import { elapsedDays, isSavingsCategory, monthFlow, type ReviewTxn } from './review';

export type Severity = 'alert' | 'warn' | 'info';

/** Where the card's button goes: the month's entries (by category), people, EMIs and bills, or nowhere. */
export type FindingAction = 'entries' | 'people' | 'bills' | 'none';

export interface Finding {
  id: string;
  /** Never holds an amount. */
  title: string;
  /** What was seen, with the numbers, and one practical suggestion. */
  detail: string;
  /** The amount the card leads with (paise). */
  amount: number;
  categoryId?: string;
  severity: Severity;
  action: FindingAction;
}

export interface DetectCategory {
  id: string;
  name: string;
  group: string;
  monthlyLimit: number | null;
}

export interface DetectInput {
  month: string;
  today: ISODate;
  /** Entries for the month and at least the 3 months before it. */
  txns: readonly ReviewTxn[];
  categories: readonly DetectCategory[];
  /** Active subscriptions being tracked. */
  subscriptions: readonly { name: string; amount: number | null }[];
  /** Money lent out and not fully back yet. */
  lent: readonly { person: string; remaining: number; date: ISODate; dueDate: ISODate | null }[];
}

type Fmt = (paise: number) => string;

export const FOOD_DELIVERY =
  /swiggy|zomato|eatsure|box8|faasos|domino|pizza hut|kfc|mcdonald|burger king|zepto caf|magicpin/i;
export const FOOD_MIN_ORDERS = 5;
export const FOOD_MIN_TOTAL = 100_000;
export const SMALL_SPEND = 20_000;
export const SMALL_MIN_COUNT = 15;
export const SMALL_MIN_TOTAL = 150_000;
export const WEEKEND_RATIO = 1.5;
export const WEEKEND_MIN_TOTAL = 200_000;
export const LATE_MIN_COUNT = 4;
export const LATE_MIN_TOTAL = 100_000;
export const LIMIT_AHEAD_RATIO = 1.15;
export const LIMIT_AHEAD_MIN = 30_000;
export const REPEAT_TOLERANCE = 0.02;
export const REPEAT_MIN = 5_000;
export const SPIKE_RATIO = 1.5;
export const SPIKE_MIN = 100_000;
export const FRONT_DAYS = 10;
export const FRONT_EXTRA = 0.2;
export const FRONT_MIN_TOTAL = 500_000;
const PACE_FROM_DAY = 7;

const monthOf = (d: ISODate) => d.slice(0, 7);
const isRefund = (t: ReviewTxn) => t.direction === 'credit' && t.kind === 'refund';
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function spendIn(txns: readonly ReviewTxn[], month: string): ReviewTxn[] {
  return txns.filter((t) => t.spend && monthOf(t.date) === month);
}

/** The category most of these entries are in, when it holds at least `minShare` of the money. */
function mainCategory(rows: readonly ReviewTxn[], minShare = 0.5): string | undefined {
  const by = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    total += r.amount;
    if (r.categoryId) by.set(r.categoryId, (by.get(r.categoryId) ?? 0) + r.amount);
  }
  let best: [string, number] | undefined;
  for (const e of by) if (!best || e[1] > best[1]) best = e;
  return best && total > 0 && best[1] / total >= minShare ? best[0] : undefined;
}

/** The 3 months before, keeping only months that have any spending (so a month before tracking doesn't count). */
function historyMonths(txns: readonly ReviewTxn[], month: string): string[] {
  return [1, 2, 3].map((n) => addMonths(month, -n)).filter((m) => txns.some((t) => t.spend && monthOf(t.date) === m));
}

function weekday(date: ISODate): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay(); // Sun = 0
}

function project(amount: number, elapsed: number, days: number): number {
  return elapsed >= PACE_FROM_DAY && elapsed < days ? Math.round((amount * days) / elapsed) : amount;
}

export function detectFoodDelivery(i: DetectInput, fmt: Fmt): Finding | null {
  const orders = spendIn(i.txns, i.month).filter((t) => t.merchantName && FOOD_DELIVERY.test(t.merchantName));
  const total = orders.reduce((s, t) => s + t.amount, 0);
  if (orders.length < FOOD_MIN_ORDERS || total < FOOD_MIN_TOTAL) return null;
  const hist = historyMonths(i.txns, i.month);
  const prevAvg = hist.length
    ? Math.round(
        hist.reduce(
          (s, m) =>
            s +
            spendIn(i.txns, m)
              .filter((t) => t.merchantName && FOOD_DELIVERY.test(t.merchantName))
              .reduce((a, t) => a + t.amount, 0),
          0,
        ) / hist.length,
      )
    : 0;
  const names = [...new Set(orders.map((t) => t.merchantName!.trim()))].slice(0, 2).join(' and ');
  const each = Math.round(total / orders.length);
  const history = prevAvg > 0 ? ` Your last ${plural(hist.length, 'month')} averaged ${fmt(prevAvg)}.` : '';
  return {
    id: 'food_delivery',
    title: `${plural(orders.length, 'food delivery order')} this month`,
    detail: `${names} orders came to ${fmt(total)}, about ${fmt(each)} each.${history} Cooking or carrying lunch for a third of them would save about ${fmt(Math.round(total / 3))}.`,
    amount: total,
    categoryId: mainCategory(orders),
    severity: prevAvg > 0 && total >= prevAvg * 1.25 ? 'warn' : 'info',
    action: 'entries',
  };
}

export function detectSmallSpends(i: DetectInput, fmt: Fmt): Finding | null {
  const small = spendIn(i.txns, i.month).filter((t) => t.direction === 'debit' && t.amount < SMALL_SPEND);
  const total = small.reduce((s, t) => s + t.amount, 0);
  if (small.length < SMALL_MIN_COUNT || total < SMALL_MIN_TOTAL) return null;
  const days = Math.max(1, elapsedDays(i.month, i.today));
  return {
    id: 'small_spends',
    title: `${small.length} small payments add up`,
    detail: `${small.length} payments under ₹200 came to ${fmt(total)}, about ${fmt(Math.round(total / days))} a day. Each is easy to miss on UPI. Buying small things in one weekly shop usually cuts about a third, ${fmt(Math.round(total / 3))}.`,
    amount: total,
    categoryId: mainCategory(small),
    severity: total >= SMALL_MIN_TOTAL * 2 ? 'warn' : 'info',
    action: 'entries',
  };
}

/** Everyday spending: not a tracked instalment, not rent, not savings. */
function everyday(i: DetectInput): (t: ReviewTxn) => boolean {
  const skip = new Set(i.categories.filter((c) => isSavingsCategory(c) || c.id === 'cat_rent').map((c) => c.id));
  return (t) => t.spend && !t.linked && !(t.categoryId && skip.has(t.categoryId));
}

export function detectWeekendSpike(i: DetectInput, fmt: Fmt): Finding | null {
  const elapsed = elapsedDays(i.month, i.today);
  let weDays = 0;
  let wdDays = 0;
  for (let d = 1; d <= elapsed; d++) {
    const dow = weekday(`${i.month}-${String(d).padStart(2, '0')}`);
    if (dow === 0 || dow === 6) weDays++;
    else wdDays++;
  }
  if (weDays < 2 || wdDays < 2) return null;
  let we = 0;
  let wd = 0;
  const ok = everyday(i);
  for (const t of i.txns) {
    if (monthOf(t.date) !== i.month || !ok(t)) continue;
    const dow = weekday(t.date);
    if (dow === 0 || dow === 6) we += t.amount;
    else wd += t.amount;
  }
  const perWe = Math.round(we / weDays);
  const perWd = Math.round(wd / wdDays);
  if (perWd <= 0 || we < WEEKEND_MIN_TOTAL || perWe < perWd * WEEKEND_RATIO) return null;
  return {
    id: 'weekend',
    title: 'Weekends cost more',
    detail: `About ${fmt(perWe)} a day on Saturdays and Sundays against ${fmt(perWd)} on weekdays, ${fmt(we)} over ${plural(weDays, 'weekend day')}. Deciding a weekend amount on Friday keeps it in check.`,
    amount: Math.max(0, we - perWd * weDays),
    severity: 'info',
    action: 'none',
  };
}

export function detectLateNight(i: DetectInput, fmt: Fmt): Finding | null {
  const late = spendIn(i.txns, i.month).filter((t) => {
    const h = t.time ? Number(t.time.slice(0, 2)) : NaN;
    return Number.isFinite(h) && (h >= 22 || h < 5);
  });
  const total = late.reduce((s, t) => s + t.amount, 0);
  if (late.length < LATE_MIN_COUNT || total < LATE_MIN_TOTAL) return null;
  return {
    id: 'late_night',
    title: 'Late-night spending',
    detail: `${plural(late.length, 'payment')} between 10 pm and 5 am came to ${fmt(total)}. Leaving the cart until morning is an easy way to skip some of them.`,
    amount: total,
    categoryId: mainCategory(late),
    severity: 'info',
    action: 'entries',
  };
}

function netByCategory(txns: readonly ReviewTxn[], month: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of txns) {
    if (monthOf(t.date) !== month || !t.categoryId) continue;
    if (isRefund(t)) out.set(t.categoryId, (out.get(t.categoryId) ?? 0) - t.amount);
    else if (t.spend) out.set(t.categoryId, (out.get(t.categoryId) ?? 0) + t.amount);
  }
  return out;
}

export function detectLimits(i: DetectInput, fmt: Fmt): Finding[] {
  const [y, m] = i.month.split('-').map(Number) as [number, number];
  const days = daysInMonth(y, m);
  const elapsed = elapsedDays(i.month, i.today);
  const isCurrent = monthOf(i.today) === i.month;
  const now = netByCategory(i.txns, i.month);
  const out: Finding[] = [];
  for (const c of i.categories) {
    const limit = c.monthlyLimit;
    if (limit == null || limit <= 0) continue;
    const spent = Math.max(0, now.get(c.id) ?? 0);
    if (spent > limit) {
      out.push({
        id: `limit_${c.id}`,
        title: `${c.name} is over its limit`,
        detail: `${fmt(spent)} spent against your ${fmt(limit)} limit, ${fmt(spent - limit)} over.${isCurrent ? ` Pausing ${c.name.toLowerCase()} for the rest of the month stops it growing.` : ' Raising the limit or planning for it next month keeps it honest.'}`,
        amount: spent - limit,
        categoryId: c.id,
        severity: 'alert',
        action: 'entries',
      });
      continue;
    }
    if (!isCurrent || elapsed < 3 || elapsed >= days) continue;
    const allowance = Math.round((limit * elapsed) / days);
    if (spent <= allowance * LIMIT_AHEAD_RATIO || spent - allowance < LIMIT_AHEAD_MIN) continue;
    const daysLeft = days - elapsed + 1;
    const perDay = Math.max(0, Math.floor((limit - spent) / daysLeft));
    out.push({
      id: `limit_${c.id}`,
      title: `${c.name} is ahead of its limit`,
      detail: `Day ${elapsed} of ${days}: ${fmt(spent)} spent, ${Math.round((spent * 100) / limit)}% of the ${fmt(limit)} limit with ${Math.round((daysLeft * 100) / days)}% of the month to go. Keeping to ${fmt(perDay)} a day stays inside it.`,
      amount: spent - allowance,
      categoryId: c.id,
      severity: 'warn',
      action: 'entries',
    });
  }
  return out;
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * REPEAT_TOLERANCE;

export function detectSubscriptions(i: DetectInput, fmt: Fmt): Finding[] {
  const out: Finding[] = [];
  const tracked = i.subscriptions.filter((s) => s.amount != null && s.amount > 0);
  if (tracked.length) {
    const monthly = tracked.reduce((s, x) => s + (x.amount ?? 0), 0);
    out.push({
      id: 'subs_tracked',
      title: `${plural(tracked.length, 'subscription')} you track`,
      detail: `They cost ${fmt(monthly)} a month, ${fmt(monthly * 12)} a year. Cancelling any you didn't open this month is the quickest saving there is.`,
      amount: monthly,
      severity: 'info',
      action: 'bills',
    });
  }
  const names = tracked.map((s) => s.name.trim().toLowerCase()).filter(Boolean);
  const months = [i.month, addMonths(i.month, -1), addMonths(i.month, -2)];
  const byMerchant = new Map<string, { name: string; cat: string | null; amounts: Map<string, number[]> }>();
  for (const t of i.txns) {
    if (!t.spend || t.isPerson || !t.merchantId || t.linked || !months.includes(monthOf(t.date))) continue;
    const x = byMerchant.get(t.merchantId) ?? {
      name: t.merchantName ?? 'A payee',
      cat: t.categoryId,
      amounts: new Map(),
    };
    const list = x.amounts.get(monthOf(t.date)) ?? [];
    list.push(t.amount);
    x.amounts.set(monthOf(t.date), list);
    byMerchant.set(t.merchantId, x);
  }
  const repeats: Finding[] = [];
  for (const [id, x] of byMerchant) {
    const lower = x.name.trim().toLowerCase();
    if (names.some((n) => n.includes(lower) || lower.includes(n))) continue;
    const latest = x.amounts.get(i.month) ?? [];
    for (const amt of latest) {
      if (amt < REPEAT_MIN) continue;
      if (!months.slice(1).every((m) => (x.amounts.get(m) ?? []).some((a) => close(a, amt)))) continue;
      repeats.push({
        id: `repeat_${id}`,
        title: `${x.name} charges you every month`,
        detail: `${fmt(amt)} three months running, ${fmt(amt * 12)} a year. If it's a subscription, add it under EMIs and bills so the plan counts it.`,
        amount: amt,
        categoryId: x.cat ?? undefined,
        severity: 'info',
        action: 'bills',
      });
      break;
    }
  }
  repeats.sort((a, b) => b.amount - a.amount);
  return [...out, ...repeats.slice(0, 3)];
}

export function detectOverIncome(i: DetectInput, fmt: Fmt): Finding | null {
  const f = monthFlow(i.txns, i.month);
  const out = f.spent + f.emiPaid;
  if (f.income <= 0 || out <= f.income) return null;
  const isCurrent = monthOf(i.today) === i.month;
  return {
    id: 'over_income',
    title: 'Spent more than came in',
    detail: `${fmt(out)} went out (spending ${fmt(f.spent)}${f.emiPaid ? ` and EMIs ${fmt(f.emiPaid)}` : ''}) against ${fmt(f.income)} received, ${fmt(out - f.income)} more.${isCurrent ? ' Holding off big buys until next salary keeps the gap from growing.' : ' The gap came from savings or credit; next month needs a little room to refill it.'}`,
    amount: out - f.income,
    severity: 'alert',
    action: 'none',
  };
}

export function detectLentNotBack(i: DetectInput, fmt: Fmt): Finding | null {
  if (monthOf(i.today) !== i.month) return null;
  const open = i.lent.filter((l) => l.remaining > 0);
  if (!open.length) return null;
  const total = open.reduce((s, l) => s + l.remaining, 0);
  const oldest = Math.max(...open.map((l) => diffDays(l.date, i.today)));
  const overdue = open.filter((l) => l.dueDate != null && l.dueDate < i.today).length;
  const people = [...new Set(open.map((l) => l.person.trim()).filter(Boolean))];
  const who = people.length <= 3 ? people.join(', ') : `${people.slice(0, 2).join(', ')} and ${people.length - 2} more`;
  return {
    id: 'lent_open',
    title: 'Money lent, not back yet',
    detail: `${fmt(total)} with ${who}. The oldest is ${plural(oldest, 'day')} old${overdue ? `, ${overdue} past the date you agreed` : ''}. A friendly reminder now is easier than later.`,
    amount: total,
    severity: overdue || oldest > 60 ? 'warn' : 'info',
    action: 'people',
  };
}

export function detectCategorySpikes(i: DetectInput, fmt: Fmt, skip: ReadonlySet<string> = new Set()): Finding[] {
  const hist = historyMonths(i.txns, i.month);
  if (!hist.length) return [];
  const [y, m] = i.month.split('-').map(Number) as [number, number];
  const days = daysInMonth(y, m);
  const elapsed = elapsedDays(i.month, i.today);
  const now = netByCategory(i.txns, i.month);
  const before = hist.map((h) => netByCategory(i.txns, h));
  const out: Finding[] = [];
  for (const c of i.categories) {
    if (skip.has(c.id) || isSavingsCategory(c)) continue;
    const spent = Math.max(0, now.get(c.id) ?? 0);
    if (!spent) continue;
    const usual = Math.round(before.reduce((s, b) => s + Math.max(0, b.get(c.id) ?? 0), 0) / before.length);
    const projected = project(spent, elapsed, days);
    if (usual <= 0 || projected < usual * SPIKE_RATIO || projected - usual < SPIKE_MIN) continue;
    const paced = projected > spent;
    out.push({
      id: `spike_${c.id}`,
      title: `More than usual on ${c.name}`,
      detail: `${fmt(spent)}${paced ? ` so far, on pace for ${fmt(projected)},` : ''} against your usual ${fmt(usual)} a month. Bringing it back to usual saves about ${fmt(projected - usual)}.`,
      amount: projected - usual,
      categoryId: c.id,
      severity: 'warn',
      action: 'entries',
    });
  }
  return out.sort((a, b) => b.amount - a.amount).slice(0, 2);
}

export function detectFrontLoaded(i: DetectInput, fmt: Fmt): Finding | null {
  const elapsed = elapsedDays(i.month, i.today);
  if (elapsed <= FRONT_DAYS) return null;
  const ok = everyday(i);
  let first = 0;
  let total = 0;
  for (const t of i.txns) {
    if (monthOf(t.date) !== i.month || !ok(t)) continue;
    total += t.amount;
    if (Number(t.date.slice(8, 10)) <= FRONT_DAYS) first += t.amount;
  }
  if (total < FRONT_MIN_TOTAL) return null;
  const share = first / total;
  const even = FRONT_DAYS / elapsed;
  if (share < even + FRONT_EXTRA) return null;
  const isPast = monthOf(i.today) > i.month;
  return {
    id: 'front_loaded',
    title: 'Most of it went in the first 10 days',
    detail: `${Math.round(share * 100)}% of everyday spending (${fmt(first)} of ${fmt(total)}) went out in days 1 to 10, ${isPast ? 'a third of the month' : `${FRONT_DAYS} of the ${elapsed} days so far`}. Setting a daily amount for the days after salary spreads it out.`,
    amount: first,
    severity: 'warn',
    action: 'none',
  };
}

const RANK: Record<Severity, number> = { alert: 0, warn: 1, info: 2 };

/** Every check for the month, most serious first, then biggest amount. */
export function detectAll(i: DetectInput, fmt: Fmt): Finding[] {
  const limits = detectLimits(i, fmt);
  const limited = new Set(limits.map((f) => f.categoryId!));
  const all = [
    detectOverIncome(i, fmt),
    ...limits,
    ...detectCategorySpikes(i, fmt, limited),
    detectFrontLoaded(i, fmt),
    detectFoodDelivery(i, fmt),
    detectSmallSpends(i, fmt),
    detectWeekendSpike(i, fmt),
    detectLateNight(i, fmt),
    detectLentNotBack(i, fmt),
    ...detectSubscriptions(i, fmt),
  ].filter((f): f is Finding => f != null);
  return all.sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.amount - a.amount);
}
