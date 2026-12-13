# CLAUDE.md: Paisa Book (private expense + EMI tracker for iPhone)

This file is the complete build spec. Claude Code builds the whole app from it, phase by phase, **without asking the owner questions**. Every product, design and technical decision below is already made. Constraint that shapes everything: **no paid Apple membership for now**. The app runs in **Expo Go** on the owner's own iPhone, and automatic SMS capture works through a free, end-to-end-encrypted relay (section 8.2). Native features that need a paid build are an optional later phase. Where something is genuinely unknown, the default to use is written down; take it and note it in `PROGRESS.md`.

Owner: one person, the app's only user for now. Builds on a **Windows 11 laptop** (no Mac). Tests on an **iPhone**. Uses Claude Code, Python, TypeScript, Git, GitHub (`chandan12ar`).

Working name: **Paisa Book** (Hindi/Kannada for "expense"). Keep the name in one constant (`src/config/app.ts` → `APP_NAME`) and `app.config.ts` so renaming is one edit.

---

## 0. How Claude Code works in this repo

1. **Do not ask questions.** Use the decisions and defaults here. If a library API differs from what's written, adapt to the installed version, keep the intent, and log the change in `PROGRESS.md` → "Deviations".
2. **Work in phases** (section 17). Finish a phase completely (code + tests + `npm run check` green) before starting the next. Commit at the end of each milestone with a clear message (`phase-2: EMI engine and alerts`).
3. Keep `PROGRESS.md` up to date: phase status, what was built, deviations, known issues, what the owner must do by hand.
4. **Stop only for things only a human can do**, listed in section 19 (Expo login, Apple account, scanning a QR on the iPhone, Shortcuts setup on the phone, real SMS samples). When you hit one, finish everything else that doesn't depend on it, write the exact steps for the owner in `PROGRESS.md` → "Needs you", then continue with the next independent work.
5. Never add a dependency that sends data off the device (analytics, crash reporting, ads, remote config). The only network traffic allowed: the Paisa Book Relay (`src/relay/`), opt-in cloud AI (`src/net/`), and Expo's own dev server / EAS Update that delivers the app's JavaScript (code only, never user data). Section 13 lists the rest.
6. Never commit secrets, real SMS, real statements, a database file or a backup file. Test fixtures are synthetic or fully redacted (section 8.7).
7. TypeScript strict everywhere. No `any` without a comment explaining why.
8. The old manual app (`github.com/chandan12ar/expense-tracker`) is **read-only reference**. Never push to it.

### First run (repo creation)

If the folder is empty except for this file:
```powershell
git init -b main
npx create-expo-app@latest . --template default   # TypeScript + Expo Router
gh repo create chandan12ar/paisa-book --private --source . --remote origin
```
Then restructure into the layout in section 5, add `PROGRESS.md`, commit `phase-0: scaffold`, and push. The repo must be **private**.

---

## 1. Product

