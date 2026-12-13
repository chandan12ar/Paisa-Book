/** In-app text for the Shortcut guide (CLAUDE.md §8.3). Kept as data so it's easy to review and test. */
export const OTP_FILTER_REGEX = '(?i)\\b(otp|one[\\s-]?time password|verification code|do not share|cvv)\\b';
export const EMI_HINT_REGEX = '(?i)\\b(nach|autopay|auto pay|mandate|emi)\\b';
export const TRIGGER_WORDS = ['debited', 'credited', 'Rs', 'INR'];

export function shortcutSteps(
  url: string,
): { title: string; detail: string; copy?: { label: string; value: string } }[] {
  return [
    {
      title: 'Open Shortcuts → tap +',
      detail:
        'Name the new shortcut "Paisa Book Capture". In its settings, turn on "Show in Share Sheet" and accept Text.',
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
        'Add another Match Text with this pattern, and If it matches, Show Notification "EMI-type debit seen. Open Paisa Book to check."',
      copy: { label: 'Copy EMI pattern', value: EMI_HINT_REGEX },
    },
    {
      title: `Create ${TRIGGER_WORDS.length} automations`,
      detail: `Automation → + → Message. "Message Contains" ${TRIGGER_WORDS[0]} → Run Immediately, Notify When Run off → Run Shortcut "Paisa Book Capture" with Shortcut Input. Repeat for ${TRIGGER_WORDS.slice(1).join(', ')} (card SMS often say INR). Duplicates are fine: Paisa Book keeps one copy.`,
    },
  ];
}

export const SHORTCUT_NOTES = [
  'The first run asks to allow the relay address: choose Always Allow.',
  'After an iPhone restart, unlock once before messages are captured.',
  'If the phone is offline when the SMS arrives, paste it into Paisa Book later.',
  'The ingest token can only add entries (they land in review), never read anything. If it leaks, pair again.',
];

/** The categories offered in the Shortcut's first menu (names Paisa Book matches to your categories). */
export const QUICK_TAG_MENU_CATEGORIES = [
  'Food',
  'Daily Essentials',
  'Travel',
  'Fuel',
  'Shopping',
  'Bills',
  'Health',
  'Other',
];
export const QUICK_TAG_MENU_WHO = ['Self', 'Family', 'Friends', 'Other'];

export const QUICK_TAG_INTRO =
  'Right after you pay, your iPhone can ask what it was, who it was for and a short note. Your SMS is already sent in step 4, so skipping these questions never loses a payment.';

/** Extra steps at the end of "Paisa Book Capture" for Quick tag (CLAUDE.md §8.3, optional). */
export function quickTagSteps(
  url: string,
): { title: string; detail: string; copy?: { label: string; value: string } }[] {
  return [
    {
      // Not "contains credited → stop": many debit SMS also say who was credited ("…debited for Rs 450;
      // SWIGGY credited."), so that check would stop the questions for ordinary payments.
      title: 'Add "If" → Any of: Shortcut Input contains debited / spent / sent',
      detail:
        'Tap the condition and choose "Any of the following are true", then add three: contains debited, contains spent, contains sent. Leave the If part empty. Under Otherwise add "Stop This Shortcut". Then End If. This asks only about money going out, even when the SMS also names who was credited.',
    },
    {
      title: 'Add "Choose from Menu": What was it?',
      detail: `Options: ${QUICK_TAG_MENU_CATEGORIES.join(', ')}, Skip. Under each option add a "Text" action with the same word. Under Skip add "Stop This Shortcut". After End Menu add "Set Variable" named Category, set to Menu Result.`,
      copy: { label: 'Copy category list', value: QUICK_TAG_MENU_CATEGORIES.join('\n') },
    },
    {
      title: 'Add "Choose from Menu": For whom?',
      detail: `Options: ${QUICK_TAG_MENU_WHO.join(', ')}, Skip. Same as before: a "Text" action with the word under each option, "Stop This Shortcut" under Skip. After End Menu add "Set Variable" named ForWhom, set to Menu Result.`,
    },
    {
      title: 'Add "Ask for Input": Note (optional)',
      detail:
        'Input type Text, prompt "Note (optional)". To skip, leave it empty and tap Done. Then add "Set Variable" named Note, set to Provided Input.',
    },
    {
      title: 'Add a second "Get Contents of URL"',
      detail:
        'Same address, method and headers as step 4. Request Body JSON: text = Shortcut Input, ts = Current Date, category = Category, forWhom = ForWhom, note = Note. Paisa Book matches it to the payment it already has.',
      copy: { label: 'Copy URL', value: `${url}/v1/ingest` },
    },
  ];
}

export const QUICK_TAG_NOTES = [
  'iOS may not show the questions straight away. If a notification says the automation is running, tap it to see the menus.',
  'Tap Skip, or ignore the questions, and nothing extra is sent. The payment is still in Paisa Book, and the app asks the same questions when you open it.',
  'One SMS can start two automations (say "debited" and "Rs"), so you may be asked twice. Answer once and Skip the other: only the first answer is used.',
  'Your answers are encrypted together with the SMS, like the message itself.',
];
