import { NativeTabs } from 'expo-router/native-tabs';

import { useUntaggedCount } from '../../features/quicktag/useUntaggedCount';

export default function TabsLayout() {
  const untagged = useUntaggedCount();
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="activity">
        <NativeTabs.Trigger.Label>Activity</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet.rectangle" md="list" />
        {/* Payments waiting for a Quick tag. */}
        <NativeTabs.Trigger.Badge hidden={untagged === 0}>
          {untagged > 0 ? String(untagged) : undefined}
        </NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="emis">
        <NativeTabs.Trigger.Label>EMIs</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar.badge.clock" md="event" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="insights">
        <NativeTabs.Trigger.Label>Intelligence</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="sparkles" md="insights" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="ellipsis.circle" md="more_horiz" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
