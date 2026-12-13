/** Overview: the month at a glance. What is left (or was kept), what was put away, how it compares, what stood out. */
import { View } from 'react-native';

import { monthLabel } from '../../../core/dates';
import { addMonths } from '../../../core/emi/schedule';
import { buildAdvice } from '../../../core/intelligence/advice';
import { detectAll } from '../../../core/intelligence/detectors';
import { topAdvice } from '../../../core/intelligence/top-advice';
import { useUiStore } from '../../../state/ui-store';
import { Amount, Card, EmptyState, ProgressBar, Text } from '../../../ui/components';
import { Icon, IconTile } from '../../../ui/icons';
import { useTheme } from '../../../ui/theme';
import { makeFmt, type Fmt } from '../fmt';
import type { IntelligenceData } from '../load';
import { AdviceItemCard, Delta, Figure, FindingCard, IconHeader, SectionTitle } from '../parts';
import { usePlanAdviceData } from '../useIntelligence';

/** How many Spotted cards show; the rest can still feed "What to do". */
export const SPOTTED_MAX = 4;

function Hero({ d, f }: { d: IntelligenceData; f: Fmt }) {
  const t = useTheme();
  const l = d.left;
  const short = l.amount < 0;
  const label = short ? (d.isCurrent ? 'Short this month' : 'Short') : l.label;
  const line = d.isCurrent
    ? short
      ? 'Once the EMIs and bills still due are paid, this month needs more than came in.'
      : 'What stays with you once the EMIs and bills still due this month are paid.'
    : short
      ? 'This month spent more than came in.'
      : 'What stayed with you after spending and EMIs.';
  const commitNote = d.isCurrent ? `${f.fmt(l.emiPaid)} paid, ${f.fmt(l.stillDue)} still due` : 'EMIs paid';
  const commitHeard = d.isCurrent
    ? `minus EMIs and bills, ${f.spoken(l.commitments)}: ${f.spoken(l.emiPaid)} paid, ${f.spoken(l.stillDue)} still due`
    : `minus EMIs paid, ${f.spoken(l.commitments)}`;
  return (
    <Card style={{ gap: t.spacing.s3 }}>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${label}, ${f.spokenAmount(Math.abs(l.amount))}`}
        style={{ gap: 2 }}
      >
        <Text variant="subhead" tone={short ? 'danger' : 'secondary'} style={{ fontWeight: '600' }}>
          {label}
        </Text>
        <Amount paise={Math.abs(l.amount)} variant="largeTitle" direction={short ? 'neutral' : 'credit'} />
      </View>
      <Text variant="subhead" tone="secondary">
        {line}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
        <Figure label="Income" paise={l.income} heard={`Income, ${f.spoken(l.income)}`} />
        <Figure sign="−" label="Spent" paise={l.spent} heard={`minus Spent, ${f.spoken(l.spent)}`} />
        <Figure
          sign="−"
          label={d.isCurrent ? 'EMIs and bills' : 'EMIs'}
          paise={l.commitments}
          heard={commitHeard}
          note={commitNote}
        />
      </View>
      {l.unknownDue ? (
        <Text variant="caption" tone="tertiary">
          {`${l.unknownDue} ${l.unknownDue === 1 ? 'bill has' : 'bills have'} no fixed amount yet, so ${l.unknownDue === 1 ? "it isn't" : "they aren't"} counted.`}
        </Text>
      ) : null}
      {l.income === 0 ? (
        <Text variant="caption" tone="tertiary">
          No salary or income recorded this month. It counts as soon as the credit message comes in.
        </Text>
      ) : null}
    </Card>
  );
}

function InvestedCard({ d, f }: { d: IntelligenceData; f: Fmt }) {
  const t = useTheme();
  const inv = d.invested;
  const parts = [
    inv.category ? `${f.fmt(inv.category)} investments` : null,
    inv.sips ? `${f.fmt(inv.sips)} SIPs` : null,
    inv.goals ? `${f.fmt(inv.goals)} savings goals` : null,
  ].filter(Boolean);
  const heardParts = [
    inv.category ? `${f.spoken(inv.category)} investments` : null,
    inv.sips ? `${f.spoken(inv.sips)} SIPs` : null,
    inv.goals ? `${f.spoken(inv.goals)} savings goals` : null,
  ].filter(Boolean);
  const share = inv.pctOfIncome;
  return (
    <Card style={{ gap: t.spacing.s3 }}>
      <View
        accessible
        accessibilityLabel={`Invested and saved, ${f.spokenAmount(inv.total)}${share != null ? `, ${share} percent of income` : ''}${heardParts.length ? `. ${heardParts.join(', ')}` : ''}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}
      >
        <IconTile name="trending-up" color={t.colors.success} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="subhead" tone="secondary" style={{ fontWeight: '600' }}>
            Invested and saved
          </Text>
          <Amount paise={inv.total} variant="title2" direction={inv.total > 0 ? 'credit' : 'neutral'} />
        </View>
        {share != null ? (
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="headline">{`${share}%`}</Text>
            <Text variant="caption" tone="secondary">
              of income
            </Text>
          </View>
        ) : null}
      </View>
      {share != null ? (
        <ProgressBar value={share / 100} color={t.colors.success} label={`${share} percent of income put away`} />
      ) : null}
      <Text variant="footnote" tone="secondary">
        {inv.total > 0
          ? `${parts.join(' + ')}. Investments are also inside Spent.`
          : d.flow.income > 0
            ? `Nothing put away yet. Even 10% of income, ${f.fmt(Math.round(d.flow.income / 10))}, adds up over a year.`
            : 'Payments to Zerodha, Groww, SIPs and savings goals show here.'}
      </Text>
    </Card>
  );
}

