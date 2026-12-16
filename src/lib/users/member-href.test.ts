import { describe, expect, it } from 'vitest';
import { memberHref } from './member-href';

describe('memberHref', () => {
  it('uses the slug when there is one', () => {
    expect(memberHref({ slug: 'anton', id: 'u1' })).toBe('/miembro/anton');
  });

  it('falls back to the id, which the route redirects to the slug', () => {
    expect(memberHref({ slug: null, id: 'u1' })).toBe('/miembro/u1');
  });
});
