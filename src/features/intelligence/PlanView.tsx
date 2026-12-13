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
import { formatINR, MASKED_AMOUNT } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { loadPlan, setPlanMoney, setRepayStrategy } from '../../data/services/intelligence';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { useUiStore } from '../../state/ui-store';
import { Amount, Button, Card, EmptyState, ProgressBar, SectionHeader, Segmented, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { ForWhomCard } from '../insights/ForWhomCard';
import { askAmount } from '../money/askAmount';

const MONEY_SOURCE: Record<MonthPlan['money']['source'], string> = {
  set: 'You set this',
  income: 'Your expected income',
  average: 'Average income, last 3 months',
  none: 'Not set',
};

function save(fn: () => Promise<unknown>, ok: string) {
  fn()
    .then(() => {
      notifyDataChanged();
      showToast(ok);
    })
    .catch((e: unknown) => {
      safeLog('plan setting', String(e));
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
            const file = new File(Paths.cache, `kharcha-plan-${plan.month}.csv`);
            try {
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
                if (file.exists) file.delete();
              } catch {
                /* already gone */
              }
            }
          })(),
      },
    ],
  );
}

/** One row of the working: label on the left, amount on the right, an optional grey line under it. */
function Line({
  sign,
  label,
  paise,
  note,
  strong,
  unknown,
}: {
  sign?: '−' | '=';
  label: string;
  paise: number;
  note?: string;
  strong?: boolean;
  unknown?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ minHeight: 36, justifyContent: 'center', gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
        <Text
          variant={strong ? 'headline' : 'subhead'}
          tone={sign === '−' ? 'secondary' : 'primary'}
          style={{ width: 14 }}
          accessibilityElementsHidden
          importantForAccessibility="no"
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

function AdviceCard({ a, fmt }: { a: Advice; fmt: (p: number) => string }) {
  const t = useTheme();
  const tone = TONE[a.tone];
  const color = { warning: t.colors.warning, accent: t.colors.primary, success: t.colors.success }[tone.color];
  return (
    <View
      accessible
      accessibilityLabel={`${tone.label}. ${a.title}. ${a.body}${a.saving ? ` Could save ${fmt(a.saving)} a month.` : ''}`}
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
            {`Could save ${fmt(a.saving)} a month`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function Hero({ plan }: { plan: MonthPlan }) {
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
    line = 'Add the money you have this month and Kharcha works out what you can pay back, after EMIs and spending.';
  } else if (plan.free < 0) {
    label = 'Short this month';
    paise = -plan.free;
    tone = 'danger';
    line = 'Your commitments and usual spending need more than this month has. The advice below shows where to cut.';
  } else if (owed > 0) {
    label = 'You can pay back this month';
    paise = plan.repay.thisMonth;
    line =
      plan.repay.thisMonth >= owed
        ? `That clears everything you owe to ${people === 1 ? '1 person' : `${people} people`}.`
        : plan.repay.monthsToClear
          ? `Paying this each month clears what you owe in about ${plan.repay.monthsToClear} months.`
          : 'Nothing is spare for repayments yet.';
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
        <Text variant="footnote" tone={tone === 'danger' ? 'danger' : 'secondary'} style={{ fontWeight: '600' }}>
          {label}
        </Text>
        {paise != null ? (
          <View accessible accessibilityLabel={label}>
            <Amount paise={paise} variant="largeTitle" />
          </View>
        ) : null}
        <Text variant="subhead" tone="secondary">
          {line}
        </Text>
      </View>
      {plan.money.amount ? (
        <View style={{ gap: 4 }}>
          <ProgressBar
            value={used}
            color={plan.free != null && plan.free < 0 ? t.colors.danger : t.colors.primary}
            label={`${Math.round(used * 100)}% of this month's money is already spoken for`}
          />
          <Text variant="caption" tone="tertiary">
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

function Repayment({ plan, privacy }: { plan: MonthPlan; privacy: boolean }) {
  const t = useTheme();
  const [strategy, setStrategy] = useState<RepayStrategy | null>(null);
  const r = plan.repay;
  if (r.owedTotal === 0) return null;
  const current = strategy ?? r.strategy;
  const fmt = (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p));
  return (
    <>
      <SectionHeader title="Paying people back" />
      <Card style={{ gap: t.spacing.s3 }}>
        <Text variant="subhead" tone="secondary">
          {`You owe ${fmt(r.owedTotal)} to ${r.lines.length === 1 ? '1 person' : `${r.lines.length} people`}. Overdue and due-this-month come first.`}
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
            );
          }}
        />
        {r.lines.map((l) => (
          <View
            key={l.id}
            accessible
            accessibilityLabel={`${l.person}: pay ${fmt(l.pay)} this month, ${fmt(l.remaining)} owed${l.overdue ? ', overdue' : l.dueThisMonth ? ', due this month' : ''}${l.clears ? ', this clears it' : ''}`}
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
                `${fmt(l.remaining)} owed`,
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
            {r.scenarios.map((s) => (
              <Text key={s.months} variant="footnote" tone={s.fits ? 'secondary' : 'tertiary'}>
                {`${s.fits ? '✓' : '✗'} In ${s.months} months: ${fmt(s.monthly)} a month${s.fits ? ', fits this month' : `, ${fmt(s.monthly - r.available)} more than spare`}`}
              </Text>
            ))}
          </View>
        ) : null}
        <Button kind="ghost" label="Record a repayment" onPress={() => router.push('/money')} />
      </Card>
    </>
  );
}

function Working({ plan }: { plan: MonthPlan }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const c = plan.commitments;
  const e = plan.everyday;
  const everydayNote =
    e.source === 'average'
      ? e.need > e.usual
        ? `This month's pace, above your usual ${formatINR(e.usual)}`
        : `Your usual month (last ${e.monthsUsed === 1 ? 'month' : `${e.monthsUsed} months`}), not counting EMIs or tracked bills`
      : e.source === 'budget'
        ? 'Your budget, until there is a month of history'
        : 'No history yet';
  return (
    <>
      <SectionHeader title="How this works out" />
      <Card style={{ gap: 0 }}>
        <Line
          label="Money for the month"
          paise={plan.money.amount ?? 0}
          note={MONEY_SOURCE[plan.money.source]}
          strong
        />
        {c.emis ? <Line sign="−" label="EMIs and loans" paise={c.emis} /> : null}
        {c.bills ? <Line sign="−" label="Bills and rent" paise={c.bills} /> : null}
        {c.subscriptions ? <Line sign="−" label="Subscriptions" paise={c.subscriptions} /> : null}
        {c.sips ? <Line sign="−" label="SIPs" paise={c.sips} /> : null}
        {plan.savingsGoal ? <Line sign="−" label="Savings goal still to put aside" paise={plan.savingsGoal} /> : null}
        <Line sign="−" label="Everyday spending" paise={e.need} note={everydayNote} />
        {plan.cushion ? (
          <Line sign="−" label="Cushion for surprises" paise={plan.cushion} note="5% of the month's money" />
        ) : null}
        <View style={{ height: 1, backgroundColor: t.colors.border, marginVertical: t.spacing.s2 }} />
        <Line
          sign="="
          label={plan.free != null && plan.free < 0 ? 'Short' : 'Free to pay people back'}
          paise={Math.abs(plan.free ?? 0)}
          strong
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
                    note={`${l.paid ? 'Paid' : 'Due'} ${formatDateShort(l.dueDate)}`}
                  />
                ))
              : null}
          </View>
        ) : null}
      </Card>
    </>
  );
}

