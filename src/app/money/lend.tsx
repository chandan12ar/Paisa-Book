import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, View } from 'react-native';

import { addDays, todayIST } from '../../core/dates';
import { formatINR, parseAmountToPaise } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { addLend } from '../../data/repos/money';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { Button, Chip, Segmented, SectionHeader, TextField } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const DUE = [
  { label: 'No date', days: null },
  { label: '1 week', days: 7 },
  { label: '2 weeks', days: 14 },
  { label: '1 month', days: 30 },
] as const;

export default function NewLend() {
  const t = useTheme();
  const today = todayIST();
  const [direction, setDirection] = useState<'out' | 'in'>('out');
  const [person, setPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ person?: string; amount?: string }>({});
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const p = parseAmountToPaise(amount);
    const e: typeof errors = {};
    if (person.trim().length < 2) e.person = 'Who is it?';
    if (p == null || p <= 0) e.amount = 'Enter an amount, like 500.';
    setErrors(e);
    if (e.person || e.amount) return;
    setSaving(true);
    try {
      await addLend(appCtx(), {
        person,
        direction,
        amount: p!,
        date: today,
        dueDate: due == null ? null : addDays(today, due),
        note: note || null,
      });
      notifyDataChanged();
      showToast(
        direction === 'out'
          ? `${person.trim()} owes you ${formatINR(p!)}`
          : `You owe ${person.trim()} ${formatINR(p!)}`,
      );
      router.back();
    } catch (err) {
      safeLog('lend save', String(err));
      Alert.alert('Could not save', 'Nothing was changed. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s4 }}
        keyboardShouldPersistTaps="handled"
      >
        <Segmented
          value={direction}
          onChange={(v) => setDirection(v as 'out' | 'in')}
          options={[
            { value: 'out', label: 'I lent' },
            { value: 'in', label: 'I borrowed' },
          ]}
          accessibilityLabel="Lent or borrowed"
        />
        <TextField
          label={direction === 'out' ? 'Lent to' : 'Borrowed from'}
          value={person}
          onChangeText={setPerson}
          error={errors.person}
          autoCapitalize="words"
          placeholder="Name"
        />
        <TextField
          label="Amount"
          value={amount}
          onChangeText={setAmount}
          error={errors.amount}
          keyboardType="decimal-pad"
          placeholder="₹"
        />
        <SectionHeader title="Pay back by" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
          {DUE.map((d) => (
            <Chip key={d.label} label={d.label} selected={due === d.days} onPress={() => setDue(d.days)} />
          ))}
        </View>
        <TextField label="Note" value={note} onChangeText={setNote} placeholder="Optional, stays on this phone" />
        <Button label="Save" onPress={() => void save()} loading={saving} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';
