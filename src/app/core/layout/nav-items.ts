export interface NavItem {
  path: string;
  label: string;
  /** Material icon (shown with the label — NFR5). */
  icon: string;
  /** The item shows a count from AdminBadgeService: unread feedback (v17.7 R82 AC8) / unseen Activity problems (v17.8). */
  badge?: 'feedback' | 'activity';
}

/** v16.3 (R68 AC1): the first page is "Home" everywhere; the URL stays /dashboard. */
const DASHBOARD_ITEM: NavItem = { path: '/dashboard', label: 'Home', icon: 'home' };
const EXPENSES_ITEM: NavItem = { path: '/expenses', label: 'Expenses', icon: 'receipt_long' };
export const UPCOMING_ITEM: NavItem = { path: '/upcoming', label: 'Upcoming', icon: 'event_upcoming' };
/** v26.0 (R122 AC2): in More on the phone, in the side menu elsewhere. */
export const CARDS_ITEM: NavItem = { path: '/cards', label: 'Cards', icon: 'credit_card' };
export const PLAN_ITEM: NavItem = { path: '/plan', label: 'Plan', icon: 'payments' };

/**
 * v5 (R10 v5, R21 AC3): Budgets left the phone bar (room for the centre Add button).
 * v8.2 (R10 AC1 v8.2): it's back, in Plan's place — budgets are checked daily, the plan ~monthly. v16.3 swapped them again;
 * v18.8 (R96) puts Budgets back for good. The laptop side nav keeps both with the main pages.
 */
export const BUDGETS_ITEM: NavItem = { path: '/budgets', label: 'Budgets', icon: 'savings' };

/** The main pages (R10, R14, v4 R17–R19) — laptop side nav + toolbar titles. */
export const NAV_ITEMS: readonly NavItem[] = [DASHBOARD_ITEM, EXPENSES_ITEM, UPCOMING_ITEM, CARDS_ITEM, BUDGETS_ITEM, PLAN_ITEM];

/**
 * Phone bar (v5): 2 tabs · centre Add · 2 tabs. Split in halves so the template can put the Add button between
 * them. **FIXED by the owner (v18.8, R96): Home · Expenses · + · Budgets · More. Don't change it without their OK.**
 * More is a button (the bottom nav adds it) that opens the More sheet with Upcoming, Plan, Categories and Settings.
 */
export const BOTTOM_NAV_ITEMS: { readonly start: readonly NavItem[]; readonly end: readonly NavItem[] } = {
  start: [DASHBOARD_ITEM, EXPENSES_ITEM],
  end: [BUDGETS_ITEM],
};

/**
 * v4 (R10 v4 change): Plan took Categories' place in the bottom nav (5 fit at 360px). Categories is now a
 * secondary page like Settings: side nav (above Settings) on laptop, Settings → Categories on mobile.
 */
export const CATEGORIES_ITEM: NavItem = { path: '/categories', label: 'Categories & labels', icon: 'category' };

/** The admin's pages (R13 AC6; Feedback v17.7, R82 AC8; Activity v17.8, R83 AC7); Settings (sign out) is the secondary item as for users. */
export const ADMIN_NAV_ITEMS: readonly NavItem[] = [
  { path: '/admin/users', label: 'Users', icon: 'manage_accounts' },
  { path: '/admin/groups', label: 'Groups', icon: 'groups' },
  { path: '/admin/feedback', label: 'Feedback', icon: 'feedback', badge: 'feedback' }, // v17.7 (R82 AC8)
  { path: '/admin/activity', label: 'Activity', icon: 'history', badge: 'activity' }, // v17.8 (R83 AC7, AC9)
];

/** Not in the nav — only gives the mobile toolbar a title. */
export const ADMIN_PASSWORD_ITEM: NavItem = { path: '/admin/password', label: 'Admin password', icon: 'password' };

/** Main nav for the signed-in account: group pages for users, the admin panel for the admin. */
export function navItemsFor(kind: 'user' | 'admin' | undefined): readonly NavItem[] {
  return kind === 'admin' ? ADMIN_NAV_ITEMS : NAV_ITEMS;
}

/**
 * Secondary destination (R11 AC1): bottom of the side nav on laptop, gear icon in the mobile
 * toolbar — deliberately NOT in the bottom nav, which keeps the 5 main pages.
 */
export const SETTINGS_ITEM: NavItem = { path: '/settings', label: 'Settings', icon: 'settings' };
