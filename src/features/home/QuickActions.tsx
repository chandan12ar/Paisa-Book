import { Pressable, View } from 'react-native';

import { Text } from '../../ui/components';
import { IconTile } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

export interface QuickAction {
  key: string;
  label: string;
  icon: string;
  /** Read by VoiceOver: what the tile does. */
  hint: string;
  onPress: () => void;
  /** A small count on the tile (e.g. payments waiting for a tag). Hidden at 0. */
  badge?: number;
}

/** A row of equal tiles for the things done most often from Home. */
export function QuickActions({ actions }: { actions: QuickAction[] }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
      {actions.map((a) => (
        <Pressable
          key={a.key}
          onPress={a.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${a.label}${a.badge ? `, ${a.badge} waiting` : ''}`}
          accessibilityHint={a.hint}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 84,
            alignItems: 'center',
            justifyContent: 'center',
            gap: t.spacing.s2,
            paddingVertical: t.spacing.s3,
            paddingHorizontal: t.spacing.s1,
            borderRadius: t.radius.r3,
            borderWidth: 1,
            borderColor: t.colors.border,
            backgroundColor: pressed ? t.colors.surface2 : t.colors.surface,
          })}
        >
          <View>
            <IconTile name={a.icon} size={40} />
            {a.badge ? (
              <View
                style={{
                  position: 'absolute',
                  top: -6,
                  right: -10,
                  minWidth: 20,
                  height: 20,
                  paddingHorizontal: 5,
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: t.colors.dangerFill,
                  borderWidth: 2,
                  borderColor: t.colors.surface,
                }}
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
              >
                <Text variant="caption" style={{ color: '#FFFFFF', fontWeight: '700', lineHeight: 14 }}>
                  {a.badge > 99 ? '99+' : String(a.badge)}
                </Text>
              </View>
            ) : null}
          </View>
          <Text variant="footnote" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
