import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native';

import { dayLabel } from '../../core/format';
import { categoryForChoice, choiceForCategory, quickTagChoices } from '../../core/quicktag/choices';
import { spokenINR } from '../../core/money';
import { FOR_WHOM, FOR_WHOM_LABELS, forWhomFromCategoryName, type ForWhom } from '../../core/quicktag/for-whom';
import { appCtx } from '../../data/app-ctx';
import { getTxn, type TxnView } from '../../data/repos/transactions';
import { quickTagSuggestion, recentCategoryIds, saveQuickTag, skipQuickTags } from '../../data/services/quick-tag';
import { useCategories } from '../../hooks/useCategories';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { useUiStore } from '../../state/ui-store';
import { Amount, Button, Chip, SectionHeader, Text, TextField } from '../../ui/components';
import { FOR_WHOM_ICON } from '../../ui/icons';
import { useSheetTopInset } from '../../ui/sheet-insets';
import { useTheme } from '../../ui/theme';
import { TileGrid, type GridTile } from '../txn/CategoryGrid';

const FIRST_CHOICES = 7;

/** The category whose icon stands for a choice: the "Self" one for Food, else the first. */
function iconCategory<C extends { id: string; name: string; color: string }>(
  ids: readonly string[],
  byId: ReadonlyMap<string, C>,
): C | null {
  const all = ids.map((id) => byId.get(id)).filter((c): c is C => !!c);
  return all.find((c) => forWhomFromCategoryName(c.name) === 'self') ?? all[0] ?? null;
}

interface Loaded {
  txn: TxnView;
  categoryId: string | null;
  forWhom: ForWhom | null;
  fromMemory: boolean;
  recent: string[];
}

/**
 * Quick tag: one captured payment at a time (newest first). Pick what it was and who it was for, add a
 * note if you like, then Save or Skip (always in view at the bottom). "Later" or swiping the sheet down
 * leaves the rest for later.
 */
export function QuickTagSheet({ ids, onClose }: { ids: readonly string[]; onClose: () => void }) {
  const sheetTop = useSheetTopInset();
  const t = useTheme();
  const cats = useCategories();
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [forWhom, setForWhom] = useState<ForWhom | null>(null);
  const [note, setNote] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const privacy = useUiStore((s) => s.privacyMode);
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
        // Nothing remembered for this payee: most payments are for yourself, so Save is one tap.
        setForWhom(sugg.forWhom ?? 'self');
        setNote(txn.note ?? '');
        setShowAll(false);
      } catch (e) {
        safeLog('quick tag load failed', String(e));
        if (!alive) return;
        // One bad payment shouldn't end the run: say so and move on to the next (closes after the last).
        Alert.alert('Could not open this payment', 'Paisa Book will ask about it again later.');
        setIndex((i) => i + 1);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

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
    setBusy(true);
    try {
      await skipQuickTags(appCtx(), skipIds);
      notifyDataChanged();
    } catch (e) {
      safeLog('quick tag skip failed', String(e));
      // Stay on this payment so the choice is still in his hands.
      Alert.alert("Skip didn't save", 'It will ask again.');
      return;
    } finally {
      setBusy(false);
    }
    if (all) onClose();
    else next();
  };

  const left = ids.length - index;
  const payee = current ? (current.txn.merchantName ?? current.txn.merchantRaw ?? 'A payment') : '';
  const loadedId = current?.txn.id;

  // VoiceOver: say which payment is up when the sheet moves on (the first one is read as the sheet opens).
  useEffect(() => {
    if (!loadedId || index === 0 || !current) return;
    AccessibilityInfo.announceForAccessibility(
      `Payment ${index + 1} of ${ids.length}, ${payee}, ${privacy ? 'amount hidden' : spokenINR(current.txn.amount)}`,
    );
    // Only when a new payment has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedId]);

  return (
    <Modal visible={!!id} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior="padding"
        accessibilityViewIsModal
        style={{ flex: 1, backgroundColor: t.colors.bg }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: t.spacing.s2,
            paddingLeft: t.spacing.s4,
            paddingRight: t.spacing.s2,
            paddingTop: t.spacing.s3 + sheetTop,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text variant="title2" accessibilityRole="header">
              Quick tag
            </Text>
            {ids.length > 1 ? (
              <Text variant="footnote" tone="secondary">
                {`${index + 1} of ${ids.length}`}
              </Text>
            ) : null}
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Later"
            accessibilityHint="Closes Quick tag. It asks about these payments again later."
            hitSlop={4}
            style={({ pressed }) => ({
              minHeight: 44,
              minWidth: 44,
              paddingHorizontal: t.spacing.s3,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text variant="body" tone="accent" style={{ fontWeight: '600' }}>
              Later
            </Text>
          </Pressable>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s3, paddingBottom: t.spacing.s6 }}
        >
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
              <TileGrid
                compact
                accessibilityLabel="What was it"
                tiles={[
                  ...shownChoices.map((c): GridTile => ({
                    key: c.key,
                    label: c.label,
                    category: iconCategory(c.categoryIds, cats.byId),
                    selected: selectedChoice === c,
                    onPress: () => setCategoryId(categoryForChoice(c, forWhom, cats.list, categoryId)),
                  })),
                  ...(choices.length > FIRST_CHOICES
                    ? [
                        {
                          key: 'more',
                          label: showAll ? 'Fewer' : 'More',
                          icon: showAll ? 'chevron-up' : 'chevron-down',
                          onPress: () => setShowAll((v) => !v),
                          accessibilityLabel: showAll ? 'Show fewer categories' : 'Show more categories',
                        },
                      ]
                    : []),
                ]}
              />

              <SectionHeader title="For whom?" />
              {/* Not a radio group: a second tap clears the choice. */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
                {FOR_WHOM.map((w) => (
                  <Chip
                    key={w}
                    label={FOR_WHOM_LABELS[w]}
                    icon={FOR_WHOM_ICON[w]}
                    selected={forWhom === w}
                    onPress={() => pickWho(w)}
                    accessibilityHint={forWhom === w ? 'Tap again to clear' : undefined}
                  />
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

        {/* Always in view, above the keyboard: no scrolling to reach Save. */}
        <View
          testID="quicktag-footer"
          style={{
            gap: t.spacing.s2,
            paddingHorizontal: t.spacing.s4,
            paddingTop: t.spacing.s3,
            paddingBottom: t.spacing.s6,
            borderTopWidth: 1,
            borderTopColor: t.colors.border,
            backgroundColor: t.colors.bg,
          }}
        >
          <Button label="Save" onPress={() => void save()} loading={busy} disabled={!current} />
          <Button label="Skip" kind="secondary" onPress={() => void skip(false)} disabled={busy || !current} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
