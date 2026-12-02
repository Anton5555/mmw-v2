/** Prisma's unique-constraint violation (`P2002`). */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === 'P2002'
  );
}

/**
 * Runs a get-or-create `write` (typically an `upsert` with an empty `update`). Prisma does
 * not run that as one atomic statement: when two requests create the same row at once, one
 * fails with P2002. The row exists by then, so `read` it instead of surfacing the error.
 */
export async function rereadOnUniqueRace<T>(
  write: () => Promise<T>,
  read: () => Promise<T>
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error)) return read();
    throw error;
  }
}
