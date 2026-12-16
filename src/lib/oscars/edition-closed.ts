/**
 * An Oscalos edition is closed once its ceremony date has passed or it is no
 * longer the active edition. Per-member results are only shown for closed
 * editions (DECISIONS "Oscar ballots are one-shot").
 *
 * TODO: merge with the Oscalos archive plan's `isEditionClosed` (same rule)
 * when that lands, keeping a single copy.
 */
export function isEditionClosed(
  edition: { isActive: boolean; ceremonyDate: Date | null },
  now: Date
): boolean {
  if (!edition.isActive) return true;
  return edition.ceremonyDate !== null && edition.ceremonyDate <= now;
}
