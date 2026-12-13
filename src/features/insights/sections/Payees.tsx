/** Payees: the shops and services the month's money went to, ranked, with visits and the average per visit. */
import { View } from 'react-native';

import { monthLabel } from '../../../core/dates';
import { useUiStore } from '../../../state/ui-store';
import { Card, EmptyState, Text } from '../../../ui/components';
import { IconTile } from '../../../ui/icons';
import { useTheme } from '../../../ui/theme';
import { makeFmt } from '../fmt';
import type { IntelligenceData } from '../load';
import { IconHeader, SectionTitle } from '../parts';

export function Payees({ data: d }: { data: IntelligenceData }) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const f = makeFmt(privacy);
  const title = `Where you paid most in ${monthLabel(d.month)}`;
  const { rows, mostOften } = d.payees;
  if (!rows.length)
    return (
      <>
        <SectionTitle title={title} />
        <EmptyState
          icon="storefront"
          title="No shops or services yet"
          line="Payments to shops, apps and services this month show here, ranked by how much went to each."
        />
      </>
    );
  const top = rows[0]!.amount;
  const shown = rows.reduce((s, r) => s + r.amount, 0);
  return (
    <View style={{ gap: t.spacing.s4 }}>
      <SectionTitle
        title={title}
        line={`Your top ${rows.length} ${rows.length === 1 ? 'payee' : 'payees'} took ${f.fmt(shown)}${d.ins.spent > 0 ? `, ${Math.round((shown * 100) / d.ins.spent)}% of the month's spending` : ''}.`}
      />
      {mostOften ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile name="repeat" color={t.colors.series[1]} size={40} />
          <Text
            variant="subhead"
            style={{ flex: 1 }}
            accessibilityLabel={`You paid ${mostOften.name} ${mostOften.count} times this month, about ${f.spoken(mostOften.average)} a visit, ${f.spoken(mostOften.amount)} in all.`}
          >
            {`You paid ${mostOften.name} ${mostOften.count} times this month, about ${f.fmt(mostOften.average)} a visit, ${f.fmt(mostOften.amount)} in all.`}
          </Text>
        </Card>
      ) : null}
      <IconHeader icon="podium" title="Ranked by amount" />
      <Card style={{ gap: 0 }}>
        {rows.map((r, i) => (
          <View
            key={r.key}
            accessible
            accessibilityLabel={`Number ${i + 1}, ${r.name}: ${f.spokenAmount(r.amount)}, ${r.count} ${r.count === 1 ? 'visit' : 'visits'}, average ${f.spoken(r.average)}`}
            style={{
              gap: 6,
              paddingVertical: t.spacing.s3,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: t.colors.border,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
              <Text
                variant="footnote"
                tone="tertiary"
                style={{ width: 18, textAlign: 'right', fontVariant: ['tabular-nums'] }}
              >
                {i + 1}
              </Text>
              <IconTile name="storefront" color={t.colors.series[0]} size={36} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="subhead" numberOfLines={1}>
                  {r.name}
                </Text>
                <Text variant="caption" tone="secondary">
                  {`${r.count} ${r.count === 1 ? 'visit' : 'visits'} · avg ${f.fmt(r.average)}`}
                </Text>
              </View>
              <Text variant="subhead" style={{ fontVariant: ['tabular-nums'] }}>
                {f.fmt(r.amount)}
              </Text>
            </View>
            <View
              style={{
                height: 6,
                borderRadius: 3,
                backgroundColor: t.colors.surface2,
                overflow: 'hidden',
                marginLeft: 66,
              }}
            >
              <View
                style={{
                  width: `${Math.max(2, (r.amount / top) * 100)}%`,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: t.colors.series[0],
                }}
              />
            </View>
          </View>
        ))}
      </Card>
    </View>
  );
}
