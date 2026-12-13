import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, TextInput, View } from 'react-native';

import { addDays, todayIST } from '../../core/dates';
import { KIND_LABELS, PAY_METHOD_LABELS } from '../../core/format';
import { alignCategoryFor, FOR_WHOM, FOR_WHOM_LABELS, type ForWhom } from '../../core/quicktag/for-whom';
import { formatINR } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { restoreTxn, type TxnView } from '../../data/repos/transactions';
import { matchTxnToEmi } from '../../data/services/emi';
import { withTransaction } from '../../data/tx';
import { deleteTxn, saveTxnForm } from '../../data/services/txn-actions';
import { useAccounts } from '../../hooks/useAccounts';
import { useCategories } from '../../hooks/useCategories';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { useUiStore } from '../../state/ui-store';
import { Banner, Button, Chip, Segmented, SectionHeader, Text, TextField } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import { CategoryGrid } from './CategoryGrid';
import { MerchantCard } from './MerchantCard';
import { validateTxnForm, type FormErrors, type TxnFormDraft } from './form-model';

const METHODS = ['upi', 'card', 'cash', 'netbanking', 'nach', 'other'] as const;
const KINDS_OUT = ['expense', 'emi', 'transfer', 'card_payment'] as const;
const KINDS_IN = ['income', 'refund', 'transfer'] as const;

function initial(txn?: TxnView | null): TxnFormDraft {
  if (!txn) {
    return {
      direction: 'debit',
      kind: 'expense',
      amountText: '',
      merchantName: '',
      categoryId: null,
      accountId: null,
      date: todayIST(),
      time: '',
      payMethod: 'upi',
      note: '',
      tagsText: '',
      forWhom: null,
    };
  }
  return {
    direction: txn.direction,
    kind: txn.kind,
    amountText: (txn.amount / 100).toFixed(2).replace(/\.00$/, ''),
    merchantName: txn.merchantName ?? '',
    categoryId: txn.categoryId,
    accountId: txn.accountId,
    date: txn.date,
    time: txn.time ?? '',
    payMethod: txn.payMethod,
    note: txn.note ?? '',
    tagsText: txn.tags.map((x) => `#${x}`).join(' '),
    forWhom: txn.forWhom,
  };
}

