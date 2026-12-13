/**
 * Drizzle schema (section 6). Ids are ULIDs, timestamps ISO UTC, business dates 'YYYY-MM-DD' (IST),
 * amounts integer paise. Columns marked "enc" hold field-encrypted text (src/security/fieldcrypt.ts).
 */
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const ts = () =>
  text()
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);
const bool = (name?: string) => (name ? integer(name, { mode: 'boolean' }) : integer({ mode: 'boolean' }));

export const accounts = sqliteTable('accounts', {
  id: text().primaryKey(),
  name: text().notNull(), // enc
  bank: text().notNull().default('other'),
  last4: text(),
  type: text({ enum: ['savings', 'current', 'credit_card', 'wallet', 'cash'] })
    .notNull()
    .default('savings'),
  isOwn: bool().notNull().default(true),
  lastBalance: integer(),
  lastBalanceAt: text(),
  color: text(),
  archived: bool().notNull().default(false),
  pending: bool().notNull().default(false), // auto-created from an unknown last4, waiting for a name
  sortOrder: integer().notNull().default(0),
  createdAt: ts(),
  updatedAt: ts(),
});

export const categories = sqliteTable('categories', {
  id: text().primaryKey(),
  name: text().notNull(),
  emoji: text().notNull(),
  color: text().notNull(),
  group: text().notNull(),
  isBuiltIn: bool().notNull().default(true),
  hidden: bool().notNull().default(false),
  sortOrder: integer().notNull().default(0),
  monthlyLimit: integer(),
});

export const merchants = sqliteTable(
  'merchants',
  {
    id: text().primaryKey(),
    keyIndex: text().notNull(), // blind index (HMAC) of the normalised VPA/name
    displayName: text().notNull(), // enc
    isPerson: bool(),
    defaultCategoryId: text(),
    countAsSpend: bool().notNull().default(true),
    createdAt: ts(),
  },
  (t) => [uniqueIndex('merchants_key_idx').on(t.keyIndex)],
);

export const transactions = sqliteTable(
  'transactions',
  {
    id: text().primaryKey(),
    date: text().notNull(),
    time: text(),
    amount: integer().notNull(),
    direction: text({ enum: ['debit', 'credit'] }).notNull(),
    kind: text({
      enum: ['expense', 'income', 'transfer', 'refund', 'emi', 'card_payment', 'lend_out', 'lend_in', 'ignored'],
    }).notNull(),
    accountId: text(),
    merchantId: text(),
    categoryId: text(),
    payMethod: text({ enum: ['upi', 'card', 'nach', 'netbanking', 'cash', 'atm', 'other'] })
      .notNull()
      .default('other'),
    note: text(), // enc
    merchantRaw: text(), // enc: merchant text as seen in the message
    tags: text().notNull().default('[]'),
    splitGroupId: text(),
    source: text({ enum: ['sms', 'notification', 'paste', 'file', 'csv', 'manual', 'legacy', 'recurring'] }).notNull(),
    rawHash: text(),
    reference: text(), // enc
    linkedTxnId: text(),
    emiInstalmentId: text(),
    confidence: integer().notNull().default(100),
    reviewStatus: text({ enum: ['auto', 'needs_review', 'confirmed'] })
      .notNull()
      .default('confirmed'),
    excludedFromSpend: bool().notNull().default(false),
    receiptUri: text(),
    legacyId: text(),
    /** Who it was for (Quick tag), any category; null = not tagged. */
    forWhom: text({ enum: ['self', 'family', 'friends', 'other'] }),
    /** When the user answered the Quick tag for this entry (or it was handled another way); null = not yet. */
    taggedAt: text(),
    /** When the user tapped Skip on the Quick tag: not asked again, but a late Shortcut answer still applies. */
    quickTagSkippedAt: text(),
    createdAt: ts(),
    updatedAt: ts(),
    deletedAt: text(),
  },
  (t) => [
    index('txn_date_idx').on(t.date),
    index('txn_account_idx').on(t.accountId),
    index('txn_category_idx').on(t.categoryId),
    uniqueIndex('txn_rawhash_idx').on(t.rawHash),
    uniqueIndex('txn_legacy_idx').on(t.legacyId),
  ],
);

