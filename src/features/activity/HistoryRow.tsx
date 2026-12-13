import { memo } from 'react';
import { Pressable, View } from 'react-native';

import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { FOR_WHOM_LABELS } from '../../core/quicktag/for-whom';
import type { CategoryRow } from '../../data/repos/categories';
import type { TxnView } from '../../data/repos/transactions';
import { useUiStore } from '../../state/ui-store';
import { Text } from '../../ui/components';
import { AMOUNT_MAX_SCALE } from '../../ui/theme/type';
import { CategoryIcon, FOR_WHOM_ICON, Icon, IconTile } from '../../ui/icons';
import { useTheme } from '../../ui/theme';
import { historyDetail, historyTitle } from './historyLabels';

interface Props {
  txn: TxnView;
  category?: CategoryRow | null;
  onPress: (id: string) => void;
  onDelete: (txn: TxnView, title: string) => void;
  onLongPress?: (id: string) => void;
  /** undefined = not in select mode. */
  selected?: boolean;
}

/** One entry as a rounded card: icon, what and where from, amount, and a delete button. */
export const HistoryRow = memo(function HistoryRow({ txn, category, onPress, onDelete, onLongPress, selected }: Props) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const title = historyTitle(txn, category);
  const detail = historyDetail(txn, category);
  const credit = txn.direction === 'credit';
  const review = txn.reviewStatus === 'needs_review';
  const notSpend = !review && txn.excludedFromSpend;
  const whoIcon = txn.forWhom ? FOR_WHOM_ICON[txn.forWhom] : undefined;
  const amountText = privacy ? MASKED_AMOUNT : formatINR(txn.amount, { signed: credit });
  const spoken = privacy ? 'amount hidden' : spokenINR(txn.amount);
  const extras = [
    txn.forWhom ? `for ${FOR_WHOM_LABELS[txn.forWhom]}` : null,
    review ? 'needs review' : null,
    notSpend ? 'not counted as spending' : null,
  ].filter(Boolean);
  const label = [title, `${credit ? 'received' : 'spent'} ${spoken}`, detail, txn.time, ...extras]
    .filter(Boolean)
    .join(', ');
  const selecting = selected !== undefined;

  return (
    <View style={{ paddingHorizontal: t.spacing.s4, paddingBottom: t.spacing.s2 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: selected ? `${t.colors.primaryFill}1F` : t.colors.surface,
          borderRadius: t.radius.r3,
          borderWidth: 1,
          borderColor: selected ? t.colors.primary : t.colors.border,
          overflow: 'hidden',
        }}
      >
        <Pressable
          testID={`history-row-${txn.id}`}
          onPress={() => onPress(txn.id)}
          onLongPress={onLongPress ? () => onLongPress(txn.id) : undefined}
          accessibilityRole={selecting ? 'checkbox' : 'button'}
          accessibilityState={selecting ? { checked: selected } : undefined}
          accessibilityLabel={label}
          accessibilityHint={!selecting && onLongPress ? 'Touch and hold to select' : undefined}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: t.spacing.s3,
            minHeight: 64,
            paddingVertical: t.spacing.s3,
            paddingLeft: t.spacing.s3,
            paddingRight: selecting ? t.spacing.s3 : t.spacing.s1,
            backgroundColor: pressed && !selected ? t.colors.surface2 : 'transparent',
          })}
        >
          {category ? (
            <CategoryIcon category={category} size={40} />
          ) : (
            <IconTile
              name={txn.kind === 'transfer' ? 'swap-horizontal' : credit ? 'arrow-down' : 'help'}
              color={credit ? t.colors.success : t.colors.text3}
              size={40}
            />
          )}
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s1 }}>
              <Text variant="headline" numberOfLines={1} style={{ flexShrink: 1 }}>
                {title}
              </Text>
              {review ? (
                <View
                  testID="history-review-dot"
                  style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.colors.warning }}
                />
              ) : null}
              {whoIcon ? <Icon name={whoIcon} size={13} tone="tertiary" /> : null}
            </View>
            {detail ? (
              <Text variant="footnote" tone="secondary" numberOfLines={1}>
                {detail}
              </Text>
            ) : null}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Text
              variant="headline"
              tone={credit && !privacy ? 'success' : 'primary'}
              maxFontSizeMultiplier={AMOUNT_MAX_SCALE}
              numberOfLines={1}
              style={{ fontVariant: ['tabular-nums'] }}
            >
              {amountText}
            </Text>
            {notSpend ? (
              <Text variant="caption" tone="tertiary">
                Not spend
              </Text>
            ) : null}
          </View>
          {selecting ? (
            <Icon
              name={selected ? 'checkmark-circle' : 'ellipse-outline'}
              size={24}
              color={selected ? t.colors.primaryFill : t.colors.text3}
            />
          ) : null}
        </Pressable>
        {selecting ? null : (
          <Pressable
            testID={`history-delete-${txn.id}`}
            onPress={() => onDelete(txn, title)}
            accessibilityRole="button"
            accessibilityLabel={`Delete ${title} ${privacy ? 'amount hidden' : formatINR(txn.amount)}`}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              marginRight: t.spacing.s1,
              borderRadius: t.radius.r2,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? `${t.colors.danger}1F` : 'transparent',
            })}
          >
            <Icon name="trash-outline" size={19} tone="tertiary" />
          </Pressable>
        )}
      </View>
    </View>
  );
});
