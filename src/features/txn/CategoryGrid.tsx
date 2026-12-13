import { View } from 'react-native';

import type { CategoryRow } from '../../data/repos/categories';
import { Chip } from '../../ui/components';
import { useTheme } from '../../ui/theme';

export function CategoryGrid({
  categories,
  value,
  onChange,
}: {
  categories: CategoryRow[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const t = useTheme();
  return (
    <View accessibilityLabel="Category" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
      {categories.map((c) => (
        <Chip key={c.id} label={c.name} emoji={c.emoji} selected={value === c.id} onPress={() => onChange(c.id)} />
      ))}
    </View>
  );
}
