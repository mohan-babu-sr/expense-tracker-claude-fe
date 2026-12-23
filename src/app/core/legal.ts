/**
 * R78 AC7 (design §38.1): the one place for who runs the app and how to reach them. The Terms of use and Privacy
 * policy pages, the "Contact" links and the sign-up tick all read it from here — change it in this one edit.
 */
export const LEGAL = {
  /** Stored with each sign-up's consent (`consentVersion`); bump when the texts change (asking again = later item, R78 AC5). */
  version: 1,
  /**
   * "Last updated" on both pages (YYYY-MM-DD). v17.5 (R80 AC6): own delete in Settings; v17.6 (R81 AC11): owner tools,
   * leave group — the version stays 1 (owner 2026-12-18); v17.7 (R82 AC10): feedback, Export my data, feedback kept
   * 12 months — version still 1 (assumed); v17.8 (R83 AC6): backups weekly instead of monthly — version still 1;
   * v17.9 (R84 AC9): the Notifications list, kept 90 days — version still 1.
   * Set to the release date.
   */
  updated: '2026-12-23',
  operator: 'Mohan Babu S R',
  email: 'writeto.mohanbabu@gmail.com', // owner 2026-12-17: changes it before production
  region: 'AWS, Mumbai (ap-south-1)', // owner 2026-12-17
} as const;

/** v17.7 (R82 AC6, design §42.6, §42.8): a "Write to us" link to `LEGAL.email` with a subject that says where it came from. */
export function supportMailto(subject: string): string {
  return `mailto:${LEGAL.email}?subject=${encodeURIComponent(subject)}`;
}
