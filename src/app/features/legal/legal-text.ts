/**
 * R78 AC1 (design §38.2): the Terms of use and the Privacy policy, as plain strings — no HTML, so nothing goes through
 * innerHTML. `{operator}`, `{email}` and `{region}` are filled from `LEGAL` (core/legal.ts); `{email}` becomes a
 * mailto link. Every statement must be true of the app on the release date (R78 AC1) — check this file whenever a
 * feature it mentions changes (v17.5 R80 AC6: delete account in Settings; v17.6 R81 AC11: owner tools, leave group,
 * automatic owner; v17.7 R82 AC10, T342: export data, feedback).
 * The owner reads these texts before release; a legal check is advised before a public launch.
 */
import { QUESTIONS } from './questions-text';

/** v17.7 (R82 AC5, design §42.7): the same page also shows Questions and answers (questions-text.ts). */
export type LegalDoc = 'terms' | 'privacy' | 'questions';

export interface LegalPart {
  /**
   * v17.7 (R82 AC4, design §42.5): stable id for links — `/privacy?part=how-long` opens that part and scrolls to it.
   * Never rename one: Settings (What we keep) and the Questions page link to them.
   */
  id: string;
  /** Material Symbols name (tonal chip). Optional since v17.7: the questions have none. */
  icon?: string;
  /** v17.7 (design §42.7): this part starts a group under this heading (Questions and answers). */
  heading?: string;
  title: string;
  /** 1–3 lines in plain words, always visible. */
  summary: string;
  /** The full text under "Read more", one string per paragraph. Empty → no Read more (v17.7, questions). */
  full: string[];
}

export interface LegalText {
  title: string;
  parts: LegalPart[];
}

