import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { appCtx } from '../../data/app-ctx';
import { setJson, SETTING_KEYS } from '../../data/repos/settings';
import { notifyDataChanged } from '../../state/data-store';
import { Card, ProgressBar, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

export interface SetupState {
  balance: boolean;
  payday: boolean;
  capture: boolean;
  entries: boolean;
}

type Route = '/accounts' | '/money' | '/relay' | '/import';

/** The setup steps in order, each with the screen that does it. Pure, so it can be tested. */
export function setupSteps(state: SetupState): { key: keyof SetupState; done: boolean; title: string; go: Route }[] {
  return [
    { key: 'balance', done: state.balance, title: 'Add your bank account and balance', go: '/accounts' },
    { key: 'payday', done: state.payday, title: 'Set your payday', go: '/money' },
    { key: 'capture', done: state.capture, title: 'Turn on auto-capture for bank SMS', go: '/relay' },
    { key: 'entries', done: state.entries, title: 'Bring in your old tracker or paste messages', go: '/import' },
  ];
}

/**
 * First-run checklist on Home, compact. Each open step goes straight to the screen that does it; "Hide"
 * dismisses the card for good, and it hides itself once every step is done.
 */
export function SetupCard({ state }: { state: SetupState }) {
  const t = useTheme();
  const steps = setupSteps(state);
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  return (
    <Card style={{ gap: t.spacing.s2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" accessibilityRole="header">
            Finish setting up
          </Text>
          <Text variant="footnote" tone="secondary">{`${done} of ${steps.length} done`}</Text>
        </View>
        <Pressable
          onPress={() => void setJson(appCtx().db, SETTING_KEYS.onboardingDone, true).then(notifyDataChanged)}
          accessibilityRole="button"
          accessibilityLabel="Hide the setup list"
          hitSlop={8}
          style={{ minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <Text variant="subhead" tone="accent">
            Hide
          </Text>
        </Pressable>
      </View>
      <ProgressBar
        value={done / steps.length}
        color={t.colors.success}
        label={`${done} of ${steps.length} setup steps done`}
      />
      <View style={{ marginTop: t.spacing.s1 }}>
        {steps.map((s) => (
          <Pressable
            key={s.key}
            onPress={() => router.push(s.go)}
            disabled={s.done}
            accessibilityRole="button"
            accessibilityState={{ disabled: s.done, checked: s.done }}
            accessibilityLabel={`${s.title}${s.done ? ', done' : ''}`}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: t.spacing.s3,
              minHeight: 44,
              borderRadius: t.radius.r1,
              backgroundColor: pressed ? t.colors.surface2 : 'transparent',
            })}
          >
            <Icon
              name={s.done ? 'checkmark-circle' : 'ellipse-outline'}
              size={22}
              tone={s.done ? 'success' : 'tertiary'}
            />
            <Text
              variant="subhead"
              tone={s.done ? 'tertiary' : 'primary'}
              style={{ flex: 1, textDecorationLine: s.done ? 'line-through' : 'none' }}
            >
              {s.title}
            </Text>
            {!s.done ? <Icon name="chevron-forward" size={16} tone="tertiary" /> : null}
          </Pressable>
        ))}
      </View>
    </Card>
  );
}
