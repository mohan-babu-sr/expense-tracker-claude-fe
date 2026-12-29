import { Category } from '../models';

/** The expense form's category tiles (v23.0, R115, design §74.4): my most used first, then A–Z, each once; the not-counted one always last. */
export function orderCategories(all: readonly Category[], recentIds: readonly string[], excludedId: string | null | undefined): Category[] {
  const rank = (c: Category) => {
    if (c.id === excludedId) return Infinity;
    const i = recentIds.indexOf(c.id);
    return i < 0 ? recentIds.length : i;
  };
  return [...all].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x === y ? a.name.localeCompare(b.name, 'en-IN') : x - y;
  });
}
