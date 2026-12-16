import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import { NOT_AUTHORIZED } from '@/lib/lists/action-result';

type Failure = { ok: false; error: string };

/** The signed-in user, or a failure to return from the action. */
export async function requireMember(): Promise<
  { ok: true; user: { id: string; name: string; role?: string | null } } | Failure
> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return { ok: false, error: NOT_AUTHORIZED };
  return { ok: true, user: session.user };
}

/** An admin (`role === 'admin'`), or a failure to return from the action. */
export async function requireAdmin(): Promise<
  { ok: true; user: { id: string; name: string; role?: string | null } } | Failure
> {
  const result = await requireMember();
  if (!result.ok) return result;
  if (result.user.role !== 'admin') return { ok: false, error: NOT_AUTHORIZED };
  return result;
}
