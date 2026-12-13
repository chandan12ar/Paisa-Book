import { useMemo } from 'react';

import { monthLabel } from '../../core/dates';
import type { CategoryRow } from '../../data/repos/categories';
import { Donut, type DonutSlice } from '../../ui/charts';
import { Card, SectionHeader, Text } from '../../ui/components';
import { categoryIconName } from '../../ui/icons';
import { useTheme } from '../../ui/theme';
import { foldCategories } from './summary';

/**
 * "Where it went": the month's spend by category as a donut with a legend (top 5 and Other). Each slice keeps
 * its category's own colour and icon. Tapping a legend row calls onOpenCategory with the category id
 * (null for uncategorised or Other).
 */
export function WhereItWent({
  month,
  byCategory,
  categories,
  onOpenCategory,
  onSeeAll,
}: {
  month: string;
  byCategory: { categoryId: string | null; amount: number }[];
  categories: Map<string, CategoryRow>;
  onOpenCategory: (categoryId: string | null) => void;
  onSeeAll: () => void;
}) {
  const t = useTheme();
  const slices = useMemo<DonutSlice[]>(
    () =>
      foldCategories(byCategory, 6).map((c) => {
        if (c.key === 'other')
          return {
            key: c.key,
            label: `Other (${c.folded ?? 0} more)`,
            value: c.amount,
            color: t.colors.seriesMuted,
            icon: 'ellipsis-horizontal',
          };
        const cat = c.categoryId ? categories.get(c.categoryId) : undefined;
        return {
          key: c.key,
          label: cat?.name ?? 'Uncategorised',
          value: c.amount,
          color: cat?.color ?? t.colors.text3,
          icon: categoryIconName(cat ?? null),
        };
      }),
    [byCategory, categories, t.colors.seriesMuted, t.colors.text3],
  );
  const name = monthLabel(month, 'long').split(' ')[0]!;
  if (slices.length === 0) return null;
  return (
    <>
      <SectionHeader title="Where it went" action={{ label: 'See all', onPress: onSeeAll }} />
      <Card style={{ gap: t.spacing.s3 }}>
        <Text variant="headline" accessibilityRole="header">{`Where your money went in ${name}`}</Text>
        <Donut
          slices={slices}
          size={170}
          thickness={22}
          centerLabel="Spent"
          onPressRow={(key) => onOpenCategory(key === 'other' || key === 'uncategorised' ? null : key)}
        />
      </Card>
    </>
  );
}
