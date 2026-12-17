import { describe, expect, it } from 'vitest';
import { clientIpFrom, normalizeIp } from './rate-limit';

describe('clientIpFrom', () => {
  it('uses the first x-forwarded-for entry, trimmed', () => {
    const headers = new Headers({ 'x-forwarded-for': ' 1.2.3.4 , 5.6.7.8' });
    expect(clientIpFrom(headers)).toBe('1.2.3.4');
  });

  it('falls back to x-real-ip', () => {
    expect(clientIpFrom(new Headers({ 'x-real-ip': '9.9.9.9' }))).toBe('9.9.9.9');
  });

  it('falls back to unknown', () => {
    expect(clientIpFrom(new Headers())).toBe('unknown');
    expect(clientIpFrom(new Headers({ 'x-forwarded-for': ' ' }))).toBe('unknown');
  });
});

describe('normalizeIp', () => {
  it('leaves IPv4 unchanged', () => {
    expect(normalizeIp('1.2.3.4')).toBe('1.2.3.4');
  });

  it('turns IPv4-mapped IPv6 into the IPv4', () => {
    expect(normalizeIp('::ffff:1.2.3.4')).toBe('1.2.3.4');
  });

  it('groups IPv6 by /64', () => {
    const a = normalizeIp('2001:db8:1:2:aaaa:bbbb:cccc:dddd');
    expect(a).toBe('2001:db8:1:2::/64');
    expect(normalizeIp('2001:0db8:0001:0002::1')).toBe(a);
    expect(normalizeIp('2001:db8:1:3::1')).not.toBe(a);
  });

  it('handles :: compression', () => {
    expect(normalizeIp('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(normalizeIp('::1')).toBe('0:0:0:0::/64');
    expect(normalizeIp('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
  });
});
