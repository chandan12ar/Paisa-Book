import { router, usePreventRemove } from 'expo-router';
import { useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { INCOME_CATEGORY_ID } from '../../core/categorise/defaults';
import { addDays, formatDate, isValidISODate, todayIST } from '../../core/dates';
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
import { Banner, Button, Chip, Text } from '../../ui/components';
import { ACCOUNT_ICON, CategoryIcon, FOR_WHOM_ICON, Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';
import { CategoryGrid } from './CategoryGrid';
import { MerchantCard } from './MerchantCard';
import { validateTxnForm, type FormErrors, type TxnFormDraft } from './form-model';

const METHODS = ['upi', 'card', 'cash', 'netbanking', 'nach', 'other'] as const;
const KINDS_OUT = ['expense', 'emi', 'transfer', 'card_payment'] as const;
const KINDS_IN = ['income', 'refund', 'transfer'] as const;
/** "Spent" is the direction's own word, so the type chip for an everyday spend reads "Expense". */
const KIND_CHIP_LABELS: Record<string, string> = { ...KIND_LABELS, expense: 'Expense' };

export function initialDraft(txn?: TxnView | null): TxnFormDraft {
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

/** True when any field differs from what the form opened with. */
export function draftChanged(a: TxnFormDraft, b: TxnFormDraft): boolean {
  return (Object.keys(a) as (keyof TxnFormDraft)[]).some((k) => a[k] !== b[k]);
}

/**
 * Spent ⇄ Received. The kind follows the direction so the ledger stays clean: money received is
 * income (never spending), money spent is an expense; a transfer stays a transfer on either side.
 * Tapping the side that is already selected changes nothing (it used to reset an EMI to Expense).
 * Switching back to how a saved entry was stored brings back its own kind, category and "for whom".
 */
export function switchDirection(
  d: TxnFormDraft,
  to: TxnFormDraft['direction'],
  original?: Pick<TxnView, 'direction' | 'kind' | 'categoryId' | 'forWhom'> | null,
): TxnFormDraft {
  if (d.direction === to) return d;
  if (original && original.direction === to) {
    return {
      ...d,
      direction: to,
      kind: original.kind,
      categoryId: original.categoryId,
      forWhom: to === 'debit' ? original.forWhom : null,
    };
  }
  if (to === 'credit') {
    const kind = d.kind === 'transfer' ? 'transfer' : 'income';
    return {
      ...d,
      direction: 'credit',
      kind,
      categoryId: kind === 'income' ? INCOME_CATEGORY_ID : d.categoryId,
      forWhom: null,
    };
  }
  return {
    ...d,
    direction: 'debit',
    kind: d.kind === 'transfer' ? 'transfer' : 'expense',
    categoryId: d.categoryId === INCOME_CATEGORY_ID ? null : d.categoryId,
  };
}

/** A two-part Spent / Received control with icons. Each side is a radio for VoiceOver. */
function DirectionToggle({
  value,
  onChange,
}: {
  value: TxnFormDraft['direction'];
  onChange: (v: TxnFormDraft['direction']) => void;
}) {
  const t = useTheme();
  const sides = [
    { value: 'debit' as const, label: 'Spent', icon: 'arrow-up-circle', color: t.colors.danger },
    { value: 'credit' as const, label: 'Received', icon: 'arrow-down-circle', color: t.colors.success },
  ];
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Money direction"
      style={{
        flexDirection: 'row',
        backgroundColor: t.colors.surface2,
        borderRadius: t.radius.r3,
        padding: 4,
        gap: 4,
      }}
    >
      {sides.map((s) => {
        const on = value === s.value;
        return (
          <Pressable
            key={s.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={s.label}
            onPress={() => onChange(s.value)}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 48,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: t.spacing.s2,
              borderRadius: t.radius.r2,
              backgroundColor: on ? `${s.color}26` : 'transparent',
              borderWidth: 1,
              borderColor: on ? s.color : 'transparent',
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Icon name={s.icon} size={22} color={on ? s.color : t.colors.text3} />
            <Text variant="headline" style={{ color: on ? s.color : t.colors.text2 }}>
              {s.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A card that groups related fields, iOS settings style. */
function Group({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View
      style={{
        backgroundColor: t.colors.surface,
        borderRadius: t.radius.r4,
        borderWidth: 1,
        borderColor: t.colors.border,
        paddingHorizontal: t.spacing.s4,
      }}
    >
      {children}
    </View>
  );
}

/** One row inside a Group: icon, label, then the control. `last` drops the divider. */
function FieldRow({
  icon,
  label,
  children,
  last,
  error,
}: {
  icon: string;
  label: string;
  children: ReactNode;
  last?: boolean;
  error?: string;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        paddingVertical: t.spacing.s3,
        gap: t.spacing.s2,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: t.colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
        <Icon name={icon} size={18} tone="secondary" />
        <Text variant="footnote" tone="secondary">
          {label}
        </Text>
      </View>
      {children}
      {error ? (
        <Text variant="footnote" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function InlineInput(props: ComponentProps<typeof TextInput> & { invalid?: boolean }) {
  const t = useTheme();
  const { invalid, style, ...rest } = props;
  return (
    <TextInput
      placeholderTextColor={t.colors.text3}
      {...rest}
      style={[
        t.type.body,
        {
          color: t.colors.text,
          backgroundColor: t.colors.surface2,
          borderRadius: t.radius.r2,
          borderWidth: 1,
          borderColor: invalid ? t.colors.danger : t.colors.fieldBorder,
          paddingHorizontal: t.spacing.s3,
          paddingVertical: t.spacing.s3,
          minHeight: 48,
        },
        style,
      ]}
    />
  );
}

function ChipRow({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>{children}</View>;
}

export function TxnForm({ txn }: { txn?: TxnView | null }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const cats = useCategories();
  const accounts = useAccounts();
  const [base] = useState<TxnFormDraft>(() => initialDraft(txn));
  const [d, setD] = useState<TxnFormDraft>(base);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [catOpen, setCatOpen] = useState(() => !base.categoryId);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const set = <K extends keyof TxnFormDraft>(k: K, v: TxnFormDraft[K]) => setD((s) => ({ ...s, [k]: v }));
  const today = todayIST();
  const isEdit = !!txn;
  const dirty = draftChanged(d, base);

  // Leaving with unsaved changes (back button, swipe back, swipe a sheet down) asks first.
  const disablePrevention = usePreventRemove(dirty && !leaving, ({ repeat }) => {
    Alert.alert(
      'Discard changes?',
      isEdit ? "Your changes to this entry haven't been saved." : "This entry hasn't been added yet.",
      [
        { text: 'Keep editing', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => {
            setLeaving(true);
            repeat();
          },
        },
      ],
    );
  });
  const leave = () => {
    setLeaving(true);
    disablePrevention();
    router.back();
  };

  const visibleCats = useMemo(
    () => cats.list.filter((c) => (d.direction === 'credit' ? true : c.id !== INCOME_CATEGORY_ID)),
    [cats.list, d.direction],
  );
  const category = d.categoryId ? cats.byId.get(d.categoryId) : undefined;
  const credit = d.direction === 'credit';
  const accent = credit ? t.colors.success : t.colors.text;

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
    if (!values) {
      if (e.amount) scrollRef.current?.scrollTo({ y: 0, animated: true });
      if (e.category) setCatOpen(true);
      return;
    }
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
              ? 'Changes saved'
              : useUiStore.getState().privacyMode
                ? 'Added'
                : `Added ${formatINR(values.amount)}`,
      );
      leave();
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
      leave();
    })();
  };

  const confirmRemove = () =>
    Alert.alert('Delete this entry?', 'It leaves your totals. You can undo for a few seconds.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: remove },
    ]);

  const saveLabel = isEdit ? 'Save changes' : 'Add';

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: t.colors.bg }}
    >
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s4, paddingBottom: t.spacing.s8 }}
      >
        {txn?.reviewStatus === 'needs_review' ? (
          <Banner
            tone="warn"
            title="Please check this one"
            line="Paisa Book wasn't sure about the category or account. Saving marks it as checked."
          />
        ) : null}

        {/* Hero: the amount, then which way the money went. */}
        <View
          style={{
            alignItems: 'center',
            gap: t.spacing.s3,
            paddingVertical: t.spacing.s5,
            paddingHorizontal: t.spacing.s4,
            borderRadius: t.radius.r4,
            backgroundColor: t.colors.surface,
            borderWidth: 1,
            borderColor: errors.amount ? t.colors.danger : t.colors.border,
          }}
        >
          <Text variant="footnote" tone="secondary">
            {credit ? 'Amount received' : 'Amount spent'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="largeTitle" style={{ color: accent, fontSize: 44, lineHeight: 52 }}>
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
              maxFontSizeMultiplier={1.4}
              style={[
                t.type.largeTitle,
                {
                  color: accent,
                  fontSize: 44,
                  lineHeight: 52,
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
          <View style={{ alignSelf: 'stretch' }}>
            <DirectionToggle value={d.direction} onChange={(v) => setD((s) => switchDirection(s, v, txn))} />
          </View>
          {isEdit && d.direction !== base.direction ? (
            <Text variant="footnote" tone="secondary" style={{ textAlign: 'center' }}>
              {credit
                ? 'Saved as money received: it will no longer count as spending.'
                : 'Saved as money spent: it will count in your spending.'}
            </Text>
          ) : null}
        </View>

        <Group>
          <FieldRow
            icon={credit ? 'arrow-down-circle-outline' : 'storefront-outline'}
            label={credit ? 'From' : 'Paid to'}
          >
            <InlineInput
              value={d.merchantName}
              onChangeText={(v) => set('merchantName', v)}
              placeholder={credit ? 'Employer, friend, refund…' : 'Shop, app or person'}
              autoCapitalize="words"
              accessibilityLabel={credit ? 'From' : 'Paid to'}
            />
          </FieldRow>
          <FieldRow icon="pricetag-outline" label="Category" error={errors.category} last={!catOpen}>
            <Pressable
              onPress={() => setCatOpen((o) => !o)}
              accessibilityRole="button"
              accessibilityLabel={`Category: ${category?.name ?? 'not set'}`}
              accessibilityHint={catOpen ? 'Hides the list of categories' : 'Shows the list of categories'}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: t.spacing.s3,
                minHeight: 44,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <CategoryIcon category={category ?? null} size={32} />
              <Text variant="callout" style={{ flex: 1 }} tone={category ? 'primary' : 'tertiary'}>
                {category?.name ?? 'Choose a category'}
              </Text>
              <Icon name={catOpen ? 'chevron-up' : 'chevron-down'} size={18} tone="tertiary" />
            </Pressable>
          </FieldRow>
          {catOpen ? (
            <View style={{ paddingBottom: t.spacing.s3 }}>
              <CategoryGrid
                categories={visibleCats}
                value={d.categoryId}
                onChange={(id) => {
                  // Picking Food – Friends also means "for friends"; other categories keep the For whom chosen.
                  setD((s) => ({
                    ...s,
                    categoryId: id,
                    forWhom: alignCategoryFor(id, null, cats.list).forWhom ?? s.forWhom,
                  }));
                  setCatOpen(false);
                }}
              />
            </View>
          ) : null}
        </Group>

        <Group>
          {!credit ? (
            <FieldRow icon={FOR_WHOM_ICON.self ?? 'person'} label="For whom">
              {/* Not a radio group: a second tap clears the choice. */}
              <ChipRow>
                {FOR_WHOM.map((w) => (
                  <Chip
                    key={w}
                    label={FOR_WHOM_LABELS[w]}
                    icon={FOR_WHOM_ICON[w]}
                    selected={d.forWhom === w}
                    onPress={() => pickWho(w)}
                    accessibilityHint={d.forWhom === w ? 'Tap again to clear' : undefined}
                  />
                ))}
              </ChipRow>
            </FieldRow>
          ) : null}
          <FieldRow icon="swap-vertical" label="Type">
            <ChipRow>
              {(credit ? KINDS_IN : KINDS_OUT).map((k) => (
                <Chip
                  key={k}
                  label={KIND_CHIP_LABELS[k]!}
                  selected={d.kind === k}
                  onPress={() =>
                    setD((s) => ({
                      ...s,
                      kind: k,
                      categoryId: k === 'income' && !s.categoryId ? INCOME_CATEGORY_ID : s.categoryId,
                    }))
                  }
                />
              ))}
            </ChipRow>
          </FieldRow>
          <FieldRow icon="wallet-outline" label="Account">
            <ChipRow>
              <Chip label="Not set" selected={!d.accountId} onPress={() => set('accountId', null)} />
              {accounts.list.map((a) => (
                <Chip
                  key={a.id}
                  label={a.label}
                  icon={ACCOUNT_ICON[a.type] ?? 'wallet'}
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
            </ChipRow>
          </FieldRow>
          <FieldRow icon="card-outline" label={credit ? 'Received by' : 'Paid with'} last>
            <ChipRow>
              {METHODS.map((m) => (
                <Chip
                  key={m}
                  label={PAY_METHOD_LABELS[m]!}
                  selected={d.payMethod === m}
                  onPress={() => set('payMethod', m)}
                />
              ))}
            </ChipRow>
          </FieldRow>
        </Group>

        <Group>
          <FieldRow icon="calendar-outline" label="Date" error={errors.date}>
            <ChipRow>
              <Chip label="Today" selected={d.date === today} onPress={() => set('date', today)} />
              <Chip
                label="Yesterday"
                selected={d.date === addDays(today, -1)}
                onPress={() => set('date', addDays(today, -1))}
              />
            </ChipRow>
            <InlineInput
              value={d.date}
              onChangeText={(v) => set('date', v)}
              placeholder="YYYY-MM-DD"
              keyboardType="numbers-and-punctuation"
              accessibilityLabel={errors.date ? `Date. Error: ${errors.date}` : 'Date'}
              accessibilityHint={isValidISODate(d.date) ? formatDate(d.date) : undefined}
              invalid={!!errors.date}
            />
          </FieldRow>
          <FieldRow icon="time-outline" label="Time (optional)" error={errors.time} last>
            <InlineInput
              value={d.time}
              onChangeText={(v) => set('time', v)}
              placeholder="18:30"
              keyboardType="numbers-and-punctuation"
              accessibilityLabel={errors.time ? `Time (optional). Error: ${errors.time}` : 'Time (optional)'}
              invalid={!!errors.time}
            />
          </FieldRow>
        </Group>

        <Group>
          <FieldRow icon="document-text-outline" label="Note">
            <InlineInput
              value={d.note}
              onChangeText={(v) => set('note', v)}
              placeholder="Optional"
              multiline
              accessibilityLabel="Note"
            />
          </FieldRow>
          <FieldRow icon="pricetags-outline" label="Tags" last>
            <InlineInput
              value={d.tagsText}
              onChangeText={(v) => set('tagsText', v)}
              placeholder="#work #trip"
              autoCapitalize="none"
              accessibilityLabel="Tags"
              accessibilityHint="Search them later with #tag"
            />
            <Text variant="footnote" tone="tertiary">
              Search them later with #tag
            </Text>
          </FieldRow>
        </Group>

        {isEdit ? <MerchantCard txn={txn!} /> : null}
        {isEdit ? <SourceCard txn={txn!} /> : null}
        {isEdit ? (
          <View style={{ gap: t.spacing.s3, marginTop: t.spacing.s2 }}>
            <Button
              label="Split into parts"
              kind="secondary"
              onPress={() => router.push({ pathname: '/txn/split', params: { id: txn!.id } })}
            />
            <Button
              label="Delete"
              kind="destructive"
              onPress={confirmRemove}
              accessibilityHint="Asks first. You can undo for a few seconds."
            />
          </View>
        ) : null}
      </ScrollView>

      {/* Always in reach: the save button sits above the keyboard and the home indicator. */}
      <View
        style={{
          paddingHorizontal: t.spacing.s4,
          paddingTop: t.spacing.s3,
          paddingBottom: Math.max(insets.bottom, t.spacing.s3),
          gap: t.spacing.s1,
          backgroundColor: t.colors.bg,
          borderTopWidth: 1,
          borderTopColor: t.colors.border,
        }}
      >
        {isEdit ? (
          <Text variant="caption" tone={dirty ? 'accent' : 'tertiary'} style={{ textAlign: 'center' }}>
            {dirty ? 'You have unsaved changes' : 'No changes yet'}
          </Text>
        ) : null}
        <Button
          label={saveLabel}
          onPress={() => void save()}
          loading={saving}
          disabled={isEdit && !dirty}
          accessibilityHint={isEdit && !dirty ? 'Change something first' : undefined}
        />
      </View>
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

const SOURCE_ICONS: Record<string, string> = {
  sms: 'chatbubble-ellipses-outline',
  notification: 'notifications-outline',
  paste: 'clipboard-outline',
  file: 'document-outline',
  csv: 'document-attach-outline',
  manual: 'create-outline',
  legacy: 'archive-outline',
  recurring: 'repeat',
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
        borderRadius: t.radius.r4,
        backgroundColor: t.colors.surface,
        borderWidth: 1,
        borderColor: t.colors.border,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
        <Icon name={SOURCE_ICONS[txn.source] ?? 'information-circle-outline'} size={18} tone="secondary" />
        <Text variant="headline">Where this came from</Text>
      </View>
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
