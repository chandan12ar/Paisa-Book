# Paisa Book redesign (Dec 2026): shared brief for every builder

The owner (Chandan, one user, his own iPhone) found the UI plain and hard to use. He wants an attractive,
enterprise-grade, easy-to-understand app with: month-by-month history everywhere (not only this month), more
charts that show where money goes, clear sections reached by their own buttons (not everything dumped in one
place), and proper icons (no emoji in app chrome). It must keep running in **Expo Go** on iOS (SDK 58): no new
native modules, no custom native code. "UI is the main thing." Enterprise-grade code and tests.

## Hard rules
- Repo: /home/user/build/kharcha (Expo SDK 58, RN 0.88, React 19.3, expo-router, TypeScript strict, drizzle + expo-sqlite).
- Only touch the files your brief says you own. Other builders are editing other files in the same tree at the
  same time. If you need a change in a shared file (src/ui/**, src/state/**, src/data/repos/**), make it small and
  additive (a new optional prop, a new export) and say so in your report.
- Do NOT run git (no commit, no stash, no checkout). The lead commits.
- No new npm packages. Everything you need is installed: @expo/vector-icons (Ionicons via src/ui/icons),
  react-native-svg, expo-haptics, expo-blur, react-native-reanimated (avoid unless it clearly helps).
- No network calls outside src/relay/ and src/net/. Synthetic test data only (account last4 0000-0099,
  references starting TEST). Never store OTPs. No secrets.
- src/core/** must stay pure TypeScript (ESLint blocks react/react-native/expo imports there). Put maths in
  src/core with unit tests; keep screens thin.
- In JSX text, wrap ' and " as {'...'} (lint rule).
- Before you finish: `npx tsc --noEmit`, `npx eslint src --ext .ts,.tsx`, `npx jest`. Others are mid-edit, so a
  failure in a file you don't own isn't yours: say which in your report. Everything you own must be green.

## Design system (already in the tree, use it)
- Theme: `const t = useTheme()` from src/ui/theme. Colours `t.colors.{bg,surface,surface2,surface3,border,text,
  text2,text3,primary,primaryFill,onPrimary,success,warning,danger,info,series[0..7],seriesMuted}`; spacing
  `t.spacing.{s1:4,s2:8,s3:12,s4:16,s5:20,s6:24,s8:32,s10:40}`; radius `t.radius.{r1:8,r2:12,r3:16,r4:22,pill}`;
  type variants for `<Text variant=…>`: largeTitle, title1, title2, headline, body, callout, subhead, footnote,
  caption; tones primary|secondary|tertiary|accent|success|warning|danger.
- Components (src/ui/components): Screen (title, right, refreshControl), Card, ListRow (title, subtitle, icon,
  iconColor, chevron, right, onPress), SectionHeader (title, action), Button (label, kind primary|secondary|ghost|
  destructive), Chip, Segmented, EmptyState (icon preferred over emoji), Amount (paise, privacy-aware), Banner,
  ProgressBar, Ring, Fab (already lifted above the tab bar), TextField, **MonthSwitcher** (‹ December 2026 ›, tap
  for a month grid; shared state).
- Month: `useSelectedMonth()` from src/state/month-store → { month 'YYYY-MM', isCurrent, prev, next, setMonth,
  reset }. Home, Activity and Intelligence share it. `monthLabel(month, 'long'|'short'|'abbr')` in src/core/dates.
- Icons (src/ui/icons): `<Icon name="…" size tone|color />` (Ionicons only, one family everywhere),
  `<IconTile name color size />` (icon on a tinted rounded square), `<CategoryIcon category={…} size />`,
  `categoryIconName(cat)`, FOR_WHOM_ICON, ACCOUNT_ICON. Any icon name you use must exist in Ionicons; add new
  ones to the design check in tests/core/design/icons.test.ts if you put them in names.ts.
- Charts (src/ui/charts): `<Donut slices=[{key,label,value(paise),color,icon}] centerLabel />` (ring + legend
  with icons, tap to focus), `<Columns items=[{key,label,longLabel,values:[…],highlight}] series=[{key,label,
  color}] average />` (tap a bar to read it; 1 or 2 series), `foldSlices` (top N + Other), `niceMax`. There is
  also `BarList` in src/features/insights/charts.tsx (horizontal bars).
- Tab bar clearance: `useTabBarClearance()` from src/ui/layout for anything absolutely positioned at the bottom
  of a tab screen. Screen's ScrollView already clears the tab bar.
- Money is integer paise. Format with formatINR / formatINRCompact / spokenINR from src/core/money; respect
  privacy mode (useUiStore privacyMode → MASKED_AMOUNT), as Amount does.

## Data viz rules (keep charts honest and readable)
- Every chart answers one question and has a plain title ("Where your money went in November").
- Category charts use each category's own colour (colour follows the thing, never its rank) and always show a
  legend row with icon, name, amount and share, so colour is never the only cue. Fold past 6 slices into Other
  (t.colors.seriesMuted).
- Non-category series take t.colors.series in fixed order (spent = series[0], earned = series[2]...).
- Thin marks, rounded bar ends, recessive guides, text in text tones (never in series colours), one axis only,
  tap to read exact values, a sensible empty state.

## Look and feel
- Dark first (bg near-black, cards surface with 1px border, radius r4), generous spacing (screen padding s4,
  card padding s4, gaps s3/s4), clear hierarchy: one hero number per screen, section titles, then detail.
- Icons on every list row and category. Chevrons on rows that open screens. 44pt minimum touch targets.
- VoiceOver labels on everything tappable; amounts read in rupees.
- Plain, friendly copy in sentence case. No jargon.
