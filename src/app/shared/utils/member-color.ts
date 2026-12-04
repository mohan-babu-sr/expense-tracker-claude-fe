/** How many member colours the theme defines (styles.scss --member-0 … --member-5); more members wrap around. */
export const MEMBER_COLOURS = 6;

/**
 * A member's colour slot (R41 AC1, design §20.4): their place in the group's active members (A–Z, GroupService),
 * so the same person has the same colour on every screen. -1 = not in the list (e.g. a former member) → neutral.
 */
export function memberColorIndex(userId: string | null | undefined, memberIds: readonly string[]): number {
  const i = userId ? memberIds.indexOf(userId) : -1;
  return i < 0 ? -1 : i % MEMBER_COLOURS;
}

/** CSS suffix for `--member-N`: '0'…'5' or 'x'. */
export function memberColorKey(index: number): string {
  return index < 0 ? 'x' : String(index);
}
