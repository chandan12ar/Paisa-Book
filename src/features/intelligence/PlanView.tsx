/**
 * Intelligence → Plan: this month's money plan, what to pay people back, and advice, all worked out on
 * the phone from the ledger. Every number has its working on screen ("How this works out").
 */
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { formatDateShort, todayIST } from '../../core/dates';
import { buildAdvice, type Advice } from '../../core/intelligence/advice';
import { planToCsv } from '../../core/intelligence/csv';
import type { MonthPlan } from '../../core/intelligence/plan';
import type { RepayStrategy } from '../../core/intelligence/repay';
import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { loadPlan, setPlanMoney, setRepayStrategy } from '../../data/services/intelligence';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { useUiStore } from '../../state/ui-store';
import {
  Amount,
  Banner,
  Button,
  Card,
  EmptyState,
  ProgressBar,
  SectionHeader,
  Segmented,
  Text,
} from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { AMOUNT_MAX_SCALE } from '../../ui/theme/type';
import { ForWhomCard } from '../insights/ForWhomCard';
import { SkeletonBlock, SkeletonCards } from '../insights/Skeleton';
import { askAmount } from '../money/askAmount';

const MONEY_SOURCE: Record<MonthPlan['money']['source'], string> = {
  set: 'You set this',
  income: 'Your expected income',
  average: 'Average income, last 3 months',
  none: 'Not set',
};

/** Amount formatters for one privacy setting: `fmt` for the screen, `spoken` for VoiceOver labels. */
export interface Fmt {
  fmt: (p: number) => string;
  spoken: (p: number) => string;
  /** Like `spoken`, but says "amount hidden" when it stands alone after a label. */
  spokenAmount: (p: number) => string;
}

export function makeFmt(privacy: boolean): Fmt {
  return {
    fmt: (p) => (privacy ? MASKED_AMOUNT : formatINR(p)),
    spoken: (p) => (privacy ? 'hidden' : spokenINR(p)),
    spokenAmount: (p) => (privacy ? 'amount hidden' : spokenINR(p)),
  };
}

function save(fn: () => Promise<unknown>, ok: string, onError?: () => void) {
  fn()
    .then(() => {
      notifyDataChanged();
      showToast(ok);
    })
    .catch((e: unknown) => {
      safeLog('plan setting', String(e));
      onError?.();
      showToast('That did not save. Try again.');
    });
}

function editMoney(plan: MonthPlan) {
  askAmount(
    'Money for this month',
    'Everything you can use this month for EMIs, bills, spending and paying people back. For example 35,000.',
    (p) => save(() => setPlanMoney(appCtx(), p), 'Plan updated'),
    plan.money.source === 'set'
      ? [{ text: 'Use my income', onPress: () => save(() => setPlanMoney(appCtx(), null), 'Using your income') }]
      : [],
  );
}

function exportPlan(plan: MonthPlan) {
  Alert.alert(
    'Export this plan?',
    'The CSV file is not encrypted. Anyone who gets it can read these figures and names.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Export',
        onPress: () =>
          void (async () => {
            let file: File | null = null;
            try {
              file = new File(Paths.cache, `paisa-book-plan-${plan.month}.csv`);
              if (file.exists) file.delete();
              file.create();
              file.write(
                planToCsv(
                  plan,
                  buildAdvice(plan, (p) => formatINR(p)),
                ),
              );
              await Sharing.shareAsync(file.uri, {
                mimeType: 'text/csv',
                UTI: 'public.comma-separated-values-text',
                dialogTitle: 'Export plan',
              });
            } catch (e) {
              safeLog('plan export', String(e));
              Alert.alert('Export did not finish', 'Try again.');
            } finally {
              try {
                if (file?.exists) file.delete();
              } catch {
                /* already gone */
              }
            }
          })(),
      },
    ],
  );
}

/** One row of the working: label on the left, amount on the right, an optional grey line under it.
 * The whole row is one VoiceOver stop: "minus EMIs and loans, 8,000 rupees, note". */
