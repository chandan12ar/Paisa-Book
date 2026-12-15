import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';

import { appCtx } from '../data/app-ctx';
import { listTxns, type TxnView } from '../data/repos/transactions';
import { confirmTxn, recategorise } from '../data/services/txn-actions';
import { TxnRow } from '../features/txn/TxnRow';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { useData } from '../hooks/useData';
import { safeLog } from '../security/privacy';
import { notifyDataChanged } from '../state/data-store';
import { showToast } from '../state/toast-store';
import { Button, Card, Chip, EmptyState, Screen, Text } from '../ui/components';
import { categoryIconName, Icon, IconTile } from '../ui/icons';
import { useTheme } from '../ui/theme';

/** Why a row is here, in plain words. */
function reasonLine(t: TxnView, pendingAccount: boolean): string {
  if (pendingAccount) return 'New account. Name it once and later messages land there.';
  if (t.kind === 'refund' && !t.linkedTxnId) return "A refund I couldn't match to a purchase.";
  if (t.isPerson) return 'Paid to a person. Pick what it was for.';
  if (!t.categoryId) return 'I could not tell what this was for.';
  return 'Is this category right?';
}

const QUICK = [
  'cat_food_self',
  'cat_essentials',
  'cat_travel',
  'cat_shopping',
  'cat_utilities',
  'cat_people',
  'cat_health',
  'cat_entertainment',
  'cat_other',
];

/**
 * Review queue (CLAUDE.md §11). Buttons instead of swipes: they are discoverable,
 * work with VoiceOver and can't fire by accident (logged deviation).
 */
export default function Review() {
  const t = useTheme();
  const cats = useCategories();
  const accounts = useAccounts(true);
  const { data } = useData((ctx) => listTxns(ctx, { reviewStatus: 'needs_review', limit: 200 }), []);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = data ?? [];

  const open = useCallback((id: string) => router.push({ pathname: '/txn/[id]', params: { id } }), []);

  const act = async (id: string, fn: () => Promise<string | null>) => {
    setBusy(id);
    try {
      const msg = await fn();
      notifyDataChanged();
      if (msg) showToast(msg);
    } catch (e) {
      safeLog('review action failed', String(e));
      Alert.alert('Not saved', 'Something went wrong. Try again.');
    } finally {
      setBusy(null);
    }
  };

  if (data && !rows.length) {
    return (
      <Screen>
        <EmptyState
          icon="checkmark-done-circle"
          title="All caught up"
          line="New messages that need a second look will show up here."
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3, marginTop: t.spacing.s2 }}>
        <IconTile name="checkmark-done-circle" color={t.colors.warning} size={40} />
        <Text tone="secondary" style={{ flex: 1 }}>
          {rows.length === 1 ? '1 transaction needs a look.' : `${rows.length} transactions need a look.`} Fixing one
          teaches me the merchant for next time.
        </Text>
      </View>
      {rows.map((r) => {
        const acc = r.accountId ? accounts.byId.get(r.accountId) : undefined;
        const cat = r.categoryId ? cats.byId.get(r.categoryId) : undefined;
        const quick = QUICK.filter((id) => id !== r.categoryId && cats.byId.has(id)).slice(0, 6);
        return (
          <Card key={r.id} style={{ paddingHorizontal: 0 }}>
            <TxnRow txn={r} category={cat} account={acc} onPress={open} />
            <View style={{ paddingHorizontal: t.spacing.s4, gap: t.spacing.s2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
                <Icon name="help-circle-outline" size={16} tone="warning" />
                <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
                  {reasonLine(r, !!acc?.pending)}
                </Text>
              </View>
              {acc?.pending ? (
                <Button
                  label="Name this account"
                  kind="secondary"
                  onPress={() => router.push({ pathname: '/accounts/edit', params: { id: acc.id } })}
                />
              ) : (
                <>
                  {cat ? (
                    <Button
                      label={`Yes, ${cat.name}`}
                      loading={busy === r.id}
                      onPress={() =>
                        act(r.id, async () => {
                          await confirmTxn(appCtx(), r.id);
                          return null;
                        })
                      }
                    />
                  ) : null}
                  <View
                    style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}
                    accessibilityLabel="Change category"
                  >
                    {quick.map((id) => {
                      const c = cats.byId.get(id)!;
                      return (
                        <Chip
                          key={id}
                          label={c.name}
                          icon={categoryIconName(c)}
                          accessibilityLabel={`Mark as ${c.name}`}
                          onPress={() =>
                            act(r.id, async () => {
                              const n = await recategorise(appCtx(), r.id, id, true);
                              return n > 0
                                ? `${c.name}. Also fixed ${n} more from ${r.merchantName ?? 'this payee'}.`
                                : `Marked as ${c.name}`;
                            })
                          }
                        />
                      );
                    })}
                    <Chip
                      label="Other…"
                      icon="ellipsis-horizontal"
                      onPress={() => open(r.id)}
                      accessibilityLabel="Open to pick any category"
                    />
                  </View>
                </>
              )}
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../ui/ScreenError';