**One line:** a private iPhone app that logs every rupee automatically from bank SMS, tracks every EMI and bill (what's due, from which account, is the money there, was it taken once or twice), and categorises spending intelligently, with all data encrypted on the phone.

**Who:** the owner first (salaried, pays almost everything by UPI through PhonePe, accounts at Union Bank of India and ICICI Bank plus others, several EMIs on AutoPay/NACH). Later: Indian salaried users who want automation without giving their data to an app that sells loans.

**Principles (non-negotiable)**
1. **Private by construction.** No app server holding user data, no account, no analytics. The only server is the owner's own Paisa Book Relay, which stores bank messages only as ciphertext it cannot decrypt, deletes them as soon as the app pulls them (7 days at most), and OTP messages are filtered out on the phone before anything is sent (and dropped again by the relay). Data otherwise leaves the phone only when the user exports it or turns on an opt-in feature that says exactly what is sent.
2. **Automatic first, manual in two taps.**
3. **Every number is explainable.** Tap any total and see the transactions behind it. Every auto-entry shows where it came from.
4. **Spending ledger stays clean.** Transfers between own accounts, refunds, failed payments, income, lending and EMIs' principal are never double-counted as spending.
5. **Calm.** Few, useful alerts. No gamified nags.
6. **Premium iOS feel.** Fast, smooth, accessible, beautiful in dark and light.

---

## 2. Decisions already made (do not revisit)

| Topic | Decision |
|---|---|
| Platform | iOS first. Code stays cross-platform so Android can follow (Android SMS reading is a later phase). |
| Framework | **Expo (React Native) + TypeScript**, latest stable Expo SDK at build time. Expo Router (file-based, typed routes). |
| Dev loop on Windows | Expo Go on the iPhone for everything in Phases 0–4 (no paid Apple membership). Daily use without the laptop: publish with **EAS Update** to a `production` channel and open that update in Expo Go (Expo's QR/URL for the update). Use the same channel URL every day: data saved under the local dev server URL and under the update URL can live in separate sandboxes, so treat dev-server data as test data. EAS Build is only for the optional native phase. Android emulator on Windows is allowed for UI smoke tests. |
| SMS on iOS | **Relay mode (default, free):** Shortcuts automation "When I get a message containing …" → shortcut drops OTPs, then POSTs the text over HTTPS to **Paisa Book Relay** (Cloudflare Worker + D1, free plan) → relay encrypts it to the phone's public key and stores only ciphertext → app pulls, decrypts, parses, acks → relay deletes. **Native mode (optional, paid Apple membership):** the same automation runs a Swift **App Intent** that writes to an on-device spool; no server. Fallbacks in both: paste messages, import a text file. |
| Database | **expo-sqlite** + **Drizzle ORM** (expo driver, `useLiveQuery`, bundled SQL migrations). In Expo Go: sensitive text columns encrypted by the app (section 13.2), because SQLCipher is not supported in Expo Go. **SQLCipher** for the whole file only in the optional native phase. |
| Money | Integer **paise** (`number`, safe up to ₹90 trillion). Never floats for stored amounts. |
| State | Drizzle live queries for data; **Zustand** for UI state (filters, sheets, privacy mode). No Redux. |
| Forms | react-hook-form + zod. |
| UI | React Native StyleSheet with a typed theme (`src/ui/theme`). No UI kit. Icons: `expo-symbols` (SF Symbols) with `lucide-react-native` fallback on Android. Charts: `victory-native` (Skia). Lists: `@shopify/flash-list`. Sheets: `@gorhom/bottom-sheet`. Motion: `react-native-reanimated`. Haptics: `expo-haptics`. Blur: `expo-blur`. |
| Notifications | `expo-notifications`, **local only** (no push server). Scheduled EMI/bill reminders work while the app is closed. Detection that needs new messages (paid, double debit, shortfall from a fresh balance) runs when the app syncs (launch, foreground, every 60 s while open); the Shortcut's own optional notification gives an instant heads-up for EMI-type debits. |
| Security | `expo-local-authentication` (in Expo Go iOS it uses the **device passcode**; Face ID needs the native build), `expo-secure-store` (Keychain, isolated per Expo project) for keys and tokens, `@noble/curves` + `@noble/ciphers` + `@noble/hashes` for relay decryption, field encryption and encrypted backups. |
| Relay | Cloudflare Workers + D1 on the **free plan**, TypeScript, in `relay/` of the same repo. Single user, single device. |
| Categorisation | Rules → merchant memory → on-device naive Bayes learner (pure TS) trained on the owner's history → optional Apple on-device model (Phase 6) → optional cloud AI (off by default, Phase 6). |
| Testing | Jest (`jest-expo` preset) + `@testing-library/react-native`. Core logic ≥ 90% line coverage. |
| Lint/format | ESLint (expo config) + Prettier. A custom lint rule (or `no-restricted-globals`/`no-restricted-imports`) forbids `fetch`/`XMLHttpRequest` outside `src/net/`. |
| Language | English UI, Indian number format (₹1,23,456.50, ₹1.2L, ₹3.4Cr), dates `6 Dec 2026`, week starts Monday, time zone Asia/Kolkata for all schedule logic. |
| Not doing | Account Aggregator, bank logins, server sync, ads, loan offers, social login. |

---

## 3. Owner setup on Windows (write these into README.md too)

1. Install **Node.js LTS** (the version Expo's docs recommend), **Git**, **GitHub CLI** (`gh auth login`), **Claude Code**.
2. iPhone: install **Expo Go** from the App Store. Phone and laptop on the same Wi-Fi (or use `npx expo start --tunnel`).
3. Create a free **Expo account** (needed for EAS later): `npx expo login`.
4. Run: `npm install`, then `npx expo start`, scan the QR code with the iPhone camera.
5. Relay (Phase 1): free Cloudflare account, then the deploy steps in section 8.2. Daily use without the laptop: `npm i -g eas-cli`, `eas login`, `eas update:configure`, then `eas update --channel production` after each phase; open the update in Expo Go via its QR/URL and keep using that same entry.
6. Optional native phase needs the paid **Apple Developer Program** (historically $99/year) so EAS can sign builds for his iPhone. Then: `npm i -g eas-cli`, `eas login`, `eas device:create` (register the iPhone), `eas build --profile development --platform ios`, install from the link, `npx expo start --dev-client`.
7. Optional on Windows: Android Studio emulator for UI smoke tests (`npx expo start` → press `a`).

Scripts in `package.json`:
- `start`, `ios`, `android`, `test`, `test:watch`, `lint`, `typecheck`, `check` (= typecheck + lint + test), `db:generate` (drizzle-kit), `fixtures:check` (scans fixtures for unredacted digits, see 8.7).

---

## 4. Architecture

Diagram below shows Native mode (optional). The default Relay mode is in the note under it.

```
┌──────────────── iPhone ─────────────────────────────────────────────┐
│ Shortcuts automation ──► LogBankMessageIntent (Swift, app process)  │
│                               │ writes JSON file                     │
│                               ▼                                      │
│                Documents/inbox/*.json  (spool, protected)            │
│                               │ drained on launch / foreground /     │
│                               │ background task / pull-to-refresh   │
│  Paste / file import ─────────┤                                      │
│  CSV statement import ────────┤                                      │
│                               ▼                                      │
│  core/ingest: parse → classify msg → normalise → dedupe/merge →      │
│       transfer & refund pairing → categorise → EMI match → alerts    │
│                               ▼                                      │
│  SQLite (field-encrypted; SQLCipher in native build) ──► UI (Router) │
│                               ▼                                      │
│  core/schedule → expo-notifications (local, rolling 60 days)         │
└──────────────────────────────────────────────────────────────────────┘
```

**Relay mode** replaces the top box: Shortcuts → HTTPS POST → Paisa Book Relay (encrypts to the phone's public key, stores ciphertext ≤ 7 days) → app pulls → decrypts → same pipeline → ack → relay deletes.

**Layering rule:** `src/core/**` is pure TypeScript with **no React Native or Expo imports** (dates via `date-fns`, maths, parsing, EMI engine, categoriser, importers). Everything there is unit-tested on Windows with plain Jest. `src/data/**` wraps SQLite/Drizzle. `src/features/**` holds hooks + screens per feature. `src/ui/**` is the design system.

---

## 5. Repo layout

```
paisa-book/
  CLAUDE.md  PROGRESS.md  README.md  SECURITY.md
  app.config.ts  eas.json  package.json  tsconfig.json  drizzle.config.ts  jest.config.js
  app/                          # Expo Router routes
    _layout.tsx                 # providers, theme, lock gate, ingest-on-foreground
    (onboarding)/welcome.tsx lock.tsx accounts.tsx emis.tsx capture.tsx
    (tabs)/_layout.tsx          # tab bar
    (tabs)/index.tsx            # Home
    (tabs)/activity.tsx
    (tabs)/emis.tsx             # EMIs & Bills
    (tabs)/insights.tsx
    (tabs)/more.tsx
    txn/[id].tsx  txn/new.tsx  emi/[id].tsx  emi/new.tsx  account/[id].tsx
    inbox.tsx  review.tsx  search.tsx  settings/*.tsx  import/*.tsx
  src/
    config/app.ts               # APP_NAME, defaults, feature flags
    core/
      money.ts  dates.ts  ids.ts  hash.ts
      ingest/ classify.ts  parse.ts  banks/{generic,unionbank,icici,hdfc,sbi,axis,kotak,phonepe}.ts
              normalise.ts  dedupe.ts  transfers.ts  refunds.ts  pipeline.ts
      categorise/ rules.ts  merchant-memory.ts  bayes.ts  categorise.ts  defaults.ts
      emi/ schedule.ts  match.ts  doubles.ts  shortfall.ts  payoff.ts  detect.ts
      budget/ wallet.ts  limits.ts  safe-to-spend.ts
      insights/ *.ts
      import/ legacy-v15.ts  statement-csv.ts
      backup/ crypto.ts  format.ts
      search/ query.ts          # parses "swiggy last month >2000 #goa"
    data/ db.ts  schema.ts  migrations/  repos/*.ts  seed.ts
    native/ inbox-spool.ts      # Native mode only: reads/deletes Documents/inbox/*.json
    notify/ scheduler.ts  templates.ts
    security/ lock.ts  keys.ts  privacy.ts
    relay/ pair.ts  client.ts  crypto.ts   # relay pairing, pull/ack, ECIES decrypt
    net/ ai-cloud.ts            # opt-in cloud AI; relay/ and net/ are the only places network calls may exist
    features/<feature>/{hooks.ts, components/*.tsx}
    ui/ theme/{colors,spacing,radius,type,motion,index}.ts  components/*.tsx
    state/ ui-store.ts
  relay/                        # Cloudflare Worker + D1 (own package.json, wrangler.toml, migrations/, src/, test/)
  native/ios/LogBankMessageIntent.swift   # optional native mode
  plugins/ with-bank-message-intent.js
  tests/ fixtures/sms/*.txt  fixtures/legacy/v15-sample.json  core/**/*.test.ts  ui/**/*.test.tsx
```

---

## 6. Data model (Drizzle schema → SQLite)

All ids are text ULIDs. All timestamps are ISO strings in UTC (`createdAt`, `updatedAt`). Business dates (`date`, `dueDate`) are `YYYY-MM-DD` in Asia/Kolkata. Amounts are integer paise.

```
accounts        id, name ("Union Savings"), bank ('unionbank'|'icici'|...|'cash'|'other'),
                last4 (nullable, 4 digits only), type ('savings'|'current'|'credit_card'|'wallet'|'cash'),
                isOwn (bool, default true), lastBalance (paise, nullable), lastBalanceAt,
                color, archived, sortOrder
transactions    id, date, time (HH:mm nullable), amount, direction ('debit'|'credit'),
                kind ('expense'|'income'|'transfer'|'refund'|'emi'|'card_payment'|'lend_out'|'lend_in'|'ignored'),
                accountId, merchantId (nullable), categoryId (nullable for non-expense kinds),
                payMethod ('upi'|'card'|'nach'|'netbanking'|'cash'|'atm'|'other'),
                note, tags (json string[]), splitGroupId (nullable),
                source ('sms'|'notification'|'paste'|'file'|'csv'|'manual'|'legacy'|'recurring'),
                rawHash (nullable, unique where not null), reference (UTR/RRN, nullable),
                linkedTxnId (transfer pair / refund target), emiInstalmentId (nullable),
                confidence (0–100), reviewStatus ('auto'|'needs_review'|'confirmed'),
                excludedFromSpend (bool), receiptUri (nullable), createdAt, updatedAt, deletedAt
merchants       id, key (normalised VPA or name), displayName, isPerson (bool|null),
                defaultCategoryId, countAsSpend (bool, default true), createdAt
categories      id, name, emoji, color, group, isBuiltIn, hidden, sortOrder, monthlyLimit (paise, nullable)
category_rules  id, pattern (lowercase substring or /regex/), field ('merchant'|'vpa'|'note'|'any'),
                categoryId, priority, createdBy ('system'|'user')
obligations     id, type ('emi'|'credit_card'|'subscription'|'bill'|'rent'|'sip'),
                name, lender, amount (paise; for credit card: null = statement amount),
                dueDay (1–31), debitAccountId, mandate ('nach'|'upi_autopay'|'si_card'|'manual'),
                startDate, endDate (nullable), totalInstalments (nullable), principal, ratePct (nullable),
                matchKeywords (json string[]), remindDays (json int[], default [3,1,0]),
                graceDays (default 2), active, notes
instalments     id, obligationId, dueDate, amount, status ('upcoming'|'due'|'paid'|'missed'|'double_debited'|'skipped'),
                paidTxnIds (json string[]), resolvedAt, note
incomes         (stored as transactions with kind='income'; plus) income_sources id, name, expectedDay, amount, accountId
lends           id, person, direction ('out'|'in'), amount, date, dueDate, note, settledAt
lend_payments   id, lendId, amount, date
goals           id, name, target, dueDate, archived
goal_payments   id, goalId, amount, date
budgets         id, month ('YYYY-MM' or 'default'), amount, rollover (bool)
inbox_messages  id, receivedAt, sender, textEnc (nullable, raw text kept only if debug keep is on),
                rawHash, status ('parsed'|'ignored'|'unrecognised'|'error'), reason, txnId, createdAt
alerts_log      id, type, refId, firedAt, payload (json)   # to avoid repeating alerts
settings        key, value (json)
```

Rules:
- Spending totals = `transactions where direction='debit' and kind='expense' and excludedFromSpend=0 and deletedAt is null`. One helper `spendQuery()` owns this; every chart and total uses it.
- `kind='emi'` debits are shown in EMIs and in cash-flow, **not** in category spending by default (setting: "Count EMIs as spending", default off; when on they appear under category "EMI & Loans").
- A split = N transactions sharing `splitGroupId` (v15 rule kept: never a `parts` array).
- Soft delete with `deletedAt` + 5-second undo toast.
- Derived numbers (loan outstanding, goal saved, lend balance) are **computed**, never stored.

---

## 7. Default categories

Keep v15 names exactly (import compatibility), plus three new:

Food – Self 🍜, Food – Family 🍛, Food – Friends 🍕, Rent 🏠, Utilities (Bills) 💡, Daily Essentials 🛒, Travel 🚕, Mobile Recharge 📱, Shopping 🛍️, Entertainment 🎬, Gifts 🎁, Health / Medical 💊, AI / Tech Subscriptions 🤖, Electrical / Electronics 🔌, Savings / Investment 🏦, Other 📦, **EMI & Loans 🧾** (new), **Fuel ⛽** (new), **People 🧑‍🤝‍🧑** (new: payments to persons when counted as spend).

Groups as in v15: Food & Drink, Home & Bills, Getting Around, Lifestyle, Health, Tech, Money, Other.

Seed rules (`core/categorise/defaults.ts`, lowercase substrings): swiggy, zomato, eatsure, dominos, mcdonald, kfc, starbucks, chai, cafe, bakery → Food – Self; bigbasket, blinkit, zepto, instamart, dmart, jiomart, reliance fresh, more retail → Daily Essentials; uber, ola, rapido, irctc, redbus, metro, fastag → Travel; indian oil, iocl, hpcl, bpcl, shell, petrol → Fuel; jio, airtel, vi , vodafone, bsnl (recharge context) → Mobile Recharge; bescom, cesc, electricity, water, gas, broadband, act fibernet → Utilities (Bills); amazon, flipkart, myntra, ajio, meesho, nykaa → Shopping; netflix, hotstar, prime video, spotify, bookmyshow, pvr, inox → Entertainment; openai, chatgpt, anthropic, claude, github, google one, icloud, notion, cursor → AI / Tech Subscriptions; apollo, pharmeasy, 1mg, netmeds, hospital, clinic, pharmacy → Health / Medical; zerodha, groww, coin, mutual fund, sip, ppf, nps → Savings / Investment; bajaj finance, snapmint, home credit, hdb financial, tata capital, loan, emi → EMI & Loans.

---

## 8. Ingestion

### 8.1 Two capture modes

| | **Relay mode** (default, free) | **Native mode** (optional, later) |
|---|---|---|
| Needs | Expo Go + free Cloudflare account | Paid Apple Developer Program + EAS dev build |
| Path | Shortcuts automation → HTTPS POST → Paisa Book Relay (Cloudflare Worker) encrypts to the phone's public key → app pulls, decrypts, deletes | Shortcuts automation → App Intent (Swift, in app) → spool file on phone |
| Server sees plaintext | Briefly in memory while encrypting (TLS ends at Cloudflare). Never stored in plaintext. | Never |
| Phases | 1 onward | 5 (optional) |

Other sources in both modes: paste messages (Inbox → "Paste messages"; one message per blank-line-separated chunk), text-file import (`---` separated, via `expo-document-picker`), bank statement CSV (Phase 4), manual add, legacy v15 JSON (Phase 1).

### 8.2 Paisa Book Relay (Cloudflare Worker + D1, free plan)

Why Cloudflare: Workers Free gives 100,000 requests/day; D1 Free gives 5 GB, 5 million rows read and 100,000 rows written per day; it doesn't pause when idle (Supabase's free tier pauses inactive projects). One person's bank SMS is a few dozen requests a day. Since 1 Sep 2026 D1 queries fail (not bill) past the daily free limits, so there is no surprise cost. Check the current limits on Cloudflare's pricing page when deploying and note them in `PROGRESS.md`.

**Folder:** `relay/` (own `package.json`, TypeScript, `wrangler.toml`, Vitest tests with `@cloudflare/vitest-pool-workers`). Deployed URL: `https://paisa-book-relay.<subdomain>.workers.dev` (HTTPS only; workers.dev is HTTPS by default).

**wrangler.toml essentials:** `compatibility_date` = deploy date; D1 binding `DB`; `[observability] enabled = false` (no Workers Logs of requests); no `tail_consumers`; secret `PAIRING_SECRET` via `wrangler secret put` (never in the file); optional cron `0 3 * * *` for cleanup if the free plan allows it, otherwise cleanup runs on every request (below).

**D1 schema (`relay/migrations/0001_init.sql`):**
```sql
CREATE TABLE device (
  id TEXT PRIMARY KEY,                 -- single row 'me'
  pubkey TEXT NOT NULL,                -- P-256 uncompressed public key, base64url (65 bytes)
  ingest_token_hash TEXT NOT NULL,     -- hex SHA-256 of the Shortcut token
  pull_token_hash TEXT NOT NULL,       -- hex SHA-256 of the app's pull token
  paired_at INTEGER NOT NULL
);
CREATE TABLE msg (
  id TEXT PRIMARY KEY,                 -- ULID
  eph TEXT NOT NULL,                   -- ephemeral P-256 public key, base64url
  iv TEXT NOT NULL,                    -- 12-byte AES-GCM nonce, base64url
  ct TEXT NOT NULL,                    -- ciphertext+tag, base64url
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX msg_expires ON msg(expires_at);
CREATE TABLE rate (bucket TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
```

**Endpoints** (everything else → 404; every response has `Cache-Control: no-store`; no CORS headers; reject non-HTTPS):
1. `POST /v1/pair` — header `X-Pairing-Secret` must equal `PAIRING_SECRET` (constant-time compare). Body `{ pubkey, pullTokenHash }`. Allowed only when `device` is empty. Generates a 32-byte random ingest token, stores its SHA-256, returns `{ ingestToken }` once. To re-pair: `wrangler d1 execute ... "DELETE FROM device"` and rotate `PAIRING_SECRET` (documented in README).
2. `POST /v1/ingest` — `Authorization: Bearer <ingestToken>`. Body JSON ≤ 4 KB: `{ text: string (1–1000 chars), sender?: string (≤ 64), ts?: string }`. Steps: verify token hash (constant-time) → rate limit (max 30/min, 500/day per device, via `rate` table) → **drop** if text matches `/\b(otp|one[\s-]?time\s*password|verification\s*code|do not share|cvv|pin)\b/i` → encrypt (below) → insert with `expires_at = now + 7 days` → respond `204` with empty body (same response for dropped messages, so nothing leaks).
3. `GET /v1/pull?after=<id>&limit=100` — `Authorization: Bearer <pullToken>`. Returns `{ items: [{ id, eph, iv, ct, createdAt }] }` ordered by id.
4. `POST /v1/ack` — pull token. Body `{ ids: string[] ≤ 200 }`. Deletes those rows. Returns `{ deleted: n }`.
5. `GET /v1/health` — no auth, returns `{ ok: true }` only.
6. On every request: `DELETE FROM msg WHERE expires_at < now` (cheap, indexed), plus the cron if available.
- Never `console.log` request bodies, tokens or headers. Errors return generic JSON `{ error: "bad_request" | "unauthorized" | "rate_limited" }`.
- Unauthorised requests: same timing path (hash anyway), `401`, no detail.

**Encryption (the relay can't read stored messages):**
- Pairing: the app generates a P-256 key pair with `@noble/curves` (`p256`), keeps the private key in `expo-secure-store` (`keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY`), and sends only the public key.
- Worker, per message, using WebCrypto: generate ephemeral ECDH P-256 key pair → `deriveBits` with the device public key (256 bits = shared x-coordinate) → HKDF-SHA-256 (salt = raw ephemeral public key bytes, info = `"paisa-book-relay-v1"`, 32 bytes) → AES-256-GCM, random 12-byte IV, AAD = message `id` → plaintext JSON `{ v:1, text, sender, ts, receivedAt }`.
- App: `p256.getSharedSecret(priv, eph)` → drop the first byte (prefix) to get the 32-byte x-coordinate → same HKDF (`@noble/hashes/hkdf`) → AES-GCM decrypt (`@noble/ciphers/aes` `gcm`) with AAD = id. A decrypt failure = discard + ack + log "corrupt message" (redacted).
- Shared test vectors: `relay/test/vectors.json` generated by the Worker tests and verified by the app's Jest tests, so both sides provably agree.
- Plaintext exists only in the Worker's memory during one request. Cloudflare terminates TLS, so Cloudflare as a company could technically see it in transit: say this plainly in SECURITY.md and on the Auto-capture screen.

**App side (`src/relay/`):** `pair.ts` (onboarding/Settings → Auto-capture: user pastes relay URL + pairing secret once; app generates key pair + 32-byte pull token, stores both in SecureStore, calls `/v1/pair`, then shows the ingest token with a "Copy for Shortcut" button and the Shortcut guide), `client.ts` (pull → decrypt → `core/ingest/pipeline` → commit → ack; idempotent by `rawHash`), runs on launch, on foreground, on pull-to-refresh, and every 60 s while the app is open. Pairing secret is not stored after pairing. Network code lives only in `src/net/` and `src/relay/` (lint rule allows both).

**Owner deploy steps (Windows, written into README):** `npm i -g wrangler` → `wrangler login` (free Cloudflare account) → `cd relay && npx wrangler d1 create paisa-book-relay` (paste id into wrangler.toml) → `npx wrangler d1 migrations apply paisa-book-relay --remote` → `npx wrangler secret put PAIRING_SECRET` (a long random string; Claude Code prints one with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`) → `npx wrangler deploy` → open Paisa Book → More → Auto-capture → paste URL + pairing secret.

### 8.3 Shortcuts setup for Relay mode (shown in-app on the Auto-capture screen)

Build one shortcut, then three automations that run it.

**Shortcut "Paisa Book Capture"** (Shortcuts → + ):
1. *Receive* **Text** input from Share Sheet / Automations (Shortcut Input).
2. *Match Text*: pattern `(?i)\b(otp|one[\s-]?time password|verification code|do not share|cvv)\b` in **Shortcut Input**.
3. *If* **Matches** has any value → *Stop This Shortcut*. *End If*. (OTP messages never leave the phone.)
4. *Get Contents of URL*: URL `https://paisa-book-relay.<subdomain>.workers.dev/v1/ingest`, Method **POST**, Headers `Authorization` = `Bearer <ingest token>`, `Content-Type` = `application/json`, Request Body **JSON**: `text` = Shortcut Input, `sender` = Shortcut Input → Sender (if the field isn't offered, leave it out), `ts` = Current Date (ISO 8601).
5. Optional heads-up: *Match Text* `(?i)\b(nach|autopay|auto pay|mandate|emi)\b` → *If* has value → *Show Notification* "EMI-type debit seen. Open Paisa Book to check." (stays on the phone).

**Automations** (Automation → + → Message): Message Contains **debited** → Run Immediately (Notify When Run off) → *Run Shortcut* "Paisa Book Capture" with Shortcut Input. Repeat for **credited** and **Rs**. Duplicates are harmless (dedupe by hash).
Notes to show in-app: the Sender filter only lists Contacts, so keyword triggers are used; the first run asks Allow → Always Allow for the relay URL; after an iPhone restart unlock once; the phone needs internet when the SMS arrives (if the POST fails, the message is still in Messages and can be pasted). The ingest token sits inside the Shortcut: if it leaks, someone could only add fake entries (they land in review), never read anything; rotate by re-pairing.
"Test capture" button: shows the steps to text yourself "Rs.1 debited test" from another phone, then pull and show the result. Capture health card: "Last message received: 3 min ago · Relay OK".

### 8.3a Native mode (optional, Phase 5, needs paid Apple Developer Program)
Exact Swift App Intent and config plugin, used only in Native mode:

`native/ios/LogBankMessageIntent.swift`:
```swift
import AppIntents
import Foundation

@available(iOS 16.0, *)
struct LogBankMessageIntent: AppIntent {
  static var title: LocalizedStringResource = "Log Bank Message"
  static var description = IntentDescription("Saves a bank or UPI message to Paisa Book on this iPhone. Nothing is sent anywhere.")
  static var openAppWhenRun: Bool = false

  @Parameter(title: "Message") var message: String
  @Parameter(title: "Sender") var sender: String?

  // Must return nothing: returning a value makes iOS ask for confirmation, which a locked phone can't give.
  func perform() async throws -> some IntentResult {
    try InboxSpool.write(message: message, sender: sender ?? "")
    return .result()
  }
}

enum InboxSpool {
  static func write(message: String, sender: String) throws {
    let fm = FileManager.default
    let docs = try fm.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    var dir = docs.appendingPathComponent("inbox", isDirectory: true)
    if !fm.fileExists(atPath: dir.path) {
      try fm.createDirectory(at: dir, withIntermediateDirectories: true,
        attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
      var rv = URLResourceValues(); rv.isExcludedFromBackup = true
      try? dir.setResourceValues(rv)
    }
    let payload: [String: Any] = [
      "v": 1,
      "receivedAt": ISO8601DateFormatter().string(from: Date()),
      "sender": sender,
      "text": message,
      "via": "shortcut"
    ]
    let data = try JSONSerialization.data(withJSONObject: payload)
    let name = "\(Int(Date().timeIntervalSince1970 * 1000))-\(UUID().uuidString).json"
    try data.write(to: dir.appendingPathComponent(name),
                   options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }
}
```

`plugins/with-bank-message-intent.js` copies the Swift file into the iOS app target at prebuild and adds it to the Xcode project:
```js
const { withDangerousMod, withXcodeProject, IOSConfig } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');
const FILE = 'LogBankMessageIntent.swift';

module.exports = function withBankMessageIntent(config) {
  config = withDangerousMod(config, ['ios', async (cfg) => {
    const name = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot);
    fs.copyFileSync(
      path.join(cfg.modRequest.projectRoot, 'native', 'ios', FILE),
      path.join(cfg.modRequest.platformProjectRoot, name, FILE));
    return cfg;
  }]);
  return withXcodeProject(config, (cfg) => {
    const name = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot);
    const project = cfg.modResults;
    const rel = `${name}/${FILE}`;
    if (!project.hasFile(rel)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath: rel, groupName: name, project });
    }
    return cfg;
  });
};
```
- Register in `app.config.ts` plugins; set iOS deployment target ≥ 17.0 via `expo-build-properties`.
- If App Intents are not discovered by Shortcuts in the EAS build, switch to the official `expo-app-intents` package (declare the same intent in Swift, `perform()` does the same native file write, no JS dispatch). Log the switch in `PROGRESS.md`.
- **Do not** write to SQLite from Swift (two SQLite copies in one process can corrupt the WAL). Swift writes spool files only.

`src/native/inbox-spool.ts` (uses `expo-file-system`): list `Documents/inbox/*.json`, read each, run the pipeline, delete the file only after its result is committed (idempotent via `rawHash`). Drain on: app launch, app foreground, pull-to-refresh on Home/Activity, and `expo-background-task` (best effort; iOS decides when).

#### Native-mode automations
Create 3 personal automations (Shortcuts → Automation → + → Message):
1. Message Contains **debited** → Run Immediately, Notify When Run off → action **Log Bank Message** (Paisa Book), Message = *Shortcut Input → Content*, Sender = *Shortcut Input → Sender*.
2. Same with **credited**.
3. Same with **Rs** (catches "Sent Rs.120 …" UPI formats). Duplicates across automations are harmless (dedupe by hash).
Notes to show: the Sender filter only lists Contacts, so keyword triggers are used; first run asks Allow → Always Allow; after an iPhone restart, unlock once before messages are captured. iOS 27+: optional Notification automation for PhonePe/bank apps runs the same intent.
A "Send test message" button in-app explains how to verify (text yourself "Rs.1 debited test" from another phone, or paste). Capture health card: "Last message captured: 3 min ago".

### 8.4 Message classification (`core/ingest/classify.ts`)
Order matters; first match wins:
1. `otp` → contains OTP / one time password / verification code / do not share → **drop, never store text**, count only.
2. `promo` → offer, cashback upto, pre-approved, apply now, limited period, win → ignore.
3. `reminder` → "is due", "due on", "will be debited", "payment reminder", "statement generated" → not a transaction; feed `core/emi/detect.ts` (can create a suggested obligation or update a card statement amount).
4. `failed` → failed, declined, unsuccessful, reversed due to → ignore (but if it references a known txn, mark that txn `ignored`).
5. `refund` → refund, reversal, reversed, cashback credited → credit with kind `refund`; pair with original (8.6).
6. `debit` / `credit` → transaction.
7. else `unrecognised` → Inbox → "Unrecognised" list with "Create entry from this" button.

### 8.5 Parsing (`core/ingest/parse.ts` + bank profiles)
Output `ParsedMessage { direction, amountPaise, dateISO?, time?, accountLast4?, bankHint?, merchantRaw?, vpa?, reference?, channel?, availableBalancePaise?, cardLast4? }`.
- Generic patterns (all case-insensitive): amount `(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)`; account `(?:a\/?c|acct|account)(?:\s*no\.?)?\s*(?:ending\s*(?:with)?\s*)?[x*•]*(\d{3,6})`; card `card\s*(?:ending|no\.?)?\s*[x*•]*(\d{4})`; VPA `[\w.\-]{2,}@[a-z]{2,}`; reference `(?:upi\s*ref(?:\s*no)?|ref(?:erence)?\s*(?:no|id)?|utr|rrn|txn\s*id)[\s:.#-]*([a-z0-9]{6,22})`; available balance `(?:avl|avail(?:able)?|aval)\.?\s*bal(?:ance)?[\s:.-]*(?:is\s*)?(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)`; dates `dd-mm-yy`, `dd/mm/yyyy`, `dd-Mon-yy`, `dd Mon yyyy`, `yyyy-mm-dd` (accept only within ±60 days of receivedAt, else use receivedAt).
- Merchant: text after `to|towards|at|for|by|info|trf to` up to ` on| via| ref| upi| avl|(|.|,`; if a VPA exists and merchant looks like a handle, use the VPA.
- Channel: UPI, NACH/ECS/ACH, IMPS, NEFT, RTGS, ATM, POS, card. "AutoPay"/"mandate" → `nach`-like `upi_autopay`.
- Bank profiles (`banks/*.ts`) export `{ id, senderHints: string[], patterns: Pattern[] }` tried before the generic parser. Write profiles for Union Bank of India (`unionbank`), ICICI, HDFC, SBI, Axis, Kotak, and PhonePe notifications. Since real samples aren't available yet, base them on the generic patterns plus each bank's known wording conventions, and make every profile **fall through to generic** when it doesn't match.
- Bank detection: sender hints (e.g. contains `UNIONB`, `ICICIB`, `HDFCBK`, `SBIINB`/`SBIUPI`, `AXISBK`, `KOTAKB`) or bank name in text; else account last4 → known account.
- Unknown last4 on a debit → create a pending account "Account ••1234" and ask the user to name it (Inbox badge).

### 8.6 Normalise, dedupe, transfers, refunds
- `rawHash` = SHA-256 of whitespace-collapsed lowercase text (first 32 hex chars). Same hash → skip.
- **Cross-source merge:** same amount, same direction, same account (or one missing), and |Δt| ≤ 3 min, or same `reference` → merge into one transaction; keep the richer fields; record both sources in the inbox log.
- **Self-transfer:** debit on own account A and credit on own account B, same amount, |Δt| ≤ 30 min (or same reference) → both `kind='transfer'`, linked, excluded from spend and income.
- **Card bill payment:** debit containing credit card / card payment / BillDesk + card name, or credit on an own `credit_card` account → `kind='card_payment'` (not spending; the card's own spends are).
- **Refund:** credit with refund/reversal → find a debit with the same amount (or ≤ original) and same merchant or reference within 45 days → `kind='refund'`, `linkedTxnId`; net spend of the original reduces. Unmatched refunds go to Inbox for a one-tap link.
- **EMI debit:** matched by the EMI engine (section 10) → `kind='emi'`.
- **Person vs shop:** merchant `isPerson` unknown on first sight → heuristic (VPA local part looks like a phone number or a personal name with no business words, and no QR/merchant markers like `paytmqr`, `bharatpe`, `q\d{6,}`, `.rzp`, `pos`) → guess, `needs_review`. The user's answer is stored on the merchant forever.
- **Salary:** credit ≥ ₹10,000 with salary/sal/payroll/NEFT from an employer seen before around the same day → `kind='income'`, suggests an income source.

### 8.7 Fixtures and the privacy rule for tests
- `tests/fixtures/sms/<bank>.txt`: messages separated by `---`, each followed by a `# expect: {json}` line. Write **at least 15 synthetic messages per bank profile** and 40 generic ones covering: UPI debit, UPI credit, NACH/AutoPay debit, card POS, ATM, IMPS/NEFT, salary credit, refund, failed, OTP, promo, due reminder, balance-only, odd spacing, Hindi words mixed in, amounts with and without paise and commas.
- Synthetic data only: fake names, account last4 from `0000–0099`, references starting `TEST`. `npm run fixtures:check` fails if a fixture contains a 10+ digit number that doesn't start with `TEST` or a real-looking phone number.
- the owner will later add redacted real samples to `tests/fixtures/sms/real/` (gitignored by default; tests run them if present).

---

## 9. Categorisation (`core/categorise`)

Pipeline returns `{ categoryId, confidence, reason }`:
1. **User rules** (category_rules createdBy user) → 100.
2. **Merchant memory**: merchant has `defaultCategoryId` set by a user correction → 98.
3. **System rules** (section 7 seeds) → 85.
4. **Naive Bayes** (`bayes.ts`, pure TS): tokens = merchant words + VPA local part split on `.-_` and digits stripped + note words + amount bucket (`<100`, `100–500`, `500–2k`, `2k–10k`, `>10k`) + weekday/hour bucket. Laplace smoothing. Trained on all `confirmed` and `legacy` transactions; retrain incrementally on each correction; model JSON stored in settings. Confidence = posterior × 100, capped at 90.
5. **Apple on-device model** (Phase 6, dev build only, iOS 26+ with Apple Intelligence): native module asks the Foundation Models framework to pick one category name from the allowed list given merchant + note + amount; only when Bayes confidence < 60. Not available → skip.
6. **Cloud AI** (Phase 6, off by default): only when the user enables it; sends merchant display text + amount bucket + allowed category names; never account numbers, balances, references, dates or raw SMS. API key in SecureStore. Lives only in `src/net/ai-cloud.ts`.
7. Fallback: `Other`.

Confidence ≥ 80 → `reviewStatus='auto'`; else `needs_review`. Review screen: card stack, swipe right = confirm, swipe left = pick category (sheet with recent + all), long-press = split. Every correction updates merchant memory + Bayes. "Apply to past N entries from this merchant?" prompt after a correction.

---

## 10. EMIs & Bills (the core feature)

### 10.1 Obligations
Types: EMI, credit card bill, subscription, utility bill, rent, SIP. Each has amount (fixed, or "statement amount" for cards), due day, debit account, mandate type, start/end or total instalments, optional principal + rate (for payoff maths), match keywords (default: lender name words), reminder days (default 3, 1, 0), grace days (default 2).

### 10.2 Schedule (`emi/schedule.ts`)
- `dueDateFor(obligation, 'YYYY-MM')`: clamp `dueDay` to month length (31 → 28/29 in Feb, 30 in Apr). If the due date falls on a Sunday or bank holiday it stays (banks still debit NACH next working day; matching window covers it).
- Instalments are generated for start…min(end, today + 12 months), idempotently.
- Status machine: upcoming → due (on due date) → paid (matched) | missed (dueDate + graceDays passed, no match) | double_debited (2+ matched debits) | skipped (user).

### 10.3 Matching a debit to an instalment (`emi/match.ts`)
Candidate instalments: status upcoming/due/missed, `dueDate − 5 days ≤ txn.date ≤ dueDate + 7 days`.
Score:
- amount equal → +50; within ±1% or ±₹10 → +35; else no match.
- any match keyword in merchant/raw text → +30.
- channel nach/upi_autopay/si and obligation mandate not manual → +15.
- debit account == obligation.debitAccountId → +15.
Match if score ≥ 65. Highest score wins. Tie → `needs_review`.
On match: txn.kind = 'emi', link instalment, instalment.paidTxnIds += txn.id, status = paid, fire "Paid" notification (if enabled).

### 10.4 Double debit (`emi/doubles.ts`)
- A second debit matches an already-paid instalment (score ≥ 65) → status `double_debited`, immediate alert: "Possible double EMI: Snapmint ₹1,499 taken twice (12:37 PhonePe, 15:18 NACH Union ••0042). Tap for a dispute note."
- Dispute note generator: prefilled text for the lender (amount, both dates/times, references, request refund to which account within 5 working days) and a second one for the bank (NACH/mandate dispute). Copy / share sheet only; the app never sends anything.
- Generic duplicate guard (non-EMI): same merchant, same amount, |Δt| ≤ 10 min, different references → "Possible duplicate charge" in Inbox.
- Prevention: 1 day before an AutoPay/NACH due date, the reminder says "On AutoPay: don't pay this manually."

### 10.5 Money to keep per account (`emi/shortfall.ts`)
For each own account: `required = Σ amounts of active obligations debiting this account with dueDate in [today, nextSalaryDate]` (if no salary source: next 7 days). `available = lastBalance` (from the newest SMS with available balance; show its age). Shortfall = required − available > 0 → alert at 9:00 the day before the first due date in the window: "Keep ₹4,200 more in Union ••0042 by 3 Dec for 2 EMIs." EMI tab shows per account: needed, last balance (with "as of 2 h ago"), status chip (OK / Short ₹X / Unknown balance).

### 10.6 Detecting new obligations (`emi/detect.ts`)
- NACH/AutoPay/mandate debits with the same amount (±2%) and similar merchant in 2 consecutive months → suggest "Looks like an EMI: Bajaj Finance ₹2,340 on the 5th from ICICI. Add it?"
- Mandate registration messages ("mandate registered/created", "AutoPay set up") → suggest.
- Subscriptions: same merchant, same amount, monthly/annual cadence ≥ 2 times → suggest; price change > 5% → alert "Netflix went from ₹499 to ₹649".
- Credit card statement messages → set that month's card bill amount and due date.

### 10.7 Payoff (`emi/payoff.ts`)
With principal + rate + tenure: amortisation schedule, outstanding now, interest left, months left, "prepay ₹X now → save ₹Y interest, finish Z months early". Without them: instalments left × amount.

### 10.8 EMI tab UI
- Top: "This month" ring (paid / due / total) + "Next due" card (name, amount, date, account, days left, status).
- Section "Keep in accounts" (10.5).
- Section "Upcoming" (next 30 days, grouped by date) and a month calendar toggle (dots per due day; tap a day).
- Section "Active" list: obligation cards (logo letter avatar, amount, due day, account, mandate chip, progress bar `paid/total`, status).
- Alerts banner at top if any `double_debited` or `missed`.
- Add EMI form: name, lender, amount, due day picker, account, mandate, start month, total instalments or end month, optional principal/rate, reminders. Smart default: picking a suggested obligation pre-fills everything.
- EMI detail: schedule list with statuses, matched transactions, payoff card, edit, pause, close loan.

---

## 11. Other features

- **Home**: greeting + privacy-mode eye toggle; **Safe to spend today** card (core/budget/safe-to-spend.ts: `(Σ own savings/current lastBalance − obligations due until next salary − monthly savings goal remainder) ÷ days to next salary`, floor 0; shows "based on balances from …"); budget wallet (Total / Spent / Left, from v15 incl. rollover via `baseBudget` vs `getBudget` rule); "Next 7 days" (EMIs, bills, subscriptions); review count chip; recent 5 transactions; capture health line.
- **Activity**: FlashList by day with day totals; filters (account, category, kind, source, needs review, tags); search bar using `core/search/query.ts` (free text + `>2000`, `<500`, `last month`, `this week`, `dec`, `#tag`, `@account`); swipe actions (edit category, delete with undo); multi-select (bulk category/tag).
- **Transaction detail**: amount, merchant (rename = nickname for merchant), category, account, date/time, method, note, tags, receipt photo (expo-image-picker; stored in app sandbox), split, "Where this came from" (source, parsed fields; raw text only if debug keep on), linked refund/transfer/EMI.
- **Insights**: month switcher; donut by category; category list with trend arrows vs last month; 6-month bar trend; daily heatmap; weekday chart; month vs month; top merchants; People (who you paid, totals); subscriptions list with yearly cost; income vs spending (Earned / Spent / Kept). Every chart has an accessible table alternative.
- **Money** (in More): income sources, lends out/in with partial repayments and overdue badge, savings goals (v15 behaviour preserved: balances derived from history).
- **Budgets & limits**: monthly budget with optional rollover (carry only surplus, cap 24 months), per-category limits with 80%/100% alerts (off by default except 100%).
- **Accounts**: list with last balance + age, rename, color, archive; cash wallet.
- **Weekly review** (Sunday 20:00 local notification → opens a summary screen).
- **Settings**: Security (lock, timeout, hide amounts, notification privacy), Auto-capture (setup guide + health), Categories (edit, hide, reorder, rules), Notifications (per type, quiet hours default 22:00–07:00), Data (backup, restore, import v15, CSV import, export CSV, delete all data), AI (Bayes stats, Apple model toggle, cloud AI toggle off), About (version, licenses, privacy statement).

---

## 12. Notifications (`src/notify`)

Local notifications only. iOS allows **64 pending**; keep a rolling window: on every launch/foreground/data change, cancel all app-scheduled and reschedule the next 60 days, max 50, priority order: double debit/missed (immediate), shortfall, EMI due T-0, T-1, T-3, weekly review, limits.
Templates (respect "Notification privacy": when on, hide amounts → "EMI due tomorrow"):
- T-3: "Snapmint EMI ₹1,499 due Thu 3 Dec · Union ••0042 · AutoPay"
- T-1: "Tomorrow: ₹1,499 Snapmint from Union ••0042. On AutoPay, don't pay it manually."
- Due day 09:00: "Due today: …"
- Paid: "Snapmint ₹1,499 paid ✓" (default off)
- Missed: "No debit seen for Snapmint (due 3 Dec). Check with the lender."
- Double: section 10.4.
- Shortfall: section 10.5.
Quiet hours delay non-urgent alerts to 07:00. `alerts_log` prevents repeats.

**Timing in Relay mode:** scheduled reminders (T-3, T-1, due day, weekly review) fire with the app closed. Alerts that depend on a new message (paid, double debit, shortfall from a fresh balance, missed) fire when the app next syncs with the relay: on launch, on foreground, on pull-to-refresh, every 60 s while open. To cover the gap, the Shortcut shows its own on-phone notification for NACH/AutoPay/EMI debits (section 8.3, step 4), and the T-0 evening check (20:00) reminds the user to open Paisa Book if no debit has been synced for an EMI due that day. Tapping opens the relevant screen (deep link via Expo Router).

---

## 13. Security & privacy

### 13.1 Threat model
| Threat | Control |
|---|---|
| Lost/stolen unlocked phone, shoulder surfing | App lock (device passcode in Expo Go; Face ID in the native build) on launch and after 60 s in background (configurable: immediately/1 min/5 min); privacy-blur view when app inactive (app switcher); "hide amounts" toggle shows ₹••••; notification privacy mode |
| Device file extraction / backups | Expo Go: field-level encryption of sensitive columns (13.2) + iOS data protection. Native build: SQLCipher-encrypted DB with a random 256-bit key in Keychain (`expo-secure-store`, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`); DB and inbox excluded from iCloud backup; data protection classes on files |
| Data exfiltration by dependencies | Dependency allow-list (this file); no analytics/crash/ads SDKs; network calls only in `src/relay/` (the user's own relay) and `src/net/` (opt-in); ESLint rule enforces it; `SECURITY.md` lists every package that can do network I/O (expo-notifications has no remote token request because we never call `getExpoPushTokenAsync`) |
| Sensitive data at rest beyond need | OTPs never stored; raw SMS not stored by default (only hash + parsed fields); optional "keep raw text 30 days" for debugging, encrypted with the DB; only last 4 digits of accounts/cards; no PINs, passwords, full card numbers ever (parser discards long digit runs other than references) |
| Malicious message injection (fake "debited" SMS) | Messages only create entries, never trigger payments; unknown senders/accounts → needs_review; amounts > ₹1,00,000 from unrecognised senders → needs_review |
| Backup theft | Backups encrypted: scrypt (N=2^17, r=8, p=1) → 256-bit key → XChaCha20-Poly1305 (`@noble/ciphers`), file `.paisabook` with header {v, salt, nonce}; passphrase never stored; strength meter; restore verifies MAC before touching data |
| Logs leaking data | `src/security/privacy.ts` `redact()` used by all logging; no `console.log` of txns/messages in production builds (babel plugin strips console in prod) |
| Supply chain | Lockfile committed, `npm audit` in `check`, pinned versions. JS updates only from the owner's own EAS project via EAS Update (needed to run in Expo Go without the laptop); no third-party OTA/remote-config services. Relay has its own lockfile and `npm audit`. |
| Relay: stolen ingest token | Can only add fake messages (no read access); those land as `needs_review` when the sender/account is unknown, never trigger payments; rotate the token from Settings → Auto-capture (re-pair). |
| Relay: stolen pull token or compromised Cloudflare account | Attacker gets only ciphertext; the private key never leaves the phone's Keychain. Messages are deleted on ack and after 7 days at most, so there is little to steal. OTP/CVV/PIN text is dropped by the Shortcut and again by the Worker. |
| Relay: Cloudflare sees plaintext in transit | Honest limit: Cloudflare terminates TLS, so plaintext exists in Worker memory for the few ms before encryption. Mitigations: no logging, observability off, no body in errors, encrypt before any storage. State this plainly in SECURITY.md. Native mode removes the server entirely. |
| Relay abuse / cost | Free plan only, no payment card on the Cloudflare account, so it can't bill; per-token rate limits (30/min, 500/day); bodies ≤ 4 KB. |
| Pairing hijack | `/v1/pair` works only while no device is paired and needs the pairing secret (constant-time compare). Re-pairing needs `wrangler d1 execute` to clear the device row, done by the owner on his laptop. |
| Clipboard/screenshot | Dispute notes copied only on tap; no automatic clipboard reads (except explicit "Paste messages" button) |

### 13.2 Encryption at rest in Expo Go (Phases 0–4, and the default)
Plain answer: **a whole-database encrypted file (SQLCipher) needs a development build**, and a development build installed on an iPhone needs the paid Apple Developer Program. Expo's SQLite docs say SQLCipher is not supported in Expo Go. Face ID also needs a development build; in Expo Go `expo-local-authentication` falls back to the device passcode.

What we do in Expo Go instead (good protection for a single-owner phone):
1. **Field-level encryption** (`src/security/fieldcrypt.ts`): a random 256-bit data key generated on first launch, stored in `expo-secure-store` with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`. Columns encrypted with AES-256-GCM (`@noble/ciphers`, fresh 12-byte nonce each write, AAD = table + column + row id): transaction notes, counterparty/merchant raw text, raw message text (if kept), account nicknames, lender names, loan account references. Stored as `v1:<base64 nonce|ciphertext>`. Amounts, dates, category ids and account last-4 stay plain so SQL sums, filters and indexes work.
2. **Merchant search**: `merchants.name_norm` is stored as an HMAC-SHA256 (`@noble/hashes`, separate key in SecureStore) for exact lookups; full-text search decrypts in memory (fine for a personal ledger; test with 20k rows).
3. **iOS Data Protection**: files in the app container are encrypted by iOS while the phone is locked.
4. **App lock** with the device passcode, privacy blur, hide-amounts mode, from Phase 0.
5. **Data-scoping warning**: in Expo Go the database lives inside Expo Go's sandbox, scoped to the project/URL being run. Always open the same EAS Update entry for daily use; never delete Expo Go (that deletes the data); weekly encrypted backup reminder from Phase 4 (backup lands in Phase 4 instead of 6).

Optional native phase (needs paid membership): migrate to SQLCipher (open DB, `ATTACH ... KEY`, `sqlcipher_export`, swap files, delete plain copy), keep field encryption as defence in depth, switch lock to Face ID, and add Native capture mode.

### 13.3 SECURITY.md
Write it: data flow (including the relay path and the honest TLS-termination note), what is stored on the phone and on the relay, what never is, how to report issues, network inventory (relay endpoints, EAS Update, opt-in cloud AI).

---

## 14. Design system & UX

### 14.1 Tokens (`src/ui/theme`)
- **Colours** (dark is base, light overrides, same semantic names; carry v15's look):
  dark: bg `#000000`, surface `#111113`, surface2 `#1C1C1F`, border `#2A2A2E`, text `#F5F5F7`, text2 `#A1A1A6`, text3 `#6E6E73`, primary `#7C6CFF`, onPrimary `#FFFFFF`, success `#30D158`, warning `#FFD60A`, danger `#FF453A`, info `#64D2FF`.
  light: bg `#F2F2F7`, surface `#FFFFFF`, surface2 `#F7F7FA`, border `#E5E5EA`, text `#1C1C1E`, text2 `#3C3C43` 60%, text3 `#8E8E93`, primary `#5E4BFF`, success `#248A3D`, warning `#B25000`, danger `#D70015`, info `#0071A4`.
  Category colours come from data (v15 palette). Contrast ≥ 4.5:1 for text; verify in a unit test over token pairs.
- **Spacing** 4-pt: s1 4, s2 8, s3 12, s4 16, s5 20, s6 24, s8 32, s10 40.
- **Radius** r1 8, r2 12, r3 16, r4 22 (cards), pill 999.
- **Type** (system font, Dynamic Type aware via `allowFontScaling`, max scale 1.6 on amount heroes): largeTitle 34/41 bold, title1 28/34 bold, title2 22/28 semibold, headline 17/22 semibold, body 17/22, callout 16/21, subhead 15/20, footnote 13/18, caption 12/16. Amounts use `fontVariant: ['tabular-nums']`.
- **Motion**: 150 ms (press), 250 ms (sheet/list), spring damping 18; respect Reduce Motion (`AccessibilityInfo.isReduceMotionEnabled`) by disabling non-essential animation.
- **Elevation**: cards use border + subtle shadow in light, no shadow in dark.

### 14.2 Components (`src/ui/components`)
Screen (safe area + large title + scroll), Card, ListRow, SectionHeader, Amount (formats ₹, colour by direction, privacy-mode mask), CategoryChip, CategoryAvatar (emoji in tinted circle), AccountBadge (`Union ••0042`), StatusChip, ProgressBar, Ring, Button (primary/secondary/ghost/destructive; 50 pt tall), IconButton (44 pt hit area), TextField, AmountKeypad (custom, big keys, quick ₹50/100/200/500 chips from v15), SegmentedControl, Sheet (gorhom), Toast (with Undo), EmptyState (icon, title, one line, primary action), Skeleton, Banner (info/warn/danger), DateChip, SearchBar, SwipeRow, Chart wrappers.
All interactive components: `accessibilityRole`, `accessibilityLabel` (amounts read as "1,499 rupees"), min 44×44 pt, haptic feedback on confirm actions.

### 14.3 Navigation
Tab bar (5): **Home**, **Activity**, **EMIs**, **Insights**, **More**. A floating "+" button (bottom-right above tab bar) opens Add Expense sheet from Home and Activity. Inbox/review reachable from Home chip and Activity filter. Modal stacks for add/edit; sheets for pickers.

### 14.4 Onboarding (first launch, skippable after step 2)
1. Welcome: "Every rupee, automatically. Your data never leaves this phone." → Continue.
2. Lock: enable app lock with the device passcode (Face ID in the native build), explain why → Enable / Later.
2a. Auto-capture: pair with Paisa Book Relay (paste URL + pairing secret) and follow the Shortcut guide → Set up / Later.
3. Accounts: add Union Bank, ICICI, others (name, last 4, type); "Import from my old app" (v15 JSON) shortcut here.
4. EMIs: add your EMIs now (quick form) or "I'll do it later".
5. Auto-capture: if Expo Go → explain paste/file bridge and that full auto-capture arrives with the app build; if dev/prod build → step-by-step Shortcuts guide + "Test it" check.
Then Home with a checklist card ("3 of 5 done") until complete.

### 14.5 Empty states (copy)
- Activity: "No spending yet. Paste a bank SMS or add one by hand." [Paste messages] [Add expense]
- EMIs: "Add your EMIs and Paisa Book will remind you before every due date and catch double debits." [Add EMI]
- Insights: "Insights appear after your first week of spending."
- Review: "All caught up ✓"
- Inbox unrecognised: "Every message understood."

### 14.6 Quality bar
- 60 fps scroll on 2,000+ transactions (FlashList, memoised rows, no inline closures in rows).
- Cold start to Home < 1.5 s on a recent iPhone with 5,000 transactions.
- No layout shift; skeletons while loading.
- All screens usable at largest Dynamic Type; VoiceOver order logical; charts have text alternatives.
- Landscape not required (portrait lock). iPad: runs scaled, not optimised.

---

## 15. Legacy v15 import (`core/import/legacy-v15.ts`)

Input: JSON exported by the old app (`{v, txs, budgets, recur, limits, cats, lends, catEdits, goals, incomes, meta}`; also accept a bare array = v1 txs).
Mapping:
- `txs[] {id, amt, cat, pay, note, date, rid?, sid?}` → transactions: amount = round(amt × 100), direction debit, kind expense, category by name (apply `catEdits` renames: key = original name → `{n, i}`; unknown names → create custom category in group "Yours"), payMethod from `pay` (PhonePe/GPay/Paytm → upi, Card → card, Cash → cash, else other), source `legacy`, reviewStatus `confirmed`, `sid` → splitGroupId, `rid` → note tag `#recurring`. Account: a single "Imported" account unless pay = Cash → Cash wallet.
- `cats` (custom) → categories (isBuiltIn false, group "Yours").
- `limits {name: amount}` → category.monthlyLimit.
- `budgets {def, m:{'YYYY-MM': n}, rollover}` → budgets rows.
- `recur[]` rules → obligations (type subscription/bill/rent by category; `kind:'income'` → income source).
- `incomes[] {id, amt, src, date}` → transactions kind income.
- `lends[] {name, amt, date, due, note, dir, repaid[]}` → lends + lend_payments (missing `dir` = 'out').
- `goals[] {name, target, date, due, saved[]}` → goals + goal_payments.
Idempotent: legacy ids stored in a `legacyId` column (add it to transactions/lends/goals) → re-import skips existing. Shows a preview (counts, date range, totals per year) before committing. Then trains Bayes on the imported history.
Fixture: write `tests/fixtures/legacy/v15-sample.json` (synthetic, ~60 txs covering every field above) and test the full mapping.

---

## 16. Testing & acceptance

Unit tests (Jest, pure core):
- money: parse/format incl. lakhs/crores, paise rounding, negative.
- classify: every category in 8.4 with ≥ 3 cases each; OTP text never returned/stored.
- parse: all fixtures meet their `# expect`. Target ≥ 95% of synthetic fixtures parse exactly.
- dedupe/merge, transfer pairing, refund pairing, person-vs-shop heuristic.
- categorise: rules precedence, merchant memory override, Bayes train/predict, confidence thresholds.
- emi: dueDate clamping (Jan 31 → Feb 28/29), instalment generation idempotency, matching score table cases, double-debit detection (the Dec-2026 scenario: manual UPI payment + NACH same day → double_debited), missed after grace, shortfall maths, payoff maths against a known amortisation table, detection of recurring NACH.
- budget: v15 rollover rules (base vs effective, surplus only, 24-month cap), safe-to-spend.
- search query parser.
- backup crypto: round trip, wrong passphrase fails, tampered file fails.
- legacy import: full fixture mapping, idempotent re-import.
- notify scheduler: ≤ 50 scheduled, priority order, quiet hours, privacy templates.
- fieldcrypt: round trip, AAD mismatch fails, tampered ciphertext fails, nonce never reused (1,000 writes).
- relay crypto: app-side decrypt of every vector in `relay/test/vectors.json` produced by the Worker code.
Relay tests (Vitest + `@cloudflare/vitest-pool-workers`, in `relay/`): pair once only, wrong pairing secret rejected, ingest auth, OTP text dropped (204, nothing stored), body/size limits, rate limits, pull returns only ciphertext, ack deletes, TTL purge, no plaintext in D1 after ingest (scan all columns), responses have `Cache-Control: no-store` and no CORS headers.
UI tests (RNTL): Add expense flow, Review swipe confirm, Add EMI form validation, Lock gate renders before content, privacy mode masks amounts.

**Acceptance per phase** (all must pass before moving on):
- P0: `npm run check` green; app opens in Expo Go on iPhone with tab bar and theme switch.
- P1: relay tests green and deployed; app paired; a real bank SMS (or a forwarded test message containing "debited") reaches the app via the Shortcut within one sync and is acked/deleted on the relay; paste 10 fixture messages → correct transactions appear; v15 sample imports with exact totals; manual add/edit/delete/undo works; Activity search works.
- P2: add an EMI → schedule visible; simulated debit marks it paid; second matching debit → double-debit banner + notification; shortfall card correct with balances from SMS; local notifications scheduled (inspect list in a debug screen).
- P3: ≥ 80% of fixture merchants auto-categorised correctly; correcting one merchant updates its future entries; review queue works by swipe.
- P4: encrypted backup/restore round trip; every screen matches section 14; dark/light; largest Dynamic Type OK; VoiceOver labels present; 2,000 generated txns scroll smoothly; Insights charts correct against core totals.
- P5 (optional, needs paid Apple account): EAS dev build installs; Native-mode Shortcuts automation logs a real SMS with the phone locked and no network; DB encrypted (file not readable as SQLite without key); Face ID lock works; inbox drains on foreground.
- P6: Apple on-device categoriser used when available; cloud AI disabled by default and sends only allowed fields (unit test on the request builder); TestFlight build uploaded.

---

## 17. Phases

| Phase | Scope | Runs in |
|---|---|---|
| **0 Scaffold** | Repo, Expo Router tabs, theme tokens + components skeleton, Drizzle + migrations, Jest, ESLint (network rule), fieldcrypt + app lock, `relay/` package skeleton, PROGRESS.md, SECURITY.md, README with Windows setup | Expo Go |
| **1 Ledger + auto-capture** | Schema, repos, accounts, manual add/edit/split/undo, Activity + search, Inbox (paste + text-file import), classify/parse/dedupe/transfers/refunds pipeline with fixtures, v15 import, **Paisa Book Relay** (Worker + D1 + tests + vectors), pairing screen, pull/decrypt/ack client, Auto-capture setup guide (Shortcut steps from 8.3), capture health card | Expo Go + free Cloudflare |
| **2 EMIs & bills** | Obligations CRUD, schedule, matching, doubles, missed, shortfall, detection suggestions, payoff, EMI tab UI, local notifications, weekly review | Expo Go |
| **3 Smart categories** | Rules, merchant memory, Bayes, review queue, bulk re-categorise, merchant nicknames, person vs shop | Expo Go |
| **4 Polish & insights** | Encrypted backup/restore + weekly backup reminder, Home (safe to spend, wallet), Insights, budgets/limits, Money (income/lends/goals), onboarding, empty states, accessibility pass, performance pass, CSV statement import | Expo Go |
| **5 Native build (optional, later)** | Only when the owner says he has the paid Apple Developer Program. Native capture mode (App Intent + config plugin, section 8.3a), SQLCipher migration, Face ID, background drain, EAS dev build. Relay mode stays available as a fallback. | EAS + paid Apple account |
| **6 Release prep** | Apple Foundation Models categoriser (native module), opt-in cloud AI, home-screen widget (expo-apple-targets, "Safe to spend" + next EMI), App Store assets, privacy nutrition label ("Data Not Collected"), TestFlight | EAS |
| **Later** | Android build + native SMS reader (READ_SMS via a local Expo module; check Google Play SMS permission policy first), family space, Pro tier | — |

---

## 18. Coding conventions

- Feature folders; one component per file; hooks named `useX`; screens thin, logic in core/hooks.
- No magic numbers in UI: use tokens. No raw hex outside theme (category colours from data excepted).
- Every amount shown through `<Amount>`; every date through `formatDate()` (Asia/Kolkata).
- Errors: never crash on a bad message; log a redacted reason to `inbox_messages.reason`.
- Migrations: generated by drizzle-kit, never edited after commit; app runs pending migrations at start inside a transaction; back up the DB file before migrating (keep last 2 copies, encrypted in P5+).
- Commit messages: `phase-N: …`. Small commits are fine; each phase ends with a tag `v0.N.0`.

---

## 19. Things only the owner can do (write steps in PROGRESS.md "Needs you" when reached)

1. Scan the Expo QR with his iPhone (each phase's acceptance check on device).
2. `npx expo login` / `eas login` (his Expo account).
3. Phase 1 relay: create a free Cloudflare account (no payment card), `npx wrangler login`, then run the deploy steps in 8.2 (Claude Code prepares every command; he runs the login and approves). Paste the Worker URL and pairing secret into Paisa Book's pairing screen.
4. Build the "Paisa Book Capture" shortcut and the 3 automations on his iPhone (section 8.3; the in-app guide shows the ingest token with a Copy button), then tap "Test capture".
5. Publish for daily use: `eas login`, `eas update --channel production`, open it in Expo Go and keep using that entry.
6. Optional, later: join the Apple Developer Program and register his iPhone (`eas device:create`) for Phase 5.
7. Export his v15 backup JSON from the old app (More → Backup) and import it.
8. Add redacted real SMS samples from Union Bank, ICICI and others to `tests/fixtures/sms/real/` so bank profiles can be tightened.
9. Decide the final product name before App Store submission.

Everything else: build it.
