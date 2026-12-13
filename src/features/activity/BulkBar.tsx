import { Pressable, ScrollView, View } from 'react-native';

import { Chip, Text } from '../../ui/components';
import { useTabBarClearance } from '../../ui/layout';
import { useTheme } from '../../ui/theme';

export interface BulkCategory {
  id: string;
  name: string;
  emoji?: string | null;
}

interface Props {
  count: number;
  categories: BulkCategory[];
  onMove: (categoryId: string) => void;
  onDelete: () => void;
  onCancel: () => void;
}

/** Height of the bar itself, so lists can leave room for it above the tab bar. */
export const BULK_BAR_HEIGHT = 150;

/** Select-mode actions on Activity: move to a category, delete, or cancel. Sits above the floating tab bar. */
export function BulkBar({ count, categories, onMove, onDelete, onCancel }: Props) {
  const t = useTheme();
  const clearance = useTabBarClearance();
  const none = count === 0;
  return (
    <View
      testID="bulk-bar"
      style={{
        position: 'absolute',
        left: t.spacing.s2,
        right: t.spacing.s2,
        bottom: clearance + t.spacing.s2,
        paddingVertical: t.spacing.s3,
        backgroundColor: t.colors.surface,
        borderRadius: t.radius.r3,
        borderWidth: 1,
        borderColor: t.colors.border,
        gap: t.spacing.s2,
        shadowColor: '#000',
        shadowOpacity: 0.3,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: t.spacing.s4,
          gap: t.spacing.s3,
        }}
      >
        <Text variant="subhead" tone="secondary" accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>
          {none ? 'Tap entries to select them' : `${count} selected · move to`}
        </Text>
        <View style={{ flexDirection: 'row', gap: t.spacing.s4 }}>
          <Pressable
            onPress={onDelete}
            disabled={none}
            accessibilityRole="button"
            accessibilityLabel={none ? 'Delete' : `Delete ${count} ${count === 1 ? 'entry' : 'entries'}`}
            accessibilityState={{ disabled: none }}
            hitSlop={8}
            style={{ minHeight: 44, justifyContent: 'center', opacity: none ? 0.4 : 1 }}
          >
            <Text variant="headline" style={{ color: t.colors.danger }}>
              Delete
            </Text>
          </Pressable>
          <Pressable
            onPress={onCancel}
            accessibilityRole="button"
            accessibilityLabel="Cancel selecting"
            hitSlop={8}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <Text variant="headline" tone="accent">
              Cancel
            </Text>
          </Pressable>
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: t.spacing.s2, paddingHorizontal: t.spacing.s4 }}
      >
        {categories.map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            emoji={c.emoji ?? undefined}
            selected={false}
            onPress={none ? undefined : () => onMove(c.id)}
            accessibilityLabel={`Move to ${c.name}`}
          />
        ))}
      </ScrollView>
    </View>
  );
}
