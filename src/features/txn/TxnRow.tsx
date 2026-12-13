import { memo } from 'react';
import { Pressable, View } from 'react-native';

import { KIND_LABELS, PAY_METHOD_LABELS } from '../../core/format';
import { spokenINR } from '../../core/money';
import type { AccountView } from '../../data/repos/accounts';
import type { CategoryRow } from '../../data/repos/categories';
import type { TxnView } from '../../data/repos/transactions';
import { useUiStore } from '../../state/ui-store';
import { Amount, Text } from '../../ui/components';
import { CategoryIcon, Icon, IconTile } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

export function txnTitle(t: TxnView, cat?: CategoryRow | null): string {
  return t.merchantName ?? t.note ?? cat?.name ?? KIND_LABELS[t.kind] ?? 'Transaction';
}

interface Props {
  txn: TxnView;
  category?: CategoryRow | null;
  account?: AccountView | null;
  onPress: (id: string) => void;
  onLongPress?: (id: string) => void;
  /** undefined = not in select mode. */
  selected?: boolean;
}

/** One ledger line. Memoised; the parent passes a stable onPress (no inline closures in rows). */
export const TxnRow = memo(function TxnRow({ txn, category, account, onPress, onLongPress, selected }: Props) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const title = txnTitle(txn, category);
  const special = txn.kind !== 'expense' && txn.kind !== 'income' ? KIND_LABELS[txn.kind] : null;
  const parts = [
    special ?? category?.name ?? 'Uncategorised',
    account?.label,
    txn.time,
    PAY_METHOD_LABELS[txn.payMethod],
  ].filter(Boolean);
  const review = txn.reviewStatus === 'needs_review';
  const label = `${title}, ${txn.direction === 'credit' ? 'received' : 'spent'} ${privacy ? 'amount hidden' : spokenINR(txn.amount)}, ${parts.join(', ')}${review ? ', needs review' : ''}`;
  return (
    <Pressable
      onPress={() => onPress(txn.id)}
      onLongPress={onLongPress ? () => onLongPress(txn.id) : undefined}
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.s3,
        minHeight: 64,
        paddingVertical: t.spacing.s2,
        paddingHorizontal: t.spacing.s4,
        backgroundColor: pressed || selected ? t.colors.surface2 : 'transparent',
      })}
    >
      {selected !== undefined ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 2,
            borderColor: selected ? t.colors.primaryFill : t.colors.text3,
            backgroundColor: selected ? t.colors.primaryFill : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {selected ? <Icon name="checkmark" size={16} tone="onPrimary" /> : null}
        </View>
      ) : null}
      {category ? (
        <CategoryIcon category={category} size={40} />
      ) : (
        <IconTile
          name={txn.kind === 'transfer' ? 'swap-horizontal' : txn.direction === 'credit' ? 'arrow-down-circle' : 'help-circle'}
          color={txn.direction === 'credit' ? t.colors.success : t.colors.text3}
          size={40}
        />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="callout" numberOfLines={1} style={{ fontWeight: '600' }}>
          {title}
        </Text>
        <Text variant="footnote" tone="secondary" numberOfLines={2}>
          {parts.join(' · ')}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Amount
          paise={txn.amount}
          direction={txn.direction === 'credit' ? 'credit' : 'neutral'}
          signed
          variant="callout"
        />
        {review ? (
          <Text variant="caption" tone="warning">
            Check
          </Text>
        ) : txn.excludedFromSpend ? (
          <Text variant="caption" tone="tertiary">
            Not spend
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
});
