# Spec: taps ignored in the iPhone home-screen app (14 Dec 2026)

Status: **step 2 shipped (15 Dec).** The phone reading never came (the home-screen app disappeared), so all
three fixes went in together:

- H1: removed the JS height stretch; the page is the height iOS gives (public/index.html).
- H2: the web database runs in the page (sql.js, saved to IndexedDB: src/data/db.web.ts). Blocking cross-thread
  calls on Dashboard open went from 174 to 0, and the iOS 26 OPFS lock (WebKit 301520) can no longer apply.
- H3: every route has an error screen with Try again (src/ui/ScreenError.tsx).

Checked in Chromium at iPhone size: four full E2E runs (light/dark, empty/with data) pass, Quick tag then every
tab, data survives a full restart. WebKit itself can't run in the build environment; his phone is the WebKit test.
The Health check card stays on the Dashboard for this test round and is removed once the phone confirms.

**16 Dec:** the phone confirmed it: taps land on every tab, 0 blocking database calls, no freezes. The Health check
card and its tap log are removed. Same round, from his screenshots:
- The tab bar floated about 80 points above the screen bottom. iOS gives the home-screen page only 797 of the
  844-point screen (status bar height missing), and the band below the page already holds the home indicator, yet
  the bar added the 34-point home-indicator inset again. The bar now takes away that band from the inset
  (src/ui/WebSafeArea.web.tsx, `bottomBand`), is slimmer (55 tall, every target 46) and docked flat to the bottom
  in the page colour, so it runs on into the band. The page is still not stretched into the band (taps, see H1).
- Full-screen sheets (react-native Modal) are drawn outside #root, so they missed its status-bar padding: Quick
  tag's Later sat under the clock and could not be tapped. They now add the top inset themselves
  (src/ui/sheet-insets.web.ts).
Tested at 390x797 on an 844 screen with insets 47/34 (Chromium safe-area override): every tab, Intelligence, EMIs,
Auto-capture, Quick tag and the category sheet.

## 1. What is broken

Seen on Chandan's iPhone, in the home-screen app (standalone PWA), on build `b6f81ca`:

| Symptom | Where |
| --- | --- |
| Tapping Add (+), History, Money or More does nothing; the app stays on the Dashboard | tab bar, bottom of the screen |
| The Intelligence and EMI tiles can't be tapped | Dashboard, near the heat map (lower part of the screen) |
| Scrolling down to the heat map sometimes shows a blank area that fills in a moment later | Dashboard |
| The app feels slow | everywhere |

Scrolling works. The new gold and purple theme shows, so the new code is running.

On `5759003` (the build before) he saw the same tab failure, plus a frozen app, a cut-off heat map and a budget that
would not save. `b6f81ca` fixed the freeze and the budget (native `alert`/`prompt` boxes block the page in an iPhone
home-screen app; they are now in-app dialogs). The tab failure stayed.

## 2. Timeline: last good build and what changed since

| Build | Time (IST, 13 Dec) | Tabs on his iPhone |
| --- | --- | --- |
| `e849996` web app first live | 9:43 PM | **worked**: he opened More > Auto-capture and paired; capture worked end to end at 10:05 PM |
| `bce2d75` fit the home screen | 10:13 PM | not reported separately |
| `5759003` redesign | 10:39 PM | **broken** |
| `186e0bb`/`b6f81ca` dialogs, theme, cards | 11:25 PM | **broken** |

What `bce2d75` changed: a script in `public/index.html` sets the page height (`--app-h`) to the full screen height
when iOS reports a shorter window in home-screen mode; `#root` is padded by the safe-area insets; screens get the
bottom inset from `src/ui/WebSafeArea.web.tsx`.

What `5759003` changed: a custom pill tab bar (`src/app/(tabs)/_layout.web.tsx`) in place of the library's bar; the
redesigned Dashboard with the heat map and tiles.

## 3. Why the earlier testing passed

