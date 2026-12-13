import { Alert, Switch, View } from 'react-native';

import { appCtx } from '../../data/app-ctx';
import { renameMerchant, setMerchantPerson } from '../../data/repos/merchants';
import type { TxnView } from '../../data/repos/transactions';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { Button, Text } from '../../ui/components';
import { IconTile } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

/**
 * Who this was with. A rename changes the name on every past and future entry from this payee,
 * and "This is a person" lets people show up under Lent & borrowed and People in insights.
 */
export function MerchantCard({ txn }: { txn: TxnView }) {
  const t = useTheme();
  if (!txn.merchantId || !txn.merchantName) return null;
  const merchantId = txn.merchantId;
  const name = txn.merchantName;

  const run = (fn: () => Promise<void>, ok: string) =>
    void fn()
      .then(() => {
        notifyDataChanged();
        showToast(ok);
      })
      .catch((e: unknown) => {
        safeLog('merchant update', String(e));
        showToast('That did not save. Try again.');
      });

  const rename = () =>
    Alert.prompt(
      'Rename everywhere',
      `Every entry with ${name} will use the new name.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Rename',
          onPress: (value?: string) => {
            const clean = (value ?? '').trim();
            if (clean.length < 2 || clean === name) return;
            run(() => renameMerchant(appCtx(), merchantId, clean.slice(0, 60)), `Renamed to ${clean.slice(0, 60)}`);
          },
        },
      ],
      'plain-text',
      name,
    );

  return (
    <View
      style={{
        gap: t.spacing.s3,
        padding: t.spacing.s4,
        borderRadius: t.radius.r4,
        backgroundColor: t.colors.surface,
        borderWidth: 1,
        borderColor: t.colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
        <IconTile name={txn.isPerson ? 'person' : 'storefront'} size={36} />
        <View style={{ flex: 1 }}>
          <Text variant="headline" numberOfLines={1}>
            {name}
          </Text>
          <Text variant="footnote" tone="secondary">
            {txn.isPerson ? 'Person' : 'Shop or service'}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
        <View style={{ flex: 1, paddingRight: t.spacing.s3 }}>
          <Text variant="body">This is a person</Text>
          <Text variant="footnote" tone="secondary">
            People are not shops: they show up under People and can be marked as lent or borrowed.
          </Text>
        </View>
        <Switch
          value={txn.isPerson === true}
          onValueChange={(v) =>
            run(
              () => setMerchantPerson(appCtx(), merchantId, v),
              v ? `${name} marked as a person` : `${name} marked as a shop`,
            )
          }
          accessibilityLabel={`${name} is a person`}
        />
      </View>
      <Button label="Rename everywhere" kind="secondary" onPress={rename} />
    </View>
  );
}
