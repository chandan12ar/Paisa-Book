import { View } from 'react-native';

import { Card } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import type { SectionKey } from './icons';
import { SkeletonBlock, SkeletonCards } from './Skeleton';

/** Grey blocks in the rough shape of each section, so the screen doesn't jump when the numbers arrive. */
export function SectionSkeleton({ section }: { section: SectionKey }) {
  const t = useTheme();
  const chart = section === 'spending' || section === 'people' || section === 'trends';
  return (
    <SkeletonCards>
      <SkeletonBlock width="70%" height={24} />
      <Card style={{ gap: t.spacing.s3 }}>
        {chart ? (
          <View style={{ alignItems: 'center' }}>
            <SkeletonBlock width={section === 'trends' ? '100%' : 180} height={section === 'trends' ? 160 : 180} />
          </View>
        ) : (
          <>
            <SkeletonBlock width="40%" height={16} />
            <SkeletonBlock width="60%" height={40} />
            <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
              <SkeletonBlock flex height={60} />
              <SkeletonBlock flex height={60} />
              <SkeletonBlock flex height={60} />
            </View>
          </>
        )}
      </Card>
      <Card style={{ gap: t.spacing.s2 }}>
        <SkeletonBlock width="50%" height={18} />
        <SkeletonBlock height={14} />
        <SkeletonBlock width="80%" height={14} />
      </Card>
    </SkeletonCards>
  );
}
