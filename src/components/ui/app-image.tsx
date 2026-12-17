'use client';

import Image, { type ImageProps } from 'next/image';
import { isTmdbImage, tmdbImageLoader } from '@/lib/tmdb-image-loader';

/**
 * `next/image` that serves TMDB images straight from TMDB's CDN (no Vercel
 * transformation). Other sources keep the default loader.
 */
export function AppImage(props: ImageProps) {
  const useTmdbLoader = typeof props.src === 'string' && isTmdbImage(props.src);
  return (
    <Image {...props} loader={useTmdbLoader ? tmdbImageLoader : props.loader} />
  );
}