function ThisMonth({ plan }: { plan: MonthPlan }) {
  const t = useTheme();
  const e = plan.everyday;
  const m = plan.thisMonth;
  return (
    <>
      <SectionHeader title="This month so far" />
      <Card style={{ gap: t.spacing.s3 }}>
        <View style={{ flexDirection: 'row', gap: t.spacing.s3 }}>
          {[
            { label: 'Earned', v: m.earned, credit: true },
            { label: 'Spent', v: m.spent, credit: false },
            { label: m.kept >= 0 ? 'Kept' : 'Short', v: Math.abs(m.kept), credit: m.kept >= 0 },
          ].map((x) => (
            <View key={x.label} style={{ flex: 1, gap: 2 }}>
              <Text variant="footnote" tone={x.label === 'Short' ? 'danger' : 'secondary'}>
                {x.label}
              </Text>
              <Amount paise={x.v} variant="headline" direction={x.credit ? 'credit' : 'neutral'} />
            </View>
          ))}
        </View>
        {m.emiPaid ? (
          <Text variant="footnote" tone="secondary">
            {'EMIs paid this month are counted in Kept, not in Spent.'}
          </Text>
        ) : null}
        {e.usual > 0 ? (
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.spacing.s2 }}>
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
            <Text variant="caption" tone="tertiary">
              {e.left > 0
                ? `About ${formatINR(e.perDayLeft)} a day for the next ${plan.daysLeft} days`
                : 'Your usual everyday spending is used up for this month'}
            </Text>
          </View>
        ) : null}
        {plan.lent.total > 0 ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.spacing.s2 }}>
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

export function PlanView() {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const today = todayIST();
  const { data, error } = useData((ctx) => loadPlan(ctx, today), [today]);
  if (error) return <EmptyState emoji="⚠️" title="Could not work out the plan" line={error} />;
  if (!data) return null;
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
        line="Add your salary, EMIs or money you owe, or let a few weeks of bank messages come in, and Kharcha plans the month for you."
        primary={{ label: 'Add the money for this month', onPress: () => editMoney(plan) }}
        secondary={{ label: 'Add salary and debts', onPress: () => router.push('/money') }}
      />
    );
  const fmt = (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p));
  // Privacy mode: titles stay (they never hold amounts), bodies get masked amounts.
  const advice = buildAdvice(plan, fmt);
  return (
    <View style={{ gap: t.spacing.s4 }}>
      <Hero plan={plan} />
      {advice.length ? (
        <>
          <SectionHeader title="What to do this month" />
          <View style={{ gap: t.spacing.s2 }}>
            {advice.slice(0, 6).map((a) => (
              <AdviceCard key={a.id} a={a} fmt={fmt} />
            ))}
          </View>
        </>
      ) : null}
      <Repayment plan={plan} privacy={privacy} />
      {plan.money.amount != null ? <Working plan={plan} /> : null}
      <ThisMonth plan={plan} />
      <ForWhomCard shares={plan.forWhom.byWho} title="Who it was for this month" />
      <Button kind="secondary" label="Export this plan (CSV)" onPress={() => exportPlan(plan)} />
      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
        Worked out on this phone from your entries. Nothing is sent anywhere.
      </Text>
    </View>
  );
}
