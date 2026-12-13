# Paisa Book security

Paisa Book is built for one person's money data. The rule is simple: **data stays on the phone**, and the one place it travels (bank SMS on their way to the phone) is end-to-end encrypted to a key only the phone holds.

## Data flow

```
Bank SMS ──► iPhone Messages ──► Shortcut "Paisa Book Capture"
                                   │  drops OTP / CVV / "do not share" messages on the phone
                                   ▼  HTTPS POST (ingest token)
                      Paisa Book Relay (your Cloudflare Worker + D1)
                                   │  encrypts to the phone's P-256 public key (ECIES: ECDH → HKDF-SHA256 → AES-256-GCM)
                                   │  stores ciphertext only, deleted on pickup or after 7 days
                                   ▼  HTTPS GET (pull token)
                      Paisa Book app ── decrypts with the private key in the Keychain
                                   ▼
                      SQLite on the phone (sensitive columns AES-256-GCM encrypted)
```

## On the phone

- **Keys**: a 32-byte data key, a 32-byte blind-index key, the relay private key and the pull token live in the iOS Keychain via `expo-secure-store` with `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (not in iCloud backups, not readable while the phone is locked).
- **Field encryption** (`src/security/fieldcrypt.ts`): merchant names, notes, account names and inbox text are AES-256-GCM encrypted with a fresh 12-byte nonce per write and AAD `table|column|rowId`, so a value can't be moved to another row. Exact-match lookups use an HMAC-SHA256 blind index. Amounts and dates are stored in clear so totals and charts stay fast; the SQLite file itself sits in the app sandbox under iOS Data Protection.
- **App lock**: device passcode / biometrics through `expo-local-authentication`, relocks after 60 s in the background, and the app content is blurred in the app switcher.
- **Privacy mode**: hides every amount (`₹••••`); VoiceOver says "Amount hidden".
- **OTPs are never stored**: dropped by the Shortcut, again by the relay, and again by the app's classifier.
- **Logs**: `safeLog` prints only in development and redacts VPAs, amounts, phone-like numbers and digit runs. Production builds strip `console.*` calls.

## Paisa Book Relay

- Runs on your own free Cloudflare account; nobody else operates it.
- Stores only ciphertext, an ephemeral public key and an IV per message, with a 7-day TTL and delete-on-ack.
- Pairing is one-time (`409` once paired), protected by a pairing secret compared in constant time. The pairing secret is not kept on the phone.
- Tokens are stored as SHA-256 hashes. The ingest token can only add messages (they land in review); it can't read anything. The pull token can only read ciphertext.
- Limits: 4 KB body, 1,000-char text, 30 messages/minute and 500/day, generic error bodies, `Cache-Control: no-store`, `nosniff`, no CORS, plain HTTP rejected, Workers observability (request logging) turned off.
- **Honest note on TLS**: Cloudflare terminates HTTPS for the Worker, so while a message is in transit and during the single request that encrypts it, the plaintext exists in Cloudflare's memory. Cloudflare as a company could technically see it then. After that it is stored only as ciphertext that only your phone can open. If that's not acceptable, the optional Native mode (Phase 5, paid Apple account) captures SMS with no network at all.

## Network inventory

| Where | What | When |
|---|---|---|
| `src/relay/` | Your relay URL: `/v1/pair`, `/v1/pull`, `/v1/ack` | Pairing; sync on launch, foreground, pull-to-refresh, every 60 s while open |
| `src/net/` | Opt-in cloud AI (Phase 6, off by default) | Only if you turn it on |
| Expo Go / EAS Update | The app's JavaScript bundle | Code only, never your data |

ESLint blocks `fetch`, `XMLHttpRequest`, `WebSocket` and HTTP libraries everywhere else in `src/`. No analytics, crash reporting, ads or remote config.

## Repository hygiene

`.gitignore` excludes keys, `.env*`, database files, backups (`*.paisabook`), `tests/fixtures/sms/real/` and `relay/.dev.vars`. `npm run fixtures:check` fails if a committed fixture contains a 10+ digit number not starting with `TEST` or anything that looks like a phone number. All committed fixtures are synthetic.

## Reporting

This is a personal project. If you find a problem, open a private issue on the repository.
