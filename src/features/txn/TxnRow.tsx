import { memo } from 'react';
import { Pressable, View } from 'react-native';

import { KIND_LABELS, PAY_METHOD_LABELS } from '../../core/format';
import { spokenINR } from '../../core/money';
import { FOR_WHOM_LABELS } from '../../core/quicktag/for-whom';
import type { AccountView } from '../../data/repos/accounts';
import type { CategoryRow } from '../../data/repos/categories';
import type { TxnView } from '../../data/repos/transactions';
import { useUiStore } from '../../state/ui-store';
import { Amount, Text } from '../../ui/components';
import { CategoryIcon, FOR_WHOM_ICON, Icon, IconTile } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

export function txnTitle(t: TxnView, cat?: CategoryRow | null): string {
  return t.merchantName ?? t.note ?? cat?.name ?? KIND_LABELS[t.kind] ?? 'Transaction';
}

/** "Food · ICICI ··0042 · 15:39": what, from where, when. Special kinds (EMI, transfer…) replace the category. */
export function txnMetaLine(t: TxnView, cat?: CategoryRow | null, account?: AccountView | null): string {
  const special = t.kind !== 'expense' && t.kind !== 'income' ? KIND_LABELS[t.kind] : null;
  return [special ?? cat?.name ?? 'Uncategorised', account?.label, t.time].filter(Boolean).join(' · ');
}

/** Everything VoiceOver reads for a row, in one sentence. */
export function txnAccessibilityLabel(
  t: TxnView,
  cat: CategoryRow | null | undefined,
  account: AccountView | null | undefined,
  privacy: boolean,
): string {
  const title = txnTitle(t, cat);
  const special = t.kind !== 'expense' && t.kind !== 'income' ? KIND_LABELS[t.kind] : null;
  const parts = [
    special ?? cat?.name ?? 'Uncategorised',
    account?.label,
    t.time,
    PAY_METHOD_LABELS[t.payMethod],
  ].filter(Boolean);
  const money = privacy ? 'amount hidden' : spokenINR(t.amount);
  const extras = [
    t.forWhom ? `for ${FOR_WHOM_LABELS[t.forWhom]}` : null,
    t.reviewStatus === 'needs_review' ? 'needs review' : null,
    t.excludedFromSpend && t.reviewStatus !== 'needs_review' ? 'not counted as spending' : null,
  ].filter(Boolean);
  return `${title}, ${t.direction === 'credit' ? 'received' : 'spent'} ${money}, ${parts.join(', ')}${
    extras.length ? `, ${extras.join(', ')}` : ''
  }`;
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

function Pill({ label, color }: { label: string; color: string }) {
  const t = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: t.radius.pill,
        backgroundColor: `${color}22`,
      }}
    >
      <Text variant="caption" style={{ color, fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

/** One ledger line. Memoised; the parent passes a stable onPress (no inline closures in rows). */
export const TxnRow = memo(function TxnRow({ txn, category, account, onPress, onLongPress, selected }: Props) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const title = txnTitle(txn, category);
  const meta = txnMetaLine(txn, category, account);
  const review = txn.reviewStatus === 'needs_review';
  const notSpend = !review && txn.excludedFromSpend;
  const whoIcon = txn.forWhom ? FOR_WHOM_ICON[txn.forWhom] : undefined;
  const label = txnAccessibilityLabel(txn, category, account, privacy);
  return (
    <Pressable
      testID={`txn-row-${txn.id}`}
      onPress={() => onPress(txn.id)}
      onLongPress={onLongPress ? () => onLongPress(txn.id) : undefined}
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      accessibilityLabel={label}
      accessibilityHint={selected === undefined && onLongPress ? 'Touch and hold to select' : undefined}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.s3,
        minHeight: 64,
        paddingVertical: t.spacing.s2,
        paddingHorizontal: t.spacing.s4,
        backgroundColor: selected ? `${t.colors.primaryFill}1F` : pressed ? t.colors.surface2 : 'transparent',
      })}
    >
      {selected !== undefined ? (
        <View testID={selected ? 'txn-row-checked' : 'txn-row-unchecked'}>
          <Icon
            name={selected ? 'checkmark-circle' : 'ellipse-outline'}
            size={24}
            color={selected ? t.colors.primaryFill : t.colors.text3}
          />
        </View>
      ) : null}
      {category ? (
        <CategoryIcon category={category} size={40} />
      ) : (
        <IconTile
          name={
            txn.kind === 'transfer'
              ? 'swap-horizontal'
              : txn.direction === 'credit'
                ? 'arrow-down-circle'
                : 'help-circle'
          }
          color={txn.direction === 'credit' ? t.colors.success : t.colors.text3}
          size={40}
        />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="footnote" tone="secondary" numberOfLines={1}>
          {meta}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Amount
          paise={txn.amount}
          direction={txn.direction === 'credit' ? 'credit' : 'neutral'}
          signed
          variant="headline"
        />
        {review || notSpend || whoIcon ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {whoIcon ? (
              <View testID="txn-row-for-whom">
                <Icon name={whoIcon} size={13} tone="tertiary" />
              </View>
            ) : null}
            {review ? <Pill label="Check" color={t.colors.warning} /> : null}
            {notSpend ? <Pill label="Not spend" color={t.colors.text3} /> : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
});
