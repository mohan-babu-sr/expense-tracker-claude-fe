/**
 * v16.9 (R74 AC1, AC14); v24.1 (R120 AC8, design §79.3): the seven Settings pages in three groups — one place for their keys, titles, icons, who
 * sees them and the old `?tab=` names. The shell, the hub, the laptop list and the search index (§34.4) all read
 * this file, so a section is renamed or added here only.
 */

export type SectionKey = 'profile' | 'notifications' | 'members' | 'money' | 'appearance' | 'privacy' | 'help';

export interface SettingsSection {
  key: SectionKey;
  group: 'You' | 'Your group' | 'This app';
  title: string;
  /** Material Symbols name (in the icon subset). */
  icon: string;
  /** Only for an active group member (needs the group) — hidden for the admin and pending accounts. */
  memberOnly: boolean;
}

export interface SectionGroup {
  title: SettingsSection['group'];
  sections: SettingsSection[];
}

/** ⚠ The keys stay as they are: saved notifications and e-mails link to `?tab=<key>`. */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { key: 'profile', group: 'You', title: 'Your account', icon: 'person', memberOnly: false },
  { key: 'notifications', group: 'You', title: 'Notifications', icon: 'notifications', memberOnly: true },
  { key: 'members', group: 'Your group', title: 'Members & group', icon: 'group', memberOnly: true },
  { key: 'money', group: 'Your group', title: 'Money & expenses', icon: 'account_balance_wallet', memberOnly: true },
  { key: 'appearance', group: 'This app', title: 'Look & feel', icon: 'palette', memberOnly: false },
  { key: 'privacy', group: 'This app', title: 'Privacy & data', icon: 'shield', memberOnly: false },
  { key: 'help', group: 'This app', title: 'Help & about', icon: 'help', memberOnly: false },
];

/** v14.4–v16.8 tab names, still in bookmarks, Home's "Turn on reminders" of older builds and the journeys. */
const ALIASES: Readonly<Record<string, SectionKey>> = { security: 'profile', spending: 'money', app: 'appearance' };

/** Who is looking: an active member has a group; the admin and a pending account don't. */
export interface SectionContext {
  isMember: boolean;
  /** v17.6 (R81 AC9): the group's owner — only they get Group name / New invite code as popups. */
  isOwner?: boolean;
}

/** The sections this person may open, in display order. */
export function sectionsFor(ctx: SectionContext): SettingsSection[] {
  return SETTINGS_SECTIONS.filter((s) => ctx.isMember || !s.memberOnly);
}

export function groupsOf(sections: readonly SettingsSection[]): SectionGroup[] {
  return [...new Set(sections.map((s) => s.group))].map((title) => ({ title, sections: sections.filter((s) => s.group === title) }));
}

/** `?tab=` → a section this person may open, or null (none / unknown / not allowed → the hub, or Profile on a laptop). */
export function resolveSection(raw: string | null, ctx: SectionContext): SettingsSection | null {
  if (!raw) return null;
  const key = ALIASES[raw] ?? raw;
  return sectionsFor(ctx).find((s) => s.key === key) ?? null;
}

/** A popup a search result (or a link) opens on its section: `?tab=…&open=…` (design §34.4). */
export type SettingsPopup =
  | 'safe-to-spend'
  | 'not-counted'
  | 'name'
  | 'pin'
  | 'email'
  | 'face-id'
  | 'delete-account'
  | 'group-name'
  | 'group-code'
  | 'leave-group'
  | 'export-data'
  | 'feedback';

/** What the search may show to this person on this device (design §34.4). */
export interface SearchContext extends SectionContext {
  /** A member account (pending too); false = the site admin. */
  isUser: boolean;
  /** No hover = a touch screen (Vibrate on taps, R73 AC5). */
  touch: boolean;
  /** Tablet or laptop — the Expenses table exists (R59 AC3). */
  hasTable: boolean;
  /** The device can show a count on the app icon (R56 AC3). */
  badge: boolean;
  /** Face ID / fingerprint possible here (R26). */
  passkeys: boolean;
  /** Installed app → no "Install app" row. */
  installed: boolean;
}

export interface SettingsEntry {
  label: string;
  /** Other words people may type; matched like the label. */
  keywords: readonly string[];
  section: SectionKey;
  open?: SettingsPopup;
  /** v17.7 (R82 AC9): a page outside Settings instead of the section (What we keep, Questions and answers). */
  link?: { path: string; query?: Readonly<Record<string, string>> };
  /** Extra rule besides "may open its section". */
  show?: (ctx: SearchContext) => boolean;
}

const user = (ctx: SearchContext) => ctx.isUser;
const member = (ctx: SearchContext) => ctx.isMember;

