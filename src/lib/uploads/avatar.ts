import { AppError } from '@/lib/errors';

/** Largest avatar accepted. Vercel caps function request bodies at 4.5 MB. */
export const AVATAR_MAX_BYTES = 4 * 1024 * 1024;

export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp';

export const AVATAR_ERRORS = {
  type: 'La imagen tiene que ser JPG, PNG o WebP.',
  size: 'La imagen no puede pesar más de 4 MB.',
} as const;

/** A refused avatar. The message is Spanish and safe to show the member. */
export class AvatarValidationError extends AppError {
  constructor(reason: keyof typeof AVATAR_ERRORS) {
    super(AVATAR_ERRORS[reason]);
    this.name = 'AvatarValidationError';
  }
}

export type DetectedImageType = {
  ext: 'jpg' | 'png' | 'webp';
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
};

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  bytes.length >= offset + signature.length &&
  signature.every((value, i) => bytes[offset + i] === value);

/** Detects JPEG, PNG and WebP from the first bytes. Never trusts the name or `file.type`. */
export const detectImageType = (bytes: Uint8Array): DetectedImageType | null => {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return { ext: 'jpg', contentType: 'image/jpeg' };
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { ext: 'png', contentType: 'image/png' };
  }
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { ext: 'webp', contentType: 'image/webp' };
  }
  return null;
};
