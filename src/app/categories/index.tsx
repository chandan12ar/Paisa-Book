import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { emptyModel } from '../../core/categorise/bayes';
import { appCtx } from '../../data/app-ctx';
import { reorderCategories, updateCategory } from '../../data/repos/categories';
import { loadBayes } from '../../data/repos/bayes-store';
import { learnedCounts, moveItem } from '../../features/categories/model';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { Button, Card, Screen, SectionHeader, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

/** Categories (CLAUDE.md §9): hide, reorder, open one to rename it or add your own rules. */
export default function Categories() {
  const t = useTheme();
  const cats = useCategories(true);
  const { data: model } = useData(async (ctx) => (await loadBayes(ctx)).model, []);
  const learned = learnedCounts(model ?? emptyModel());
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      notifyDataChanged();
    } catch (e) {
      safeLog('categories', String(e));
      showToast('That did not save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const ids = cats.list.map((c) => c.id);
  const move = (id: string, delta: number) => run(() => reorderCategories(appCtx().db, moveItem(ids, id, delta)));
  const toggle = (id: string, hidden: boolean) => run(() => updateCategory(appCtx().db, id, { hidden }));

  return (
    <Screen>
      <Card>
        <Text variant="headline">
          {learned.total > 0
            ? `Learned from ${learned.total} entries you checked`
            : 'Learning starts when you check entries'}
        </Text>
        <Text variant="footnote" tone="secondary">
          Every time you confirm or fix a category, Paisa Book gets better at guessing the next one. It all stays on this
          phone.
        </Text>
      </Card>
      <SectionHeader
        title="Your categories"
        action={{ label: 'Add', onPress: () => router.push({ pathname: '/categories/[id]', params: { id: 'new' } }) }}
      />
      <Card style={{ paddingHorizontal: 0 }}>
        {cats.list.map((c, i) => (
          <View
            key={c.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: t.spacing.s2,
              paddingHorizontal: t.spacing.s4,
              paddingVertical: t.spacing.s2,
              borderTopWidth: i === 0 ? 0 : 1,
              borderColor: t.colors.border,
            }}
          >
            <Pressable
              onPress={() => router.push({ pathname: '/categories/[id]', params: { id: c.id } })}
              accessibilityRole="button"
              accessibilityLabel={`${c.name}${c.hidden ? ', hidden' : ''}. ${learned.byCategory.get(c.id) ?? 0} learned. Open`}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3, minHeight: 44 }}
            >
              <Text variant="title2" accessibilityElementsHidden importantForAccessibility="no">
                {c.emoji}
              </Text>
              <View style={{ flex: 1 }}>
                <Text variant="body">{c.name}</Text>
                <Text
                  variant="caption"
                  tone={c.hidden ? 'secondary' : 'tertiary'}
                  style={c.hidden ? { fontWeight: '600' } : undefined}
                >
                  {c.hidden ? 'Hidden from pickers' : `${learned.byCategory.get(c.id) ?? 0} learned`}
                </Text>
              </View>
            </Pressable>
            <ArrowButton
              label={`Move ${c.name} up`}
              glyph="↑"
              disabled={i === 0 || busy}
              onPress={() => void move(c.id, -1)}
            />
            <ArrowButton
              label={`Move ${c.name} down`}
              glyph="↓"
              disabled={i === cats.list.length - 1 || busy}
              onPress={() => void move(c.id, 1)}
            />
            <Switch
              value={!c.hidden}
              onValueChange={(on) => void toggle(c.id, !on)}
              accessibilityLabel={`Show ${c.name} in pickers`}
            />
          </View>
        ))}
      </Card>
      <Button
        label="Add a category"
        kind="secondary"
        onPress={() => router.push({ pathname: '/categories/[id]', params: { id: 'new' } })}
      />
    </Screen>
  );
}

function ArrowButton({
  label,
  glyph,
  disabled,
  onPress,
}: {
  label: string;
  glyph: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      hitSlop={6}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}
    >
      <Text variant="headline" tone="accent">
        {glyph}
      </Text>
    </Pressable>
  );
}
