import * as Haptics from 'expo-haptics';
import { Pressable, ScrollView, View } from 'react-native';

import { Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';
import { SECTIONS, type SectionKey } from './icons';

/** The row of section buttons under the month: icon + label pills, scrolls sideways, selected is filled. */
export function SectionTabs({ value, onChange }: { value: SectionKey; onChange: (k: SectionKey) => void }) {
  const t = useTheme();
  return (
    <View style={{ marginHorizontal: -t.spacing.s4 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        contentContainerStyle={{ paddingHorizontal: t.spacing.s4, gap: t.spacing.s2 }}
      >
        {SECTIONS.map((s) => {
          const on = s.key === value;
          return (
            <Pressable
              key={s.key}
              testID={`section-${s.key}`}
              onPress={() => {
                if (on) return;
                void Haptics.selectionAsync().catch(() => undefined);
                onChange(s.key);
              }}
              accessibilityRole="tab"
              accessibilityLabel={s.label}
              accessibilityState={{ selected: on }}
              style={({ pressed }) => ({
                minHeight: 44,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: t.spacing.s4,
                borderRadius: t.radius.pill,
                borderWidth: 1,
                borderColor: on ? t.colors.primaryFill : t.colors.border,
                backgroundColor: on ? t.colors.primaryFill : pressed ? t.colors.surface3 : t.colors.surface2,
              })}
            >
              <Icon name={s.icon} size={16} color={on ? t.colors.onPrimary : t.colors.text2} />
              <Text
                variant="subhead"
                style={{ color: on ? t.colors.onPrimary : t.colors.text, fontWeight: on ? '600' : '400' }}
              >
                {s.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
