/** Shared regular expressions (CLAUDE.md §8.5). */
export const ACCOUNT_RE =
  /(?:a\/?c|acct|account|खाते|खाता)(?:\s*no\.?)?(?:\s*(?:number|num))?\s*(?:ending\s*(?:with|in)?\s*)?[x*•.]*\s?(\d{3,6})\b/i;
export const VPA_RE = /\b[\w.-]{2,}@[a-z][a-z0-9]{1,}\b/i;
