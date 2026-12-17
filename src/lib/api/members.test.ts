import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ user: { findMany: vi.fn() } }));
vi.mock('@/lib/db', () => ({ prisma: db }));

import { getMembersDirectory } from './members';

const row = (id: string, name: string) => ({
  id,
  name,
  slug: id,
  image: null,
});

beforeEach(() => {
  db.user.findMany.mockResolvedValue([]);
});

describe('getMembersDirectory', () => {
  it('excludes banned users', async () => {
    await getMembersDirectory();
    expect(db.user.findMany.mock.calls[0][0].where).toEqual({
      OR: [{ banned: false }, { banned: null }],
    });
  });

  it('returns only id, name, slug and image', async () => {
    await getMembersDirectory();
    expect(db.user.findMany.mock.calls[0][0].select).toEqual({
      id: true,
      name: true,
      slug: true,
      image: true,
    });
  });

  it('sorts by name ignoring case and accents', async () => {
    db.user.findMany.mockResolvedValue([
      row('1', 'zoe'),
      row('2', 'Ángel'),
      row('3', 'beto'),
      row('4', 'Ana'),
    ]);
    const members = await getMembersDirectory();
    expect(members.map((m) => m.name)).toEqual(['Ana', 'Ángel', 'beto', 'zoe']);
  });
});
