/** People: who the month's spending was for, and money to and from people with what is still open. */
import { router } from 'expo-router';
import { View } from 'react-native';

import { monthLabel } from '../../../core/dates';
import { anyTagged, type WhoKey } from '../../../core/insights/for-whom';
import { FOR_WHOM_LABELS } from '../../../core/quicktag/for-whom';
import { useUiStore } from '../../../state/ui-store';
import { Donut, type DonutSlice } from '../../../ui/charts';
import { Card, EmptyState, Text } from '../../../ui/components';
import { FOR_WHOM_ICON, Icon, IconTile } from '../../../ui/icons';
import { useTheme } from '../../../ui/theme';
import { makeFmt } from '../fmt';
import type { IntelligenceData } from '../load';
import { CardLink, IconHeader, SectionTitle } from '../parts';

const WHO_LABEL = (w: WhoKey) => (w === 'untagged' ? 'Not tagged' : FOR_WHOM_LABELS[w]);

export function People({ data: d }: { data: IntelligenceData }) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const f = makeFmt(privacy);
  const title = `Money with people in ${monthLabel(d.month)}`;
  // Non-category series take the fixed series colours in order; "not tagged" is the muted one.
  const whoColour: Record<WhoKey, string> = {
    self: t.colors.series[0]!,
    family: t.colors.series[1]!,
    friends: t.colors.series[2]!,
    other: t.colors.series[3]!,
    untagged: t.colors.seriesMuted,
  };
  const tagged = anyTagged(d.ins.byWho);
  const rows = d.people;
  if (!tagged && !rows.length)
    return (
      <>
        <SectionTitle title={title} />
        <EmptyState
          icon="people"
          title="Nobody here yet"
          line="UPI payments to people, money you lend or borrow, and payments you tag as Family or Friends show here."
          primary={{ label: 'Record money lent or borrowed', onPress: () => router.push('/money') }}
        />
      </>
    );
  const slices: DonutSlice[] = d.ins.byWho.map((s) => ({
    key: s.who,
    label: WHO_LABEL(s.who),
    value: s.amount,
    color: whoColour[s.who],
    icon: FOR_WHOM_ICON[s.who],
  }));
  const owedToYou = rows.reduce((s, r) => s + r.owesYou, 0);
  const youOwe = rows.reduce((s, r) => s + r.youOwe, 0);
  return (
    <View style={{ gap: t.spacing.s4 }}>
      <SectionTitle title={title} line="Who your spending was for, and money that moved between you and people." />
      <IconHeader icon="person" title="Who it was for" />
      {tagged ? (
        <Card style={{ gap: t.spacing.s3 }}>
          <Donut slices={slices} centerLabel="Spent" />
          <Text variant="caption" tone="tertiary">
            From the Self, Family, Friends or Other tag on each payment.
          </Text>
        </Card>
      ) : (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile name="help-circle" color={t.colors.seriesMuted} size={36} />
          <Text variant="subhead" tone="secondary" style={{ flex: 1 }}>
            Nothing tagged this month. Tag payments as Self, Family, Friends or Other when Paisa Book asks, and the
            split shows here.
          </Text>
        </Card>
      )}
      {owedToYou > 0 || youOwe > 0 ? (
        <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
          <Total label="People owe you" paise={owedToYou} good f={f} />
          <Total label="You owe" paise={youOwe} f={f} />
        </View>
      ) : null}
      {rows.length ? (
        <>
          <IconHeader icon="people" title="Person by person" />
          <Card style={{ gap: 0 }}>
            {rows.map((r, i) => {
              const parts = [
                r.paid ? `Paid ${f.fmt(r.paid)}` : null,
                r.received ? `got ${f.fmt(r.received)}` : null,
                r.owesYou ? `owes you ${f.fmt(r.owesYou)}` : null,
                r.youOwe ? `you owe ${f.fmt(r.youOwe)}` : null,
              ].filter(Boolean);
              const heard = [
                r.paid ? `paid ${f.spoken(r.paid)}` : null,
                r.received ? `got ${f.spoken(r.received)}` : null,
                r.owesYou ? `owes you ${f.spoken(r.owesYou)}` : null,
                r.youOwe ? `you owe ${f.spoken(r.youOwe)}` : null,
              ].filter(Boolean);
              const moved = r.paid || r.received;
              return (
                <View
                  key={r.key}
                  accessible
                  accessibilityLabel={`${r.name}: ${heard.join(', ')}${moved ? `. Net this month ${r.net >= 0 ? 'in' : 'out'} ${f.spoken(Math.abs(r.net))}` : ''}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: t.spacing.s3,
                    minHeight: 56,
                    paddingVertical: t.spacing.s2,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: t.colors.border,
                  }}
                >
                  <IconTile name="person" color={t.colors.series[2]} size={36} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="subhead" numberOfLines={1}>
                      {r.name}
                    </Text>
                    <Text variant="caption" tone="secondary" numberOfLines={2}>
                      {parts.join(' · ').replace(/^./, (c) => c.toUpperCase())}
                    </Text>
                  </View>
                  {moved ? (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text
                        variant="subhead"
                        tone={r.net >= 0 ? 'success' : 'primary'}
                        style={{ fontVariant: ['tabular-nums'] }}
                      >
                        {`${r.net >= 0 ? '+' : '−'}${f.fmt(Math.abs(r.net))}`}
                      </Text>
                      <Text variant="caption" tone="tertiary">
                        net
                      </Text>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Card>
        </>
      ) : null}
      <CardLink label="Open Money" onPress={() => router.push('/money')} hint="Lent, borrowed and repayments" />
    </View>
  );
}

function Total({
  label,
  paise,
  good,
  f,
}: {
  label: string;
  paise: number;
  good?: boolean;
  f: ReturnType<typeof makeFmt>;
}) {
  const t = useTheme();
  return (
    <Card style={{ flex: 1, gap: 4 }}>
      <View accessible accessibilityLabel={`${label}, ${f.spokenAmount(paise)}`} style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name={good ? 'arrow-down' : 'arrow-up'} size={14} color={good ? t.colors.success : t.colors.warning} />
          <Text variant="caption" tone="secondary" style={{ fontWeight: '600' }}>
            {label}
          </Text>
        </View>
        <Text
          variant="headline"
          tone={good && paise > 0 ? 'success' : 'primary'}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {f.fmt(paise)}
        </Text>
      </View>
    </Card>
  );
}
