import { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, ScrollView, View } from 'react-native';

import { dayLabel } from '../../core/format';
import { categoryForChoice, choiceForCategory, quickTagChoices } from '../../core/quicktag/choices';
import { FOR_WHOM, FOR_WHOM_LABELS, type ForWhom } from '../../core/quicktag/for-whom';
import { appCtx } from '../../data/app-ctx';
import { getTxn, type TxnView } from '../../data/repos/transactions';
import { quickTagSuggestion, recentCategoryIds, saveQuickTag, skipQuickTags } from '../../data/services/quick-tag';
import { useCategories } from '../../hooks/useCategories';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { Amount, Button, Chip, SectionHeader, Text, TextField } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const FIRST_CHOICES = 6;

interface Loaded {
  txn: TxnView;
  categoryId: string | null;
  forWhom: ForWhom | null;
  fromMemory: boolean;
  recent: string[];
}

/**
 * Quick tag: one captured payment at a time (newest first). Pick what it was and who it was for, add a
 * note if you like, then Save or Skip. Swiping the sheet down leaves the rest for later.
 */
export function QuickTagSheet({ ids, onClose }: { ids: readonly string[]; onClose: () => void }) {
  const t = useTheme();
  const cats = useCategories();
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [forWhom, setForWhom] = useState<ForWhom | null>(null);
  const [note, setNote] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = ids[index];
  // Answers on screen belong to the payment just loaded; until the next one loads, show "Loading".
  const current = loaded && loaded.txn.id === id ? loaded : null;

  useEffect(() => {
    if (!id) return;
    let alive = true;
    void (async () => {
      try {
        const ctx = appCtx();
        const txn = await getTxn(ctx, id);
        if (!alive) return;
        // Deleted or tagged somewhere else meanwhile: move on quietly.
        if (!txn || txn.deletedAt || txn.taggedAt) {
          setIndex((i) => i + 1);
          return;
        }
        const [sugg, recent] = await Promise.all([quickTagSuggestion(ctx, txn), recentCategoryIds(ctx)]);
        if (!alive) return;
        setLoaded({ txn, ...sugg, recent });
        setCategoryId(sugg.categoryId);
        setForWhom(sugg.forWhom);
        setNote(txn.note ?? '');
        setShowAll(false);
      } catch (e) {
        safeLog('quick tag load failed', String(e));
        if (alive) onClose();
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, onClose]);

  useEffect(() => {
    if (!id && ids.length) onClose();
  }, [id, ids.length, onClose]);

  const spendCats = useMemo(() => cats.list.filter((c) => c.id !== 'cat_income'), [cats.list]);
  const choices = useMemo(() => quickTagChoices(spendCats, current?.recent ?? []), [spendCats, current?.recent]);
  const selectedChoice = choiceForCategory(choices, categoryId);
  const visible = showAll ? choices : choices.slice(0, FIRST_CHOICES);
  // The picked button always shows, even when it is not among the first few.
  const shownChoices = selectedChoice && !visible.includes(selectedChoice) ? [...visible, selectedChoice] : visible;

  const next = () => setIndex((i) => i + 1);

  const pickWho = (w: ForWhom) => {
    const nextWho = forWhom === w ? null : w;
    setForWhom(nextWho);
    // Clearing it on Food goes back to plain Food (Food – Self).
    if (selectedChoice)
      setCategoryId(categoryForChoice(selectedChoice, nextWho, cats.list, nextWho ? categoryId : null));
  };

  const save = async () => {
    if (!current) return;
    setBusy(true);
    try {
      await saveQuickTag(appCtx(), current.txn.id, { categoryId, forWhom, note });
      notifyDataChanged();
      next();
    } catch (e) {
      safeLog('quick tag save failed', String(e));
      // A toast would sit behind this sheet, so say it here.
      Alert.alert('Could not save', 'Nothing was changed. Try again, or skip it.');
    } finally {
      setBusy(false);
    }
  };

  const skip = async (all: boolean) => {
    const skipIds = all ? ids.slice(index) : id ? [id] : [];
    try {
      await skipQuickTags(appCtx(), skipIds);
      notifyDataChanged();
    } catch (e) {
      safeLog('quick tag skip failed', String(e));
    }
    if (all) onClose();
    else next();
  };

  const left = ids.length - index;
  const payee = current ? (current.txn.merchantName ?? current.txn.merchantRaw ?? 'A payment') : '';

  return (
    <Modal visible={!!id} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.colors.bg }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          accessibilityViewIsModal
          contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s3, paddingBottom: t.spacing.s10 }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text variant="title2" accessibilityRole="header">
              Quick tag
            </Text>
            {ids.length > 1 ? (
              <Text variant="footnote" tone="secondary">
                {`${index + 1} of ${ids.length}`}
              </Text>
            ) : null}
          </View>

          {current ? (
            <>
              <View style={{ gap: t.spacing.s1 }}>
                <Amount paise={current.txn.amount} variant="title1" direction="debit" />
                <Text variant="headline" numberOfLines={2}>
                  {payee}
                </Text>
                <Text variant="footnote" tone="secondary">
                  {`${dayLabel(current.txn.date)}${current.txn.time ? `, ${current.txn.time}` : ''}`}
                </Text>
              </View>

              <SectionHeader title="What was it?" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
                {shownChoices.map((c) => (
                  <Chip
                    key={c.key}
                    label={c.label}
                    emoji={c.emoji}
                    selected={selectedChoice === c}
                    onPress={() => setCategoryId(categoryForChoice(c, forWhom, cats.list, categoryId))}
                  />
                ))}
                {choices.length > FIRST_CHOICES ? (
                  <Chip
                    label={showAll ? 'Fewer' : 'More'}
                    onPress={() => setShowAll((v) => !v)}
                    accessibilityLabel={showAll ? 'Show fewer categories' : 'Show more categories'}
                  />
                ) : null}
              </View>

              <SectionHeader title="For whom?" />
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel="For whom"
                style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}
              >
                {FOR_WHOM.map((w) => (
                  <Chip key={w} label={FOR_WHOM_LABELS[w]} selected={forWhom === w} onPress={() => pickWho(w)} />
                ))}
              </View>
              {current.fromMemory ? (
                <Text variant="footnote" tone="tertiary">
                  {`Picked like last time at ${payee}.`}
                </Text>
              ) : null}

              <TextField
                label="Note"
                value={note}
                onChangeText={setNote}
                placeholder="Optional, like birthday treat"
                maxLength={200}
              />

              <Button label="Save" onPress={() => void save()} loading={busy} />
              <Button label="Skip" kind="secondary" onPress={() => void skip(false)} disabled={busy} />
              {left > 1 ? (
                <Button
                  label={`Skip all ${left}`}
                  kind="ghost"
                  onPress={() => void skip(true)}
                  disabled={busy}
                  accessibilityHint="Stops asking about these payments. You can still edit them any time."
                />
              ) : null}
            </>
          ) : (
            <Text tone="secondary">Loading…</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
