import { Pressable, View } from 'react-native';

import { dayLabel } from '../../core/format';
import { spokenINR } from '../../core/money';
import type { AccountView } from '../../data/repos/accounts';
import type { HomeDue } from '../../data/services/home';
import { useUiStore } from '../../state/ui-store';
import { Amount, Card, SectionHeader, Text } from '../../ui/components';
import { Icon, IconTile } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

/** EMIs and bills still to pay, soonest first. Each row opens its EMI. Renders nothing when there are none. */
export function UpcomingCard({
  items,
  today,
  accounts,
  onOpen,
  onSeeAll,
}: {
  items: HomeDue[];
  today: string;
  accounts: Map<string, AccountView>;
  onOpen: (obligationId: string) => void;
  onSeeAll: () => void;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  if (items.length === 0) return null;
  return (
    <>
      <SectionHeader title="Coming up" action={{ label: 'All EMIs', onPress: onSeeAll }} />
      <Card style={{ paddingHorizontal: 0, paddingVertical: t.spacing.s1, gap: 0 }}>
        {items.map((n, i) => {
          const overdue = n.dueDate < today;
          const account = n.accountId ? accounts.get(n.accountId)?.label : undefined;
          const when = overdue ? `Overdue since ${dayLabel(n.dueDate)}` : dayLabel(n.dueDate);
          const sub = [when, account].filter(Boolean).join(' · ');
          return (
            <Pressable
              key={n.id}
              onPress={() => onOpen(n.obligationId)}
              accessibilityRole="button"
              accessibilityLabel={`${n.name}, ${overdue ? 'overdue, was due' : 'due'} ${dayLabel(n.dueDate)}${
                n.amount != null ? `, ${privacy ? 'amount hidden' : spokenINR(n.amount)}` : ', no amount set'
              }${account ? `, from ${account}` : ''}`}
              accessibilityHint="Opens the EMI"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: t.spacing.s3,
                minHeight: 60,
                paddingHorizontal: t.spacing.s4,
                paddingVertical: t.spacing.s2,
                backgroundColor: pressed ? t.colors.surface2 : 'transparent',
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: t.colors.border,
              })}
            >
              <IconTile name="receipt" color={overdue ? t.colors.danger : t.colors.primary} size={36} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="callout" numberOfLines={1}>
                  {n.name}
                </Text>
                <Text variant="footnote" tone={overdue ? 'danger' : 'secondary'} numberOfLines={1}>
                  {sub}
                </Text>
              </View>
              {n.amount != null ? (
                <Amount paise={n.amount} variant="callout" />
              ) : (
                <Text variant="footnote" tone="tertiary">
                  No amount
                </Text>
              )}
              <Icon name="chevron-forward" size={16} tone="tertiary" />
            </Pressable>
          );
        })}
      </Card>
    </>
  );
}
