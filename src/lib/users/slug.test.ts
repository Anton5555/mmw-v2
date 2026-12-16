import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  updateMany: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  prisma: { user: { updateMany: mocks.updateMany } },
}));

import {
  assignUserSlug,
  assignUserSlugSafely,
  slugifyName,
} from './slug';

const uniqueViolation = () =>
  Object.assign(new Error('unique'), { code: 'P2002' });

beforeEach(() => {
  mocks.updateMany.mockReset();
});

describe('slugifyName', () => {
  it('folds accents and lowercases', () => {
    expect(slugifyName('Martínez')).toBe('martinez');
    expect(slugifyName('Ñandú Ünal')).toBe('nandu-unal');
  });

  it('turns symbols into single dashes and trims them', () => {
    expect(slugifyName('  Ana -- María!! ')).toBe('ana-maria');
  });

  it('falls back to "miembro" for emoji, symbols and empty names', () => {
    expect(slugifyName('🎬🎬')).toBe('miembro');
    expect(slugifyName('***')).toBe('miembro');
    expect(slugifyName('')).toBe('miembro');
  });

  it('caps the length at 40 without leaving a trailing dash', () => {
    const slug = slugifyName(`${'a'.repeat(39)} bcd`);
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith('-')).toBe(false);
    expect(slugifyName('a'.repeat(100))).toHaveLength(40);
  });
});

describe('assignUserSlug', () => {
  it('sets the slug once, only on a user without one', async () => {
    mocks.updateMany.mockResolvedValue({ count: 1 });
    await expect(assignUserSlug('u1', 'Antón')).resolves.toBe('anton');
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', slug: null },
      data: { slug: 'anton' },
    });
  });

  it('retries with -2, -3 on a unique violation', async () => {
    mocks.updateMany
      .mockRejectedValueOnce(uniqueViolation())
      .mockRejectedValueOnce(uniqueViolation())
      .mockResolvedValueOnce({ count: 1 });
    await expect(assignUserSlug('u1', 'Anton')).resolves.toBe('anton-3');
    expect(mocks.updateMany.mock.calls.map((c) => c[0].data.slug)).toEqual([
      'anton',
      'anton-2',
      'anton-3',
    ]);
  });

  it('does nothing when the user already has a slug', async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(assignUserSlug('u1', 'Anton')).resolves.toBeNull();
    expect(mocks.updateMany).toHaveBeenCalledTimes(1);
  });

  it('does not swallow errors that are not unique violations', async () => {
    mocks.updateMany.mockRejectedValue(new Error('db down'));
    await expect(assignUserSlug('u1', 'Anton')).rejects.toThrow('db down');
  });

  it('gives up after 20 attempts', async () => {
    mocks.updateMany.mockRejectedValue(uniqueViolation());
    await expect(assignUserSlug('u1', 'Anton')).rejects.toThrow();
    expect(mocks.updateMany).toHaveBeenCalledTimes(20);
  });
});

describe('slug assignment never blocks sign-up', () => {
  it('assignUserSlugSafely catches a failing assignUserSlug and only logs', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.updateMany.mockRejectedValue(new Error('db down'));
    await expect(
      assignUserSlugSafely({ id: 'u1', name: 'Anton' })
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
