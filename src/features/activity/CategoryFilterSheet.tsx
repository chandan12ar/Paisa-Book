import type { ReactNode } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { CategoryRow } from '../../data/repos/categories';
import { Text } from '../../ui/components';
import { CategoryIcon, Icon } from '../../ui/icons';
import { useSheetTopInset } from '../../ui/sheet-insets';
import { useTheme } from '../../ui/theme';

interface Props {
  visible: boolean;
  categories: CategoryRow[];
  selectedId: string | null;
  onPick: (id: string | null) => void;
  onClose: () => void;
}

/** A plain list of categories to narrow Activity to one. */
export function CategoryFilterSheet({ visible, categories, selectedId, onPick, onClose }: Props) {
  const t = useTheme();
  const sheetTop = useSheetTopInset();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: t.colors.bg, paddingTop: sheetTop }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: t.spacing.s4,
            paddingVertical: t.spacing.s3,
          }}
        >
          <Text variant="title2" accessibilityRole="header">
            Show one category
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={8}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="close" size={24} tone="secondary" />
          </Pressable>
        </View>
        <FlatList
          data={categories}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ paddingHorizontal: t.spacing.s4, paddingBottom: t.spacing.s8 }}
          ListHeaderComponent={
            selectedId ? (
              <Row
                label="All categories"
                icon={<Icon name="apps-outline" size={22} tone="accent" />}
                on={false}
                onPress={() => onPick(null)}
              />
            ) : undefined
          }
          renderItem={({ item }) => (
            <Row
              label={item.name}
              icon={<CategoryIcon category={item} size={36} />}
              on={item.id === selectedId}
              onPress={() => onPick(item.id)}
            />
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

function Row({ label, icon, on, onPress }: { label: string; icon: ReactNode; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.s3,
        minHeight: 56,
        borderBottomWidth: 1,
        borderBottomColor: t.colors.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ width: 36, alignItems: 'center' }}>{icon}</View>
      <Text variant="callout" style={{ flex: 1 }}>
        {label}
      </Text>
      {on ? <Icon name="checkmark" size={20} tone="accent" /> : null}
    </Pressable>
  );
}
