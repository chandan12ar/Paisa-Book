/** Spending: where the month's money went, by category, with the change on last month and any limit. */
import { Pressable, View } from 'react-native';

import { monthLabel } from '../../../core/dates';
import { addMonths } from '../../../core/emi/schedule';
import { changePct } from '../../../core/insights/compute';
import { useUiStore } from '../../../state/ui-store';
import { Donut, foldSlices, type DonutSlice } from '../../../ui/charts';
import { Card, EmptyState, ProgressBar, Text } from '../../../ui/components';
import { categoryIconName, Icon, IconTile } from '../../../ui/icons';
import { useTheme } from '../../../ui/theme';
import { makeFmt } from '../fmt';
import type { CategoryLite, IntelligenceData } from '../load';
import { IconHeader, openEntries, SectionTitle } from '../parts';

/** Slices past this many fold into "Other" (data viz rules). */
const MAX_SLICES = 6;
const OTHER_KEY = '__others';

export function Spending({ data: d }: { data: IntelligenceData }) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const f = makeFmt(privacy);
  const title = `Where your money went in ${monthLabel(d.month)}`;
  const byId = new Map(d.categories.map((c) => [c.id, c]));
  const cats = d.ins.byCategory;
  if (!cats.length)
    return (
      <>
        <SectionTitle title={title} />
        <EmptyState
          icon="pie-chart"
          title="No spending in this month"
          line="Pick another month above. Spending shows here by category as entries come in."
        />
      </>
    );
  const name = (id: string) => (id === 'none' ? 'Uncategorised' : (byId.get(id)?.name ?? 'Uncategorised'));
  const colour = (id: string) => byId.get(id)?.color ?? t.colors.seriesMuted;
  const icon = (id: string) => (id === 'none' ? 'help-circle' : categoryIconName(byId.get(id) ?? { id }));
  const total = cats.reduce((s, c) => s + c.amount, 0);
  const slices: DonutSlice[] = foldSlices(
    cats.map((c) => ({ key: c.key, label: name(c.key), value: c.amount, color: colour(c.key), icon: icon(c.key) })),
    MAX_SLICES,
    (rest) => ({
      key: OTHER_KEY,
      label: `Other (${rest.length})`,
      value: rest.reduce((s, r) => s + r.value, 0),
      color: t.colors.seriesMuted,
      icon: 'ellipsis-horizontal',
    }),
  );
  const prevName = monthLabel(addMonths(d.month, -1), 'abbr');
  return (
    <View style={{ gap: t.spacing.s4 }}>
      <SectionTitle
        title={title}
        line={`${f.fmt(total)} across ${cats.length} ${cats.length === 1 ? 'category' : 'categories'}.`}
      />
      <Card style={{ gap: t.spacing.s3 }}>
        <Donut
          slices={slices}
          centerLabel="Spent"
          onPressRow={(k) => (k !== OTHER_KEY && k !== 'none' ? openEntries(k) : undefined)}
        />
        <Text variant="caption" tone="tertiary">
          Tap a category to see its entries.
        </Text>
      </Card>
      <IconHeader icon="list" title="Every category" />
      <Card style={{ gap: 0 }}>
        {cats.map((c, i) => (
          <CategoryLine
            key={c.key}
            first={i === 0}
            cat={byId.get(c.key)}
            id={c.key}
            name={name(c.key)}
            icon={icon(c.key)}
            color={colour(c.key)}
            amount={c.amount}
            prev={c.prev}
            count={c.count}
            share={total > 0 ? Math.round((c.amount * 100) / total) : 0}
            prevName={prevName}
            f={f}
          />
        ))}
      </Card>
    </View>
  );
}

function CategoryLine({
  first,
  cat,
  id,
  name,
  icon,
  color,
  amount,
  prev,
  count,
  share,
  prevName,
  f,
}: {
  first: boolean;
  cat: CategoryLite | undefined;
  id: string;
  name: string;
  icon: string;
  color: string;
  amount: number;
  prev: number;
  count: number;
  share: number;
  prevName: string;
  f: ReturnType<typeof makeFmt>;
}) {
  const t = useTheme();
  const pct = changePct(amount, prev);
  const limit = cat?.monthlyLimit ?? null;
  const change =
    pct == null
      ? prev === 0
        ? `new this month`
        : ''
      : pct === 0
        ? `same as ${prevName}`
        : `${pct > 0 ? 'up' : 'down'} ${Math.abs(pct)}% on ${prevName}`;
  const meta = [`${share}%`, `${count} ${count === 1 ? 'entry' : 'entries'}`, change].filter(Boolean).join(' · ');
  const over = limit != null && amount > limit;
  const openable = id !== 'none';
  return (
    <Pressable
      onPress={openable ? () => openEntries(id) : undefined}
      disabled={!openable}
      accessibilityRole={openable ? 'button' : undefined}
      accessibilityLabel={`${name}, ${f.spokenAmount(amount)}, ${meta}${limit != null ? `, ${f.spoken(amount)} of ${f.spoken(limit)} limit${over ? ', over the limit' : ''}` : ''}`}
      style={({ pressed }) => ({
        gap: 6,
        paddingVertical: t.spacing.s3,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: t.colors.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
        <IconTile name={icon} color={color} size={36} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="subhead" numberOfLines={1}>
            {name}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {pct != null && pct !== 0 ? (
              <Icon
                name={pct > 0 ? 'arrow-up' : 'arrow-down'}
                size={12}
                color={pct > 0 ? t.colors.warning : t.colors.success}
              />
            ) : null}
            <Text variant="caption" tone="secondary" numberOfLines={2} style={{ flex: 1 }}>
              {meta}
            </Text>
          </View>
        </View>
        <Text variant="subhead" style={{ fontVariant: ['tabular-nums'] }}>
          {f.fmt(amount)}
        </Text>
        {openable ? <Icon name="chevron-forward" size={16} tone="tertiary" /> : null}
      </View>
      {/* Share of the month, in the category's own colour. */}
      <View
        style={{ height: 6, borderRadius: 3, backgroundColor: t.colors.surface2, overflow: 'hidden', marginLeft: 48 }}
      >
        <View style={{ width: `${Math.max(2, share)}%`, height: 6, borderRadius: 3, backgroundColor: color }} />
      </View>
      {limit != null ? (
        <View style={{ gap: 4, marginLeft: 48 }}>
          <ProgressBar
            value={limit > 0 ? amount / limit : 0}
            color={over ? t.colors.danger : t.colors.primary}
            label={`${name} limit used`}
          />
          <Text variant="caption" tone={over ? 'danger' : 'tertiary'}>
            {over
              ? `${f.fmt(amount - limit)} over the ${f.fmt(limit)} limit`
              : `${f.fmt(amount)} of ${f.fmt(limit)} limit`}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
