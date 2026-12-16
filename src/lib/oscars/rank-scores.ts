/**
 * Competition ranks for scores already sorted best first (missing scores last):
 * ties share a rank and the next rank skips ("1, 1, 3"). A missing score counts
 * as 0 for the tie check. Shared by the Oscalos leaderboard and member profiles.
 */
export function rankScores(scores: readonly (number | null)[]): number[] {
  const ranks: number[] = [];
  let currentRank = 1;

  for (let i = 0; i < scores.length; i++) {
    const score = scores[i] ?? 0;
    if (i > 0 && score < (scores[i - 1] ?? -1)) {
      currentRank = i + 1;
    }
    ranks.push(currentRank);
  }

  return ranks;
}
