/**
 * Extra answers the "Paisa Book Capture" Shortcut can send with a bank SMS: what it was (a category name),
 * who it was for and a short note. All optional; a message with none of them is an ordinary capture.
 */
import { parseForWhom, type ForWhom } from './for-whom';

export interface CaptureTags {
  /** Category name or id as the Shortcut sent it; resolved against the user's categories on ingest. */
  category: string | null;
  forWhom: ForWhom | null;
  note: string | null;
}

export const TAG_LIMITS = { category: 40, note: 200 } as const;

const SKIP_WORDS = new Set(['', 'skip', 'none', 'no', '-']);

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  if (SKIP_WORDS.has(s.toLowerCase())) return null;
  return s.slice(0, max);
}

/** Reads the optional fields; returns null when the Shortcut sent none of them (or only "Skip"). */
export function parseCaptureTags(raw: { category?: unknown; forWhom?: unknown; note?: unknown }): CaptureTags | null {
  const tags: CaptureTags = {
    category: cleanText(raw.category, TAG_LIMITS.category),
    forWhom: parseForWhom(raw.forWhom),
    note: cleanText(raw.note, TAG_LIMITS.note),
  };
  return tags.category || tags.forWhom || tags.note ? tags : null;
}
