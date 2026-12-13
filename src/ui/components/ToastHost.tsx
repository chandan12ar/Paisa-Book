import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useToastStore } from '../../state/toast-store';
import { useTheme } from '../theme';
import { Text } from './Text';

/** One toast at a time, with an optional action (Undo). Auto-hides after 5 s. */
export function ToastHost() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToastStore((s) => s.toast);
  const hide = useToastStore((s) => s.hide);
  useEffect(() => {
    if (!toast) return;
    const h = setTimeout(hide, 5000);
    return () => clearTimeout(h);
  }, [toast, hide]);
  if (!toast) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        position: 'absolute',
        left: t.spacing.s4,
        right: t.spacing.s4,
        bottom: insets.bottom + 90,
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.s3,
        padding: t.spacing.s3,
        paddingLeft: t.spacing.s4,
        borderRadius: t.radius.r3,
        backgroundColor: t.scheme === 'dark' ? t.colors.surface2 : t.colors.text,
        borderWidth: 1,
        borderColor: t.colors.border,
      }}
    >
      <Text variant="subhead" style={{ flex: 1, color: t.scheme === 'dark' ? t.colors.text : t.colors.bg }}>
        {toast.message}
      </Text>
      {toast.actionLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={toast.actionLabel}
          hitSlop={8}
          onPress={() => {
            toast.onAction?.();
            hide();
          }}
          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: t.spacing.s2 }}
        >
          <Text variant="headline" style={{ color: t.scheme === 'dark' ? t.colors.primary : t.colors.info }}>
            {toast.actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
