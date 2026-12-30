import { afterEach, describe, expect, it, vi } from 'vitest';
import { argentinaLocalToUtc } from '@/lib/utils/argentina-time';

const originalTz = process.env.TZ;

afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe.each([
  ['UTC', 0],
  ['Asia/Tokyo', -540],
])('Oscalos dates with the process in %s', (zone, offset) => {
  const load = async () => {
    process.env.TZ = zone;
    expect(new Date('2027-03-15T00:00:00Z').getTimezoneOffset()).toBe(offset);
    // A fresh copy, so a formatter cannot keep the zone it was first built in.
    vi.resetModules();
    return import('./format-dates');
  };

  it('shows the ceremony at the time the admin typed', async () => {
    const { formatCeremony } = await load();
    expect(formatCeremony(argentinaLocalToUtc('2027-03-14T21:00')!)).toBe(
      '14 de marzo de 2027 a las 21:00 (hora de Argentina)',
    );
  });

  it('shows the ceremony in the zone of a member whose clock differs', async () => {
    const { formatCeremony } = await load();
    const ceremony = argentinaLocalToUtc('2027-03-14T21:00')!;
    expect(formatCeremony(ceremony, 'Europe/Madrid')).toBe(
      '15 de marzo de 2027 a las 01:00 (tu hora)',
    );
    expect(formatCeremony(ceremony, 'America/Sao_Paulo')).toBe(
      '14 de marzo de 2027 a las 21:00 (hora de Argentina)',
    );
  });

  it('shows the Argentina day of a ballot sent at 01:00Z', async () => {
    const { formatBallotDate, formatBallotDateShort } = await load();
    const submittedAt = new Date('2026-11-01T01:00:00Z');
    expect(formatBallotDate(submittedAt)).toBe('31 de octubre de 2026');
    expect(formatBallotDateShort(submittedAt)).toBe('31 de oct de 2026');
  });
});
