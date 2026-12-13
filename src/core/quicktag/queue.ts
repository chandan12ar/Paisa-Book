/**
 * Which captured payments the Quick tag sheet asks about. Only money going out that arrived on its own
 * (bank SMS through the relay, or a notification), not yet tagged, and recent: older entries are left to
 * the normal edit screen so the sheet never turns into a backlog.
 */
export const QUICK_TAG_SOURCES: readonly string[] = ['sms', 'notification'];
export const QUICK_TAG_WINDOW_HOURS = 72;

export interface QueueRow {
  id: string;
  date: string;
  time: string | null;
  createdAt: string;
  source: string;
  direction: 'debit' | 'credit';
  kind: string;
  taggedAt: string | null;
  /** Set when the user tapped Skip: never asked again, but a late Shortcut answer still applies. */
  quickTagSkippedAt?: string | null;
  deletedAt: string | null;
}

export function needsQuickTag(r: QueueRow, now: Date, windowHours = QUICK_TAG_WINDOW_HOURS): boolean {
  if (r.deletedAt || r.taggedAt || r.quickTagSkippedAt) return false;
  if (r.direction !== 'debit' || r.kind !== 'expense') return false;
  if (!QUICK_TAG_SOURCES.includes(r.source)) return false;
  const created = Date.parse(r.createdAt);
  if (Number.isNaN(created)) return false;
  return now.getTime() - created <= windowHours * 3_600_000;
}

/** Ids to ask about, newest payment first, leaving out any already shown (or skipped) this session. */
export function quickTagQueue(
  rows: readonly QueueRow[],
  now: Date,
  skip: ReadonlySet<string> = new Set(),
  windowHours = QUICK_TAG_WINDOW_HOURS,
): string[] {
  return rows
    .filter((r) => !skip.has(r.id) && needsQuickTag(r, now, windowHours))
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        (b.time ?? '').localeCompare(a.time ?? '') ||
        b.createdAt.localeCompare(a.createdAt),
    )
    .map((r) => r.id);
}
