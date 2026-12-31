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
  '17.9': [
    'New: a bell on every page lists the notifications your phone got, kept 90 days',
    'Tap one to open it, or use Mark all read and Clear all',
    'The bell replaces Month recap and Coming up on Home, and the join-request count',
    'Join requests and "You\'re now the owner" notifications are always on',
  ],
  '18.0': [
    'Laptop: the filters on Expenses always stay on one row',
    'Payment, Paid by and Counted are now under More, which shows what is on',
  ],
  '18.1': [
    'Upcoming: tap the tick to add the payment to Expenses, or just mark it done or skipped — with Undo',
    'Each upcoming payment has its own reminder: off, or 1, 3 or 7 days before',
    'Shared notes use your colour theme; private notes are plain',
    'While a page loads, the grey shapes match the page, so nothing jumps',
  ],
  '18.2': [
    'Mark done: "Already in Regular" ticks the bill in Plan, so it isn\'t counted twice',
    'Owners can delete a used category: its expenses move to another one first',
    'A new PIN also stops notifications on your other devices',
    'A payment due on the 31st goes back to the 31st after a short month',
  ],
  '18.3': [
    'Upcoming › Done: a round Undo button on the row for 10 minutes',
    'Owners always see join requests in the bell, even without phone notifications',
    'Tapped a notification while signed out? After sign-in you land on its page',
  ],
  '18.4': [
    'An email tells you when your request to join a group is approved or not',
    'When the connection drops, you see a message instead of endless loading',
    'If the Terms or the Privacy policy change, the app shows you what is new',
  ],
  '18.5': [
    'Plan › Regular: add the day a payment is due and get a reminder for it',
    'The month’s list shows what is due next, and what is overdue',
  ],
  '18.6': [
    'Home opens a little faster',
    'The tips on Home load in about half the time',
  ],
  '18.7': [
    'Plan › Regular: add the day a payment is due and get a reminder for it',
    'Home and its tips load faster',
    'The app also opens in browsers that block saved data',
  ],
  '18.8': [
    'Export gives a neat Excel file of what you select, filter or search',
    'Select anyone’s expenses, or all of them at once',
    'Phone: Budgets is back on the bottom bar; Plan is under More',
  ],
  '18.9': [
    'Laptop and tablet: the bell opens a side panel, so you stay on your page',
    'Mark all read and Clear all are always in view at its foot',
  ],
  '19.0': [
    'Budgets › Record transfer: money one member gives another',
    'It raises the one limit and lowers the other, in that month only',
    'The other person gets a notification; everyone sees the list under People',
  ],
  '19.1': [
    'The menu is always there when the app opens; before, it could be missing until you changed page',
    'On a laptop the first page always opens in the laptop layout',
  ],
  '19.2': [
    'A page that can’t load says so, with Try again',
    'Nothing you typed is lost when saving fails',
    'Check for update keeps your notifications on',
    'Export also has the monthly limits and regular payments by month',
  ],
  '19.3': [
    'Your PIN is safer against many guesses sent at once',
    'Nothing changes for you: 5 wrong tries still lock for 15 minutes',
  ],
  '19.4': [
    'Privacy policy: names the visit counts and transfers',
    'When no more emails can be sent today, the app says so',
    'Email codes are safer against many guesses sent at once',
  ],
  '19.5': [
    'Lost connection while saving? Save again no longer adds it twice',
    'Works for extra income, withdrawals, upcoming payments and regular items',
  ],
  '19.6': [
    'Limits and budgets are kept for each month: a change leaves earlier months as they were',
    'Set an amount from this month on, or only for this month',
    'New page Changes: who changed or deleted what (clock button on Budgets and Plan)',
    'Export has the limits by month and the list of changes',
  ],
  '19.7': [
    'Get started is kept in your account: skipped or hidden once, it stays so on every device',
    'A notification when someone adds an expense in your name',
    'Already in Regular asks for the amount paid, when the bill was different this month',
    'Safe to spend no longer counts a bill twice that is in Upcoming and in Regular',
  ],
  '19.8': [
    'Safer sign-up: the emailed code works only where you asked for it',
    'Unsaved rows in Add several leave the device when you sign out; the app asks first',
    'Dates before 2000 are refused, so typing mistakes no longer disappear',
    'A transfer moved to another month: the notification names both limits',
  ],
  '19.9': [
    'A phone or browser that is too old now says how to update',
    'Newer versions of the parts the app is built with',
  ],
  '20.0': [
    'No internet and server down now have their own page, with Try again',
    'When the server is down, the app tries again by itself',
    'A bar tells you when you lose the connection, before you type for nothing',
  ],
  '20.1': ['The app is built with the newest Angular; everything looks and works as before', 'A little less to download'],
  '20.2': ['Phone notifications are sent with a newer, maintained library', 'Safer code checks behind the scenes'],
  '20.3': ['Each screen redraws only when its own data changes', 'Everything looks and works as before'],
  '20.4': [
    'A budget or limit warning opens the month it is about',
    'Payment reminders count everything overdue or coming up, not only the new ones',
    'Home and notifications say "limits" for your limits together, "budget" for a category',
    'The total in Budgets includes categories without a budget, such as Other, as Home does',
  ],
  '21.0': [
    'New front page in the browser for people who are not signed in',
    'It opens at once, also while the server is waking up',
    'The installed app and everything after signing in stay as they are',
  ],
  '21.1': [
    'Add expense on the phone: More details shows your category at once, also on a slow connection',
    'New front page in the browser for people who are not signed in (21.0)',
  ],
  '22.0': [
    'Labels: put a name like "Birthday" on expenses and see what they cost together',
    'Trips and events in Budgets: days, a budget, what is left and who paid',
    'While a trip runs, Add expense on the phone offers its label with one tap',
    'Find by label over all dates; Select many can add labels, also to others\' expenses',
  ],
  '23.0': [
    'Add and Edit expense are one calm list: amount, shop, category, date, paid by, payment',
    'Tablet and laptop: choices open inside their row, no window over the window',
    'Shops show their category; choosing one fills both',
    'Payment is needed now; it starts with the one you used last',
  ],
  '23.1': [
    'Add expense on a trip’s page puts the trip’s label on by itself',
    'You can take it off before saving; another date keeps it',
  ],
  '23.2': [
    'Budgets: tap a category’s row to change its budget',
    'Month recap says “under budget” only when there was a budget or a limit',
    'Home: the same days left everywhere; percentages without decimals',
    'Upcoming: a repeat icon, and the year only when it is far away',
  ],
  '23.3': [
    'New Home: what everyone has left on top, then your own limit',
    'Tap the month’s name to see the whole year',
    'Spent by category or by member; tap a row to see more',
    'Insights moved to the bell',
  ],
  '24.0': [
    'Every form looks and works like Add expense, with commas while you type an amount',
    'Add several is a list; tap one to open it. Labels work there too',
    'Filters say how many expenses they show',
    'Pull a sheet down to close it; the app asks before anything you typed is lost',
  ],
  '24.1': [
    'New colours over the whole page: Mint, Lake (was Ocean) and Plum (was Violet)',
    'Settings: seven pages in three groups; Notifications has its own page',
    'Trend: tap or point at a month to see its details',
    'Pages and tabs glide, and the title stays in a slim bar on top. On the laptop: keys N, / and ?',
  ],
  '25.0': [
    'Your whole year on one page: tap the month’s name on Home, then See the whole year',
    'What changed against last year, what you saved, and an Excel file of the year',
    'New month recap in four short pages; Home has a Recap button in every finished month',
  ],
  '26.0': [
    'Credit cards: what is on the next bill, what to pay by when, and reminders only for you (More › Cards)',
    'Pay with a card: choose which one when you add an expense; others can use yours without seeing the bill',
    'Refund on an expense: all or part of it, still one entry',
    'Dark mode is a soft black now, in all three colours',
  ],
  '26.1': [
    'New look for the pages before signing in, with movement: front page, sign in, create account, Terms and Privacy',
    'Sign in: the ring fills with your PIN and closes when it is right',
    'A new group ends with its code, ready to share',
    'Six boxes for the email code',
  ],
  '26.2': [
    'Automatic payments: switch it on in Upcoming or Plan › Regular; on the due day it is done by itself, with a message and Undo',
    'Several savings goals: share out what you saved, with a small party at half and at the full amount',
    'Cards: 11 colours, or any colour you like',
    'On the laptop, the two boxes of a card are equally high',
  ],
};
