import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type RefreshControlProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '../theme';
import { Text } from './Text';

interface Props {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  refreshControl?: React.ReactElement<RefreshControlProps>;
}

/** Safe area + large title + optional scroll. Leave out title on stack screens: the native header shows it. */
export function Screen({ title, right, children, scroll = true, refreshControl }: Props) {
  const t = useTheme();
  const header = title ? (
    <View
      style={[
        styles.header,
        { paddingHorizontal: t.spacing.s4, paddingTop: t.spacing.s2, paddingBottom: t.spacing.s3 },
      ]}
    >
      <Text variant="largeTitle" accessibilityRole="header" maxFontSizeMultiplier={1.4} style={{ flexShrink: 1 }}>
        {title}
      </Text>
      {right}
    </View>
  ) : null;
  return (
    <SafeAreaView edges={title ? ['top'] : []} style={[styles.flex, { backgroundColor: t.colors.bg }]}>
      {scroll ? (
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ paddingBottom: t.spacing.s10 * 2 }}
          refreshControl={refreshControl}
        >
          {header}
          <View style={{ paddingHorizontal: t.spacing.s4, gap: t.spacing.s4 }}>{children}</View>
        </ScrollView>
      ) : (
        <View style={styles.flex}>
          {header}
          {children}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    columnGap: 12,
  },
});
