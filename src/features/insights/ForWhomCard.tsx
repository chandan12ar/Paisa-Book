import { anyTagged, type WhoKey, type WhoShare } from '../../core/insights/for-whom';
import { FOR_WHOM_LABELS } from '../../core/quicktag/for-whom';
import { Card, SectionHeader, Text } from '../../ui/components';
import { BarList } from './charts';

const label = (w: WhoKey) => (w === 'untagged' ? 'Not tagged' : FOR_WHOM_LABELS[w]);

/** This month's spending by who it was for. Hidden until at least one payment carries a "for whom". */
export function ForWhomCard({ shares, title = 'Who it was for' }: { shares: readonly WhoShare[]; title?: string }) {
  if (!anyTagged(shares)) return null;
  return (
    <>
      <SectionHeader title={title} />
      <Card>
        <BarList
          items={shares.map((s) => ({
            key: s.who,
            label: label(s.who),
            value: s.amount,
            note: `${s.count} ${s.count === 1 ? 'payment' : 'payments'}`,
          }))}
        />
        <Text variant="footnote" tone="tertiary">
          Tag payments as Self, Family, Friends or Other when Paisa Book asks, or on any entry.
        </Text>
      </Card>
    </>
  );
}
