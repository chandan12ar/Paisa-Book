import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, View } from 'react-native';

import { todayIST } from '../../core/dates';
import { addMonths } from '../../core/emi/schedule';
import { parseAmountToPaise } from '../../core/money';
import { endOfMonth } from '../../core/budget/safe-to-spend';
import { appCtx } from '../../data/app-ctx';
import { addGoal } from '../../data/repos/money';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { Button, Chip, SectionHeader, TextField } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const BY = [null, 3, 6, 12, 24] as const;

export default function NewGoal() {
  const t = useTheme();
  const today = todayIST();
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [months, setMonths] = useState<number | null>(6);
  const [errors, setErrors] = useState<{ name?: string; target?: string }>({});
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const p = parseAmountToPaise(target);
    const e: typeof errors = {};
    if (name.trim().length < 2) e.name = 'Name the goal.';
    if (p == null || p <= 0) e.target = 'Enter the amount you want to save.';
    setErrors(e);
    if (e.name || e.target) return;
    setSaving(true);
    try {
      const dueDate = months == null ? null : endOfMonth(`${addMonths(today.slice(0, 7), months)}-01`);
      await addGoal(appCtx(), { name, target: p!, dueDate });
      notifyDataChanged();
      showToast(`Goal added: ${name.trim()}`);
      router.back();
    } catch (err) {
      safeLog('goal save', String(err));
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
        <TextField
          label="Saving for"
          value={name}
          onChangeText={setName}
          error={errors.name}
          placeholder="Goa trip, new phone, emergency fund"
          autoCapitalize="sentences"
        />
        <TextField
          label="Target"
          value={target}
          onChangeText={setTarget}
          error={errors.target}
          keyboardType="decimal-pad"
          placeholder="₹"
        />
        <SectionHeader title="By when" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
          {BY.map((m) => (
            <Chip
              key={String(m)}
              label={m == null ? 'No date' : m < 12 ? `${m} months` : `${m / 12} year${m > 12 ? 's' : ''}`}
              selected={months === m}
              onPress={() => setMonths(m)}
            />
          ))}
        </View>
        <Button label="Add goal" onPress={() => void save()} loading={saving} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';
