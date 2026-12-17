import { headers } from 'next/headers';
import { auth } from '@/lib/auth';
import { AppError, NOT_AUTHORIZED } from '@/lib/errors';

/** Session of the signed-in member, or `AppError('No autorizado')`. */
export async function requireUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    throw new AppError(NOT_AUTHORIZED);
  }
  return session;
}

/** Like `requireUser`, and the member must have the `admin` role. */
export async function requireAdmin() {
  const session = await requireUser();
  if (session.user.role !== 'admin') {
    throw new AppError(NOT_AUTHORIZED);
  }
  return session;
}