/** v16.9 (R74 AC5, design §34.4): one entry per setting, in display order. */
export const SETTINGS_INDEX: readonly SettingsEntry[] = [
  { label: 'Your name', keywords: ['name', 'rename', 'profile'], section: 'profile', open: 'name', show: user },
  { label: 'Mobile number', keywords: ['phone', 'number'], section: 'profile', show: user },
  { label: 'Face ID', keywords: ['fingerprint', 'passkey', 'face', 'biometric', 'sign in', 'sign-in'], section: 'profile', open: 'face-id', show: (c) => c.isUser && c.passkeys },
  { label: 'Change PIN', keywords: ['pin', 'code', 'password', 'sign-in'], section: 'profile', open: 'pin', show: user },
  { label: 'Password and admin name', keywords: ['password', 'change password', 'username'], section: 'profile', show: (c) => !c.isUser },
  { label: 'Email for PIN reset', keywords: ['email', 'mail', 'forgot pin', 'reset'], section: 'profile', open: 'email', show: user },
  { label: 'Sign out of all devices', keywords: ['sign out', 'log out', 'logout', 'lost phone'], section: 'profile' },
  { label: 'Delete my account', keywords: ['delete', 'remove', 'close account', 'erase'], section: 'profile', open: 'delete-account', show: (c) => c.isMember },
  { label: 'Notifications', keywords: ['alerts', 'reminders', 'push', 'budget warnings', 'month recap', 'notifications list', 'bell', 'send a test', 'money & alerts'], section: 'notifications' },
  { label: 'Count on the app icon', keywords: ['badge', 'icon', 'count'], section: 'notifications', show: (c) => c.badge },
  { label: 'Invite code', keywords: ['invite', 'invites', 'share', 'join', 'code'], section: 'members' },
  { label: 'Waiting to join', keywords: ['approve', 'reject', 'request', 'pending', 'join'], section: 'members' },
  { label: 'Members', keywords: ['people', 'family', 'group', 'numbers', 'members & invites'], section: 'members' },
  // v17.6 (R81 AC9, design §41.6): the owner's tools open their sheet; a member finds the name without one.
  { label: 'Group name', keywords: ['group', 'family', 'rename', 'name'], section: 'members', open: 'group-name', show: (c) => !!c.isOwner },
  { label: 'Group name', keywords: ['group', 'family'], section: 'members', show: (c) => !c.isOwner },
  { label: 'New invite code', keywords: ['new code', 'change code', 'reset code'], section: 'members', open: 'group-code', show: (c) => !!c.isOwner },
  // v19.6 (R104 AC12)
  { label: 'Changes', keywords: ['who changed', 'history', 'log', 'deleted', 'edited'], section: 'members', link: { path: '/changes' } },
  { label: 'Leave group', keywords: ['leave', 'quit', 'exit'], section: 'members', open: 'leave-group' },
  { label: 'Safe to spend', keywords: ['upcoming', 'daily', 'balance', 'due', 'money & alerts'], section: 'money', open: 'safe-to-spend' },
  { label: 'Not-counted category', keywords: ['not counted', 'exclude', 'totals', 'leave out'], section: 'money', open: 'not-counted' },
  { label: 'Categories & labels', keywords: ['category', 'label', 'trip'], section: 'money', link: { path: '/categories' } },
  { label: 'Ask before saving table edits', keywords: ['table', 'confirm', 'edit'], section: 'money', show: (c) => c.hasTable },
  { label: 'Light or dark', keywords: ['theme', 'system', 'mode', 'appearance'], section: 'appearance' },
  { label: 'Colour', keywords: ['color', 'theme', 'appearance', 'mint', 'lake', 'plum', 'ocean', 'violet', 'palette'], section: 'appearance' },
  { label: 'Text size', keywords: ['font', 'bigger', 'larger', 'smaller', 'zoom'], section: 'appearance' },
  { label: 'Density', keywords: ['compact', 'comfortable', 'spacing'], section: 'appearance' },
  { label: 'Vibrate on taps', keywords: ['haptics', 'vibration', 'vibrate'], section: 'appearance', show: (c) => c.touch },
  { label: 'Start with amounts hidden', keywords: ['privacy', 'hide', 'hidden', 'amounts', 'eye'], section: 'privacy' },
  { label: 'Terms of use', keywords: ['terms', 'legal', 'rules', 'agreement'], section: 'privacy' },
  { label: 'Privacy policy', keywords: ['privacy policy', 'policy', 'legal', 'data', 'dpdp'], section: 'privacy' },
  // v17.7 (R82 AC9, design §42.10): Your data (active members), then Help's new rows
  { label: 'Export my data', keywords: ['export', 'download', 'excel', 'backup', 'xlsx'], section: 'privacy', open: 'export-data', show: member },
  { label: 'What we keep, and for how long', keywords: ['keep', 'how long', 'retention', 'stored'], section: 'privacy', link: { path: '/privacy', query: { part: 'how-long' } }, show: member },
  { label: 'Check for update', keywords: ['version', 'update', 'refresh'], section: 'help' },
  { label: 'What’s new', keywords: ['whats new', "what's new", 'release', 'changes'], section: 'help' },
  { label: 'How a month works', keywords: ['guide', 'help', 'tutorial', 'salary'], section: 'help', show: (c) => c.isMember },
  { label: 'Questions and answers', keywords: ['help', 'faq', 'questions', 'answers'], section: 'help', link: { path: '/questions' } },
  { label: 'Write to us', keywords: ['contact', 'email', 'support', 'write'], section: 'help' },
  // Active members (no group yet too) — a pending account writes to us; the admin isn't a user.
  { label: 'Send feedback', keywords: ['feedback', 'idea', 'bug', 'suggest'], section: 'help', open: 'feedback', show: (c) => c.isUser && c.isMember },
  { label: 'Install app', keywords: ['install', 'home screen', 'add to home'], section: 'help', show: (c) => !c.installed },
];

/** Entries whose label or a keyword holds the trimmed, lower-cased query — only what this person may open here. */
export function searchSettings(query: string, ctx: SearchContext): { entry: SettingsEntry; section: SettingsSection }[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const allowed = sectionsFor(ctx);
  return SETTINGS_INDEX.flatMap((entry) => {
    const section = allowed.find((s) => s.key === entry.section);
    if (!section || (entry.show && !entry.show(ctx))) return [];
    const hit = entry.label.toLowerCase().includes(q) || entry.keywords.some((k) => k.includes(q));
    return hit ? [{ entry, section }] : [];
  });
}
