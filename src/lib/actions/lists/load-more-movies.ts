'use server';

import { z } from 'zod';
import { auth } from '@/lib/auth';
import { getSeenMovieIds } from '@/lib/api/movie-seen';
import { headers } from 'next/headers';
import {
  getListMovies,
  listMoviesSchema,
  type ListMoviesInput,
} from '@/lib/api/lists';

export const loadMoreMoviesAction = async (
  input: ListMoviesInput & { hideSeen?: boolean }
) => {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    throw new Error('No autorizado');
  }

  const { hideSeen: rawHideSeen, ...rest } = input;
  const hideSeen = z.boolean().optional().parse(rawHideSeen);
  const excludeMovieIds = hideSeen
    ? await getSeenMovieIds(session.user.id)
    : undefined;

  return await getListMovies({
    ...listMoviesSchema.parse(rest),
    excludeMovieIds,
  });
};
