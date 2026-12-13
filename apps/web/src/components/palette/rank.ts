const isWordStart = (text: string, at: number) => at === 0 || /[\s/_.:#-]/.test(text[at - 1] ?? "");

/**
 * How well `query` matches `text`, higher is better, or null for no match.
 * A prefix beats a substring at a word start, which beats any other substring, which beats a subsequence.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.trim().toLowerCase();
  if (q === "") return 0;
  const t = text.toLowerCase();
  const at = t.indexOf(q);
  if (at === 0) return 3000 - t.length;
  if (at > 0) return (isWordStart(t, at) ? 2000 : 1000) - at;
  let score = 0;
  let from = 0;
  let previous = -2;
  for (const char of q.replace(/\s+/g, "")) {
    const found = t.indexOf(char, from);
    if (found === -1) return null;
    score += found === previous + 1 ? 5 : isWordStart(t, found) ? 3 : 1;
    previous = found;
    from = found + 1;
  }
  return Math.min(score, 999);
}

/** The best score over all of an item's fields, or null when none matches. */
export const bestScore = (query: string, fields: readonly string[]): number | null =>
  fields.reduce<number | null>((best, field) => {
    const score = fuzzyScore(query, field);
    return score !== null && (best === null || score > best) ? score : best;
  }, null);

/** The items that match, best first. Ties keep their input order. */
export function rank<T>(query: string, items: readonly T[], fields: (item: T) => readonly string[]): { item: T; score: number }[] {
  return items
    .flatMap((item) => {
      const score = bestScore(query, fields(item));
      return score === null ? [] : [{ item, score }];
    })
    .sort((a, b) => b.score - a.score);
}
