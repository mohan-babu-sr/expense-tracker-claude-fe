/**
 * R78 AC7 (design §38.1): the one place for who runs the app and how to reach them. The Terms of use and Privacy
 * policy pages, the "Contact" links and the sign-up tick all read it from here — change it in this one edit.
 */
export const LEGAL = {
  /**
   * Stored with each consent (`consentVersion`). Raise it only for an important change: everyone who agreed to an older
   * version then sees `changes` and `applies` once at `/agree` (v18.4, R91 AC6). Fill both in the same edit.
   */
  version: 2,
  /** What changed in this version, one short sentence each. */
  changes: [
    'You can now save your credit cards: a name you choose, the last 4 digits, the bill days, what the bank’s bill says and what you paid. Never the full number, expiry date or CVV.',
    'Only you see your card’s bills and payments. Members you let pay with it see that it is yours and its last 4 digits.',
    'When you leave the group, the bills and payments of your cards are deleted; with your account, the cards too.',
  ] as readonly string[],
  /** From when it applies (YYYY-MM-DD); null = from now on. */
  applies: null as string | null,
  /**
   * "Last updated" on both pages (YYYY-MM-DD). v17.5 (R80 AC6): own delete in Settings; v17.6 (R81 AC11): owner tools,
   * leave group — the version stays 1 (owner 2026-12-18); v17.7 (R82 AC10): feedback, Export my data, feedback kept
   * 12 months — version still 1 (assumed); v17.8 (R83 AC6): backups weekly instead of monthly — version still 1;
   * v17.9 (R84 AC9): the Notifications list, kept 90 days — version still 1; v18.4 (R91): emails about a join request and a
   * deleted account, how changes are announced — version still 1; v19.4 (R102): visit counts, transfers; v19.6 (R104): the list of changes, kept 12 months — version still 1 (owner 2026-12-25: not live yet).
   * v22.0 (R114): labels and trips — version still 1. v24.1 (R120): only where a button is in Settings — version still 1.
   * v26.0 (R122): credit cards, a new kind of data — version 2.
   * Set to the release date.
   */
  updated: '2026-12-30',
  operator: 'Mohan Babu S R',
  email: 'writeto.mohanbabu@gmail.com', // owner 2026-12-17: changes it before production
  region: 'AWS, Mumbai (ap-south-1)', // owner 2026-12-17
} as const;

/** v17.7 (R82 AC6, design §42.6, §42.8): a "Write to us" link to `LEGAL.email` with a subject that says where it came from. */
export function supportMailto(subject: string): string {
  return `mailto:${LEGAL.email}?subject=${encodeURIComponent(subject)}`;
}
