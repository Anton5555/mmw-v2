import { cacheLife, cacheTag } from 'next/cache';
import { prisma } from '@/lib/db';

/**
 * Directory of club members (`/miembros`): names and avatars only, never
 * stats, emails or roles. Banned users have no profile, so they are not listed.
 */
export type DirectoryMember = {
  id: string;
  name: string;
  slug: string | null;
  image: string | null;
};

export async function getMembersDirectory(): Promise<DirectoryMember[]> {
  'use cache';
  cacheTag('members');
  cacheLife('hours');

  const users = await prisma.user.findMany({
    where: { OR: [{ banned: false }, { banned: null }] },
    select: { id: true, name: true, slug: true, image: true },
  });

  return users.sort((a, b) =>
    a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
  );
}
