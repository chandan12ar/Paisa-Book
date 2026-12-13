import { Pressable, View } from 'react-native';

import { dayLabel } from '../../core/format';
import { daysLeftLabel, reminderLevel, type Reminder } from '../../core/habits/reminders';
import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import type { AccountView } from '../../data/repos/accounts';
import type { HomeDue } from '../../data/services/home';
import { useUiStore } from '../../state/ui-store';
import { Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

const TYPE_WORD: Record<string, string> = { emi: 'EMI', bill: 'bill', subscription: 'subscription', rent: 'rent' };

/**
 * The reminder at the top of the Dashboard: the most pressing EMI or bill (overdue, or due within a week),
 * with how many days are left and the account it debits from. Up to two more follow as short rows.
 */
export function DueReminderCard({
  items,
  accounts,
  onOpen,
}: {
  items: Reminder<HomeDue>[];
  accounts: Map<string, AccountView>;
  onOpen: (obligationId: string) => void;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const top = items[0];
  if (!top) return null;
  const level = reminderLevel(top.daysLeft);
  const accent = level === 'overdue' ? t.colors.danger : level === 'soon' ? t.colors.gold : t.colors.primary;
  const account = top.accountId ? accounts.get(top.accountId)?.label : undefined;
  const word = TYPE_WORD[top.type] ?? 'payment';
  const amount = top.amount != null ? (privacy ? MASKED_AMOUNT : formatINR(top.amount)) : null;
  const title = amount ? `Pay ${amount} for ${top.name}` : `Pay ${top.name}`;
  const line = [
    `${word === 'EMI' ? 'EMI' : word[0]!.toUpperCase() + word.slice(1)} due ${dayLabel(top.dueDate)}`,
    account ? `debits from ${account}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const rest = items.slice(1, 3);

  return (
    <View
      testID="due-reminder"
      style={{
        borderRadius: t.radius.r4,
        borderWidth: 1,
        borderColor: accent,
        backgroundColor: t.colors.surface,
        overflow: 'hidden',
      }}
    >
      <Pressable
        onPress={() => onOpen(top.obligationId)}
        accessibilityRole="button"
        accessibilityLabel={`Reminder. ${top.name}, ${daysLeftLabel(top.daysLeft)}, due ${dayLabel(top.dueDate)}${
          top.amount != null ? `, ${privacy ? 'amount hidden' : spokenINR(top.amount)}` : ''
        }${account ? `, debits from ${account}` : ''}. Opens the ${word}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          gap: t.spacing.s3,
          padding: t.spacing.s4,
          alignItems: 'center',
          backgroundColor: pressed ? t.colors.surface2 : 'transparent',
        })}
      >
        <View
          style={{
            width: 46,
            height: 46,
            borderRadius: 23,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: level === 'overdue' ? t.colors.danger : t.colors.goldSoft,
          }}
        >
          <Icon
            name={level === 'overdue' ? 'alert' : 'notifications'}
            size={22}
            color={level === 'overdue' ? '#FFFFFF' : t.colors.goldText}
          />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" numberOfLines={2}>
            {title}
          </Text>
          <Text variant="footnote" tone="secondary" numberOfLines={2}>
            {line}
          </Text>
        </View>
        <View
          style={{
            paddingHorizontal: t.spacing.s2,
            paddingVertical: 4,
            borderRadius: 999,
            backgroundColor:
              level === 'overdue' ? t.colors.danger : level === 'soon' ? t.colors.gold : t.colors.primarySoft,
          }}
        >
          <Text
            variant="caption"
            style={{
              fontWeight: '700',
              color: level === 'overdue' ? '#FFFFFF' : level === 'soon' ? t.colors.onGold : t.colors.primary,
            }}
          >
            {daysLeftLabel(top.daysLeft)}
          </Text>
        </View>
      </Pressable>
      {rest.map((r) => (
        <Pressable
          key={r.id}
          onPress={() => onOpen(r.obligationId)}
          accessibilityRole="button"
          accessibilityLabel={`${r.name}, ${daysLeftLabel(r.daysLeft)}${r.amount != null && !privacy ? `, ${spokenINR(r.amount)}` : ''}`}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: t.spacing.s2,
            paddingHorizontal: t.spacing.s4,
            paddingVertical: t.spacing.s2,
            borderTopWidth: 1,
            borderTopColor: t.colors.border,
            backgroundColor: pressed ? t.colors.surface2 : 'transparent',
          })}
        >
          <Text variant="subhead" style={{ flex: 1 }} numberOfLines={1}>
            {r.name}
          </Text>
          <Text variant="footnote" tone={r.daysLeft < 0 ? 'danger' : 'secondary'}>
            {r.amount != null ? `${privacy ? MASKED_AMOUNT : formatINR(r.amount)} · ` : ''}
            {daysLeftLabel(r.daysLeft)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
