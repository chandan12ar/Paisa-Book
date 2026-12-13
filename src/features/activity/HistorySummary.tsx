import { formatINR, formatINRCompact, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { StatRow, StatTile } from '../../ui/components';
import { useTheme } from '../../ui/theme';
import type { ActivitySummary } from './buildSections';

/** Whole rupees for a tile: the tile is a glance, the rows carry the paise. */
function rupees(paise: number): number {
  return Math.round(paise / 100) * 100;
}

/** Spent · Received · Entries for what the list shows, as three small tiles. */
export function HistorySummary({ summary }: { summary: ActivitySummary }) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  // The tiles are a third of the width, so a lakh or more shows short (₹1.2L).
  const money = (p: number) =>
    privacy ? MASKED_AMOUNT : Math.abs(p) >= 1_00_000_00 ? formatINRCompact(p) : formatINR(rupees(p));
  const said = (p: number) => (privacy ? 'amount hidden' : spokenINR(p));
  return (
    <StatRow>
      <StatTile
        label="Spent"
        accent={t.colors.primary}
        value={money(summary.spent)}
        accessibilityLabel={`Spent, ${said(summary.spent)}`}
      />
      <StatTile
        label="Received"
        accent={t.colors.success}
        value={money(summary.received)}
        tone={summary.received > 0 && !privacy ? 'success' : 'primary'}
        accessibilityLabel={`Received, ${said(summary.received)}`}
      />
      <StatTile
        label="Entries"
        accent={t.colors.gold}
        value={String(summary.entries)}
        accessibilityLabel={summary.entries === 1 ? '1 entry' : `${summary.entries} entries`}
      />
    </StatRow>
  );
}
