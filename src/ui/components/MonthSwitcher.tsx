import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';

import { monthLabel } from '../../core/dates';
import { addMonths } from '../../core/emi/schedule';
import { currentMonth, useSelectedMonth } from '../../state/month-store';
import { Icon } from '../icons';
import { useTheme } from '../theme';
import { Text } from './Text';

/**
 * ‹ December 2026 › with a tap on the month to jump anywhere. Shared by Home, Activity and Intelligence.
 * Future months are off: there is nothing to show yet.
 */
export function MonthSwitcher({ compact = false }: { compact?: boolean }) {
  const t = useTheme();
  const { month, isCurrent, prev, next, setMonth, reset } = useSelectedMonth();
  const [picking, setPicking] = useState(false);
  const tap = (fn: () => void) => () => {
    void Haptics.selectionAsync().catch(() => undefined);
    fn();
  };
  const arrow = (dir: 'back' | 'forward', onPress: () => void, disabled = false) => (
    <Pressable
      onPress={tap(onPress)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={dir === 'back' ? 'Previous month' : 'Next month'}
      accessibilityState={{ disabled }}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? t.colors.surface3 : t.colors.surface2,
        opacity: disabled ? 0.35 : 1,
      })}
    >
      <Icon name={dir === 'back' ? 'chevron-back' : 'chevron-forward'} size={20} tone="accent" />
    </Pressable>
  );
  return (
    <View testID="month-switcher" style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
      {arrow('back', prev)}
      <Pressable
        onPress={() => setPicking(true)}
        accessibilityRole="button"
        accessibilityLabel={`${monthLabel(month)}. Choose a month`}
        accessibilityLiveRegion="polite"
        style={({ pressed }) => ({
          flex: compact ? undefined : 1,
          minHeight: 40,
          paddingHorizontal: t.spacing.s3,
          borderRadius: 20,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          backgroundColor: pressed ? t.colors.surface3 : t.colors.surface2,
        })}
      >
        <Icon name="calendar" size={16} tone="accent" />
        <Text variant="headline">{monthLabel(month)}</Text>
        <Icon name="chevron-down" size={14} tone="secondary" />
      </Pressable>
      {arrow('forward', next, isCurrent)}
      {!isCurrent && !compact ? (
        <Pressable
          onPress={tap(reset)}
          accessibilityRole="button"
          accessibilityLabel="Back to this month"
          hitSlop={6}
          style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 }}
        >
          <Text variant="subhead" tone="accent">
            Today
          </Text>
        </Pressable>
      ) : null}
      <MonthPicker
        visible={picking}
        value={month}
        onClose={() => setPicking(false)}
        onPick={(m) => {
          setMonth(m);
          setPicking(false);
        }}
      />
    </View>
  );
}

/** A year with its 12 months; future months are off. */
export function MonthPicker({
  visible,
  value,
  onPick,
  onClose,
}: {
  visible: boolean;
  value: string;
  onPick: (month: string) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const now = currentMonth();
  const [year, setYear] = useState(Number(value.slice(0, 4)));
  const thisYear = Number(now.slice(0, 4));
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onShow={() => setYear(Number(value.slice(0, 4)))}
    >
      <Pressable
        onPress={onClose}
        accessibilityLabel="Close"
        style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'center', padding: t.spacing.s5 }}
      >
        <Pressable
          onPress={() => undefined}
          style={{
            backgroundColor: t.colors.surface,
            borderRadius: t.radius.r4,
            borderWidth: 1,
            borderColor: t.colors.border,
            padding: t.spacing.s4,
            gap: t.spacing.s4,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable
              onPress={() => setYear((y) => y - 1)}
              accessibilityRole="button"
              accessibilityLabel="Previous year"
              hitSlop={8}
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="chevron-back" size={22} tone="accent" />
            </Pressable>
            <Text variant="title2" accessibilityRole="header">
              {year}
            </Text>
            <Pressable
              onPress={() => setYear((y) => Math.min(thisYear, y + 1))}
              disabled={year >= thisYear}
              accessibilityRole="button"
              accessibilityLabel="Next year"
              hitSlop={8}
              style={{
                width: 44,
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: year >= thisYear ? 0.3 : 1,
              }}
            >
              <Icon name="chevron-forward" size={22} tone="accent" />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
            {Array.from({ length: 12 }, (_, i) => {
              const m = `${year}-${String(i + 1).padStart(2, '0')}`;
              const future = m > now;
              const on = m === value;
              return (
                <Pressable
                  key={m}
                  onPress={() => onPick(m)}
                  disabled={future}
                  accessibilityRole="button"
                  accessibilityLabel={monthLabel(m)}
                  accessibilityState={{ selected: on, disabled: future }}
                  style={({ pressed }) => ({
                    width: '31.5%',
                    minHeight: 48,
                    borderRadius: t.radius.r2,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? t.colors.primaryFill : pressed ? t.colors.surface3 : t.colors.surface2,
                    opacity: future ? 0.3 : 1,
                  })}
                >
                  <Text variant="headline" style={on ? { color: t.colors.onPrimary } : undefined}>
                    {monthLabel(m, 'abbr')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            onPress={() => onPick(addMonths(now, 0))}
            accessibilityRole="button"
            style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text variant="headline" tone="accent">
              This month
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
