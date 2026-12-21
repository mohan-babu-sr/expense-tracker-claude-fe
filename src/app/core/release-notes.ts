/**
 * v16.9 (R74 AC12, design §34.9): "What's new in <version>" on Settings › Help & about — 2–4 short lines per version,
 * sentence case. No entry for the running version → no card. Each release task adds its version's lines.
 */
export const RELEASE_NOTES: Readonly<Record<string, readonly string[]>> = {
  '16.8': ['Side menu on laptop', 'Add / Edit form as on the board', 'Vibrate on taps; Skip in Get started'],
  '16.9': [
    'New Settings: six sections, with values on each row',
    'Search settings',
    'Settings popups slide up from the bottom on the phone',
    'Members see only part of other mobile numbers',
  ],
  '17.0': [
    'Home is about half as long',
    'Get started folds into one row with Continue',
    'By category shows sorted bars',
    'One Trends card: This month, 6 months, By day',
  ],
  '17.1': [
    'Expenses fit more on the phone; days read "Today", "Sun 13 Dec"',
    'Tap an expense to open it; press and hold to select',
    'Add again and Delete are inside the opened expense',
    'Add expense: names wrap, the date fits, Add several under Save',
  ],
  '17.2': [
    'Budgets: one "Category budgets" total on top, clearer rows, Undo after removing',
    'Plan: "Show with Face ID / PIN" next to the hidden numbers, no colour while hidden',
    'Owners get a notification when someone asks to join',
  ],
  '17.3': [
    'Terms of use and Privacy policy, in plain words (Settings › Privacy & data)',
    'Create account asks you to agree to them',
    'Backups are now encrypted',
  ],
  '17.4': [
    'Welcome is simpler: fewer links at the bottom',
    'Terms · Privacy · Contact stay at the bottom of every sign-in page',
  ],
  '17.5': [
    'Delete my account yourself (Settings › Privacy & data); your shared expenses stay as "Former member"',
    'Waiting to join: Change group code or Cancel request',
    'Clearer words on who approves a join and who resets a PIN',
  ],
  '17.6': [
    'Owners can rename the group, get a new invite code, make someone else owner or remove a member',
    'Anyone can leave a group (Settings › Members & invites) and keep their account',
    'No owner left? The member who joined first becomes the owner',
    'After leaving: join another group or create one',
  ],
  '17.7': [
    'Export my data: everything as an Excel file (Settings › Privacy & data)',
    'Questions and answers, and Write to us, in Help & about',
    'Send feedback: ideas and bugs straight from the app',
  ],
  '17.8': [
    'Backups are now made every week and kept 12 months',
    'Daily reminders go out faster to everyone',
    'Admin: a new Activity page shows backups, reminders, exports and errors',
  ],
};