function Line({
  sign,
  label,
  paise,
  note,
  spokenNote,
  strong,
  unknown,
  spoken,
}: {
  sign?: '−' | '=';
  label: string;
  paise: number;
  note?: string;
  /** The note as read aloud (amounts spoken, not masked); defaults to `note`. */
  spokenNote?: string;
  strong?: boolean;
  unknown?: boolean;
  spoken: (p: number) => string;
}) {
  const t = useTheme();
  const signWord = sign === '−' ? 'minus ' : sign === '=' ? 'equals ' : '';
  const heard = spokenNote ?? note;
  return (
    <View
      accessible
      accessibilityLabel={`${signWord}${label}, ${unknown ? 'varies' : spoken(paise)}${heard ? `, ${heard}` : ''}`}
      style={{ minHeight: 44, justifyContent: 'center', gap: 2, paddingVertical: 2 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
        <Text
          variant={strong ? 'headline' : 'subhead'}
          tone={sign === '−' ? 'secondary' : 'primary'}
          style={{ width: 14 }}
        >
          {sign ?? ''}
        </Text>
        <Text variant={strong ? 'headline' : 'subhead'} style={{ flex: 1 }} numberOfLines={2}>
          {label}
        </Text>
        {unknown ? (
          <Text variant="subhead" tone="tertiary">
            Varies
          </Text>
        ) : (
          <Amount paise={paise} variant={strong ? 'headline' : 'subhead'} />
        )}
      </View>
      {note ? (
        <Text variant="caption" tone="tertiary" style={{ marginLeft: 14 + t.spacing.s2 }}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

const TONE: Record<Advice['tone'], { mark: string; label: string; color: 'warning' | 'accent' | 'success' }> = {
  warn: { mark: '!', label: 'Watch out', color: 'warning' },
  tip: { mark: 'i', label: 'Tip', color: 'accent' },
  good: { mark: '✓', label: 'Going well', color: 'success' },
};

/** `heard` is the same advice built with spoken amounts, so VoiceOver never reads a masked "₹••••". */
function AdviceCard({ a, heard, f }: { a: Advice; heard: Advice; f: Fmt }) {
  const t = useTheme();
  const tone = TONE[a.tone];
  const color = { warning: t.colors.warning, accent: t.colors.primary, success: t.colors.success }[tone.color];
  return (
    <View
      accessible
      accessibilityLabel={`${tone.label}. ${heard.title}. ${heard.body}${a.saving ? ` Could save ${f.spoken(a.saving)} a month.` : ''}`}
      style={{
        flexDirection: 'row',
        gap: t.spacing.s3,
        backgroundColor: t.colors.surface,
        borderRadius: t.radius.r3,
        borderWidth: 1,
        borderColor: t.colors.border,
        padding: t.spacing.s3,
      }}
    >
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          borderWidth: 1.5,
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text variant="subhead" style={{ color, fontWeight: '700' }}>
          {tone.mark}
        </Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline">{a.title}</Text>
        <Text variant="subhead" tone="secondary">
          {a.body}
        </Text>
        {a.saving ? (
          <Text variant="footnote" tone="accent" style={{ fontWeight: '600' }}>
            {`Could save ${f.fmt(a.saving)} a month`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** One of the three glance tiles under the hero amount. Wraps instead of truncating with large text. */
function Tile({
  label,
  value,
  valueTone = 'primary',
  sub,
  heard,
}: {
  label: string;
  value: string;
  valueTone?: 'primary' | 'success' | 'warning' | 'danger';
  sub?: string;
  heard: string;
}) {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={heard}
      style={{
        flexGrow: 1,
        flexBasis: 92,
        minWidth: 92,
        gap: 2,
        backgroundColor: t.colors.surface2,
        borderRadius: t.radius.r2,
        paddingVertical: t.spacing.s2,
        paddingHorizontal: t.spacing.s3,
      }}
    >
      <Text
        variant="caption"
        tone={valueTone === 'danger' ? 'danger' : 'secondary'}
        numberOfLines={2}
        style={{ fontWeight: '600' }}
      >
        {label}
      </Text>
      <Text
        variant="headline"
        tone={valueTone}
        numberOfLines={2}
        maxFontSizeMultiplier={AMOUNT_MAX_SCALE}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
      {sub ? (
        <Text variant="caption" tone="secondary" numberOfLines={2}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

/** Saved, overspending and owed: his three questions, answered at a glance. */
function HeroTiles({ plan, f }: { plan: MonthPlan; f: Fmt }) {
  const t = useTheme();
  const kept = plan.thisMonth.kept;
  const top = plan.flags[0];
  const r = plan.repay;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
      {kept >= 0 ? (
        <Tile label="Saved" value={f.fmt(kept)} valueTone="success" heard={`Saved this month, ${f.spoken(kept)}`} />
      ) : (
        <Tile label="Short" value={f.fmt(-kept)} valueTone="danger" heard={`Short this month, ${f.spoken(-kept)}`} />
      )}
      {top ? (
        <Tile
          label="Overspending"
          value={`+${f.fmt(top.excess)}`}
          valueTone="warning"
          sub={top.name}
          heard={`Overspending: ${top.name}, ${f.spoken(top.excess)} more than ${top.reason === 'above_usual' ? 'usual' : 'its limit'}`}
        />
      ) : (
        <Tile label="Overspending" value="On track" valueTone="success" heard="Overspending: none, on track" />
      )}
      {r.owedTotal > 0 ? (
        <Tile
          label="Owed"
          value={f.fmt(r.owedTotal)}
          sub={r.thisMonth > 0 ? `pay ${f.fmt(r.thisMonth)} now` : 'nothing spare yet'}
          heard={`Owed, ${f.spoken(r.owedTotal)}${r.thisMonth > 0 ? `, pay ${f.spoken(r.thisMonth)} now` : ', nothing spare to pay yet'}`}
        />
      ) : (
        <Tile label="Owed" value="Nothing" valueTone="success" heard="Owed: nothing" />
      )}
    </View>
  );
}

function Hero({ plan, f }: { plan: MonthPlan; f: Fmt }) {
  const t = useTheme();
  const owed = plan.repay.owedTotal;
  const people = plan.repay.lines.length;
  let label: string;
  let paise: number | null;
  let line: string;
  let tone: 'primary' | 'danger' = 'primary';
  if (plan.free == null) {
    label = 'Set up your plan';
    paise = null;
    line = 'Add the money you have this month and Paisa Book works out what you can pay back, after EMIs and spending.';
  } else if (plan.free < 0) {
    label = 'Short this month';
    paise = -plan.free;
    tone = 'danger';
    line = 'Your commitments and usual spending need more than this month has. The advice below shows where to cut.';
  } else if (owed > 0 && plan.repay.thisMonth === 0) {
    label = 'Nothing spare to pay back yet';
    paise = null;
    line =
      'After EMIs, bills and usual spending there is nothing left over for repayments. The advice below shows where to find some.';
  } else if (owed > 0) {
    label = 'You can pay back this month';
    paise = plan.repay.thisMonth;
    line =
      plan.repay.thisMonth >= owed
        ? `That clears everything you owe to ${people === 1 ? '1 person' : `${people} people`}.`
        : plan.repay.monthsToClear
          ? `Paying this each month clears what you owe in about ${plan.repay.monthsToClear} months.`
          : 'The advice below shows how to clear it sooner.';
  } else {
    label = 'Free after everything';
    paise = plan.free;
    line = 'After EMIs, bills, subscriptions, everyday spending and a cushion. A good month to save the rest.';
  }
  const used = plan.money.amount
    ? Math.min(1, (plan.money.amount - Math.max(0, plan.free ?? 0)) / plan.money.amount)
    : 0;
  return (
    <Card style={{ gap: t.spacing.s3 }}>
      <View style={{ gap: 2 }}>
        {/* Label and amount are one VoiceOver stop, so the amount is never read without what it is. */}
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={paise != null ? `${label}, ${f.spokenAmount(paise)}` : label}
          style={{ gap: 2 }}
        >
          <Text variant="subhead" tone={tone === 'danger' ? 'danger' : 'secondary'} style={{ fontWeight: '600' }}>
            {label}
          </Text>
          {paise != null ? <Amount paise={paise} variant="largeTitle" /> : null}
        </View>
        <Text variant="subhead" tone="secondary">
          {line}
        </Text>
      </View>
      <HeroTiles plan={plan} f={f} />
      {plan.money.amount ? (
        <View style={{ gap: 4 }}>
          <ProgressBar
            value={used}
            color={plan.free != null && plan.free < 0 ? t.colors.danger : t.colors.primary}
            label={`${Math.round(used * 100)}% of this month's money is already spoken for`}
          />
          <Text variant="caption" tone="tertiary" importantForAccessibility="no" accessibilityElementsHidden>
            {`${Math.round(used * 100)}% of this month's money is already spoken for`}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
        <View style={{ flex: 1 }}>
          <Button
            kind={plan.money.source === 'none' ? 'primary' : 'secondary'}
            label={plan.money.source === 'none' ? 'Add money for this month' : 'Change money for the month'}
            onPress={() => editMoney(plan)}
          />
        </View>
      </View>
    </Card>
  );
}

function Repayment({ plan, f }: { plan: MonthPlan; f: Fmt }) {
  const t = useTheme();
  const [strategy, setStrategy] = useState<RepayStrategy | null>(null);
  const r = plan.repay;
  if (r.owedTotal === 0) return null;
  const current = strategy ?? r.strategy;
  const who = r.lines.length === 1 ? '1 person' : `${r.lines.length} people`;
  const intro = 'Overdue and due-this-month come first.';
  return (
    <>
      <SectionHeader title="Paying people back" />
      <Card style={{ gap: t.spacing.s3 }}>
        <Text
          variant="subhead"
          tone="secondary"
          accessibilityLabel={`You owe ${f.spoken(r.owedTotal)} to ${who}. ${intro}`}
        >
          {`You owe ${f.fmt(r.owedTotal)} to ${who}. ${intro}`}
        </Text>
        <Segmented<RepayStrategy>
          value={current}
          accessibilityLabel="How to split repayments"
          options={[
            { value: 'share', label: 'Share it out' },
            { value: 'smallest', label: 'Smallest first' },
          ]}
          onChange={(v) => {
            setStrategy(v);
            save(
              () => setRepayStrategy(appCtx(), v),
              v === 'share' ? 'Everyone gets some each month' : 'Clearing people one by one',
              // Did not save: show the saved choice again.
              () => setStrategy(null),
            );
          }}
        />
        {r.lines.map((l) => (
          <View
            key={l.id}
            accessible
            accessibilityLabel={`${l.person}: pay ${f.spoken(l.pay)} this month, ${f.spoken(l.remaining)} owed${l.overdue ? ', overdue' : l.dueThisMonth ? ', due this month' : ''}${l.clears ? ', this clears it' : ''}`}
            style={{ gap: 4, minHeight: 44, justifyContent: 'center' }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
              <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
                {l.person}
              </Text>
              <Amount paise={l.pay} variant="headline" />
            </View>
            <ProgressBar value={l.remaining ? l.pay / l.remaining : 0} label={`${l.person} share this month`} />
            <Text variant="caption" tone={l.overdue ? 'danger' : 'tertiary'}>
              {[
                `${f.fmt(l.remaining)} owed`,
                l.dueDate ? `${l.overdue ? 'was due' : 'due'} ${formatDateShort(l.dueDate)}` : null,
                l.clears ? 'this clears it' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        ))}
        {r.scenarios.length ? (
          <View style={{ gap: 4, paddingTop: t.spacing.s1 }}>
            <Text variant="footnote" tone="secondary" style={{ fontWeight: '600' }}>
              To clear it faster
            </Text>
            {r.scenarios.map((s) => {
              const say = (x: (p: number) => string) =>
                `In ${s.months} months: ${x(s.monthly)} a month${s.fits ? ', fits this month' : `, ${x(s.monthly - r.available)} more than spare`}`;
              return (
                <Text
                  key={s.months}
                  variant="footnote"
                  tone={s.fits ? 'secondary' : 'tertiary'}
                  accessibilityLabel={say(f.spoken)}
                >
                  {`${s.fits ? '✓' : '✗'} ${say(f.fmt)}`}
                </Text>
              );
            })}
          </View>
        ) : null}
        <Button kind="ghost" label="Record a repayment" onPress={() => router.push('/money')} />
      </Card>
    </>
  );
}

function everydayNote(e: MonthPlan['everyday'], x: (p: number) => string): string {
  if (e.source === 'average')
    return e.need > e.usual
      ? `This month's pace, above your usual ${x(e.usual)}`
      : `Your usual month (last ${e.monthsUsed === 1 ? 'month' : `${e.monthsUsed} months`}), not counting EMIs or tracked bills`;
  return e.source === 'budget' ? 'Your budget, until there is a month of history' : 'No history yet';
}

function Working({ plan, f }: { plan: MonthPlan; f: Fmt }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const c = plan.commitments;
  const e = plan.everyday;
  const sp = f.spoken;
  return (
    <>
      <SectionHeader title="How this works out" />
      <Card style={{ gap: 0 }}>
        <Line
          label="Money for the month"
          paise={plan.money.amount ?? 0}
          note={MONEY_SOURCE[plan.money.source]}
          strong
          spoken={sp}
        />
        {c.emis ? <Line sign="−" label="EMIs and loans" paise={c.emis} spoken={sp} /> : null}
        {c.bills ? <Line sign="−" label="Bills and rent" paise={c.bills} spoken={sp} /> : null}
        {c.subscriptions ? <Line sign="−" label="Subscriptions" paise={c.subscriptions} spoken={sp} /> : null}
        {c.sips ? <Line sign="−" label="SIPs" paise={c.sips} spoken={sp} /> : null}
        {plan.savingsGoal ? (
          <Line sign="−" label="Savings goal still to put aside" paise={plan.savingsGoal} spoken={sp} />
        ) : null}
        <Line
          sign="−"
          label="Everyday spending"
          paise={e.need}
          note={everydayNote(e, f.fmt)}
          spokenNote={everydayNote(e, sp)}
          spoken={sp}
        />
        {plan.cushion ? (
          <Line
            sign="−"
            label="Cushion for surprises"
            paise={plan.cushion}
            note="5% of the month's money"
            spoken={sp}
          />
        ) : null}
        <View style={{ height: 1, backgroundColor: t.colors.border, marginVertical: t.spacing.s2 }} />
        <Line
          sign="="
          label={plan.free != null && plan.free < 0 ? 'Short' : 'Free to pay people back'}
          paise={Math.abs(plan.free ?? 0)}
          strong
          spoken={sp}
        />
        {plan.free != null && plan.repay.owedTotal === 0 && plan.free > 0 ? (
          <Text variant="caption" tone="tertiary">
            Nothing owed, so this can go to savings.
          </Text>
        ) : null}
        {c.unknownAmounts ? (
          <Text variant="caption" tone="tertiary">
            {`${c.unknownAmounts} ${c.unknownAmounts === 1 ? 'payment has' : 'payments have'} no fixed amount, so ${c.unknownAmounts === 1 ? "it isn't" : "they aren't"} counted.`}
          </Text>
        ) : null}
        {c.lines.length ? (
          <View style={{ paddingTop: t.spacing.s2 }}>
            <Button
              kind="ghost"
              label={open ? 'Hide what is due this month' : `See what is due this month (${c.lines.length})`}
              onPress={() => setOpen(!open)}
            />
            {open
              ? c.lines.map((l, i) => (
                  <Line
                    key={`${l.name}-${l.dueDate}-${i}`}
                    label={l.name}
                    paise={l.amount ?? 0}
                    unknown={l.amount == null}
                    note={
                      l.counted
                        ? `${l.paid ? 'Paid' : 'Due'} ${formatDateShort(l.dueDate)}`
                        : `Paid ${formatDateShort(l.dueDate)}, already in everyday spending, so not added again`
                    }
                    spoken={sp}
                  />
                ))
              : null}
          </View>
        ) : null}
      </Card>
    </>
  );
}

function ThisMonth({ plan, f }: { plan: MonthPlan; f: Fmt }) {
  const t = useTheme();
  const e = plan.everyday;
  const m = plan.thisMonth;
  const perDay = (x: (p: number) => string) =>
    e.left > 0
      ? `About ${x(e.perDayLeft)} a day for the next ${plan.daysLeft} days`
      : 'Your usual everyday spending is used up for this month';
  return (
    <>
      <SectionHeader title="This month so far" />
      <Card style={{ gap: t.spacing.s3 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s3 }}>
          {[
            { label: 'Earned', v: m.earned, credit: true },
            { label: 'Spent', v: m.spent, credit: false },
            { label: m.kept >= 0 ? 'Saved' : 'Short', v: Math.abs(m.kept), credit: m.kept >= 0 },
          ].map((x) => (
            <View
              key={x.label}
              accessible
              accessibilityLabel={`${x.label}, ${f.spokenAmount(x.v)}`}
              style={{ flexGrow: 1, flexBasis: 88, gap: 2 }}
            >
              <Text variant="footnote" tone={x.label === 'Short' ? 'danger' : 'secondary'}>
                {x.label}
              </Text>
              <Amount paise={x.v} variant="headline" direction={x.credit ? 'credit' : 'neutral'} />
            </View>
          ))}
        </View>
        {m.emiPaid ? (
          <Text variant="footnote" tone="secondary">
            {'EMIs paid this month are counted in Saved, not in Spent.'}
          </Text>
        ) : null}
        {e.usual > 0 ? (
          <View style={{ gap: 4 }}>
            <View
              accessible
              accessibilityLabel={`Everyday money left, ${f.spokenAmount(e.left)}`}
              style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.spacing.s2 }}
            >
              <Text variant="subhead" style={{ flex: 1 }}>
                Everyday money left
              </Text>
              <Amount paise={e.left} variant="subhead" />
            </View>
            <ProgressBar
              value={e.usual ? e.soFar / e.usual : 0}
              color={e.soFar > e.usual ? t.colors.danger : t.colors.primary}
              label="Everyday spending used this month"
            />
            <Text variant="caption" tone="tertiary" accessibilityLabel={perDay(f.spoken)}>
              {perDay(f.fmt)}
            </Text>
          </View>
        ) : null}
        {plan.lent.total > 0 ? (
          <View
            accessible
            accessibilityLabel={`People owe you ${f.spoken(plan.lent.total)}`}
            style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.spacing.s2 }}
          >
            <Text variant="subhead" style={{ flex: 1 }}>
              People owe you
            </Text>
            <Amount paise={plan.lent.total} variant="subhead" direction="credit" />
          </View>
        ) : null}
      </Card>
    </>
  );
}

/** Grey blocks in the plan's shape, so the screen doesn't jump when the numbers arrive. */
function PlanSkeleton() {
  const t = useTheme();
  return (
    <SkeletonCards>
      <Card style={{ gap: t.spacing.s3 }}>
        <SkeletonBlock width="45%" height={18} />
        <SkeletonBlock width="60%" height={40} />
        <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
          <SkeletonBlock flex height={64} />
          <SkeletonBlock flex height={64} />
          <SkeletonBlock flex height={64} />
        </View>
        <SkeletonBlock height={50} />
      </Card>
      <Card style={{ gap: t.spacing.s2 }}>
        <SkeletonBlock width="70%" height={18} />
        <SkeletonBlock height={14} />
        <SkeletonBlock width="85%" height={14} />
      </Card>
      <Card style={{ gap: t.spacing.s2 }}>
        <SkeletonBlock width="55%" height={18} />
        <SkeletonBlock height={14} />
        <SkeletonBlock width="75%" height={14} />
      </Card>
    </SkeletonCards>
  );
}

export function PlanView() {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const today = todayIST();
  const { data, error, reload } = useData((ctx) => loadPlan(ctx, today), [today]);
  if (error && !data)
    return (
      <EmptyState
        emoji="⚠️"
        title="Could not work out the plan"
        line="Something went wrong reading your entries on this phone."
        primary={{ label: 'Try again', onPress: reload }}
      />
    );
  if (!data) return <PlanSkeleton />;
  const plan = data;
  const hasAnything =
    plan.money.source !== 'none' ||
    plan.everyday.monthsUsed > 0 ||
    plan.repay.owedTotal > 0 ||
    plan.commitments.lines.length > 0;
  if (!hasAnything)
    return (
      <EmptyState
        emoji="🧭"
        title="Your plan starts here"
        line="Add your salary, EMIs or money you owe, or let a few weeks of bank messages come in, and Paisa Book plans the month for you."
        primary={{ label: 'Add the money for this month', onPress: () => editMoney(plan) }}
        secondary={{ label: 'Add salary and debts', onPress: () => router.push('/money') }}
      />
    );
  const f = makeFmt(privacy);
  // Privacy mode: titles stay (they never hold amounts), bodies get masked amounts on screen and "hidden"
  // when read aloud. Both lists come from the same plan, so they line up one to one.
  const advice = buildAdvice(plan, f.fmt);
  const heard = buildAdvice(plan, f.spoken);
  return (
    <View style={{ gap: t.spacing.s4 }}>
      {error ? (
        <Banner
          tone="warn"
          title="Could not refresh the plan"
          line="These figures may be out of date. Tap to try again."
          onPress={reload}
        />
      ) : null}
      <Hero plan={plan} f={f} />
      {advice.length ? (
        <>
          <SectionHeader title="What to do this month" />
          <View style={{ gap: t.spacing.s2 }}>
            {advice.slice(0, 6).map((a, i) => {
              const h = heard[i];
              return <AdviceCard key={a.id} a={a} heard={h && h.id === a.id ? h : a} f={f} />;
            })}
          </View>
        </>
      ) : null}
      <Repayment plan={plan} f={f} />
      {plan.money.amount != null ? <Working plan={plan} f={f} /> : null}
      <ThisMonth plan={plan} f={f} />
      <ForWhomCard shares={plan.forWhom.byWho} title="Who it was for this month" />
      <Button kind="secondary" label="Export this plan (CSV)" onPress={() => exportPlan(plan)} />
      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
        Worked out on this phone from your entries. Nothing is sent anywhere.
      </Text>
    </View>
  );
}
