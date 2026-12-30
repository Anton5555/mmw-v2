/** The only names a passkey gets: it is called after the device it was added on. */
const DEVICE_NAMES = ['iPhone', 'iPad', 'Android', 'Windows', 'Mac', 'Dispositivo'];

export function passkeyDeviceName(name: string | null | undefined): string {
  return name && DEVICE_NAMES.includes(name) ? name : 'Dispositivo';
}

export function detectDeviceName(userAgent: string, maxTouchPoints: number): string {
  if (/iPhone/.test(userAgent)) return 'iPhone';
  // iPadOS asks for desktop sites and calls itself a Mac; a Mac has no touch screen.
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    return 'iPad';
  }
  if (/Android/.test(userAgent)) return 'Android';
  if (/Windows/.test(userAgent)) return 'Windows';
  if (/Macintosh/.test(userAgent)) return 'Mac';
  return 'Dispositivo';
}
