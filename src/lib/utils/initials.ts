/** First letter of the first and last word; the first two letters of a single word. */
export function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => word.length > 0);
  if (words.length === 0) return '??';
  const firstLetter = words[0]?.[0]?.toUpperCase() || '?';
  if (words.length === 1) {
    const secondLetter = words[0]?.[1]?.toUpperCase() || firstLetter;
    return (firstLetter + secondLetter).slice(0, 2);
  }
  const lastLetter = words[words.length - 1]?.[0]?.toUpperCase() || firstLetter;
  return (firstLetter + lastLetter).slice(0, 2);
}

/** Oscalos rule: first letter of the first two words, so a single word gives one letter. */
export function getLeadingInitials(name: string): string {
  return name
    .split(/\s+/)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
