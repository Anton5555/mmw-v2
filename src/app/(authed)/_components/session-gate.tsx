import { requireSession } from '@/lib/require-session';
import { SentryUser } from '@/components/shared/sentry-user';

/** Nothing for signed-in members renders in the layout outside of this. */
export async function SessionGate({ children }: { children: React.ReactNode }) {
  const session = await requireSession();

  return (
    <>
      <SentryUser id={session.user.id} />
      {children}
    </>
  );
}
