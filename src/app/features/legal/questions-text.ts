import type { LegalText } from './legal-text';

/**
 * v17.7 (R82 AC5, design §42.7): Questions and answers (`/questions`), shown by the legal page. Same plain-string
 * rules as legal-text.ts: `{email}` → the support mailto (core/legal.ts); `[words](/path?part=x)` → a link inside the
 * app. Each question is a part: the question as its title, the short answer always visible, more under Read more
 * only when `full` has something. A part with `heading` starts a new group.
 * Every answer must be true of the app on the release date and name real places in it — check this file whenever
 * a feature or a Settings row it names changes.
 */
export const QUESTIONS: LegalText = {
  title: 'Questions and answers',
  parts: [
    // ——— Signing in ———
    {
      heading: 'Signing in',
      id: 'forgot-pin',
      title: 'I forgot my PIN',
      summary: 'On the sign-in page tap “Forgot PIN?” — we email you a code, then you choose a new PIN.',
      full: [
        'This works when your account has an email: add one in Settings › Your account › Email for PIN reset.',
        'You can also sign in with your email and a code instead of the PIN. No email on your account? Write to {email} from any address. We set a new PIN only after the owner of your group confirms that it is you (if you are the owner: another member).',
        'A new PIN signs out every other device and stops its notifications.',
      ],
    },
    {
      id: 'face-id-new-phone',
      title: 'How do I use Face ID on a new phone?',
      summary: 'Face ID is set up on each phone. On the new one, sign in with your PIN and add it in Settings › Your account › Face ID.',
      full: [
        'Your face or fingerprint never leaves the phone — the app only keeps a key for each device. In the same list you can remove your old phone.',
      ],
    },
    {
      id: 'lost-phone',
      title: 'I lost my phone. How do I sign it out?',
      summary: 'On another phone or computer, open Settings › Your account › Sign out of all devices.',
      full: ['Every phone and computer is signed out, this one too. Then remove the lost phone from Face ID devices, and change your PIN if someone may know it.'],
    },
    {
      id: 'locked',
      title: 'Why can’t I sign in with my PIN?',
      summary: 'After 5 wrong PINs the account is locked for 15 minutes. Wait, or sign in with your email and a code.',
      full: [
        'If it happens again within a day, the lock is 1 hour, then 24 hours. A correct PIN starts the count again.',
        'A wrong PIN in Settings (for example when you show salaries) counts toward the same lock.',
      ],
    },

    // ——— Your group ———
    {
      heading: 'Your group',
      id: 'join',
      title: 'How do I join my family’s group?',
      summary: 'Ask a member for the group code. Create an account, choose to join a group and enter the code.',
      full: ['Members find the code — and Share invite — in Settings › Members & group. After you send the request, you wait until someone approves it.'],
    },
    {
      id: 'who-approves',
      title: 'Who approves my request?',
      summary: 'Any member of the group, in Settings › Members & group › Waiting to join.',
      full: [
        'You get an email with the answer. While you wait you can change the group code or cancel the request. If nobody answers, write to {email}.',
      ],
    },
    {
      id: 'change-group',
      title: 'How do I move to another group?',
      summary: 'Leave this one in Settings › Members & group › Leave group, then join with the new code or start a group.',
      full: [
        'What you entered stays in the old group under your name, and your private notes there are deleted. Your account, PIN and Face ID stay. If you are the last member, leaving deletes that group and everything in it.',
      ],
    },
    {
      id: 'owner',
      title: 'Who is the owner, and what if they leave?',
      summary: 'The person who started the group, or who it was handed to. If they leave, the member who joined earliest becomes the owner.',
      full: [
        'The owner can rename the group, make a new invite code, hand the group to someone else, remove a member and choose the not-counted category. The same automatic rule applies when the owner deletes their account. There is always one owner.',
      ],
    },

    // ——— Money ———
    {
      heading: 'Money',
      id: 'month',
      title: 'How does a month work?',
      summary: 'Salary, minus regular payments, minus everyone’s limits = what you plan to save. What was really spent decides what you save in the end.',
      full: ['Settings › Help & about › How a month works shows it again in three short pages.'],
    },
    {
      id: 'whole-year',
      title: 'Where do I see the whole year?',
      summary: 'On Home, tap the month’s name, then “See the whole year”. In a finished month, “Recap” in the top card shows that month in short.',
      full: [
        'This year is compared with the same days of last year. Averages count finished months only.',
        'What was saved is hidden until you show it with Face ID or your PIN, because it would give the salaries away. The Excel file of the year has no salaries and no savings.',
      ],
    },
    {
      id: 'safe-to-spend',
      title: 'What is “Safe to spend”?',
      summary: 'On Home: what you have left this month, divided by the days left (today included).',
      full: [
        'You see it once the owner has set a monthly limit for you (Budgets).',
        'Choose how upcoming payments change it in Settings › Money & expenses › Safe to spend. It is only for you — others choose their own. Payments in the not-counted category are left out, and bills that are in Plan › Regular too: those are set aside already.',
      ],
    },
    {
      id: 'limits-per-month',
      title: 'Does a new limit change the earlier months?',
      summary: 'No. Each month keeps its own limits and budgets.',
      full: [
        'When the owner changes one, the form asks for which months: from this month on, or only this month. After “Only December”, January has the normal amount again.',
        'The owner can also correct a finished month: open it on Budgets with the arrows. The app asks first, and only that month changes.',
      ],
    },
    {
      id: 'changes',
      title: 'Who changed or deleted something?',
      summary: 'Settings › Members & group › Changes, or the clock button on Budgets and Plan. Everyone in the group can see it.',
      full: [
        'It lists limits, budgets, transfers, savings, income, trips, regular and upcoming payments, and expenses that were changed, deleted or added in someone else’s name. A deleted entry shows what it said.',
        'Nobody can edit the list. Entries are kept for 12 months. Salaries appear without the amount.',
      ],
    },
    {
      id: 'transfers',
      title: 'Someone in my group gave me money. Where do I put it?',
      summary: 'Budgets › Record transfer. Your limit goes up and theirs goes down by the amount, in that month only.',
      full: [
        'Don’t add it as an expense: nothing was spent, so the group’s total stays the same. Gave it back? Record a transfer the other way.',
        'You both need a monthly limit. Only the two of you can change or delete it, and the other person gets a notification each time.',
      ],
    },
    {
      id: 'trips',
      title: 'What did our trip cost?',
      summary: 'Budgets › New trip or event. Give it a name and its days, then put its label on the expenses. Its page adds them up.',
      full: [
        'Add expense on the trip’s page puts its label on. Elsewhere it is offered with one tap while the trip runs. Tickets you bought earlier can get it too, and so can expenses somebody else paid: open one, or tick several on Expenses and choose Label.',
        'The budget is optional. The same money still counts in the month’s budgets and limits, as always. For anything without days, like “Birthday”, a plain label is enough: Categories › Labels.',
      ],
    },
    {
      id: 'automatic',
      title: 'Can a payment be added by itself?',
      summary: 'Yes. Open it in Upcoming and turn on Automatic. On the due date it is added to Expenses in the morning, and your group gets a message.',
      full: [
        'Choose who pays and how. The app only writes it down; it never moves money.',
        'Wrong this time? Tap the message, then Undo: possible until the end of the next day, for anyone in the group. Later the payer can still change or delete the expense.',
        'A bill that is in Plan › Regular too is only ticked there, so it never counts twice. A regular payment with a due day has the same switch.',
        'It waits, and tells you, when the payer’s salary for the month is missing or a similar expense is there already.',
      ],
    },
    {
      id: 'goals',
      title: 'How do several savings goals work?',
      summary: 'Plan › Savings › Add goal. You decide how much of your savings belongs to each goal; the rest is “not in a goal yet”.',
      full: [
        'After a month ends, tap Share it out. Everyone in the group sees and can change the goals.',
        'A withdrawal can come from a goal. When you use a reached goal, it moves to Finished goals.',
      ],
    },
    {
      id: 'hidden-amounts',
      title: 'Why do amounts show as ₹ ••••?',
      summary: 'The eye button hides every amount when someone can see your screen. Tap it again to show them.',
      full: [
        'To start with amounts hidden every time, turn on Settings › Privacy & data › Start with amounts hidden. Salaries are different: they stay hidden until you unlock them with your PIN or Face ID.',
      ],
    },
    {
      id: 'card-payment',
      title: 'Why is a card payment not an expense?',
      summary: 'What you bought with the card is counted already, on the day you bought it. Paying the bill would count it twice.',
      full: [
        'Add each purchase as an expense and choose the card under Payment. It counts in that month, in its category and in the budgets.',
        'When you pay the bill, use Record payment on the card’s page or the tick in Upcoming. It lowers what is left to pay and changes no total.',
        'Fees and interest are on the bank’s bill but not in the app: type the bank’s amount with Correct amount, then add the difference as an expense.',
      ],
    },
    {
      id: 'refund',
      title: 'I got money back. Where do I put it?',
      summary: 'Open the expense and tap Refund. Enter all of it or a part, and the day it came back.',
      full: [
        'It stays one expense: only what is left counts as spending, in the month of the expense, and the old amount is still shown.',
        'On a card, a refund lowers the bill that is open on the day it came back.',
      ],
    },
    {
      id: 'not-counted',
      title: 'What is the not-counted category?',
      summary: 'One category for money that wasn’t yours — like cash from parents. Its expenses stay in your list but not in the totals.',
      full: ['The group owner chooses it in Settings › Money & expenses › Not-counted category.'],
    },
    {
      id: 'old-notifications',
      title: 'Where do I see old notifications?',
      summary: 'Tap the bell at the top of any page. It lists what your phone got in the last 90 days; join requests, transfers and expenses added in your name are there even without phone notifications.',
      full: [
        'A notification stays unread until you tap it, or tap Mark all read. The list fills once phone notifications are on: Settings › Notifications.',
      ],
    },

    // ——— Privacy & your data ———
    {
      heading: 'Privacy & your data',
      id: 'who-sees',
      title: 'Who sees what I enter?',
      summary: 'Your group sees the shared expenses and plan. Salaries stay hidden until unlocked; your private notes are only yours.',
      full: [
        'Members see each other’s mobile numbers only as the last 5 digits, and never each other’s email. More in the [Privacy policy](/privacy?part=who-can-see).',
        'Your cards’ bills and payments are only yours, also when others may pay with the card.',
      ],
    },
    {
      id: 'export',
      title: 'How do I get a copy of our data?',
      summary: 'Settings › Privacy & data › Export my data: one Excel file with everything your group entered.',
      full: ['Confirm with your PIN or Face ID. Everyone’s salaries are in the file, so keep it private.'],
    },
    {
      id: 'delete-account',
      title: 'How do I delete my account?',
      summary: 'Settings › Your account › Delete my account. The sheet tells you what goes and what stays before anything happens.',
      full: [
        'Your account, sign-in and private notes go. The expenses you paid and your transfers stay in the group as “Former member”, so its months still add up. If you are the only member, the whole group is deleted.',
        'Your credit cards must be paid first; the sheet lists them. They go with the account.',
      ],
    },
    {
      id: 'what-we-keep',
      title: 'What do you keep, and for how long?',
      summary: 'Until you delete your account. The details are in the Privacy policy: [How long](/privacy?part=how-long).',
      full: [],
    },
  ],
};
