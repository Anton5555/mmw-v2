/**
 * Link to a member's profile. The route also accepts the user id and redirects
 * to the slug, so a member whose slug is missing (or a caller that only knows
 * the id, like the session) is still reachable.
 */
export function memberHref(user: { slug: string | null; id: string }): string {
  return `/miembro/${user.slug ?? user.id}`;
}
