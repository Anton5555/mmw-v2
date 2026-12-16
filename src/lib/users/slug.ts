import { prisma } from '@/lib/db';
import { isUniqueViolation } from '@/lib/prisma-unique';

const MAX_LENGTH = 40;
const MAX_ATTEMPTS = 20;
const FALLBACK = 'miembro';

/**
 * URL slug from a display name: accents folded, lowercase, anything that is
 * not a letter or digit becomes a single dash, trimmed, at most 40 characters.
 * Names with no usable characters (emoji only) become "miembro".
 */
export function slugifyName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_LENGTH)
    .replace(/^-+|-+$/g, '');
  return slug || FALLBACK;
}

/**
 * Sets `User.slug` once. Tries the name's slug, then `-2` ... up to 20 tries on
 * unique violations. A user that already has a slug is left alone (the slug
 * never changes on a rename). Returns the slug, or null when one already existed.
 */
export async function assignUserSlug(
  userId: string,
  name: string
): Promise<string | null> {
  const base = slugifyName(name);

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const candidate = attempt === 1 ? base : `${base}-${attempt}`;
    try {
      const { count } = await prisma.user.updateMany({
        where: { id: userId, slug: null },
        data: { slug: candidate },
      });
      return count === 1 ? candidate : null;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }

  throw new Error(`No free slug for user ${userId} after ${MAX_ATTEMPTS} tries`);
}

/**
 * For the sign-up hook: a slug problem must never fail sign-up, so errors are
 * only logged. The profile route still reaches the member by id.
 */
export async function assignUserSlugSafely(user: {
  id: string;
  name: string;
}): Promise<void> {
  try {
    await assignUserSlug(user.id, user.name);
  } catch (error) {
    console.error('[auth] Could not assign a profile slug:', error);
  }
}