export function TxnForm({ txn }: { txn?: TxnView | null }) {
  const t = useTheme();
  const cats = useCategories();
  const accounts = useAccounts();
  const [d, setD] = useState<TxnFormDraft>(() => initial(txn));
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof TxnFormDraft>(k: K, v: TxnFormDraft[K]) => setD((s) => ({ ...s, [k]: v }));
  const today = todayIST();
  const isEdit = !!txn;

  const visibleCats = useMemo(
    () => cats.list.filter((c) => (d.direction === 'credit' ? true : c.id !== 'cat_income')),
    [cats.list, d.direction],
  );

  // Tap again to clear. With a food category, Family / Friends / Self picks the matching food category.
  const pickWho = (w: ForWhom) =>
    setD((s) => {
      const forWhom = s.forWhom === w ? null : w;
      const aligned = forWhom ? alignCategoryFor(s.categoryId, forWhom, cats.list) : { categoryId: s.categoryId };
      return { ...s, forWhom, categoryId: aligned.categoryId };
    });

  const save = async () => {
    const { values, errors: e } = validateTxnForm(d);
    setErrors(e);
    if (!values) return;
    setSaving(true);
    try {
      const ctx = appCtx();
      const id = await saveTxnForm(ctx, values, txn?.id);
      // Saved. Linking to an EMI is a bonus: if it fails the entry stays saved and the toast says so.
      let linked: Awaited<ReturnType<typeof matchTxnToEmi>> | 'skipped' | 'failed' = 'skipped';
      if (!isEdit) {
        try {
          linked = await withTransaction(ctx, () => matchTxnToEmi(ctx, id));
        } catch (err) {
          safeLog('emi match failed', String(err));
          linked = 'failed';
        }
      }
      notifyDataChanged();
      showToast(
        linked === 'paid'
          ? "Added and marked as this month's EMI"
          : linked === 'double'
            ? 'Added. This looks like a second EMI payment: check the EMIs tab'
            : isEdit
              ? 'Saved'
              : useUiStore.getState().privacyMode
                ? 'Added'
                : `Added ${formatINR(values.amount)}`,
      );
      router.back();
    } catch (err) {
      safeLog('save failed', String(err));
      Alert.alert('Could not save', 'Nothing was changed. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    if (!txn) return;
    void (async () => {
      try {
        await deleteTxn(appCtx(), txn.id);
      } catch (err) {
        safeLog('delete failed', String(err));
        Alert.alert('Could not delete', 'Try again.');
        return;
      }
      notifyDataChanged();
      showToast('Deleted', {
        label: 'Undo',
        onPress: () =>
          void restoreTxn(appCtx(), txn.id)
            .then(notifyDataChanged)
            .catch((err: unknown) => {
              safeLog('undo delete failed', String(err));
              Alert.alert('Could not bring it back', 'Add it again by hand.');
            }),
      });
      router.back();
    })();
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s4, paddingBottom: t.spacing.s10 * 2 }}
      >
        {txn?.reviewStatus === 'needs_review' ? (
          <Banner
            tone="warn"
            title="Please check this one"
            line="Paisa Book wasn't sure about the category or account. Saving marks it as checked."
          />
        ) : null}
        <Segmented
          accessibilityLabel="Money direction"
          value={d.direction}
          options={[
            { value: 'debit', label: 'Spent' },
            { value: 'credit', label: 'Received' },
          ]}
          onChange={(v) =>
            setD((s) => ({
              ...s,
              direction: v,
              kind: v === 'debit' ? 'expense' : 'income',
              categoryId: v === 'credit' ? 'cat_income' : s.categoryId === 'cat_income' ? null : s.categoryId,
            }))
          }
        />
        <View style={{ alignItems: 'center', gap: t.spacing.s1 }}>
          <Text variant="footnote" tone="secondary">
            Amount
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="largeTitle" tone={d.direction === 'credit' ? 'success' : 'primary'}>
              ₹
            </Text>
            <TextInput
              value={d.amountText}
              onChangeText={(v) => set('amountText', v.replace(/[^\d.,]/g, ''))}
              placeholder="0"
              placeholderTextColor={t.colors.text3}
              keyboardType="decimal-pad"
              autoFocus={!isEdit}
              accessibilityLabel="Amount in rupees"
              accessibilityHint={errors.amount}
              maxFontSizeMultiplier={1.6}
              style={[
                t.type.largeTitle,
                {
                  color: d.direction === 'credit' ? t.colors.success : t.colors.text,
                  minWidth: 120,
                  textAlign: 'center',
                  fontVariant: ['tabular-nums'],
                },
              ]}
            />
          </View>
          {errors.amount ? (
            <Text variant="footnote" tone="danger" accessibilityLiveRegion="polite">
              {errors.amount}
            </Text>
          ) : null}
        </View>

        <TextField
          label={d.direction === 'credit' ? 'From' : 'Paid to'}
          value={d.merchantName}
          onChangeText={(v) => set('merchantName', v)}
          placeholder={d.direction === 'credit' ? 'Employer, friend, refund…' : 'Shop, app or person'}
          autoCapitalize="words"
        />

        <SectionHeader title="Category" />
        <CategoryGrid
          categories={visibleCats}
          value={d.categoryId}
          onChange={(id) =>
            // Picking Food – Friends also means "for friends"; other categories keep the For whom chosen.
            setD((s) => ({ ...s, categoryId: id, forWhom: alignCategoryFor(id, null, cats.list).forWhom ?? s.forWhom }))
          }
        />
        {errors.category ? (
          <Text variant="footnote" tone="danger">
            {errors.category}
          </Text>
        ) : null}

        {d.direction === 'debit' ? (
          <>
            <SectionHeader title="For whom" />
            {/* Not a radio group: a second tap clears the choice. */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
              {FOR_WHOM.map((w) => (
                <Chip
                  key={w}
                  label={FOR_WHOM_LABELS[w]}
                  selected={d.forWhom === w}
                  onPress={() => pickWho(w)}
                  accessibilityHint={d.forWhom === w ? 'Tap again to clear' : undefined}
                />
              ))}
            </View>
          </>
        ) : null}

        <SectionHeader title="Type" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
          {(d.direction === 'debit' ? KINDS_OUT : KINDS_IN).map((k) => (
            <Chip key={k} label={KIND_LABELS[k]!} selected={d.kind === k} onPress={() => set('kind', k)} />
          ))}
        </View>

        <SectionHeader title="Account" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
          <Chip label="Not set" selected={!d.accountId} onPress={() => set('accountId', null)} />
          {accounts.list.map((a) => (
            <Chip
              key={a.id}
              label={a.label}
              selected={d.accountId === a.id}
              onPress={() =>
                setD((s) => ({
                  ...s,
                  accountId: a.id,
                  payMethod: a.type === 'cash' ? 'cash' : a.type === 'credit_card' ? 'card' : s.payMethod,
                }))
              }
            />
          ))}
        </View>

        <SectionHeader title="Paid with" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
          {METHODS.map((m) => (
            <Chip
              key={m}
              label={PAY_METHOD_LABELS[m]!}
              selected={d.payMethod === m}
              onPress={() => set('payMethod', m)}
            />
          ))}
        </View>

        <SectionHeader title="When" />
        <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
          <Chip label="Today" selected={d.date === today} onPress={() => set('date', today)} />
          <Chip
            label="Yesterday"
            selected={d.date === addDays(today, -1)}
            onPress={() => set('date', addDays(today, -1))}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: t.spacing.s3 }}>
          <View style={{ flex: 3 }}>
            <TextField
              label="Date"
              value={d.date}
              onChangeText={(v) => set('date', v)}
              placeholder="YYYY-MM-DD"
              keyboardType="numbers-and-punctuation"
              error={errors.date}
            />
          </View>
          <View style={{ flex: 2 }}>
            <TextField
              label="Time (optional)"
              value={d.time}
              onChangeText={(v) => set('time', v)}
              placeholder="18:30"
              keyboardType="numbers-and-punctuation"
              error={errors.time}
            />
          </View>
        </View>

        <TextField label="Note" value={d.note} onChangeText={(v) => set('note', v)} placeholder="Optional" multiline />
        <TextField
          label="Tags"
          value={d.tagsText}
          onChangeText={(v) => set('tagsText', v)}
          placeholder="#work #trip"
          autoCapitalize="none"
          hint="Search them later with #tag"
        />

        <Button label={isEdit ? 'Save changes' : 'Add'} onPress={() => void save()} loading={saving} />
        {isEdit ? <MerchantCard txn={txn!} /> : null}
        {isEdit ? <SourceCard txn={txn!} /> : null}
        {isEdit ? (
          <>
            <Button
              label="Split into parts"
              kind="secondary"
              onPress={() => router.push({ pathname: '/txn/split', params: { id: txn!.id } })}
            />
            <Button
              label="Delete"
              kind="destructive"
              onPress={remove}
              accessibilityHint="You can undo for a few seconds"
            />
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const SOURCE_LABELS: Record<string, string> = {
  sms: 'Bank SMS through your relay',
  notification: 'App notification',
  paste: 'Pasted message',
  file: 'Imported text file',
  csv: 'Statement import',
  manual: 'Added by you',
  legacy: 'Imported from your old app',
  recurring: 'Recurring entry',
};

function SourceCard({ txn }: { txn: TxnView }) {
  const t = useTheme();
  const rows: [string, string][] = [['Source', SOURCE_LABELS[txn.source] ?? txn.source]];
  if (txn.merchantRaw) rows.push(['As written', txn.merchantRaw]);
  if (txn.reference) rows.push(['Reference', txn.reference]);
  if (txn.source !== 'manual') rows.push(['Confidence', `${txn.confidence}%`]);
  if (txn.linkedTxnId)
    rows.push(['Linked', txn.kind === 'transfer' ? 'Other side of this transfer' : 'Original payment']);
  return (
    <View
      style={{
        gap: t.spacing.s2,
        padding: t.spacing.s4,
        borderRadius: t.radius.r3,
        backgroundColor: t.colors.surface,
        borderWidth: 1,
        borderColor: t.colors.border,
      }}
    >
      <Text variant="headline">Where this came from</Text>
      {rows.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.spacing.s3 }}>
          <Text variant="subhead" tone="secondary">
            {k}
          </Text>
          <Text variant="subhead" style={{ flexShrink: 1, textAlign: 'right' }} selectable>
            {v}
          </Text>
        </View>
      ))}
    </View>
  );
}
