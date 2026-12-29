import { getCurrentSession } from '@/lib/get-session';
import { NavUser } from '@/components/shared/nav-user';

export async function NavAccount() {
  const session = await getCurrentSession();

  // SessionGate redirects
  if (!session?.user) return null;

  return (
    <NavUser user={{ ...session.user, image: session.user.image ?? null }} />
  );
}

/** Same footprint as the account menu's button, so the bar does not shift. */
export function NavAccountPlaceholder() {
  return (
    <span aria-hidden className="flex size-11 items-center justify-center">
      <span className="size-9 rounded-sm bg-secondary" />
    </span>
  );
}
