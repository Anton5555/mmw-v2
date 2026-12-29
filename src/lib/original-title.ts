/** The original title, or null when it only repeats the title. */
export function distinctOriginalTitle(movie: {
  title: string;
  originalTitle: string;
}): string | null {
  const { title, originalTitle } = movie;
  return originalTitle.trim().toLowerCase() === title.trim().toLowerCase()
    ? null
    : originalTitle;
}