All earlier tests ran in Chromium (desktop Chrome's engine) at iPhone size with touch. Every flow passed there and
still does. iPhone home-screen apps run on WebKit, in a mode (standalone, translucent status bar) that no desktop
browser has. The test did not match his setup.

WebKit cannot be run in this build environment: the Playwright WebKit download is blocked here. So the phone itself
has to be the WebKit test. That is why step 1 below measures on the phone before anything is changed.

## 4. What was checked and ruled out

| Suspect | Finding |
| --- | --- |
| Stale cached code (service worker) | The app has no service worker. `index.html` is `no-cache`, code files have the build hash in their names, and his phone shows the new theme. Not the cause. |
| Too much on the Dashboard to draw | 520 page elements, 3 shadows, 3 small charts. Light. Not the cause on its own. |
| The Quick tag sheet covering the screen | With recent captured payments (his case) the sheet opens over everything and closes with Later; tabs work after. He would see it. Not the cause. |
| An invisible layer over the tab bar | In Chromium nothing covers the tab bar or the tiles (checked with `elementFromPoint`). Can't be checked in WebKit here. |
| Dashboard database work | Opening the Dashboard makes **174 synchronous database calls**; History 18, Money 30. Each one makes the page wait (a busy loop) until the database worker answers, and allocates 1 MB. Fine in Chromium (no long tasks). Unknown on the iPhone. |

One pattern stands out: everything that fails opens another screen (tabs, +, tiles). The budget card, which opens a
dialog on the same screen, was not reported broken this time.

## 5. Suspects left (ranked)

**H1. Taps near the bottom never reach the app (home-screen viewport).** In iOS 26 home-screen apps with a
translucent status bar, iOS reports a window one status bar shorter than the screen, and draws and positions the bottom
band differently (WebKit bugs 301108, 316008; other apps fixed it with CSS). `bce2d75` stretched the page to the full
screen with a script. If iOS still treats the bottom band as outside the window, taps there are lost. Fits: only
bottom-of-screen controls fail, and it started after `bce2d75`.

**H2. The page is frozen by synchronous database calls.** If the database worker answers slowly on the iPhone, each of
the 174 calls holds the page, so taps are handled late or the screen never redraws. Fits: slow app, blank area that
fills in later.

**H3. Taps arrive, but opening another screen fails.** Fits: every failing control opens another screen. Would show
as an error.

## 6. Step 1 (this build): Health check, no behaviour change

`src/features/diag/probe.web.ts` and `HealthCard.tsx` add a card at the top of the web Dashboard. It needs no tap to
appear. It shows, live:

- iOS version, home-screen mode, cross-origin isolation (needed by the database);
- window sizes: screen, inner window, visual viewport, page height, the `--app-h` value, safe-area insets, scroll;
- database: number of synchronous calls, the longest freeze of the page, and how many freezes passed 1 s and 5 s;
- the last 4 taps: where (x, y), which element was under the finger, how late the app got to it, whether the
  browser's click followed, and which screen it was on 1.5 s later;
- the last JavaScript errors.

Nothing leaves the phone; it is only drawn on the card.

### How to read it

| Reading after tapping History | Means |
| --- | --- |
| No new tap line at all | Taps in that area never reach the page: **H1** |
| Tap line with a target other than `tab-activity` | Something covers the tab bar: **H1** (layer) |
| `late` in seconds, or freezes over 1 s climbing | The page is frozen: **H2** |
| Target `tab-activity`, `late` small, click yes, still `dash` after 1.5 s, or an error line | Navigation fails: **H3** |
| `page` larger than `inner` | The full-height script is active (part of H1) |

### What Chandan does (about 1 minute)

1. Open Paisa Book from the home screen and wait 10 seconds.
2. Tap History twice, then the Intelligence tile once.
3. Scroll so the Health check card is in view and take a screenshot.
4. Open the same address in Safari (a normal tab, not the home-screen icon) and see whether History opens there.

## 7. Step 2: the fix, by what the phone shows

- **H1:** remove the full-height script; size the page with CSS only (`html { min-height: min(100lvh, calc(100% +
  env(safe-area-inset-top))) }` in home-screen mode, the rule other apps verified on iOS 26), keep the tab bar inside
  the page's layout, and keep no element fixed over the bottom band.
- **H2:** move the web app's database calls to the asynchronous API (Drizzle's proxy driver over expo-sqlite's async
  calls, the same driver the tests already use, with the same migrations table so his data stays). The page then never
  waits on the database.
- **H3:** fix the error the card shows; add an error message on any screen that fails to open, so it is never silent.

## 8. Test plan for the fix

1. Unit and screen tests (`npm run check`), relay tests, iOS export.
2. Chromium at 393×852 with touch, standalone flag, light and dark, empty and with data, and with recent captured
   payments (Quick tag): every tab twice, +, Intelligence and EMI tiles, budget set, add and delete an entry with Undo,
   scroll every screen to the bottom.
3. A Chromium scenario that recreates the cause the phone showed (short window with the bottom band, or a slow
   database worker), failing on the old build and passing on the fix.
4. On his iPhone, with the Health check still showing: the same list as 2, then a screenshot of the card (no freezes,
   every tap reaching its target).
5. Only then remove the Health check card.

## 9. Not part of this bug

No bank SMS arrived for two payments on 14 Dec, so there was nothing to capture. That is on the bank or phone side
(SMS alerts, Messages > Filters), not the app.
