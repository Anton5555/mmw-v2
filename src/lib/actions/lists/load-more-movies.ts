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

const loadedIdsSchema = z
  .array(z.number().int().positive().max(2_147_483_647)) // INT4 max
  .max(5000);

/**
 * The next movies of a list: those the grid does not have yet. It takes the
 * loaded ids and no `skip`, which the client could not keep right: marking or
 * removing movies changes what is left before it hears of it.
 */
export const loadMoreMoviesAction = async (
  input: Omit<ListMoviesInput, 'skip' | 'excludeMovieIds'> & {
    hideSeen?: boolean;
    loadedIds: number[];
  }
) =>
  serverAction(
    {
      name: 'loadMoreMoviesAction',
      fallback: 'Error al cargar más películas',
    },
    async () => {
      const session = await requireUser();

      const { hideSeen: rawHideSeen, loadedIds: rawLoadedIds, ...rest } = input;
      const hideSeen = z.boolean().optional().parse(rawHideSeen);
      const loadedIds = loadedIdsSchema.parse(rawLoadedIds);
      const seenIds = hideSeen ? await getSeenMovieIds(session.user.id) : [];

      return await getListMovies({
        ...listMoviesSchema.parse(rest),
        skip: 0,
        excludeMovieIds: [...loadedIds, ...seenIds],
      });
    }
  );
