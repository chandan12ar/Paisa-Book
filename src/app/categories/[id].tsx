import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';

import { parseAmountToPaise } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { addUserRule, createCategory, deleteUserRule, listRuleRows, updateCategory } from '../../data/repos/categories';
import { CATEGORY_COLORS, validateRulePattern } from '../../features/categories/model';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { Button, Card, Screen, SectionHeader, Text, TextField } from '../../ui/components';
import { CategoryIcon, Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

/** Colours that read well on the dark background, with names for VoiceOver. */
const COLOR_CHOICES: { color: string; name: string }[] = [
  { color: '#FF9F0A', name: 'Orange' },
  { color: '#FF6B6B', name: 'Coral' },
  { color: '#FF375F', name: 'Rose' },
  { color: '#FF7AB8', name: 'Pink' },
  { color: '#E879F9', name: 'Orchid' },
  { color: '#BF5AF2', name: 'Purple' },
  { color: '#7C6CFF', name: 'Violet' },
  { color: '#5E5CE6', name: 'Indigo' },
  { color: '#0A84FF', name: 'Blue' },
  { color: '#64D2FF', name: 'Sky' },
  { color: '#5EEAD4', name: 'Teal' },
  { color: '#32D74B', name: 'Green' },
  { color: '#A3E635', name: 'Lime' },
  { color: '#FFD60A', name: 'Yellow' },
  { color: '#E5C07B', name: 'Sand' },
  { color: '#AC8E68', name: 'Brown' },
  { color: '#CE93D8', name: 'Lavender' },
  { color: '#8E8E93', name: 'Grey' },
];

/** A new category still fills the old emoji column; its icon comes from its name (categoryIconName). */
const NEW_CATEGORY_EMOJI = '🏷️';

export default function CategoryDetail() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const cats = useCategories(true);
  const cat = isNew ? null : cats.byId.get(id ?? '');
  const { data: rules } = useData((ctx) => listRuleRows(ctx.db), []);
  const mine = (rules ?? []).filter((r) => r.categoryId === id);
  const [name, setName] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(null);
  const [hidden, setHidden] = useState<boolean | null>(null);
  const [rule, setRule] = useState('');
  const [ruleError, setRuleError] = useState<string | undefined>();
  const [nameError, setNameError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [limitText, setLimitText] = useState<string | null>(null);

  const shownName = name ?? cat?.name ?? '';
  const newColor = CATEGORY_COLORS[cats.list.length % CATEGORY_COLORS.length]!;
  const shownColor = color ?? cat?.color ?? newColor;
  const shownHidden = hidden ?? cat?.hidden ?? false;
  const palette = COLOR_CHOICES.some((c) => c.color.toLowerCase() === shownColor.toLowerCase())
    ? COLOR_CHOICES
    : [{ color: shownColor, name: 'Current colour' }, ...COLOR_CHOICES];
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
        const newId = await createCategory(appCtx().db, {
          name: clean,
          emoji: NEW_CATEGORY_EMOJI,
          color: shownColor,
        });
        notifyDataChanged();
        showToast(`Added ${clean}`);
        router.replace({ pathname: '/categories/[id]', params: { id: newId } });
      } else {
        await updateCategory(appCtx().db, id!, {
          name: clean,
          color: shownColor,
          hidden: shownHidden,
          monthlyLimit: limit,
        });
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
      <Card style={{ alignItems: 'center', gap: t.spacing.s2 }}>
        <CategoryIcon category={{ id: id ?? 'new', name: shownName, color: shownColor }} size={64} />
        <Text variant="headline" numberOfLines={2} style={{ textAlign: 'center' }}>
          {shownName.trim() || 'New category'}
        </Text>
        {cat?.isBuiltIn ? null : (
          <Text variant="footnote" tone="secondary" style={{ textAlign: 'center' }}>
            The icon follows the name: try Gym, Pets, School or Insurance.
          </Text>
        )}
      </Card>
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
      <SectionHeader title="Colour" />
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}
        accessibilityRole="radiogroup"
        accessibilityLabel="Colour"
      >
        {palette.map((c) => {
          const selected = c.color.toLowerCase() === shownColor.toLowerCase();
          return (
            <Pressable
              key={c.color}
              onPress={() => setColor(c.color)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={c.name}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: selected ? t.colors.text : 'transparent',
              }}
            >
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  backgroundColor: c.color,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {selected ? <Icon name="checkmark" size={18} color="#000000" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {!isNew ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <View style={{ flex: 1 }}>
            <Text variant="body">Show in pickers</Text>
            <Text variant="footnote" tone="secondary">
              Hidden categories keep all their entries.
            </Text>
          </View>
          <Switch
            value={!shownHidden}
            onValueChange={(on) => setHidden(!on)}
            accessibilityLabel={`Show ${shownName || 'this category'} in pickers`}
          />
        </Card>
      ) : null}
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

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';
