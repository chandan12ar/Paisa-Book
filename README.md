# Paisa Book

Every rupee, automatically. A private expense, EMI and bills tracker for one iPhone. Your data lives on the phone; bank SMS reach it through your own end-to-end-encrypted relay.

- App: Expo (SDK 58) + Expo Router + TypeScript, runs in **Expo Go** (no paid Apple membership needed).
- Storage: SQLite (expo-sqlite + Drizzle) with field-level AES-256-GCM encryption; keys in the iOS Keychain.
- Auto-capture: an iOS Shortcut posts bank SMS to **Paisa Book Relay**, a Cloudflare Worker + D1 on your own free account. The relay encrypts each message to your phone's public key and deletes it once the app picks it up.

See `CLAUDE.md` for the full spec, `PROGRESS.md` for status, `SECURITY.md` for the data flow.

## Setup on Windows (one time)

1. Install **Node.js 22 LTS** (https://nodejs.org) and **Git for Windows**. Check in PowerShell: `node -v`, `git --version`.
2. Clone and install:
   ```powershell
   git clone https://github.com/chandan12ar/paisa-book.git
   cd paisa-book
   npm install
   ```
3. Run the checks (type check, lint, fixture privacy check, tests):
   ```powershell
   npm run check
   ```
4. Install **Expo Go** from the App Store on your iPhone.
5. Start the app:
   ```powershell
   npx expo login        # your Expo account, once
   npx expo start --tunnel
   ```
   Scan the QR code with the iPhone Camera app; it opens in Expo Go. Phone and laptop can be on different networks with `--tunnel`.

PowerShell note: if `npx` is blocked by the execution policy, run once `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

## Paisa Book Relay (free Cloudflare account, no card)

```powershell
npm i -g wrangler
wrangler login
cd relay
npm install --legacy-peer-deps
npx wrangler d1 create paisa-book-relay          # copy the database_id it prints into relay/wrangler.toml
npx wrangler d1 migrations apply paisa-book-relay --remote
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # your pairing secret
npx wrangler secret put PAIRING_SECRET        # paste the secret from the line above
npx wrangler deploy                           # prints https://paisa-book-relay.<you>.workers.dev
npm test                                      # optional: relay tests run locally
```
Then on the phone: Paisa Book → More → Auto-capture → paste the Worker URL and the pairing secret → Pair. The app shows your ingest token once with a Copy button and the Shortcut steps.

**Re-pair** (new phone, or the token leaked):
```powershell
npx wrangler d1 execute paisa-book-relay --remote --command "DELETE FROM device"
npx wrangler secret put PAIRING_SECRET        # rotate to a new secret
```

## Scripts

| Script | What it does |
|---|---|
| `npm start` | Expo dev server |
| `npm run check` | typecheck + lint + fixtures:check + all tests |
| `npm test` / `npm run test:coverage` | Jest (core + UI projects) |
| `npm run db:generate` | Drizzle migration after a schema change |
| `npm run fixtures:check` | fails if a test fixture looks like real data |

## Layout

`src/app` routes (Expo Router), `src/core` pure logic (no React, fully unit-tested), `src/data` Drizzle schema, migrations and repositories, `src/security` keys, field encryption, lock, `src/relay` relay pairing and client (the only place the app talks to the network), `src/ui` theme and components, `relay/` the Cloudflare Worker, `tests/` Jest tests and synthetic fixtures.
