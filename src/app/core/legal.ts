/**
 * R78 AC7 (design §38.1): the one place for who runs the app and how to reach them. The Terms of use and Privacy
 * policy pages, the "Contact" links and the sign-up tick all read it from here — change it in this one edit.
 */
export const LEGAL = {
  /** Stored with each sign-up's consent (`consentVersion`); bump when the texts change (asking again = later item, R78 AC5). */
  version: 1,
  /**
   * "Last updated" on both pages (YYYY-MM-DD). v17.5 (R80 AC6): own delete in Settings; v17.6 (R81 AC11): owner tools,
   * leave group — the version stays 1 (owner 2026-12-18). Set to the release date.
   */
  updated: '2026-12-18',
  operator: 'Mohan Babu S R',
  email: 'writeto.mohanbabu@gmail.com', // owner 2026-12-17: changes it before production
  region: 'AWS, Mumbai (ap-south-1)', // owner 2026-12-17
} as const;
