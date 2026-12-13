# Paisa Book progress

Built by Claude from `CLAUDE.md`. Each milestone ends with `npm run check` green, an iOS smoke build, a commit and a tag.

## 1. Status

| Phase | Status | Tag |
|---|---|---|
| 0 Scaffold | Done | v0.0.0 |
| 1 Ledger + auto-capture | Done | v0.1.0 |
| 2 EMIs & bills | Done | v0.2.0 |
| 3 Smart categories | Done | v0.3.0 |
| 4 Polish & insights | Done | v0.4.0 |
| Review fixes | Done | v0.4.1 |
| Intelligence dashboard + quick tag | Done | v0.5.0 |
| Renamed Kharcha → Paisa Book | Done | v0.5.1 |
| SMS parser fixes, relay re-pair | Done | v0.6.0 |
| Redesign: icons, month history, charts, your categories | Done | v0.7.0 |
| 5 Native build | Optional, needs the paid Apple Developer account | |
| 6 Release prep | Not started | |

**Where the code is.** github.com/chandan12ar/Paisa-Book, branch main. Tags exist only locally (pushing tags is refused from here).

## 2. Needs you

1. **GitHub repo.** GitHub is connected, but repos can't be created from Claude's side. So:
   - create an empty **private** repo named `paisa-book` under `chandan12ar` (no README, no .gitignore, no licence), and
   - give the Claude GitHub App access to it at https://github.com/apps/claude/installations/select_target (pick "Only select repositories" → paisa-book),

   then tell Claude, and it pushes `main` and every tag. Or push it yourself from the copied folder (PowerShell, after creating the empty repo):
   ```powershell
   cd paisa-book
   git remote add origin https://github.com/chandan12ar/paisa-book.git
   git push -u origin main --tags
   ```

2. **Deploy the relay** (free Cloudflare account, no card). From the repo folder:
   ```powershell
   cd relay
   npm install --legacy-peer-deps
   npx wrangler login
   npx wrangler d1 migrations apply paisa-book-relay --remote
   npx wrangler secret put PAIRING_SECRET
   npx wrangler deploy
   ```
   - `secret put` asks for the pairing secret: any long random string. Make one in PowerShell:
     ```powershell
     $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
     ```
     (or `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`). Keep it in your password manager.
   - `deploy` prints `https://paisa-book-relay.<you>.workers.dev`. Note it: you paste it, with the secret, into Paisa Book → More → Auto-capture → Pair.
   - `npm run db:migrate:remote` is the same as the migrations line.
   - The D1 database `paisa-book-relay` already exists on your Cloudflare account (created 13 Dec 2026, APAC) and its id is in `relay/wrangler.toml`, so there is no `d1 create` step.
   - Pairing a new phone later (reinstall, new iPhone): pair again in the app and choose "Pair this phone". No laptop reset needed.
   - If you deployed before quick tag, run `npx wrangler deploy` again so the extra fields (category, for whom, note) are kept.

