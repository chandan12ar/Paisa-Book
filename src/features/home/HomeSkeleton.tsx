import { View, type DimensionValue } from 'react-native';

import { Card } from '../../ui/components';
import { useTheme } from '../../ui/theme';

function Bone({ width, height }: { width: DimensionValue; height: number }) {
  const t = useTheme();
  return <View style={{ width, height, borderRadius: t.radius.r1, backgroundColor: t.colors.surface2 }} />;
}

/** Placeholder shapes while the month loads, so Home never flashes ₹0 before the real numbers. */
export function HomeSkeleton() {
  const t = useTheme();
  return (
    <View testID="home-skeleton" accessible accessibilityLabel="Loading this month" style={{ gap: t.spacing.s4 }}>
      <Card style={{ gap: t.spacing.s3 }}>
        <Bone width="40%" height={14} />
        <Bone width="65%" height={36} />
        <Bone width="35%" height={20} />
        <View style={{ flexDirection: 'row', gap: t.spacing.s3, marginTop: t.spacing.s2 }}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ flex: 1, gap: 6 }}>
              <Bone width="60%" height={10} />
              <Bone width="80%" height={18} />
            </View>
          ))}
        </View>
      </Card>
      <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={{ flex: 1 }}>
            <Bone width="100%" height={84} />
          </View>
        ))}
      </View>
      <Card style={{ gap: t.spacing.s3 }}>
        <Bone width="50%" height={16} />
        <Bone width="100%" height={140} />
      </Card>
    </View>
  );
}
