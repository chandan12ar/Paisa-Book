import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { BANK_CHOICES, bankLabel } from '../../core/banks';
import { appCtx } from '../../data/app-ctx';
import { archiveAccount, createAccount, getAccount, updateAccount, type AccountType } from '../../data/repos/accounts';
import { notifyDataChanged } from '../../state/data-store';
import { Button, Chip, SectionHeader, TextField } from '../../ui/components';
import { ACCOUNT_ICON } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

const TYPES: { value: AccountType; label: string }[] = [
  { value: 'savings', label: 'Savings' },
  { value: 'current', label: 'Current' },
  { value: 'credit_card', label: 'Credit card' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'cash', label: 'Cash' },
];

export default function EditAccount() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [name, setName] = useState('');
  const [bank, setBank] = useState<string>('unionbank');
  const [last4, setLast4] = useState('');
  const [type, setType] = useState<AccountType>('savings');
  const [archived, setArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    void getAccount(appCtx(), id).then((a) => {
      if (!a) return;
      setName(a.name);
      setBank(a.bank);
      setLast4(a.last4 ?? '');
      setType(a.type);
      setArchived(a.archived);
    });
  }, [id]);

  const save = async () => {
    if (last4 && !/^\d{4}$/.test(last4)) {
      setError('Use the last 4 digits, like 0042');
      return;
    }
    const input = {
      name: name.trim() || `${bankLabel(bank)}${last4 ? ` ••${last4}` : ''}`,
      bank,
      last4: last4 || null,
      type,
    };
    try {
      if (id) await updateAccount(appCtx(), id, { ...input, pending: false });
      else await createAccount(appCtx(), input);
      notifyDataChanged();
      router.back();
    } catch {
      Alert.alert('Could not save', 'Try again.');
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: t.colors.bg }}
      contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s4, paddingBottom: 80 }}
      keyboardShouldPersistTaps="handled"
    >
      <TextField label="Name" value={name} onChangeText={setName} placeholder="Salary account" />
      <SectionHeader title="Bank" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
        {BANK_CHOICES.map((b) => (
          <Chip
            key={b}
            icon="business"
            label={b === 'other' ? 'Other' : bankLabel(b)}
            selected={bank === b}
            onPress={() => setBank(b)}
          />
        ))}
      </View>
      <TextField
        label="Last 4 digits"
        value={last4}
        onChangeText={(v) => {
          setLast4(v.replace(/\D/g, '').slice(0, 4));
          setError(null);
        }}
        keyboardType="number-pad"
        placeholder="0042"
        error={error}
        hint="Used to match bank messages to this account. Only the last 4 digits are stored."
      />
      <SectionHeader title="Type" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
        {TYPES.map((x) => (
          <Chip
            key={x.value}
            label={x.label}
            icon={ACCOUNT_ICON[x.value] ?? 'wallet'}
            selected={type === x.value}
            onPress={() => setType(x.value)}
          />
        ))}
      </View>
      <Button label={id ? 'Save' : 'Add account'} onPress={() => void save()} />
      {id ? (
        <Button
          label={archived ? 'Restore account' : 'Archive account'}
          kind="ghost"
          onPress={() => void archiveAccount(appCtx(), id, !archived).then(() => (notifyDataChanged(), router.back()))}
          accessibilityHint="Archived accounts keep their history but stop matching new messages"
        />
      ) : null}
    </ScrollView>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';
