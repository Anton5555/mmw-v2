import { describe, expect, it } from 'vitest';
import { isTmdbImage, tmdbImageLoader } from './tmdb-image-loader';

const url = (size: string) => `https://image.tmdb.org/t/p/${size}/abc.jpg`;

describe('tmdbImageLoader', () => {
  it.each([
    [24, 'w92'],
    [48, 'w92'],
    [92, 'w92'],
    [160, 'w185'],
    [300, 'w342'],
    [400, 'w500'],
    [500, 'w500'],
    [640, 'w780'],
    [750, 'w780'],
    [828, 'original'],
    [1920, 'original'],
  ])('width %i uses %s', (width, size) => {
    expect(tmdbImageLoader({ src: url('original'), width })).toBe(url(size));
  });

  it('replaces original and w500 alike', () => {
    expect(tmdbImageLoader({ src: url('original'), width: 300 })).toBe(
      url('w342'),
    );
  });

  it('never goes above the size already in src', () => {
    expect(tmdbImageLoader({ src: url('w500'), width: 828 })).toBe(url('w500'));
    expect(tmdbImageLoader({ src: url('w92'), width: 300 })).toBe(url('w92'));
    expect(tmdbImageLoader({ src: url('w92'), width: 640 })).toBe(url('w92'));
    expect(tmdbImageLoader({ src: url('w500'), width: 300 })).toBe(url('w342'));
  });

  it('lets an original src scale up to original', () => {
    expect(tmdbImageLoader({ src: url('original'), width: 828 })).toBe(
      url('original')
    );
  });

  it('returns non-TMDB URLs unchanged', () => {
    const supabase = 'https://x.supabase.co/storage/v1/a.jpg';
    expect(tmdbImageLoader({ src: supabase, width: 300 })).toBe(supabase);
    expect(tmdbImageLoader({ src: '/brand/logo.png', width: 300 })).toBe(
      '/brand/logo.png',
    );
  });
});

describe('isTmdbImage', () => {
  it('is true for TMDB image URLs', () => {
    expect(isTmdbImage(url('w500'))).toBe(true);
    expect(isTmdbImage(url('original'))).toBe(true);
  });

  it('is false for other hosts and relative paths', () => {
    expect(isTmdbImage('https://x.supabase.co/a.jpg')).toBe(false);
    expect(isTmdbImage('https://a.ltrbxd.com/resized/a.jpg')).toBe(false);
    expect(isTmdbImage('/placeholder-poster.jpg')).toBe(false);
  });
});