const PRIVACY: LegalText = {
  title: 'Privacy policy',
  parts: [
    {
      icon: 'inventory_2',
      id: 'what-we-collect',
      title: 'What we collect',
      summary:
        'Your name, mobile number, email and the money details you and your group enter. Never your face or fingerprint.',
      full: [
        'Your account: your name, mobile number, email address (for sign-in codes and PIN resets), your group and your role in it, and your PIN — kept only as a one-way scrambled form (a hash), never as the PIN itself.',
        'What you enter: expenses (amount, date, category, who paid, notes), salaries, the month plan and regular items, budgets, savings goals and withdrawals, upcoming payments (for an automatic one also who pays and how), extra income, transfers between members, labels and trips, refunds, and month notes.',
        'Your credit cards, if you add them: a name you choose, a colour, the last 4 digits, the bill day and the pay-by day, the amount of the bank’s bill, and the payments you record. Never the full card number, the expiry date or the CVV; there is no field for them. The app isn’t connected to your bank.',
        'Who changed what: when someone in your group changes or deletes a limit, budget, transfer, saving, income, trip, regular or upcoming payment or an expense, or adds an expense in someone else’s name, the app keeps who did it, when, and the values before and after. For a salary it keeps only that it changed, not the amount.',
        'Your devices: if you set up fingerprint / Face ID, the fingerprint or face stays on your device — we store only a public key for each device, with its name (like "Safari on iPhone"), when it was added and when it was last used. If you turn on notifications, we store the delivery address your browser gives for them.',
        'Feedback you send from the app: your message, the app version and the kind of device (like "iPhone · installed app").',
        'Your choices in the app (theme, notification settings and similar), and when you agreed to these texts and to which version.',
        'Short technical logs: the server notes each request (time, the address asked for and the result) to keep the service running.',
        'Visits: we count which pages are opened, with Vercel Web Analytics. For each visit Vercel gets the page and the time, the page you came from, your rough place (country, region, city) and the kind of device, system and browser. Vercel says it doesn’t link this to you or your IP address. Your name and your amounts are never part of it.',
        'No ads and no tracking cookies. The only cookie keeps you signed in; your display settings are kept in your own browser.',
      ],
    },
    {
      icon: 'target',
      id: 'why',
      title: 'Why',
      summary: 'Only to run your group’s money plan. No ads, and we never sell your data.',
      full: [
        'We use your data only to run the app for you and your group: show your month, budgets and plan, send the sign-in codes and notifications you ask for, and keep backups so nothing is lost. Visit counts only show us which pages are used.',
        'We don’t show ads, don’t build profiles about you and never sell or rent your data to anyone.',
        'Emails are only about your account — sign-in codes, PIN resets, email changes, the answer to a request to join a group, and a deleted account. No marketing.',
      ],
    },
    {
      icon: 'group',
      id: 'who-can-see',
      title: 'Who can see it',
      summary:
        'Your group sees the shared expenses and plan. Salaries stay hidden until unlocked, and other members’ mobile numbers are masked.',
      full: [
        'Members of your group see the group’s expenses, budgets, transfers, plan, upcoming payments and savings, the list of changes, and each other’s names.',
        'Your cards’ bills and payments are seen only by you. If you let others pay with a card, they see that it is yours and its last 4 digits, not the name you gave it. On an expense, only you and the person who paid it see which card it was; the others see "Card".',
        'Salaries are shared with the group but stay hidden on screen until a member unlocks them with their own PIN or Face ID.',
        'Members see each other’s mobile numbers only as the last 5 digits, and never each other’s email.',
        'If you leave a group or are removed from it, its members still see what you entered there, under your name.',
        'The person who runs the app (see "Who runs the app") has an admin screen with accounts — name, mobile number, email, group and status — to help with sign-in problems, join approvals and PIN resets, to delete an account when you ask for it, and to delete a group that has no members left. It doesn’t show expenses or salaries. They can reach the database itself, and only look there to keep the service running or when you ask for help.',
        'Service providers run parts of the service for us, and use the data only for that: MongoDB Atlas (the database), Render (the server), Vercel (the website and the visit counts), Brevo (sending emails), Google Drive (the weekly backups, in the operator’s own Google account), and the Apple and Google push services (delivering the notifications you turned on — they get only an encrypted message).',
        'We share data with the authorities only when Indian law requires it.',
      ],
    },
    {
      icon: 'cloud',
      id: 'where-kept',
      title: 'Where it is kept',
      summary: 'In a MongoDB Atlas database on {region}. Weekly backups are encrypted.',
      full: [
        'Your data is stored in a MongoDB Atlas database hosted on {region}.',
        'It travels between your device, the server (Render) and the database over encrypted connections (HTTPS / TLS). The website itself (Vercel) holds the app’s files and the visit counts, not what you enter.',
        'Once a week a full backup is encrypted (AES-256) on the server before it leaves, and is kept in the operator’s Google Drive. A readable spreadsheet of the operator’s own family group is kept there too; no other group is in it.',
      ],
    },
    {
      icon: 'schedule',
      id: 'how-long',
      title: 'How long',
      summary: 'Until you delete your account. Deleted expenses go for good after 30 days; backups are kept 12 months.',
      full: [
        'Your account and everything you enter stay until you delete the account — you can do it at any time in Settings › Your account, and it happens at once.',
        'When you delete your account, your account details, sign-in (PIN, Face ID devices, email), notifications and private notes go. The expenses you paid, your transfers, your salaries and the plan history stay in the group under the name "Former member", so the group’s months still add up. If you are the group’s last member, the group and everything in it are deleted with your account.',
        'A removed card keeps its bills and payments, so you can look at them. When you leave the group or are removed, they are deleted and the card is closed; its name stays on the expenses for you and whoever paid them. When you delete your account, the cards are deleted too.',
        'When you leave a group or are removed from it, what you entered there stays in that group under your name, and your private notes there are deleted. If you are the last member, leaving deletes the group and everything in it.',
        'Deleted expenses, labels, card payments and upcoming payments are kept for 30 days, so they can be brought back, then removed for good.',
        'Sign-in and email codes expire within minutes. The record of sent emails is kept 3 days, the record of sent notifications 120 days.',
        'Your notifications are kept in the app for 90 days, then deleted; Clear all deletes them sooner. They also go when you leave your group or delete your account.',
        'The list of changes keeps each entry for 12 months. After you delete your account your entries there say "Former member".',
        'Feedback is kept 12 months, and deleted with your account.',
        'Visit counts are shown to us for 1 month; Vercel may keep them longer.',
        'Encrypted backups are kept 12 months, so deleted data can stay in a backup until it ages out.',
      ],
    },
    {
      icon: 'verified_user',
      id: 'your-rights',
      title: 'Your rights',
      summary:
        'See and correct your data in the app; download all of it as an Excel file and delete your account in Settings.',
      full: [
        'You can see and correct your details and everything you entered directly in the app.',
        'Download everything your group entered, and your own details, cards and notifications, as an Excel file in Settings › Privacy & data › Export my data.',
        'You can delete your account yourself in Settings › Your account (what goes and what stays is under "How long"), or write to {email} and we delete it for you.',
        'Or write to {email} for a copy. We reply within 2 working days.',
        'You can withdraw your agreement at any time by deleting your account.',
        'Under India’s Digital Personal Data Protection Act, 2023 you may also name someone to act for you, and complain to the Data Protection Board of India if we don’t resolve your concern.',
      ],
    },
    {
      icon: 'person',
      id: 'who-runs',
      title: 'Who runs the app',
      summary: 'ExpenseTracker is run by {operator}, an individual in India — not a company.',
      full: [
        'ExpenseTracker is a free app run by {operator}, an individual, from India. {operator} decides how your data is used (under Indian law, the "Data Fiduciary").',
        'It is not a bank and doesn’t move money; it only records what you and your group enter. A transfer in the app is a note too: no money is sent.',
        'The app is for people aged 16 or older.',
      ],
    },
    {
      icon: 'mail',
      id: 'contact',
      title: 'Contact and grievance officer',
      summary: 'Write to {email}. {operator} is the grievance officer and replies within 2 working days.',
      full: [
        'Questions, requests about your data or complaints: write to {email}.',
        'Grievance officer: {operator}, at the same address. We reply within 2 working days.',
        'When this policy changes, the date at the top changes too. Important changes are shown to you in the app.',
      ],
    },
  ],
};

