import { useSyncExternalStore } from 'react';

/**
 * Lote votes cast in this browser session. `cacheComponents` keeps `/imdb-lta`
 * and `/imdb-lta/lote` mounted at once, each with the props of its own page
 * load, so a vote has to reach the other deck or it is offered (and overwritten)
 * again.
 */
export type BatchVote = 'rated' | 'notSeen';

type BatchVotes = ReadonlyMap<string, BatchVote>;

const NO_VOTES: BatchVotes = new Map();
let votes = NO_VOTES;
const listeners = new Set<() => void>();

export const voteKey = (userId: string, batchId: number, movieId: number) =>
  `${userId}:${batchId}:${movieId}`;

function publish(next: BatchVotes) {
  votes = next;
  for (const listener of listeners) listener();
}

export function addVote(key: string, vote: BatchVote) {
  publish(new Map(votes).set(key, vote));
}

export function removeVote(key: string) {
  const next = new Map(votes);
  if (next.delete(key)) publish(next);
}

/** For tests: the store outlives a render. */
export function resetBatchVotes() {
  publish(NO_VOTES);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useBatchVotes() {
  return useSyncExternalStore(
    subscribe,
    () => votes,
    () => NO_VOTES
  );
}
