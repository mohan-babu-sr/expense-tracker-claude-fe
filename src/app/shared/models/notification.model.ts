/** The member's Notifications list — the bell (v17.9, R84, design §44.2). */
export type NotificationKind = 'upcoming' | 'regular' | 'budget' | 'limit' | 'recap' | 'join' | 'owner' | 'transfer' | 'expense' | 'card' | 'savings' | 'auto';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  /** In-app path the row opens — the same one the phone notification opens. */
  url: string;
  at: string;
  /** null = unread, until the row is opened or Mark all read (R84 AC4). */
  readAt: string | null;
}

export type NotificationFilter = 'all' | 'unread' | 'payments' | 'budgets' | 'group';

/** GET /notifications — 30 a page, newest first; `unread` counts every row, whatever the filter. */
export interface NotificationPage {
  items: AppNotification[];
  more: boolean;
  unread: number;
}
