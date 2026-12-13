/**
 * redact(): used by every log line. Masks amounts, long digit runs, VPAs, emails and phone numbers,
 * so nothing personal ends up in logs or in inbox_messages.reason.
 */
export function redact(input: string): string {
  return input
    .replace(/[\w.\-]{2,}@[a-z]{2,}/gi, '[vpa]')
    .replace(/(?:rs\.?|inr|₹)\s*[\d,]+(?:\.\d{1,2})?/gi, '[amt]')
    .replace(/\+?\d[\d\s-]{8,}\d/g, '[num]')
    .replace(/\d{4,}/g, '[num]');
}

/** Dev-only logger that always redacts. Production builds strip console calls. */
export function safeLog(message: string, detail?: string): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__)
    console.log(`[paisa-book] ${message}${detail ? ': ' + redact(detail) : ''}`);
}

declare const __DEV__: boolean;
