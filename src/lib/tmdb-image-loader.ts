export const TMDB_IMAGE = /^(https:\/\/image\.tmdb\.org\/t\/p\/)([^/]+)(\/.+)$/;

// Fixed poster/logo sizes TMDB's CDN serves, smallest first.
const TMDB_SIZES = [92, 154, 185, 342, 500, 780] as const;

export function isTmdbImage(src: string): boolean {
  return TMDB_IMAGE.test(src);
}

/**
 * next/image loader for TMDB images: points at the smallest TMDB size that is at
 * least `width`, never above the size already in `src` (TMDB has no more pixels
 * than that). Only an `original` src can scale up to `original`. The browser
 * loads from TMDB's CDN, so Vercel does not transform it. Other URLs come back
 * unchanged.
 */
export function tmdbImageLoader({
  src,
  width,
}: {
  src: string;
  width: number;
}): string {
  const match = TMDB_IMAGE.exec(src);
  if (!match) return src;
  const [, host, current, path] = match;
  const currentWidth = /^w(\d+)$/.exec(current)?.[1];
  const cap = currentWidth ? Number(currentWidth) : Infinity;
  const size = TMDB_SIZES.find((s) => s >= width && s <= cap);
  if (size) return `${host}w${size}${path}`;
  // No table size fits: width is above the cap, or above 780 for original.
  return currentWidth ? src : `${host}original${path}`;
}
