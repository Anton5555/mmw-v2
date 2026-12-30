import { afterEach, describe, expect, it } from 'vitest';
import {
  argentinaLocalToUtc,
  atArgentinaClock,
  eventInstant,
  fromPickerDate,
  memberEventTime,
  toPickerDate,
  utcToArgentinaLocal,
} from './argentina-time';

const originalTz = process.env.TZ;

afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe.each([
  ['America/Argentina/Buenos_Aires', 180],
  ['Europe/Madrid', -60],
  ['UTC', 0],
])('Argentina time with the process in %s', (zone, offset) => {
  const useZone = () => {
    process.env.TZ = zone;
    expect(new Date('2027-01-15T12:00:00Z').getTimezoneOffset()).toBe(offset);
  };

  it('converts a datetime-local value both ways', () => {
    useZone();
    const date = argentinaLocalToUtc('2027-03-15T22:00')!;
    expect(date.toISOString()).toBe('2027-03-16T01:00:00.000Z');
    expect(utcToArgentinaLocal(date)).toBe('2027-03-15T22:00');
    expect(argentinaLocalToUtc('')).toBeNull();
    expect(argentinaLocalToUtc('mañana')).toBeNull();
    expect(argentinaLocalToUtc('2027-13-45T99:00')).toBeNull();
  });

  it('gives the picker the Argentina wall clock, and takes it back unchanged', () => {
    useZone();
    const stored = new Date('2027-03-16T00:00:00Z');
    const picker = toPickerDate(stored);
    expect([picker.getFullYear(), picker.getMonth(), picker.getDate()]).toEqual([2027, 2, 15]);
    expect([picker.getHours(), picker.getMinutes()]).toEqual([21, 0]);
    expect(fromPickerDate(picker)).toEqual(stored);
  });

  it('reads a day picked without a time as 00:00 in Argentina', () => {
    useZone();
    expect(fromPickerDate(new Date(2027, 2, 15)).toISOString()).toBe('2027-03-15T03:00:00.000Z');
  });

  it('puts the Argentina clock of a saved time on the date shown', () => {
    useZone();
    expect(atArgentinaClock('2027-07-10', new Date('2020-01-03T00:00:00Z')).toISOString()).toBe(
      '2027-07-11T00:00:00.000Z',
    );
  });

  it("keeps a dated event's stored instant, even saved on a mismatched day", () => {
    useZone();
    // Saved from Madrid: day 15, but 14 March at 22:00 in Argentina.
    const time = new Date('2027-03-15T01:00:00Z');
    const instant = eventInstant({ year: 2027, time }, '2027-03-15');
    expect(instant).toEqual(time);
    expect(memberEventTime(instant, 'Europe/Madrid')).toBe('02:00 hs del 15 mar (tu hora)');
  });

  it('converts a yearly event on the date shown', () => {
    useZone();
    const time = new Date('2020-01-03T00:00:00Z');
    expect(eventInstant({ year: null, time }, '2027-07-10').toISOString()).toBe(
      '2027-07-11T00:00:00.000Z',
    );
  });

  it('says nothing to a member whose date and clock match Argentina', () => {
    useZone();
    const instant = new Date('2027-03-16T00:00:00Z');
    expect(memberEventTime(instant, 'America/Argentina/Buenos_Aires')).toBeNull();
    expect(memberEventTime(instant, 'America/Sao_Paulo')).toBeNull();
  });

  it("shows the member's clock, and their day when it differs", () => {
    useZone();
    expect(memberEventTime(new Date('2027-03-15T23:00:00Z'), 'Europe/London')).toBe(
      '23:00 hs (tu hora)',
    );
    expect(memberEventTime(new Date('2027-03-15T00:00:00Z'), 'Europe/Madrid')).toBe(
      '01:00 hs del 15 mar (tu hora)',
    );
    expect(memberEventTime(new Date('2027-03-16T00:00:00Z'), 'Europe/Madrid')).toBe(
      '01:00 hs del 16 mar (tu hora)',
    );
  });

  it('follows European summer time on the date shown', () => {
    useZone();
    const saved = new Date('2027-01-10T21:00:00Z'); // 18:00 in Argentina
    expect(memberEventTime(atArgentinaClock('2027-01-10', saved), 'Europe/Madrid')).toBe(
      '22:00 hs (tu hora)',
    );
    expect(memberEventTime(atArgentinaClock('2027-07-10', saved), 'Europe/Madrid')).toBe(
      '23:00 hs (tu hora)',
    );
  });
});
