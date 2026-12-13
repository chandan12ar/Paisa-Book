import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

interface Props<T extends string> {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  accessibilityLabel: string;
}

export function Segmented<T extends string>({ value, options, onChange, accessibilityLabel }: Props<T>) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: 'row',
        backgroundColor: t.colors.surface2,
        borderRadius: t.radius.r2,
        padding: 3,
        gap: 3,
      }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={{
              flex: 1,
              minHeight: 44,
              paddingHorizontal: 6,
              paddingVertical: 4,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: t.radius.r1 + 2,
              backgroundColor: on ? t.colors.primarySoft : 'transparent',
              borderWidth: on ? 1 : 0,
              borderColor: on ? t.colors.primary : t.colors.fieldBorder,
            }}
          >
            <Text
              variant="subhead"
              style={{ fontWeight: on ? '600' : '400', textAlign: 'center' }}
              tone={on ? 'primary' : 'secondary'}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
