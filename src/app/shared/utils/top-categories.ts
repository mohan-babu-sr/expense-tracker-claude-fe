import { Category } from '../models';

/**
 * The category tiles' list (Quick add R53 / R69 AC1; the tablet + laptop form R73 AC3): my most used, topped up A–Z
 * (without the not-counted category) so a new member still gets a full row; the chosen one is always in it.
 */
export function topCategories(
  all: readonly Category[],
  selectedId: string | null | undefined,
  recentIds: readonly string[],
  excludedId: string | null | undefined,
  count: number,
): Category[] {
  const byId = new Map(all.map((c) => [c.id, c]));
  const picked: Category[] = [];
  const add = (c: Category | undefined) => {
    if (c && !picked.includes(c) && picked.length < count) picked.push(c);
  };
  recentIds.forEach((id) => add(byId.get(id)));
  [...all].sort((a, b) => a.name.localeCompare(b.name, 'en-IN')).forEach((c) => c.id !== excludedId && add(c));
  // The chosen one is always in the row — but a tile never jumps when it is tapped: only a category chosen from
  // "More" (not in the row yet) comes in, at the front, in place of the last one.
  const chosen = byId.get(selectedId ?? '');
  if (chosen && !picked.includes(chosen)) return [chosen, ...picked].slice(0, count);
  return picked;
}
