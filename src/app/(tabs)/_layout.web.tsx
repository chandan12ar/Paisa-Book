/**
 * Tab bar for the web app (home-screen app on the iPhone): a floating pill above the home indicator with
 * Add, Dashboard, History, Money and More. Add opens a new entry instead of a tab. The bar sits below the
 * screen's content (not over it), so nothing scrolls behind it.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUntaggedCount } from '../../features/quicktag/useUntaggedCount';
import { Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { label: string; active: IconName; idle: IconName }> = {
  index: { label: 'Dashboard', active: 'grid', idle: 'grid-outline' },
  activity: { label: 'History', active: 'time', idle: 'time-outline' },
  money: { label: 'Money', active: 'wallet', idle: 'wallet-outline' },
  more: { label: 'More', active: 'ellipsis-horizontal-circle', idle: 'ellipsis-horizontal-circle-outline' },
};

function PillTabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const untagged = useUntaggedCount();
  return (
    <View
      style={{
        backgroundColor: t.colors.bg,
        paddingHorizontal: t.spacing.s3,
        paddingTop: t.spacing.s1,
        paddingBottom: Math.max(insets.bottom, t.spacing.s3),
      }}
    >
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: t.colors.surface,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: t.colors.border,
          paddingHorizontal: 6,
          paddingVertical: 6,
          boxShadow: '0 6px 24px rgba(0,0,0,0.10)',
        }}
      >
        <Pressable
          onPress={() => router.push('/txn/new')}
          accessibilityRole="button"
          accessibilityLabel="Add an entry"
          testID="tab-add"
          style={({ pressed }) => ({
            width: 52,
            height: 52,
            borderRadius: 26,
            marginRight: 2,
            backgroundColor: t.colors.gold,
            borderWidth: 2,
            borderColor: t.scheme === 'dark' ? '#FFE08A' : '#F7D27A',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Ionicons name="add" size={30} color={t.colors.onGold} />
        </Pressable>
        {state.routes.map((route, index) => {
          const meta = TABS[route.name];
          if (!meta) return null;
          const focused = state.index === index;
          const color = focused ? t.colors.primary : t.colors.text3;
          const badge = route.name === 'activity' && untagged > 0 ? untagged : 0;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={badge ? `${meta.label}, ${badge} to tag` : meta.label}
              testID={`tab-${route.name}`}
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                height: 52,
                gap: 2,
                marginHorizontal: 2,
                borderRadius: 26,
                backgroundColor: focused ? t.colors.primarySoft : 'transparent',
              }}
            >
              <View>
                <Ionicons name={focused ? meta.active : meta.idle} size={22} color={color} />
                {badge ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: -4,
                      right: -10,
                      minWidth: 16,
                      height: 16,
                      borderRadius: 8,
                      paddingHorizontal: 4,
                      backgroundColor: t.colors.danger,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 10, lineHeight: 12, fontWeight: '700' }}>
                      {badge > 99 ? '99+' : String(badge)}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                numberOfLines={1}
                style={{ fontSize: 10, lineHeight: 13, fontWeight: focused ? '700' : '500', color }}
              >
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <PillTabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Dashboard' }} />
      <Tabs.Screen name="activity" options={{ title: 'History' }} />
      <Tabs.Screen name="money" options={{ title: 'Money' }} />
      <Tabs.Screen name="more" options={{ title: 'More' }} />
    </Tabs>
  );
}
