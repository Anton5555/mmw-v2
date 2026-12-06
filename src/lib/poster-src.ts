/**
 * Image src for a movie poster: absolute URLs pass through, TMDB paths get the
 * TMDB image host and `size`. Empty string when there is no poster.
 */
export function posterSrc(posterUrl: string, size: 'w185' | 'w500' = 'w500') {
  if (!posterUrl) return '';
  return posterUrl.startsWith('http')
    ? posterUrl
    : `https://image.tmdb.org/t/p/${size}${posterUrl}`;
}
