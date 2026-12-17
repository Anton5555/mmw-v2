import { getLatestSeason, listSubmissionStatus } from '@/lib/api/year-top-submission';

type AdminSession = { user?: { role?: string | null } | null } | null | undefined;

/**
 * Data for /year-tops/admin. The role is the Better Auth string `admin`.
 * Nothing is read from the database unless the caller is an admin.
 */
export async function loadYearTopsAdmin(session: AdminSession) {
  if (!session?.user) return { access: 'no-session' as const };
  if (session.user.role !== 'admin') return { access: 'forbidden' as const };

  const season = await getLatestSeason();
  const submissions =
    season && season.status !== 'PUBLISHED'
      ? await listSubmissionStatus(season.year)
      : [];
  return { access: 'ok' as const, season, submissions };
}
