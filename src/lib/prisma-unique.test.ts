import { describe, expect, it, vi } from 'vitest';
import { isUniqueViolation, rereadOnUniqueRace } from './prisma-unique';

const uniqueViolation = () => Object.assign(new Error('unique'), { code: 'P2002' });

describe('isUniqueViolation', () => {
  it('recognizes only P2002', () => {
    expect(isUniqueViolation(uniqueViolation())).toBe(true);
    expect(isUniqueViolation(Object.assign(new Error('fk'), { code: 'P2003' }))).toBe(false);
    expect(isUniqueViolation(new Error('plain'))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});

describe('rereadOnUniqueRace', () => {
  it('returns the write result without reading when the write succeeds', async () => {
    const read = vi.fn();
    await expect(rereadOnUniqueRace(async () => 'written', read)).resolves.toBe('written');
    expect(read).not.toHaveBeenCalled();
  });

  it('reads the row another request just created when the write loses the race', async () => {
    const read = vi.fn().mockResolvedValue('existing');
    await expect(
      rereadOnUniqueRace(() => Promise.reject(uniqueViolation()), read)
    ).resolves.toBe('existing');
    expect(read).toHaveBeenCalledOnce();
  });

  it('rethrows any other error', async () => {
    const read = vi.fn();
    await expect(
      rereadOnUniqueRace(() => Promise.reject(new Error('connection lost')), read)
    ).rejects.toThrow('connection lost');
    expect(read).not.toHaveBeenCalled();
  });
});
