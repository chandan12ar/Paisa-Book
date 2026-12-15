import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';

import { todayIST } from '../../core/dates';
import type { Mandate, ObligationType } from '../../core/emi/types';
import { appCtx } from '../../data/app-ctx';
import {
  createObligation,
  deleteObligation,
  getObligation,
  resetFutureInstalments,
  updateObligation,
} from '../../data/repos/obligations';
import { listTxns, updateTxn } from '../../data/repos/transactions';
import { matchTxnToEmi, refreshSchedules } from '../../data/services/emi';
import { withTransaction } from '../../data/tx';
import {
  draftFromObligation,
  emptyEmiDraft,
  validateEmiDraft,
  type EmiDraft,
  type EmiErrors,
} from '../../features/emi/form-model';
import { MANDATES, OBLIGATION_TYPES } from '../../features/emi/labels';
import { useAccounts } from '../../hooks/useAccounts';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { Button, Chip, Segmented, SectionHeader, Text, TextField } from '../../ui/components';
import { OBLIGATION_ICON } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

const REMIND = [7, 3, 1, 0];

export default function EditEmi() {
  const t = useTheme();
  const p = useLocalSearchParams<{
    id?: string;
    name?: string;
    amount?: string;
    dueDay?: string;
    accountId?: string;
    mandate?: string;
    type?: string;
    startDate?: string;
  }>();
  const accounts = useAccounts();
  const [d, setD] = useState<EmiDraft>(() => {
    const base = emptyEmiDraft(todayIST());
    if (p.id || !p.name) return base;
    // Prefill from a detected suggestion. The values come from our own detector, not from a message.
    return {
      ...base,
      name: p.name,
      amount: p.amount ? String(Number(p.amount) / 100) : '',
      dueDay: p.dueDay ?? '',
      accountId: p.accountId || null,
      mandate: (MANDATES.some((m) => m.value === p.mandate) ? p.mandate : 'nach') as Mandate,
      type: (OBLIGATION_TYPES.some((x) => x.value === p.type) ? p.type : 'emi') as ObligationType,
      startMonth: p.startDate ? p.startDate.slice(0, 7) : base.startMonth,
      lengthMode: p.type === 'subscription' ? 'open' : 'count',
    };
  });
  const [errors, setErrors] = useState<EmiErrors>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof EmiDraft>(k: K, v: EmiDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (!p.id) return;
    void getObligation(appCtx(), p.id).then((o) => o && setD(draftFromObligation(o)));
  }, [p.id]);

  const save = async () => {
    const { values, errors: e } = validateEmiDraft(d);
    setErrors(e);
    if (!values) return;
    setSaving(true);
    try {
      const ctx = appCtx();
      await withTransaction(ctx, async () => {
        if (p.id) {
          await updateObligation(ctx, p.id, values);
          // New due day, amount or end date: rebuild the unpaid future schedule from the new terms.
          await resetFutureInstalments(ctx, p.id, todayIST());
        } else await createObligation(ctx, values);
        await refreshSchedules(ctx);
      });
      // Saved. Link debits already in the ledger to the schedule (oldest first, so a repeat shows as a
      // double). A failure here doesn't undo the save, so it must not say "Not saved".
      let linked = 0;
      try {
        const past = (await listTxns(ctx, { from: values.startDate }))
          .filter((x) => x.direction === 'debit' && !x.emiInstalmentId)
          .reverse();
        for (const x of past) if ((await withTransaction(ctx, () => matchTxnToEmi(ctx, x.id))) === 'paid') linked++;
      } catch (err) {
        safeLog('emi past link failed', String(err));
      }
      notifyDataChanged();
      showToast(
        p.id
          ? 'Saved'
          : linked
            ? `Added. Found ${linked} past ${linked === 1 ? 'payment' : 'payments'}.`
            : 'Added. You will get reminders before each due date.',
      );
      router.back();
    } catch (err) {
      safeLog('emi save failed', String(err));
      Alert.alert('Not saved', 'Something went wrong. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!p.id) return;
    Alert.alert('Delete this EMI?', 'Its schedule and reminders go. Payments already recorded stay in Activity.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              const ctx = appCtx();
              const linked = await listTxns(ctx, { from: '2000-01-01' });
              await withTransaction(ctx, async () => {
                const instIds = await deleteObligation(ctx, p.id!);
                for (const x of linked)
                  if (x.emiInstalmentId && instIds.includes(x.emiInstalmentId))
                    await updateTxn(ctx, x.id, { emiInstalmentId: null, kind: 'expense' });
              });
              notifyDataChanged();
              router.dismissTo('/emis');
            } catch (err) {
              safeLog('emi delete failed', String(err));
              Alert.alert('Not deleted', 'Something went wrong. Try again.');
            }
          })();
        },
      },
    ]);
  };

  const card = d.type === 'credit_card';
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: t.colors.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s3, paddingBottom: t.spacing.s8 }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}
          accessibilityRole="radiogroup"
          accessibilityLabel="Type"
        >
          {OBLIGATION_TYPES.map((x) => (
            <Chip
              key={x.value}
              label={x.label}
              icon={OBLIGATION_ICON[x.value]}
              selected={d.type === x.value}
              onPress={() => set('type', x.value)}
            />
          ))}
        </View>
        <TextField
          label="Name"
          value={d.name}
          onChangeText={(v) => set('name', v)}
          placeholder={card ? 'ICICI credit card' : 'Bike loan'}
          error={errors.name}
          autoCapitalize="words"
        />
        <TextField
          label="Lender or company (optional)"
          value={d.lender}
          onChangeText={(v) => set('lender', v)}
          placeholder="Bajaj Finance"
          hint="Helps me spot the debit message."
          autoCapitalize="words"
        />
        <View style={{ flexDirection: 'row', gap: t.spacing.s3 }}>
          <View style={{ flex: 2 }}>
            <TextField
              label={card ? 'Usual bill (optional)' : 'Amount each month (₹)'}
              value={d.amount}
              onChangeText={(v) => set('amount', v)}
              keyboardType="decimal-pad"
              placeholder="2,340"
              error={errors.amount}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label="Due day"
              value={d.dueDay}
              onChangeText={(v) => set('dueDay', v.replace(/\D/g, '').slice(0, 2))}
              keyboardType="number-pad"
              placeholder="5"
              error={errors.dueDay}
            />
          </View>
        </View>

        <SectionHeader title="Paid from" />
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}
          accessibilityRole="radiogroup"
          accessibilityLabel="Paid from account"
        >
          {accounts.list
            .filter((a) => a.type !== 'cash' && !a.pending)
            .map((a) => (
              <Chip
                key={a.id}
                label={a.label}
                selected={d.accountId === a.id}
                onPress={() => set('accountId', d.accountId === a.id ? null : a.id)}
              />
            ))}
          <Chip
            label="Account"
            icon="add"
            onPress={() => router.push('/accounts/edit')}
            accessibilityLabel="Add account"
          />
        </View>

        <SectionHeader title="How it's paid" />
        <View style={{ gap: t.spacing.s2 }} accessibilityRole="radiogroup" accessibilityLabel="How it's paid">
          {MANDATES.map((m) => (
            <Chip
              key={m.value}
              label={m.label}
              selected={d.mandate === m.value}
              onPress={() => set('mandate', m.value)}
            />
          ))}
        </View>

        <SectionHeader title="How long" />
        <TextField
          label="First EMI month (YYYY-MM)"
          value={d.startMonth}
          onChangeText={(v) => set('startMonth', v.trim())}
          placeholder="2026-10"
          error={errors.startMonth}
          autoCapitalize="none"
        />
        <Segmented
          accessibilityLabel="Length"
          value={d.lengthMode}
          onChange={(v) => set('lengthMode', v)}
          options={[
            { value: 'count', label: 'Number of EMIs' },
            { value: 'end', label: 'Last month' },
            { value: 'open', label: 'No end' },
          ]}
        />
        {d.lengthMode === 'count' ? (
          <TextField
            label="Total EMIs"
            value={d.count}
            onChangeText={(v) => set('count', v.replace(/\D/g, ''))}
            keyboardType="number-pad"
            placeholder="24"
            error={errors.count}
          />
        ) : null}
        {d.lengthMode === 'end' ? (
          <TextField
            label="Last EMI month (YYYY-MM)"
            value={d.endMonth}
            onChangeText={(v) => set('endMonth', v.trim())}
            placeholder="2028-09"
            error={errors.endMonth}
            autoCapitalize="none"
          />
        ) : null}

        {d.type === 'emi' ? (
          <>
            <SectionHeader title="Loan details (optional)" />
            <Text variant="footnote" tone="tertiary">
              With these I can show what you still owe and how much a prepayment saves.
            </Text>
            <View style={{ flexDirection: 'row', gap: t.spacing.s3 }}>
              <View style={{ flex: 2 }}>
                <TextField
                  label="Loan amount (₹)"
                  value={d.principal}
                  onChangeText={(v) => set('principal', v)}
                  keyboardType="decimal-pad"
                  error={errors.principal}
                />
              </View>
              <View style={{ flex: 1 }}>
                <TextField
                  label="Rate % a year"
                  value={d.rate}
                  onChangeText={(v) => set('rate', v)}
                  keyboardType="decimal-pad"
                  error={errors.rate}
                />
              </View>
            </View>
          </>
        ) : null}

        <SectionHeader title="Remind me" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
          {REMIND.map((r) => {
            const on = d.remind.includes(r);
            return (
              <Chip
                key={r}
                label={r === 0 ? 'On the day' : r === 1 ? '1 day before' : `${r} days before`}
                selected={on}
                accessibilityLabel={`Remind ${r === 0 ? 'on the day' : `${r} days before`}`}
                onPress={() => set('remind', on ? d.remind.filter((x) => x !== r) : [...d.remind, r])}
              />
            );
          })}
        </View>
        <TextField
          label="Words in the debit message (optional)"
          value={d.keywords}
          onChangeText={(v) => set('keywords', v)}
          placeholder="snapmint, bajaj"
          hint="Comma separated. Left empty, I use the name and lender."
          autoCapitalize="none"
        />
        <TextField
          label="Days to wait before calling it missed"
          value={d.graceDays}
          onChangeText={(v) => set('graceDays', v.replace(/\D/g, ''))}
          keyboardType="number-pad"
          error={errors.graceDays}
        />
        <TextField label="Notes (optional)" value={d.notes} onChangeText={(v) => set('notes', v)} multiline />

        <Button label={p.id ? 'Save' : 'Add'} loading={saving} onPress={save} />
        {p.id ? <Button label="Delete" kind="destructive" onPress={remove} /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';
