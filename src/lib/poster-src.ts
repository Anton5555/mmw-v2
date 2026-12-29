import { TMDB_IMAGE } from '@/lib/tmdb-image-loader';

/**
 * Image src for a movie poster: TMDB URLs are rewritten to `size`, bare TMDB
 * paths get the TMDB image host and `size`, other URLs pass through. Empty
 * string when there is no poster.
 */
export function posterSrc(posterUrl: string, size: 'w185' | 'w500' | 'w780' = 'w500') {
  if (!posterUrl) return '';
  if (!posterUrl.startsWith('http')) {
    return `https://image.tmdb.org/t/p/${size}${posterUrl}`;
  }
  return posterUrl.replace(TMDB_IMAGE, `$1${size}$3`);
}

/**
 * `sizes` for a poster card in the shared grid (`auto-fill`, 9.5rem minimum).
 * Phone cards are about 44vw wide. 41vw is on purpose: Next's 300w candidate is
 * TMDB's w342 file, so a card that needs up to 342 px stays sharp with it, and
 * 44vw would make a 1.75x phone skip to w500.
 */
export const POSTER_CARD_SIZES = '(max-width: 520px) 41vw, 200px';
