import { Pressable, View } from 'react-native';

import type { CategoryChange } from '../../core/dashboard';
import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import type { CategoryRow } from '../../data/repos/categories';
import { useUiStore } from '../../state/ui-store';
import { Eyebrow, Text } from '../../ui/components';
import { CategoryIcon, Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

/**
 * Where it went, against last month: one row per category with its icon, amount, a bar scaled to the
 * biggest category, and the change from last month (up in warning, down in green). Tapping a row opens it.
 */
export function ChangeBars({
  rows,
  categories,
  prevName,
  onOpen,
}: {
  rows: CategoryChange[];
  categories: Map<string, CategoryRow>;
  prevName: string;
  onOpen: (categoryId: string | null) => void;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const max = rows.reduce((m, r) => Math.max(m, r.now, r.prev), 0);
  if (!rows.length) return null;
  return (
    <View
      style={{
        backgroundColor: t.colors.surface,
        borderRadius: t.radius.r4,
        borderWidth: 1,
        borderColor: t.colors.border,
        padding: t.spacing.s4,
        gap: t.spacing.s3,
      }}
    >
      <Eyebrow
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ width: 2, height: 10, borderRadius: 1, backgroundColor: t.colors.gold }} />
            <Text variant="caption" tone="tertiary">
              {prevName}
            </Text>
          </View>
        }
      >
        Where it went
      </Eyebrow>
      {rows.map((r) => {
        const cat = r.categoryId ? categories.get(r.categoryId) : undefined;
        const name = cat?.name ?? 'Uncategorised';
        const color = cat?.color ?? t.colors.text3;
        const up = r.pct != null && r.pct > 0;
        const down = r.pct != null && r.pct < 0;
        const pctText =
          r.pct == null ? 'New' : r.pct === 0 ? '0%' : `${Math.abs(r.pct) > 999 ? '999+' : Math.abs(r.pct)}%`;
        const pctColor =
          r.pct == null ? t.colors.text3 : up ? t.colors.warning : down ? t.colors.success : t.colors.text3;
        return (
          <Pressable
            key={r.categoryId ?? 'none'}
            onPress={() => onOpen(r.categoryId)}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${privacy ? 'amount hidden' : spokenINR(r.now)}${
              r.pct == null
                ? `, nothing in ${prevName}`
                : `, ${Math.abs(r.pct)} percent ${up ? 'more' : 'less'} than ${prevName}`
            }`}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: t.spacing.s3,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <CategoryIcon category={cat ?? null} size={32} />
            <View style={{ flex: 1, gap: 5 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: t.spacing.s2 }}>
                <Text variant="subhead" numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
                  {name}
                </Text>
                <Text variant="subhead" style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                  {privacy ? MASKED_AMOUNT : formatINR(r.now)}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
                <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: t.colors.surface3 }}>
                  <View
                    style={{
                      width: `${max > 0 ? Math.max(3, (r.now / max) * 100) : 0}%`,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: color,
                    }}
                  />
                  {r.prev > 0 && max > 0 ? (
                    // Last month's amount, as a thin gold tick on the same scale.
                    <View
                      style={{
                        position: 'absolute',
                        left: `${Math.min(100, (r.prev / max) * 100)}%`,
                        top: -3,
                        width: 2,
                        height: 14,
                        marginLeft: -1,
                        borderRadius: 1,
                        backgroundColor: t.colors.gold,
                      }}
                    />
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 48, justifyContent: 'flex-end' }}>
                  {up || down ? <Icon name={up ? 'arrow-up' : 'arrow-down'} size={11} color={pctColor} /> : null}
                  <Text variant="caption" style={{ color: pctColor, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                    {pctText}
                  </Text>
                </View>
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
