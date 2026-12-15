import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { emptyModel } from '../../core/categorise/bayes';
import { categorySections, moveWithinSection } from '../../core/categorise/sections';
import { formatINRCompact } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { reorderCategories, type CategoryRow } from '../../data/repos/categories';
import { loadBayes } from '../../data/repos/bayes-store';
import { learnedCounts } from '../../features/categories/model';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { useUiStore } from '../../state/ui-store';
import { Button, Card, ListRow, Screen, SectionHeader, Text } from '../../ui/components';
import { categoryIconName, Icon, IconTile } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

const open = (id: string) => router.push({ pathname: '/categories/[id]', params: { id } });

/** Categories (CLAUDE.md §9): grouped list with icons; open one to rename, recolour, hide or set a limit. */
export default function Categories() {
  const t = useTheme();
  const cats = useCategories(true);
  const { data: model } = useData(async (ctx) => (await loadBayes(ctx)).model, []);
  const learned = learnedCounts(model ?? emptyModel());
  const privacy = useUiStore((s) => s.privacyMode);
  const [arranging, setArranging] = useState(false);
  const [busy, setBusy] = useState(false);
  const sections = categorySections(cats.list);

  async function move(id: string, delta: -1 | 1) {
    const order = moveWithinSection(cats.list, id, delta);
    if (!order || busy) return;
    setBusy(true);
    try {
      await reorderCategories(appCtx().db, order);
      notifyDataChanged();
    } catch (e) {
      safeLog('categories', String(e));
      showToast('That did not save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const subtitle = (c: CategoryRow) => {
    if (c.hidden) return 'Hidden from pickers';
    const n = learned.byCategory.get(c.id) ?? 0;
    const limit = c.monthlyLimit ? `Limit ${privacy ? 'hidden' : formatINRCompact(c.monthlyLimit)} a month` : null;
    return [limit, n > 0 ? `${n} learned` : null].filter(Boolean).join(' · ') || undefined;
  };

  return (
    <Screen>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
        <IconTile name="sparkles" size={40} />
        <View style={{ flex: 1, gap: t.spacing.s1 }}>
          <Text variant="headline">
            {learned.total > 0
              ? `Learned from ${learned.total} entries you checked`
              : 'Learning starts when you check entries'}
          </Text>
          <Text variant="footnote" tone="secondary">
            Every time you confirm or fix a category, Paisa Book gets better at guessing the next one. It all stays on
            this phone.
          </Text>
        </View>
      </Card>

      <SectionHeader
        title="Your categories"
        action={{ label: arranging ? 'Done' : 'Reorder', onPress: () => setArranging((v) => !v) }}
      />
      {arranging ? (
        <Text variant="footnote" tone="secondary">
          Move a category up or down within its group. Pickers follow this order.
        </Text>
      ) : null}

      {sections.map((s) => (
        <View key={s.key} style={{ gap: t.spacing.s2 }}>
          <Text variant="footnote" tone="secondary" accessibilityRole="header" style={{ fontWeight: '600' }}>
            {s.title}
          </Text>
          <Card style={{ paddingVertical: t.spacing.s1, gap: 0 }}>
            {s.items.map((c, i) => (
              <View
                key={c.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderColor: t.colors.border,
                }}
              >
                <View style={{ flex: 1 }}>
                  <ListRow
                    title={c.name}
                    subtitle={subtitle(c)}
                    icon={categoryIconName(c)}
                    iconColor={c.color}
                    chevron={!arranging}
                    onPress={arranging ? undefined : () => open(c.id)}
                    accessibilityLabel={`${c.name}${c.hidden ? ', hidden' : ''}. ${
                      learned.byCategory.get(c.id) ?? 0
                    } learned. Open`}
                  />
                </View>
                {arranging ? (
                  <>
                    <ArrowButton
                      label={`Move ${c.name} up`}
                      icon="chevron-up"
                      disabled={i === 0 || busy}
                      onPress={() => void move(c.id, -1)}
                    />
                    <ArrowButton
                      label={`Move ${c.name} down`}
                      icon="chevron-down"
                      disabled={i === s.items.length - 1 || busy}
                      onPress={() => void move(c.id, 1)}
                    />
                  </>
                ) : null}
              </View>
            ))}
          </Card>
        </View>
      ))}

      <Button label="Add a category" kind="secondary" onPress={() => open('new')} />
    </Screen>
  );
}

function ArrowButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: string;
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
      hitSlop={4}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}
    >
      <Icon name={icon} size={20} tone="accent" />
    </Pressable>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';