3. **Run the app in Expo Go.** Install Expo Go from the App Store, then in the repo folder:
   ```powershell
   npm install
   npx expo login          # free Expo account, once
   npx expo start --tunnel
   ```
   Scan the QR with the iPhone Camera app. If PowerShell blocks `npx`, run once `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

4. **Build the iPhone Shortcut** (the in-app guide under More → Auto-capture has Copy buttons for every value):
   - [ ] New shortcut "Paisa Book Capture", Show in Share Sheet on, accepts Text.
   - [ ] Match Text with the OTP pattern; If it matches → Stop This Shortcut (OTPs never leave the phone).
   - [ ] Get Contents of URL: POST to `<worker>/v1/ingest`, JSON body `text` = Shortcut Input, `ts` = Current Date; headers Authorization = your token (starts with Bearer), Content-Type = application/json.
   - [ ] Optional: second Match Text with the EMI pattern → Show Notification "EMI-type debit seen".
   - [ ] 4 automations (Message contains "debited", "credited", "Rs", "INR") → Run Immediately, Notify When Run off → Run "Paisa Book Capture". First run: Always Allow the relay address.
   - Quick tag (optional, add at the end of the same shortcut):
     - [ ] A. If (Any of) Shortcut Input contains "debited" / "spent" / "sent"; leave the If part empty, put Stop This Shortcut under Otherwise (only money going out is asked about).
     - [ ] B. Choose from Menu "What was it?": Food, Daily Essentials, Travel, Fuel, Shopping, Bills, Health, Other, Skip. A Text action with the same word under each, Stop under Skip; then Set Variable Category = Menu Result.
     - [ ] C. Choose from Menu "For whom?": Self, Family, Friends, Other, Skip; same pattern; Set Variable ForWhom.
     - [ ] D. Ask for Input "Note (optional)" (Text, empty is fine); Set Variable Note.
     - [ ] E. Second Get Contents of URL: same address and headers, body `text`, `ts`, `category`, `forWhom`, `note`.
   - iOS may not show the menus straight away: if a notification says the automation is running, tap it.
   - Test it: from another phone text yourself "Rs.1 debited test", then tap Check now in the app. A ₹1 entry lands in review; delete it after.

5. **Old data.** In the old manual app export the v15 backup JSON, then in Paisa Book: More → Data and privacy → Import old data. It shows counts before anything is written.

6. **Real SMS samples.** Send 3–5 real bank SMS (Union Bank, ICICI, others) with account numbers, references and names masked (e.g. `A/c XX1234` → `A/c XXXX`), so the parsers can be checked against real wording.

7. **Phone settings.** Allow notifications when Paisa Book asks. Set an iPhone passcode: the app lock relies on it.

## 3. What's built

- **Auto-capture & parsing.** Bank SMS reach the app through your own relay, encrypted to the phone's key and deleted after pickup. Classifier (spend, income, refund, balance-only, promo, OTP), 7 bank profiles, 148+ synthetic fixtures, dedupe, transfers, refunds. Paste or import a text file in Inbox when offline.
- **Ledger.** Accounts, manual add/edit/split/undo, Activity with search, review queue, capture health card.
- **EMIs, bills & subscriptions.** Obligations, schedule, debit matching, double-debit and missed alerts, money to keep per account, new-obligation suggestions, payoff, local notifications, weekly review.
- **Smart categories.** Rules → merchant memory → on-device Bayes learner, bulk re-categorise, merchant nicknames, person vs shop.
- **Money.** Budget with safe-to-spend and surplus-only rollover, category limits, payday, lent/borrowed with part payments and overdue, savings goals.
- **Intelligence tab.**
  - *Plan & advice:* "money for the month" waterfall (EMIs, bills, subscriptions, SIPs, savings goal, everyday spending, 5% cushion = free money), "you can pay back ₹X this month", repayment planner (Share it out / Smallest first, ₹100 steps, 3/6/12-month scenarios), rule-based advice with the numbers behind each tip, everyday money left.
  - *Breakdown:* the old Insights (earned/spent/kept, 6-month trend, categories, top places, people, weekday, subscriptions, for whom).
- **Quick tag.** For whom (Self, Family, Friends, Other) + note + category. Answered in the Shortcut right after paying, or in a sheet when the app opens (payments captured in the last 72 hours); an Activity tab badge counts untagged payments.
- **Backup/restore.** Encrypted file (scrypt + XChaCha20-Poly1305), checked before any data is touched; weekly backup nudge.
- **CSV exports.** Transactions and the monthly plan, formula-safe, ready for Google Sheets.
- **Privacy & security.** Field encryption (AES-256-GCM) with Keychain keys, app lock, app-switcher blur, hide amounts, redacting logger, network only from `src/relay` and `src/net` (lint rule), delete all data.

## 4. Checks run

| Check | Result |
|---|---|
| `npm run check` after Phase 3 | 317 passed |
| `npm run check` after Phase 4 | 38 suites, 349 passed, 1 skipped |
| `npm run check` after review fixes | 39 suites, 359 passed |
| `npm run check` after intelligence | 41 suites, 375 passed |
| `npm run check` after quick tag | 46 suites, 417 passed, 1 skipped |
| `npm run check` after second-round fixes (v0.5.0) | 48 suites, 463 passed, 1 skipped; relay vitest 22/22; iOS export OK (5.9 MB) |
| `npm run check` after rename (v0.5.1) | 48 suites, 463 passed, 1 skipped; relay vitest 22/22 with regenerated vectors; iOS export OK |
| Relay `npm test` (Vitest in workerd) | 19/19 |
| iOS `expo export` smoke build | OK after each milestone (~5.8 MB bundle) |

**Reviews.**
- v0.4.0: three read-only reviewers (code review, silent-failure review, design + WCAG 2.1 AA review): 43 findings, fixed in v0.4.1.
- Second-round review (v0.5.0): code review, silent-failure review and design + WCAG 2.1 AA review of the Intelligence and quick tag work, 37 findings in all (some overlapping). All fixed by two builders working in parallel, one on screens and one on data/relay. Main fixes: Shortcut answers can never fail a payment, skipped entries still take late answers, part months no longer lower "usual" spending, hand-marked bills aren't counted twice, no amounts leak in privacy mode or VoiceOver, the hero shows saved / overspending / owed at a glance, and the quick tag sheet has a fixed Save/Skip footer.

**How we worked** (the "Superpowers" plugin is not installed here, so the same discipline by hand): plan first, tests first, code review, smoke builds, design/accessibility review.

## 5. Deviations from CLAUDE.md

- Routes are in `src/app/` (SDK 58 template default) instead of `app/`.
- Contrast fixes so every text token passes WCAG AA 4.5:1 (dark `text3` #8E8E93, light `success` #1B7A33, `primaryFill` token for filled buttons, solid light `text2`).
- ULID is a small in-house monotonic implementation (`src/core/ids.ts`) instead of the `ulid` package.
- Relay tests use `@cloudflare/vitest-plugin`; relay `npm install` needs `--legacy-peer-deps`.
- Packages installed with `EXPO_OFFLINE=1 npx expo install` in the build sandbox; versions match SDK 58.
- Schema extras: `accounts.pending`, encrypted `transactions.merchantRaw`, `legacyId` on transactions/lends/goals, `inbox_messages.source`, `merchants.keyIndex`.
- Classifier: balance-only class, Hindi verbs, promo exception, OTP refinement, `nach` payMethod for autopay, extra reference patterns, Bayes used early, `cat_income` category.
- Review queue uses buttons instead of swipe gestures.
- Seed rule ids are content-based.
- Notifications are rebuilt each time the app comes to the foreground.
- No donut charts: single-hue bars with text values.
- Backup includes the device keys; inbox and alerts are left out.
- Home shows a setup checklist instead of onboarding screens, and limit alerts as banners.
- EMIs are left out of spending by default, with a switch "Count EMIs as spending".
- Insights tab became Intelligence (Plan & advice + Breakdown).
- Quick tag answers travel in a second relay POST, so a skipped menu can never lose a payment.

## 6. Known issues / not verified

- [ ] Nothing has run on a real iPhone yet.
- [ ] v15 import shapes not checked against your real export.
- [ ] scrypt (backup) speed on the phone unknown.
- [ ] A write outside a transaction on the single DB connection can join an open transaction (mitigated: multi-write UI actions are wrapped).
- [ ] Home and weekly totals don't subtract refunds (Intelligence does).
- [ ] Fab placement under native tabs unverified.
- [ ] Review quick chips have no undo.
- [ ] UPI mandate registration SMS not detected.
- [ ] OTP filter is broad (may drop some harmless messages).
- [ ] Quick-tag Shortcut second POST and the notification tap untested on device.

## 7. Connecting Claude later (design, not built)

- **Opt-in only, off by default.** A switch "Send monthly summary to Claude" in settings.
- **What leaves the phone:** redacted aggregates only: category totals and plan figures. No names, no account numbers, no raw SMS.
- **Key:** your own Anthropic API key, stored in the Keychain. Network calls only from `src/net/` (the lint rule already enforces this).
- **What comes back:** advice text, or a spreadsheet layout for the month.
- **Today, without it:** export transactions as CSV (More → Data and privacy) and the plan from the Intelligence tab (Export plan), open them in Google Sheets or give them to Claude yourself.
- CLAUDE.md Phase 6 already lists opt-in cloud AI, so this fits the plan.

## Rename (v0.5.1)

The owner picked the name **Paisa Book** on 13 Dec 2026. Everything moved with it: display name, Expo slug `paisa-book`, URL scheme `paisabook`, bundle id and Android package `in.chandan.paisabook`, Worker and D1 database `paisa-book-relay`, Shortcut "Paisa Book Capture", backup files `.paisabook`, database `paisa-book.db`, Keychain keys `paisabook.*`, and the relay's HKDF label `paisa-book-relay-v1` (test vectors regenerated). Nothing had been deployed or backed up yet, so no data needed migrating.

## Redesign (v0.7.0, 13 Dec 2026)

- **Design system:** one icon family (Ionicons via @expo/vector-icons, ships with Expo Go), refreshed dark colours, a shared month picker, Donut and Columns charts (react-native-svg). Brief for builders: docs/REDESIGN.md.
- **Month history:** Home, Activity and Intelligence share one month; arrows or tap the month to jump anywhere.
- **Home:** hero (spent, change vs last month, received, left, entries, budget bar), quick actions, auto-capture pill, coming-up dues, where-it-went donut, day-by-day chart, recent.
- **Activity:** one month at a time, summary card, icon filters, category filter (also from Home and Intelligence), sticky day headers, All-time search, Delete/Move/Cancel in select mode above the tab bar.
- **Intelligence:** Overview, Spending, People, Trends, Payees, Plan sections; left this month, invested, month comparison, 10 automatic checks (src/core/intelligence/detectors.ts). Ideas: docs/BRAINSTORM-v3.md.
- **EMIs / More / entry form:** loan progress and 12-month EMI outlook; grouped More with icons; entry form with pinned Save, unsaved-changes guard and a corrected Spent/Received switch.
- **Categories:** your list (23 + People, Income, Other). Upgrade runs once on start: renames only untouched defaults, folds Fuel into Vehicle (entries, rules, payee memory, limit, learned model). Futsal is its own category (the sport, football icon, first in the list; set version 3 adds it to existing installs, Food – Self stays). Place and family categories ship with neutral names (City Trips, Family Home, Second Home, Family Support) on fresh installs; existing installs keep their names.
- **Not verified on a real iPhone yet.**

## Home-screen web app (v0.8.0, 13 Dec 2026)

Why: no Apple membership, and `git pull` + `expo start` + QR every time is too much. The same code now also builds
as a web app he adds to his iPhone home screen. It updates itself when we push.

- **Build:** `npm run build:web` (Expo web export to `dist/`, plus `dist/version.json` with the build id).
- **Host:** Vercel (`vercel.json`: build `npm run build:web`, output `dist`, SPA rewrite, COOP/COEP for SQLite,
  no-cache on `index.html`, no-store on `version.json`, long cache on hashed bundles). Linked to the GitHub repo, so
  every push to `main` deploys. Cloudflare Pages also works (`public/_headers`, `public/_redirects`,
  `npm run deploy:web`).
- **Auto-update:** the app reads `/version.json` on open and whenever it comes back to the screen (at most once a
  minute). If a newer build is live it reloads, but only on one of the five tab screens, so a form is never lost.
  Then a toast says "Updated to …". If the reload still gets the old build (stale cache) it won't loop.
- **Home screen:** manifest, icons (180/192/512/maskable), standalone display, theme colours.
- **Web stand-ins:** SQLite runs on wa-sqlite (warmed up in `index.web.js` before the router loads); keys in
  localStorage (`secret-store.web.ts`); dialogs via `window.confirm/prompt` (`web-dialogs.ts`); export/backup via the
  share sheet or a download, import via file picker (`src/features/files/file-io.web.ts`); bottom tabs as JS tabs
  (`(tabs)/_layout.web.tsx`); storage persistence requested on start.
- **Relay CORS:** the relay now answers the web app's origin only (`APP_ORIGINS` in `relay/wrangler.toml`).
  **He must put the real Vercel address there and run `npx wrangler deploy` once**, or pairing/pull fail on web.
  The Shortcut is unaffected.
- **Start fresh** (More › Data and privacy): clears every entry, pasted/captured message and alert log, keeps
  accounts, categories, EMIs (paid ones stay paid), lent/borrowed, goals, settings and auto-capture pairing.
  For moving from December testing to real use in January.
- **Fix:** VACUUM after a wipe or Start fresh is now best effort (the web SQLite refuses it; before, the clear
  worked but said "Nothing was cleared").

Limits on web (honest):
- Data lives only in that home-screen app's storage on that phone; it is separate from the Expo Go copy.
  Deleting the home-screen icon or clearing Safari website data deletes it. Keep weekly backups.
- iOS may clear storage for sites not added to the home screen, so always open it from the icon.
- No reminders/notifications and no Face ID lock on web. Keys sit in the site's localStorage (still encrypted data).
- Not yet tried on his real iPhone.

Checks: tsc, lint clean; Jest 753 passed / 1 skipped; relay 27/27; iOS export ok; web export ok. Phone-sized
headless Chromium: Home/tabs render, an entry saves and survives a browser restart, Start fresh clears it,
auto-update reloads once into a new build and shows the toast, a stale `version.json` causes one reload only.

## Dashboard, History and Money (v0.9.0, 13 Dec 2026)

Why: the owner found the app text-heavy, not fitting the screen, and deleting an entry took a tap and a long scroll.

- **Bottom bar:** web app has a floating pill bar above the home indicator: Add (new entry), Dashboard, History, Money,
  More. The phone app's native tabs are Dashboard, History, Money, More, with the + button on Dashboard.
- **Dashboard** (`src/app/(tabs)/index.tsx`, maths in `src/core/dashboard`): month switcher, budget card (Total,
  Spent, Left, % used bar with an even-spend marker, per day so far, on pace for, per day left; tap to edit),
  Spent / Per day / Entries tiles, safe to spend, daily spending heat map (tap a day to list its entries), category
  share donut, Where it went vs last month with % change, insight cards (biggest expense, costliest day, all food,
  subscriptions and tech, this week vs last, no-spend days, most repeated), coming-up EMIs, shortcuts to
  Intelligence and EMIs and bills.
- **History** (`/activity`): day groups with the day's total, row cards with category, note or payee, pay method and
  source, amount, and a delete button on the row (confirm, then Undo in the toast). Search and filters stay.
- **Money** (now a tab): You'll get / You owe / Overdue tiles (Overdue = unpaid money lent out with a due date
  already past, `src/core/money-overview.ts`), income this month with a quick add, people with lent/returned,
  progress and delete, EMIs and bills row, savings goals, budget and payday settings at the bottom.
- **EMIs and bills** and **Intelligence** are no longer tabs: Dashboard shortcuts and More > Plan and insights open
  them (`/emis`, `/insights`). Auto-capture is in More > Capture.
- **Public repo clean-up:** fresh installs get neutral names for the place and family categories (ids unchanged, so
  existing installs keep their names and entries; tested in `tests/core/data/category-upgrade.test.ts`). Docs and
  fixtures use neutral sample data. Older commits still hold the earlier text.

## Fixes, gold and purple, reminders, daily saving (v0.10.0, 13 Dec 2026)

- **iPhone freeze fixed:** the web app used the browser's own `alert`/`confirm`/`prompt` for Alert on web. In the
  iPhone home-screen app those block the page, which stopped tab taps, left the heat map half painted and broke the
  budget prompt. Alerts and prompts now show an in-app dialog (`src/state/dialog-store.ts`,
  `src/ui/components/DialogHost.tsx`, installed by `src/ui/install-web-dialogs.ts`): Enter presses the main button,
  Escape cancels, a prefilled amount is selected so typing replaces it.
- **Theme:** purple and gold (`src/ui/theme/colors.ts`: `gold`, `goldSoft`, `hero`, `heat` ramp), a gradient hero
  budget card, coloured tile accents, gold Add button, purple-to-gold heat map, Where it went bars with a gold tick
  for last month. Fonts: Sora for headings and Inter for text, bundled with the app (`src/ui/theme/fonts.ts`; text
  uses the system font until they load).
- **Logo:** an original coin mark (round gold coin, a big "1", rupee sign, leaf sprigs; not a copy of any real coin,
  no emblem) in `assets/brand/coin.svg` and `coin-plain.svg`. The PNG icons in `public/icons/` and
  `assets/images/` are rendered from those.
- **EMI reminders:** a Dashboard card for any EMI or bill that is overdue or due within 7 days: amount, date, days
  left and the account it debits from (`src/core/habits/reminders.ts`, `src/features/home/DueReminderCard.tsx`).
- **Daily saving:** "Save a little every day" card with a one-tap "Saved ₹100 today", the last 7 days, streak, best
  streak, month total and a changeable daily target (`src/core/habits/daily-save.ts`, setting `daily_save`, which
  backups include).
- **Browser end-to-end test** (not in the repo, run against the built web app in Chromium at 393 × 852, touch,
  light and dark, empty and with sample data): every tab twice, scroll each tab to the bottom, budget set, change,
  bad amount and Escape, daily saving and undo, add an EMI and see the reminder, add an entry, delete it, undo,
  fast tab switching with the CPU slowed 4×, idle CPU, and a hard fail on any native browser pop-up.
