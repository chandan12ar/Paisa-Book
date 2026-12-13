/** In-app text for the Shortcut guide (CLAUDE.md §8.3). Kept as data so it's easy to review and test. */
export const OTP_FILTER_REGEX = '(?i)\\b(otp|one[\\s-]?time password|verification code|do not share|cvv)\\b';
export const EMI_HINT_REGEX = '(?i)\\b(nach|autopay|auto pay|mandate|emi)\\b';
export const TRIGGER_WORDS = ['debited', 'credited', 'Rs'];

export function shortcutSteps(
  url: string,
): { title: string; detail: string; copy?: { label: string; value: string } }[] {
  return [
    {
      title: 'Open Shortcuts → tap +',
      detail:
        'Name the new shortcut "Kharcha Capture". In its settings, turn on "Show in Share Sheet" and accept Text.',
    },
    {
      title: 'Add "Match Text"',
      detail: 'Text: Shortcut Input. Pattern below. This keeps OTP messages on your phone.',
      copy: { label: 'Copy OTP pattern', value: OTP_FILTER_REGEX },
    },
    { title: 'Add "If" → Matches has any value', detail: 'Inside it add "Stop This Shortcut". Then End If.' },
    {
      title: 'Add "Get Contents of URL"',
      detail:
        'Method POST. Request Body: JSON with text = Shortcut Input, ts = Current Date. Headers: Authorization = your copied token (it starts with Bearer), Content-Type = application/json.',
      copy: { label: 'Copy URL', value: `${url}/v1/ingest` },
    },
    {
      title: 'Optional heads-up for EMIs',
      detail:
        'Add another Match Text with this pattern, and If it matches, Show Notification "EMI-type debit seen. Open Kharcha to check."',
      copy: { label: 'Copy EMI pattern', value: EMI_HINT_REGEX },
    },
    {
      title: 'Create 3 automations',
      detail:
        'Automation → + → Message. "Message Contains" debited → Run Immediately, Notify When Run off → Run Shortcut "Kharcha Capture" with Shortcut Input. Repeat for credited and Rs. Duplicates are fine.',
    },
  ];
}

export const SHORTCUT_NOTES = [
  'The first run asks to allow the relay address: choose Always Allow.',
  'After an iPhone restart, unlock once before messages are captured.',
  'If the phone is offline when the SMS arrives, paste it into Kharcha later.',
  'The ingest token can only add entries (they land in review), never read anything. If it leaks, pair again.',
];
