import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { parseAmountToPaise } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { addUserRule, createCategory, deleteUserRule, listRuleRows, updateCategory } from '../../data/repos/categories';
import { CATEGORY_COLORS, validateRulePattern } from '../../features/categories/model';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { Button, Card, Chip, Screen, SectionHeader, Text, TextField } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const EMOJIS = ['🍽️', '🛒', '🚕', '🛍️', '💡', '🏥', '🎬', '🏠', '📚', '🎁', '💪', '🐶', '✈️', '☕', '🧾', '👶'];

export default function CategoryDetail() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const cats = useCategories(true);
  const cat = isNew ? null : cats.byId.get(id ?? '');
  const { data: rules } = useData((ctx) => listRuleRows(ctx.db), []);
  const mine = (rules ?? []).filter((r) => r.categoryId === id);
  const [name, setName] = useState<string | null>(null);
  const [emoji, setEmoji] = useState<string | null>(null);
  const [rule, setRule] = useState('');
  const [ruleError, setRuleError] = useState<string | undefined>();
  const [nameError, setNameError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [limitText, setLimitText] = useState<string | null>(null);

  const shownName = name ?? cat?.name ?? '';
  const shownEmoji = emoji ?? cat?.emoji ?? '🧾';
  const shownLimit = limitText ?? (cat?.monthlyLimit ? String(cat.monthlyLimit / 100) : '');

  async function save() {
    const clean = shownName.trim();
    if (clean.length < 2) return setNameError('Give it a name.');
    if (cats.list.some((c) => c.id !== id && c.name.toLowerCase() === clean.toLowerCase()))
      return setNameError('You already have a category with this name.');
    const limit = shownLimit.trim() ? parseAmountToPaise(shownLimit) : null;
    if (shownLimit.trim() && (limit == null || limit <= 0))
      return Alert.alert('Check the limit', 'Use a number like 5000, or leave it empty.');
    setSaving(true);
    try {
      if (isNew) {
        const color = CATEGORY_COLORS[cats.list.length % CATEGORY_COLORS.length]!;
        const newId = await createCategory(appCtx().db, { name: clean, emoji: shownEmoji, color });
        notifyDataChanged();
        showToast(`Added ${clean}`);
        router.replace({ pathname: '/categories/[id]', params: { id: newId } });
      } else {
        await updateCategory(appCtx().db, id!, { name: clean, emoji: shownEmoji, monthlyLimit: limit });
        notifyDataChanged();
        showToast('Saved');
        router.back();
      }
    } catch (e) {
      safeLog('category save', String(e));
      showToast('That did not save. Try again.');
    } finally {
      setSaving(false);
    }
  }

  async function addRule() {
    const check = validateRulePattern(
      rule,
      (rules ?? []).map((r) => r.pattern),
    );
    if (!check.ok) return setRuleError(check.error);
    try {
      await addUserRule(appCtx().db, check.pattern, id!);
      setRule('');
      setRuleError(undefined);
      notifyDataChanged();
      showToast(`New messages with "${check.pattern}" go to ${cat?.name ?? 'this category'}`);
    } catch (e) {
      safeLog('rule add', String(e));
      showToast('That did not save. Try again.');
    }
  }

  function removeRule(ruleId: string, pattern: string) {
    Alert.alert(`Remove "${pattern}"?`, 'Entries already filed stay where they are.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void deleteUserRule(appCtx().db, ruleId)
            .then(() => notifyDataChanged())
            .catch((e: unknown) => {
              safeLog('rule delete', String(e));
              showToast('That did not save. Try again.');
            }),
      },
    ]);
  }

  if (!isNew && !cat) {
    return (
      <Screen>
        <Text tone="secondary">This category is gone.</Text>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'New category' : shownName || 'Category' }} />
      <TextField
        label="Name"
        value={shownName}
        onChangeText={(v) => {
          setName(v);
          setNameError(undefined);
        }}
        error={nameError}
        autoCapitalize="words"
        maxLength={30}
      />
      <SectionHeader title="Icon" />
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}
        accessibilityRole="radiogroup"
        accessibilityLabel="Icon"
      >
        {EMOJIS.map((e) => (
          <Chip key={e} label={e} selected={shownEmoji === e} onPress={() => setEmoji(e)} />
        ))}
      </View>
      {!isNew ? (
        <TextField
          label="Monthly limit"
          value={shownLimit}
          onChangeText={setLimitText}
          keyboardType="decimal-pad"
          placeholder="No limit"
          hint="Home warns you when this category goes over."
        />
      ) : null}
      <Button label={isNew ? 'Add category' : 'Save'} onPress={() => void save()} loading={saving} />
      {!isNew ? (
        <>
          <SectionHeader title="Your rules" />
          <Card>
            <Text variant="footnote" tone="secondary">
              {`Any message whose shop, UPI id or note contains one of these words goes to ${cat!.name}. Your rules win over the built-in ones.`}
            </Text>
            {mine
              .filter((r) => r.createdBy === 'user')
              .map((r) => (
                <View
                  key={r.id}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}
                >
                  <Text variant="body">{r.pattern}</Text>
                  <Pressable
                    onPress={() => removeRule(r.id, r.pattern)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove rule ${r.pattern}`}
                    hitSlop={8}
                    style={{ minHeight: 44, justifyContent: 'center' }}
                  >
                    <Text variant="subhead" tone="danger">
                      Remove
                    </Text>
                  </Pressable>
                </View>
              ))}
            <TextField
              label="Add a word"
              value={rule}
              onChangeText={(v) => {
                setRule(v);
                setRuleError(undefined);
              }}
              error={ruleError}
              placeholder="cult fit, decathlon…"
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={() => void addRule()}
              returnKeyType="done"
            />
            <Button label="Add rule" kind="secondary" onPress={() => void addRule()} disabled={!rule.trim()} />
          </Card>
          {mine.some((r) => r.createdBy === 'system') ? (
            <>
              <SectionHeader title="Built in" />
              <Card>
                <Text variant="footnote" tone="secondary">
                  {mine
                    .filter((r) => r.createdBy === 'system')
                    .map((r) => r.pattern)
                    .join(', ')}
                </Text>
              </Card>
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