export const categoryRules = sqliteTable('category_rules', {
  id: text().primaryKey(),
  pattern: text().notNull(),
  field: text({ enum: ['merchant', 'vpa', 'note', 'any'] })
    .notNull()
    .default('any'),
  categoryId: text().notNull(),
  priority: integer().notNull().default(0),
  createdBy: text({ enum: ['system', 'user'] }).notNull(),
});

export const obligations = sqliteTable('obligations', {
  id: text().primaryKey(),
  type: text({ enum: ['emi', 'credit_card', 'subscription', 'bill', 'rent', 'sip'] }).notNull(),
  name: text().notNull(),
  lender: text(),
  amount: integer(),
  dueDay: integer().notNull(),
  debitAccountId: text(),
  mandate: text({ enum: ['nach', 'upi_autopay', 'si_card', 'manual'] })
    .notNull()
    .default('manual'),
  startDate: text().notNull(),
  endDate: text(),
  totalInstalments: integer(),
  principal: integer(),
  ratePct: integer(), // hundredths of a percent: 1250 = 12.50% a year
  matchKeywords: text().notNull().default('[]'),
  remindDays: text().notNull().default('[3,1,0]'),
  graceDays: integer().notNull().default(2),
  active: bool().notNull().default(true),
  notes: text(), // enc
  createdAt: ts(),
});

export const instalments = sqliteTable(
  'instalments',
  {
    id: text().primaryKey(),
    obligationId: text().notNull(),
    dueDate: text().notNull(),
    amount: integer(),
    status: text({ enum: ['upcoming', 'due', 'paid', 'missed', 'double_debited', 'skipped'] })
      .notNull()
      .default('upcoming'),
    paidTxnIds: text().notNull().default('[]'),
    resolvedAt: text(),
    note: text(),
  },
  (t) => [uniqueIndex('inst_obl_due_idx').on(t.obligationId, t.dueDate)],
);

export const incomeSources = sqliteTable('income_sources', {
  id: text().primaryKey(),
  name: text().notNull(),
  expectedDay: integer(),
  amount: integer(),
  accountId: text(),
});

export const lends = sqliteTable('lends', {
  id: text().primaryKey(),
  person: text().notNull(), // enc
  direction: text({ enum: ['out', 'in'] }).notNull(),
  amount: integer().notNull(),
  date: text().notNull(),
  dueDate: text(),
  note: text(), // enc
  settledAt: text(),
  legacyId: text(),
});

export const lendPayments = sqliteTable('lend_payments', {
  id: text().primaryKey(),
  lendId: text().notNull(),
  amount: integer().notNull(),
  date: text().notNull(),
});

export const goals = sqliteTable('goals', {
  id: text().primaryKey(),
  name: text().notNull(),
  target: integer().notNull(),
  dueDate: text(),
  archived: bool().notNull().default(false),
  legacyId: text(),
});

export const goalPayments = sqliteTable('goal_payments', {
  id: text().primaryKey(),
  goalId: text().notNull(),
  amount: integer().notNull(),
  date: text().notNull(),
});

export const budgets = sqliteTable('budgets', {
  id: text().primaryKey(),
  month: text().notNull(),
  amount: integer().notNull(),
  rollover: bool().notNull().default(false),
});

export const inboxMessages = sqliteTable(
  'inbox_messages',
  {
    id: text().primaryKey(),
    receivedAt: text().notNull(),
    sender: text(),
    textEnc: text(), // enc, only when needed for review (unrecognised) or debug keep is on
    rawHash: text().notNull(),
    source: text().notNull().default('paste'),
    status: text({ enum: ['parsed', 'ignored', 'unrecognised', 'error'] }).notNull(),
    reason: text(),
    txnId: text(),
    /** enc: the Shortcut's answers (JSON) on a failed message, so a retry keeps them. */
    tagsEnc: text(),
    createdAt: ts(),
  },
  (t) => [uniqueIndex('inbox_hash_idx').on(t.rawHash)],
);

export const alertsLog = sqliteTable('alerts_log', {
  id: text().primaryKey(),
  type: text().notNull(),
  refId: text().notNull(),
  firedAt: text().notNull(),
  payload: text().notNull().default('{}'),
});

export const settings = sqliteTable('settings', {
  key: text().primaryKey(),
  value: text().notNull(),
});

export type Account = typeof accounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Merchant = typeof merchants.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type Obligation = typeof obligations.$inferSelect;
export type Instalment = typeof instalments.$inferSelect;
export type InboxMessage = typeof inboxMessages.$inferSelect;
