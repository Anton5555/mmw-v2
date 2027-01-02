/** Shared by the server and the editor; no imports, so the client does not pull in Zod. */
export const FAVORITE_LIMITS = { PODIUM: 3, RUNNER_UP: 5 } as const;

export const NOTE_MAX_LENGTH = 140;
