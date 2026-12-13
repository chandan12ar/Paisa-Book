/** Loan payoff maths (CLAUDE.md §10.7). All amounts in paise; rates in hundredths of a percent a year. Pure. */

export function monthlyRate(ratePct: number): number {
  return ratePct / 100 / 100 / 12;
}

/** Standard reducing-balance EMI, rounded to the paisa. */
export function emiFor(principal: number, ratePct: number, months: number): number {
  const r = monthlyRate(ratePct);
  if (r === 0) return Math.round(principal / months);
  const f = (1 + r) ** months;
  return Math.round((principal * r * f) / (f - 1));
}

export interface AmortRow {
  n: number;
  interest: number;
  principal: number;
  balance: number;
}

/** Amortisation table until the balance is cleared (the last payment is trimmed to the balance). */
export function amortise(principal: number, ratePct: number, emi: number, maxMonths = 600): AmortRow[] {
  const r = monthlyRate(ratePct);
  const rows: AmortRow[] = [];
  let bal = principal;
  for (let n = 1; bal > 0 && n <= maxMonths; n++) {
    const interest = Math.round(bal * r);
    if (emi <= interest) break; // never pays down: caller shows "EMI doesn't cover interest"
    const pay = Math.min(emi, bal + interest);
    const princ = pay - interest;
    bal -= princ;
    rows.push({ n, interest, principal: princ, balance: bal });
  }
  return rows;
}

export interface PayoffSummary {
  outstanding: number;
  interestLeft: number;
  monthsLeft: number;
}

/** Where a loan stands after `paidCount` EMIs. Without principal/rate: instalments left × amount. */
export function payoffSummary(
  o: { principal: number | null; ratePct: number | null; amount: number | null; totalInstalments: number | null },
  paidCount: number,
): PayoffSummary | null {
  if (o.principal != null && o.ratePct != null && o.amount != null) {
    const rows = amortise(o.principal, o.ratePct, o.amount);
    const left = rows.slice(paidCount);
    const outstanding = paidCount === 0 ? o.principal : (rows[paidCount - 1]?.balance ?? 0);
    return { outstanding, interestLeft: left.reduce((s, x) => s + x.interest, 0), monthsLeft: left.length };
  }
  if (o.amount != null && o.totalInstalments != null) {
    const monthsLeft = Math.max(0, o.totalInstalments - paidCount);
    return { outstanding: monthsLeft * o.amount, interestLeft: 0, monthsLeft };
  }
  return null;
}

/** "Prepay ₹X now → save ₹Y interest, finish Z months early" (same EMI, shorter tenure). */
export function prepaySaving(
  principal: number,
  ratePct: number,
  emi: number,
  paidCount: number,
  prepay: number,
): { interestSaved: number; monthsSaved: number } {
  const rows = amortise(principal, ratePct, emi);
  const bal = paidCount === 0 ? principal : (rows[paidCount - 1]?.balance ?? 0);
  const before = rows.slice(paidCount);
  const after = amortise(Math.max(0, bal - prepay), ratePct, emi);
  return {
    interestSaved: before.reduce((s, x) => s + x.interest, 0) - after.reduce((s, x) => s + x.interest, 0),
    monthsSaved: before.length - after.length,
  };
}
