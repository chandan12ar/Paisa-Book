# Kharcha progress

Built by Claude from `CLAUDE.md`. Each phase ends with `npm run check` green, a commit and a tag.

## Status

| Phase | Status | Tag |
|---|---|---|
| 0 Scaffold | Done | v0.0.0 |
| 1 Ledger + auto-capture | In progress | |
| 2 EMIs & bills | Not started | |
| 3 Smart categories | Not started | |
| 4 Polish & insights | Not started | |
| 5 Native build | Optional, needs paid Apple account | |
| 6 Release prep | Not started | |

## Phase 0: what was built

- Expo SDK 58 app (Expo Router, TypeScript strict, React Compiler, typed routes), portrait, bundle id `in.chandan.kharcha`.
- Native tabs: Home, Activity, EMIs, Insights, More. Theme tokens (dark/light, system default, switch in More), components (Text, Screen, Card, Amount, Button, ListRow, Banner, SectionHeader, EmptyState).
- Drizzle schema for every table in CLAUDE.md §6, generated migration, migrations run at start, idempotent seed (19 categories, system rules, Cash wallet).
- Security: Keychain keys (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), field encryption (AES-256-GCM + AAD + blind index), app lock gate with relock timeout and app-switcher blur, privacy mode, redacting logger.
- ESLint rules: no network APIs outside `src/relay` and `src/net`; `src/core` may not import React/Expo.
- `relay/`: Cloudflare Worker + D1 with pair/ingest/pull/ack/health, OTP drop, limits, rate limits, TTL purge, 15 tests + shared ECIES vectors checked by both the Worker and the app.
- App-side relay crypto, pairing and pull/ack client with tests (Phase 1 work started early).

## Checks run

| Check | Result |
|---|---|
| `npm run check` (tsc, ESLint, fixtures:check, Jest core + UI) | green |
| `relay`: `npm test` (Vitest in workerd via `@cloudflare/vitest-plugin`), `tsc` | green |

## Deviations

- Routes are in `src/app/` (SDK 58 template default) instead of `app/`.
- Contrast fixes so every text token passes WCAG AA 4.5:1: dark `text3` #8E8E93, light `success` #1B7A33, new `primaryFill` token for filled buttons (white on #6B5BFF dark / #5E4BFF light). Light `text2` is a solid colour, not 60% opacity.
- ULID is a small in-house monotonic implementation (`src/core/ids.ts`) on top of `expo-crypto` random bytes, instead of the `ulid` package.
- Relay tests use `@cloudflare/vitest-plugin` (`cloudflareTest`) because `@cloudflare/vitest-pool-workers` is deprecated for Vitest 4.
- Relay `npm install` needs `--legacy-peer-deps` (npm peer-resolution bug with wrangler + vitest 4).
- Packages were installed with `EXPO_OFFLINE=1 npx expo install` in the build sandbox; versions match SDK 58.
- Schema extras beyond §6: `accounts.pending`, `transactions.merchantRaw` (encrypted), `legacyId` on transactions/lends/goals, `inbox_messages.source`, `merchants.keyIndex` (blind index for lookups).

## Known issues

- Not yet run on a physical iPhone (needs you, below).

## Needs you

1. **GitHub repo.** Creating `chandan12ar/kharcha` from here was refused (no GitHub write access for this app). Either create an empty **private** repo named `kharcha` on github.com (no README, no .gitignore), or connect GitHub for Claude, then the code is pushed. Until then the full repo with history is in the shared project folder.
2. **Run it on your iPhone**: Install Expo Go, then on your laptop `npm install`, `npx expo login`, `npx expo start --tunnel`, scan the QR.