function Compare({ d, f }: { d: IntelligenceData; f: Fmt }) {
  const t = useTheme();
  const prev = monthLabel(addMonths(d.month, -1), 'abbr');
  return (
    <>
      <IconHeader icon="swap-horizontal" title={`Compared with ${monthLabel(addMonths(d.month, -1))}`} />
      <Card style={{ gap: 0 }}>
        {d.compare.map((r, i) => (
          <View
            key={r.key}
            accessible
            accessibilityLabel={`${r.label}, ${f.spokenAmount(r.now)}. ${r.delta === 0 ? 'Same as' : `${r.delta > 0 ? 'Up' : 'Down'} ${r.pct != null ? `${Math.abs(r.pct)} percent` : f.spoken(Math.abs(r.delta))} on`} ${prev}, which was ${f.spoken(r.prev)}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: t.spacing.s3,
              minHeight: 52,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: t.colors.border,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="subhead">{r.label}</Text>
              <Text variant="caption" tone="tertiary">
                {`${prev}: ${f.fmt(r.prev)}`}
              </Text>
            </View>
            <Amount paise={r.now} variant="headline" />
            <View style={{ minWidth: 64, alignItems: 'flex-end' }}>
              <Delta delta={r.delta} pct={r.pct} better={r.better} fmt={f} />
            </View>
          </View>
        ))}
      </Card>
    </>
  );
}

export function Overview({ data: d, onOpenPlan }: { data: IntelligenceData; onOpenPlan: () => void }) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const f = makeFmt(privacy);
  const plan = usePlanAdviceData(d.isCurrent);
  const shown = { seen: detectAll(d.detect, f.fmt), heard: detectAll(d.detect, f.spoken) };
  if (!d.anyMonth)
    return (
      <>
        <SectionTitle title={`${monthLabel(d.month)} at a glance`} />
        <EmptyState
          icon="sparkles"
          title={`Nothing recorded in ${monthLabel(d.month)}`}
          line="Pick another month above, or paste bank messages for this one and it fills in by itself."
        />
      </>
    );
  const spotted = shown.seen.slice(0, SPOTTED_MAX);
  const planData = d.isCurrent ? (plan.data ?? null) : null;
  const todo = topAdvice(planData ? buildAdvice(planData, f.fmt) : null, shown.seen, spotted);
  const todoHeard = topAdvice(
    planData ? buildAdvice(planData, f.spoken) : null,
    shown.heard,
    shown.heard.slice(0, SPOTTED_MAX),
  );
  const heardOf = <T extends { id: string }>(list: T[], id: string, fallback: T) =>
    list.find((x) => x.id === id) ?? fallback;
  return (
    <View style={{ gap: t.spacing.s4 }}>
      <SectionTitle
        title={`${monthLabel(d.month)} at a glance`}
        line={d.isCurrent ? 'Worked out from your entries so far this month.' : 'The month as it ended.'}
      />
      <Hero d={d} f={f} />
      <InvestedCard d={d} f={f} />
      <Compare d={d} f={f} />
      <IconHeader icon="eye" title="Spotted" />
      {spotted.length ? (
        <View style={{ gap: t.spacing.s3 }}>
          {spotted.map((x) => (
            <FindingCard key={x.id} f={x} heard={heardOf(shown.heard, x.id, x)} fmt={f} />
          ))}
        </View>
      ) : (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <Icon name="checkmark-circle" size={24} tone="success" />
          <Text variant="subhead" tone="secondary" style={{ flex: 1 }}>
            Nothing unusual spotted. Spending looks like your normal months.
          </Text>
        </Card>
      )}
      {todo.length ? (
        <>
          <IconHeader icon="bulb" title="What to do" />
          <View style={{ gap: t.spacing.s3 }}>
            {todo.map((a) => (
              <AdviceItemCard key={a.id} a={a} heard={heardOf(todoHeard, a.id, a)} fmt={f} onOpenPlan={onOpenPlan} />
            ))}
          </View>
        </>
      ) : null}
      <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
        Worked out on this phone from your entries. Nothing is sent anywhere.
      </Text>
    </View>
  );
}
