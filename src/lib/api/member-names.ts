import { prisma } from '@/lib/db';

/**
 * Every name a member goes by, to keep them out of what leaves the app: accounts
 * (banned ones too) and MAM and Top del Año participants. Not cached, so a new
 * name counts at once. Never emails.
 */
export async function getMemberNames() {
  const select = { displayName: true, slug: true };
  const [users, mam, yearTop] = await Promise.all([
    prisma.user.findMany({ select: { name: true, slug: true } }),
    prisma.mamParticipant.findMany({ select }),
    prisma.yearTopParticipant.findMany({ select }),
  ]);
  return [
    ...users.flatMap(({ name, slug }) => [name, slug ?? '']),
    ...[...mam, ...yearTop].flatMap(({ displayName, slug }) => [displayName, slug]),
  ];
}
