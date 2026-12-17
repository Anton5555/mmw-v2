'use server';

import { z } from 'zod';
import { getSeenMovieIds } from '@/lib/api/movie-seen';
import {
  getListMovies,
  listMoviesSchema,
  type ListMoviesInput,
} from '@/lib/api/lists';
import { serverAction } from '@/lib/errors';
import { requireUser } from '@/lib/auth-guards';

export const loadMoreMoviesAction = async (
  input: ListMoviesInput & { hideSeen?: boolean }
) =>
  serverAction(
    {
      name: 'loadMoreMoviesAction',
      fallback: 'Error al cargar más películas',
    },
    async () => {
      const session = await requireUser();

      const { hideSeen: rawHideSeen, ...rest } = input;
      const hideSeen = z.boolean().optional().parse(rawHideSeen);
      const excludeMovieIds = hideSeen
        ? await getSeenMovieIds(session.user.id)
        : undefined;

      return await getListMovies({
        ...listMoviesSchema.parse(rest),
        excludeMovieIds,
      });
    }
  );
