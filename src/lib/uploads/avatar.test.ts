import { describe, expect, it } from 'vitest';
import {
  AVATAR_MAX_BYTES,
  AvatarValidationError,
  detectImageType,
} from './avatar';

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

describe('detectImageType', () => {
  it('detects JPEG, PNG and WebP from magic bytes', () => {
    expect(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0))).toEqual({
      ext: 'jpg',
      contentType: 'image/jpeg',
    });
    expect(
      detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0))
    ).toEqual({ ext: 'png', contentType: 'image/png' });
    expect(
      detectImageType(bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBP')))
    ).toEqual({ ext: 'webp', contentType: 'image/webp' });
  });

  it('refuses SVG, HTML, GIF, RIFF that is not WebP and empty input', () => {
    expect(detectImageType(bytes(...ascii('<svg xmlns="http://www.w3.org')))).toBeNull();
    expect(detectImageType(bytes(...ascii('<!DOCTYPE html><html>')))).toBeNull();
    expect(detectImageType(bytes(...ascii('GIF89a'), 0, 0, 0, 0, 0, 0))).toBeNull();
    expect(detectImageType(bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVE')))).toBeNull();
    expect(detectImageType(bytes())).toBeNull();
  });
});

describe('avatar constants', () => {
  it('caps avatars at 4 MB and carries Spanish messages', () => {
    expect(AVATAR_MAX_BYTES).toBe(4 * 1024 * 1024);
    expect(new AvatarValidationError('type').message).toBe(
      'La imagen tiene que ser JPG, PNG o WebP.'
    );
    expect(new AvatarValidationError('size').message).toBe(
      'La imagen no puede pesar más de 4 MB.'
    );
  });
});
