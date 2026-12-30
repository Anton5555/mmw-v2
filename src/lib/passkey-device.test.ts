import { describe, expect, it } from 'vitest';
import { detectDeviceName } from './passkey-device';

describe('detectDeviceName', () => {
  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5, 'iPhone'],
    ['Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)', 5, 'iPad'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, 'iPad'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 'Mac'],
    ['Mozilla/5.0 (Linux; Android 14; Pixel 7)', 5, 'Android'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 'Windows'],
    ['Mozilla/5.0 (X11; Linux x86_64)', 0, 'Dispositivo'],
  ])('names %s (%i touch points) %s', (userAgent, touchPoints, name) => {
    expect(detectDeviceName(userAgent, touchPoints)).toBe(name);
  });
});
