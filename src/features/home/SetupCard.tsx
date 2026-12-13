import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { appCtx } from '../../data/app-ctx';
import { setJson, SETTING_KEYS } from '../../data/repos/settings';
import { notifyDataChanged } from '../../state/data-store';
import { Card, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

export interface SetupState {
  balance: boolean;
  payday: boolean;
  capture: boolean;
  entries: boolean;
}

/** First-run checklist on Home. Each row goes straight to the screen that does it; it hides itself when all are done. */
export function SetupCard({ state }: { state: SetupState }) {
  const t = useTheme();
  const steps = [
    { done: state.balance, title: 'Add your bank account and balance', go: '/accounts' as const },
    { done: state.payday, title: 'Set your payday', go: '/money' as const },
    { done: state.capture, title: 'Turn on auto-capture for bank SMS', go: '/relay' as const },
    { done: state.entries, title: 'Bring in your old tracker or paste messages', go: '/import' as const },
  ];
  const left = steps.filter((s) => !s.done).length;
  if (left === 0) return null;
  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="headline">{`Get set up · ${4 - left} of 4 done`}</Text>
        <Pressable
          onPress={() => void setJson(appCtx().db, SETTING_KEYS.onboardingDone, true).then(notifyDataChanged)}
          accessibilityRole="button"
          accessibilityLabel="Hide the setup list"
          hitSlop={8}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <Text variant="subhead" tone="accent">
            Hide
          </Text>
        </Pressable>
      </View>
      {steps.map((s) => (
        <Pressable
          key={s.title}
          onPress={() => router.push(s.go)}
          disabled={s.done}
          accessibilityRole="button"
          accessibilityState={{ disabled: s.done, checked: s.done }}
          accessibilityLabel={`${s.title}${s.done ? ', done' : ''}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3, minHeight: 44 }}
        >
          <Text
            variant="body"
            tone={s.done ? 'success' : 'tertiary'}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {s.done ? '✓' : '○'}
          </Text>
          <Text
            variant="body"
            tone={s.done ? 'tertiary' : 'primary'}
            style={{ flex: 1, textDecorationLine: s.done ? 'line-through' : 'none' }}
          >
            {s.title}
          </Text>
          {!s.done ? (
            <Text variant="body" tone="tertiary" accessibilityElementsHidden importantForAccessibility="no">
              ›
            </Text>
          ) : null}
        </Pressable>
      ))}
    </Card>
  );
}
