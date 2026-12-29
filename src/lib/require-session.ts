import { redirect } from 'next/navigation';
import { getCurrentSession } from '@/lib/get-session';

/**
 * The signed-in member's session, for pages. Await it before any data read.
 * Without one it redirects, so callers always get a `user`.
 */
export async function requireSession() {
  const session = await getCurrentSession();

  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  return session;
}
