'use server';

import { auth } from '@/lib/auth';
import { headers } from 'next/headers';
import {
  getListMovies,
  listMoviesSchema,
  type ListMoviesInput,
} from '@/lib/api/lists';

export const loadMoreMoviesAction = async (input: ListMoviesInput) => {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    throw new Error('No autorizado');
  }

  return await getListMovies(listMoviesSchema.parse(input));
};
