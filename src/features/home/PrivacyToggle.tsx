import { Pressable } from 'react-native';

import { useUiStore } from '../../state/ui-store';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

/** Header button that hides or shows every amount in the app. */
export function PrivacyToggle() {
  const t = useTheme();
  const privacyMode = useUiStore((s) => s.privacyMode);
  const togglePrivacy = useUiStore((s) => s.togglePrivacy);
  return (
    <Pressable
      onPress={togglePrivacy}
      accessibilityRole="switch"
      accessibilityState={{ checked: privacyMode }}
      accessibilityLabel="Hide amounts"
      hitSlop={8}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? t.colors.surface3 : t.colors.surface2,
      })}
    >
      <Icon name={privacyMode ? 'eye-off' : 'eye'} size={22} tone={privacyMode ? 'accent' : 'secondary'} />
    </Pressable>
  );
}
