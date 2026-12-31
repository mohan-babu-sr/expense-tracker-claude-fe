/** v19.6 (R104): one row of the Changes list; the server writes the words. */
export interface Change {
  id: string;
  /** ISO time. */
  at: string;
  area: ChangeArea;
  action: 'set' | 'added' | 'changed' | 'removed' | 'deleted' | 'restored' | 'paid' | 'unpaid' | 'done' | 'reopened' | 'finished';
  /** "Asha" / "You". */
  who: string;
  /** "deleted a withdrawal". */
  what: string;
  /** The value before and after; null = there is none to show. */
  before: string | null;
  after: string | null;
  /** "School fees", "only December". */
  more: string;
  details: { label: string; value: string }[];
}

export type ChangeArea = 'limits' | 'savings' | 'regular' | 'expenses';

/** GET /changes. */
export interface ChangePage {
  items: Change[];
  /** Send it as `before` for the next page; null = that was all. */
  next: string | null;
}