const TERMS: LegalText = {
  title: 'Terms of use',
  parts: [
    {
      icon: 'how_to_reg',
      id: 'who-can-use',
      title: 'Who can use it',
      summary: 'People aged 16 or older, one account each, with true details.',
      full: [
        'You must be 16 or older to use ExpenseTracker.',
        'One account per person. Don’t share your account, and don’t create one for someone else.',
        'Give your real name, your own mobile number and an email address you can read.',
        'By creating an account you agree to these terms and to the Privacy policy. If we made the account for you, the app asks you to agree when you first sign in.',
      ],
    },
    {
      icon: 'groups',
      id: 'your-group',
      title: 'Your group',
      summary: 'Members see the group’s shared expenses. Any member can approve join requests; the owner manages the group. Anyone can leave.',
      full: [
        'You use the app as part of a group, such as a family. What is entered in the group is shared with its members, as the Privacy policy describes.',
        'Anyone who knows the group code can ask to join, and any member can approve or reject the request — approve only people you know.',
        'The person who created the group is its owner. The owner can rename the group, change its code, hand the owner role to another member and remove members. If the owner leaves, deletes their account or is disabled, the member who joined the group earliest becomes the owner.',
        'Anyone can leave the group in Settings › Members & group. After you leave or are removed, what you entered stays in the group under your name, and your private notes there are deleted. Your account stays, and you can join or create another group. If you are the last member, leaving deletes the group and everything in it.',
      ],
    },
    {
      icon: 'lock',
      id: 'pin-and-devices',
      title: 'Your PIN and devices',
      summary: 'Keep your PIN secret and set up Face ID only on your own devices.',
      full: [
        'Keep your PIN to yourself and choose one that is hard to guess. Several wrong PINs lock sign-in for a while, to protect you.',
        'Fingerprint / Face ID works through your device: anyone whose face or fingerprint unlocks that device can sign in there. Set it up only on devices that are yours.',
        'If you think someone knows your PIN, change it in Settings, or reset it with a code sent to your email.',
      ],
    },
    {
      icon: 'block',
      id: 'may-not',
      title: 'What you may not do',
      summary: 'No breaking in, overloading or copying the service, and nothing illegal.',
      full: [
        'Don’t try to get into other people’s accounts or groups, or to get around the app’s security.',
        'Don’t overload, scrape or attack the service, or use automated tools against it.',
        'Don’t use the app for anything illegal, or to store other people’s details without their permission.',
        'We may suspend or disable an account that breaks these terms.',
      ],
    },
    {
      icon: 'handshake',
      id: 'as-is',
      title: 'The app as it is',
      summary: 'It’s free and given as it is: no guarantee, not financial advice, and it may change or stop.',
      full: [
        'The app is free. It is given "as it is", without any promise that it will always work, be free of mistakes or never lose data. Keep your own records of anything important.',
        'Figures such as the plan and what is left to spend are help for your own planning — not financial, tax or legal advice.',
        'We may change, pause or stop the app. If we plan to stop it, we will try to tell you early enough to download your expenses.',
        'As far as the law allows, we are not responsible for any loss that comes from using the app.',
      ],
    },
    {
      icon: 'person_remove',
      id: 'ending',
      title: 'Ending your account',
      summary: 'Stop using it any time, or delete your account yourself in Settings.',
      full: [
        'You can stop using the app at any time and sign out on every device.',
        'You can delete your account in Settings › Your account, confirmed with your PIN or Face ID. It happens at once and can’t be undone. While you wait to join a group, "Cancel request" deletes your request and account the same way — unless you were in a group before: then it only withdraws the request.',
        'The expenses you paid, your transfers, your salaries and the plan history stay in your group as "Former member", so the group’s months still add up. If you are the group’s last member, the group and everything in it are deleted too.',
        'You can also write to {email} from the email address on your account, and we delete it for you.',
        'If we disable your account and you think it was a mistake, write to the same address.',
      ],
    },
    {
      icon: 'edit_note',
      id: 'changes',
      title: 'Changes to these terms',
      summary: 'Important changes are shown to you in the app. The date at the top says when the texts last changed.',
      full: [
        'We may update these terms and the Privacy policy. The "Last updated" date shows when.',
        'For important changes the app shows you what is new, and from when it applies, the next time you open it. You choose Continue to agree, or you can delete your account there.',
      ],
    },
    {
      icon: 'gavel',
      id: 'law',
      title: 'Law and contact',
      summary: 'Indian law applies. Questions: {email}.',
      full: [
        'These terms are governed by the laws of India.',
        'ExpenseTracker is run by {operator}. Questions about these terms: write to {email}.',
      ],
    },
  ],
};

export const LEGAL_TEXT: Record<LegalDoc, LegalText> = { privacy: PRIVACY, terms: TERMS, questions: QUESTIONS };
