import { describe, expect, it } from 'vitest';
import { posterSrc } from './poster-src';

describe('posterSrc', () => {
  it('adds the TMDB host and size to a bare path', () => {
    expect(posterSrc('/p.jpg', 'w185')).toBe(
      'https://image.tmdb.org/t/p/w185/p.jpg'
    );
  });

  it('rewrites a full original URL to the requested size', () => {
    expect(posterSrc('https://image.tmdb.org/t/p/original/p.jpg', 'w500')).toBe(
      'https://image.tmdb.org/t/p/w500/p.jpg'
    );
  });

  it('rewrites a full w185 URL to the requested size', () => {
    expect(posterSrc('https://image.tmdb.org/t/p/w185/p.jpg', 'w500')).toBe(
      'https://image.tmdb.org/t/p/w500/p.jpg'
    );
  });

  it('passes other hosts through', () => {
    const url = 'https://example.com/t/p/original/p.jpg';
    expect(posterSrc(url, 'w185')).toBe(url);
  });

  it('keeps an empty string empty', () => {
    expect(posterSrc('')).toBe('');
  });

  it('defaults to w500', () => {
    expect(posterSrc('https://image.tmdb.org/t/p/original/p.jpg')).toBe(
      'https://image.tmdb.org/t/p/w500/p.jpg'
    );
  });
});
