/**
 * Tab bar for the web app (home-screen app on the iPhone). Native tabs only exist in the iOS app, so the
 * web build gets a classic bottom bar with the same five tabs, icons and Quick tag badge.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUntaggedCount } from '../../features/quicktag/useUntaggedCount';
import { useTheme } from '../../ui/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

function tabIcon(active: IconName, idle: IconName) {
  function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Ionicons name={focused ? active : idle} size={24} color={color as string} />;
  }
  return TabIcon;
}

export default function TabsLayout() {
  const t = useTheme();
  const untagged = useUntaggedCount();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.colors.primary,
        tabBarInactiveTintColor: t.colors.text3,
        tabBarStyle: {
          backgroundColor: t.colors.surface,
          borderTopColor: t.colors.border,
          height: 66 + insets.bottom,
          paddingTop: 4,
          paddingBottom: 4 + insets.bottom,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600', lineHeight: 14 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home', 'home-outline') }} />
      <Tabs.Screen
        name="activity"
        options={{
          title: 'Activity',
          tabBarIcon: tabIcon('list', 'list-outline'),
          tabBarBadge: untagged > 0 ? untagged : undefined,
        }}
      />
      <Tabs.Screen name="emis" options={{ title: 'EMIs', tabBarIcon: tabIcon('calendar', 'calendar-outline') }} />
      <Tabs.Screen
        name="insights"
        options={{ title: 'Intelligence', tabBarIcon: tabIcon('sparkles', 'sparkles-outline') }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: tabIcon('ellipsis-horizontal-circle', 'ellipsis-horizontal-circle-outline'),
        }}
      />
    </Tabs>
  );
}
