/** The year of a release date, or null when there is none or it is not a valid date. */
export function releaseYear(date: Date | string | null | undefined): number | null {
  if (!date) return null;
  const year = new Date(date).getUTCFullYear();
  return Number.isNaN(year) ? null : year;
}
