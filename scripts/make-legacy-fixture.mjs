// Writes tests/fixtures/legacy/v15-sample.json: synthetic v15 backup (no real data), deterministic.
import { writeFileSync } from 'node:fs';

const cats = ['Food – Self', 'Food – Family', 'Travel', 'Rent', 'Utilities (Bills)', 'Shopping', 'Health / Medical', 'Mobile Recharge', 'Gym', 'Pets'];
const pays = ['PhonePe', 'GPay', 'Paytm', 'Card', 'Cash', 'Net Banking', 'Other'];
const notes = ['tea', 'lunch', 'auto', 'groceries', '', 'medicine', 'gift', 'snacks'];
const txs = [];
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
for (let i = 0; i < 58; i++) {
  const month = 1 + (i % 12);
  const day = 1 + ((i * 7) % 28);
  const year = i < 30 ? 2025 : 2026;
  const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const amt = Math.round((20 + rnd() * 2500) * 100) / 100;
  const t = { id: `t${i + 1}`, amt, cat: cats[i % cats.length], pay: pays[i % pays.length], note: notes[i % notes.length], date: i % 9 === 0 ? `${date}T14:30:00.000Z` : date };
  if (i % 11 === 0) t.rid = `r${i}`;
  txs.push(t);
}
// A split pair and edge amounts (float noise, paise).
txs.push({ id: 's1a', amt: 300.1, cat: 'Food – Friends', pay: 'GPay', note: 'dinner split', date: '2026-03-14', sid: 'sp1' });
txs.push({ id: 's1b', amt: 1.005, cat: 'Shopping', pay: 'GPay', note: 'dinner split', date: '2026-03-14', sid: 'sp1' });
// Bad rows that must be skipped.
txs.push({ id: 'bad1', amt: 0, cat: 'Travel', pay: 'Cash', date: '2026-01-01' });
txs.push({ id: 'bad2', amt: 100, cat: 'Travel', pay: 'Cash', date: 'not a date' });

const data = {
  v: 15,
  txs,
  cats: [{ n: 'Gym', i: '🏋️' }, 'Pets'],
  catEdits: { Travel: { n: 'Commute', i: '🛵' } },
  limits: { 'Food – Self': 6000, Shopping: 4000 },
  budgets: { def: 25000, m: { '2026-01': 22000, '2026-02': 30000 }, rollover: true },
  recur: [
    { id: 'rc1', name: 'House rent', amt: 12000, cat: 'Rent', day: 5 },
    { id: 'rc2', name: 'Netflix', amt: 649, cat: 'Entertainment', day: 18 },
    { id: 'rc3', name: 'Electricity', amt: 900, cat: 'Utilities (Bills)', day: 31 },
    { id: 'rc4', name: 'Salary', amt: 85000, kind: 'income', day: 1 },
  ],
  incomes: [
    { id: 'i1', amt: 85000, src: 'Salary', date: '2025-12-01' },
    { id: 'i2', amt: 85000, src: 'Salary', date: '2026-01-01' },
    { id: 'i3', amt: 1250.5, src: 'Freelance', date: '2026-01-20' },
  ],
  lends: [
    { id: 'l1', name: 'Test Friend A', amt: 2000, date: '2026-01-10', due: '2026-02-10', note: 'trip', repaid: [{ amt: 500, date: '2026-01-25' }] },
    { id: 'l2', name: 'Test Friend B', amt: 1500, date: '2026-02-01', dir: 'in', repaid: [] },
  ],
  goals: [{ id: 'g1', name: 'Emergency fund', target: 100000, due: '2026-12-31', saved: [{ amt: 10000, date: '2026-01-05' }, { amt: 5000, date: '2026-02-05' }] }],
  meta: { exportedAt: '2026-12-01T10:00:00.000Z' },
};
writeFileSync(new URL('../tests/fixtures/legacy/v15-sample.json', import.meta.url), JSON.stringify(data, null, 2) + '\n');
console.log(`wrote ${txs.length} txs`);
