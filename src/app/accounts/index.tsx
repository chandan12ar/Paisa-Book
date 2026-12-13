import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { bankLabel } from '../../core/banks';
import { timeAgo } from '../../core/format';
import { useAccounts } from '../../hooks/useAccounts';
import { Amount, Avatar, Banner, Button, Card, ListRow, SectionHeader, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const TYPE_LABELS: Record<string, string> = {
  savings: 'Savings',
  current: 'Current',
  credit_card: 'Credit card',
  wallet: 'Wallet',
  cash: 'Cash',
};

export default function Accounts() {
  const t = useTheme();
  const { list } = useAccounts(true);
  const live = list.filter((a) => !a.archived);
  const archived = list.filter((a) => a.archived);
  const pending = live.filter((a) => a.pending);
  const open = (id?: string) => router.push({ pathname: '/accounts/edit', params: id ? { id } : {} });
  return (
    <ScrollView
      style={{ backgroundColor: t.colors.bg }}
      contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s4, paddingBottom: 80 }}
    >
      {pending.length ? (
        <Banner
          tone="warn"
          title={`${pending.length} new ${pending.length === 1 ? 'account' : 'accounts'} found in your messages`}
          line="Tap one to give it a name and type."
        />
      ) : null}
      <Card>
        {live.map((a) => (
          <ListRow
            key={a.id}
            title={a.label}
            subtitle={[
              TYPE_LABELS[a.type],
              a.type === 'cash' ? null : bankLabel(a.bank),
              a.pending ? 'New, tap to confirm' : null,
              a.lastBalanceAt ? `balance ${timeAgo(a.lastBalanceAt)}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            left={<Avatar letter={a.name} color={a.color} />}
            right={
              a.lastBalance != null ? (
                <Amount paise={a.lastBalance} variant="callout" />
              ) : (
                <Text tone="tertiary">—</Text>
              )
            }
            onPress={() => open(a.id)}
          />
        ))}
      </Card>
      <Button label="Add account" onPress={() => open()} />
      {archived.length ? (
        <View style={{ gap: t.spacing.s2 }}>
          <SectionHeader title="Archived" />
          <Card>
            {archived.map((a) => (
              <ListRow key={a.id} title={a.label} subtitle="Archived" onPress={() => open(a.id)} />
            ))}
          </Card>
        </View>
      ) : null}
      <Text variant="footnote" tone="tertiary">
        Balances come from the newest bank message that shows one. Paisa Book never connects to your bank.
      </Text>
    </ScrollView>
  );
}
