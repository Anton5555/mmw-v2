import { getListMovieDetailData } from '@/lib/api/movie-detail';
import { MovieDetail } from '@/components/movie';
import { ListMovieBreadcrumbUpdater } from '@/components/list-movie-breadcrumb-updater';
import { notFound } from 'next/navigation';
import { getCurrentSession } from '@/lib/get-session';
import { getSeenMovieIds } from '@/lib/api/movie-seen';

interface ListMoviePageProps {
  params: Promise<{ movieId: string }>;
  searchParams: Promise<{ listId?: string }>;
}

export default async function ListMoviePage({
  params,
  searchParams,
}: ListMoviePageProps) {
  const movieId = parseInt((await params).movieId);
  const { listId } = await searchParams;

  if (isNaN(movieId)) {
    notFound();
  }

  const [data, session] = await Promise.all([
    getListMovieDetailData(movieId, listId),
    getCurrentSession(),
  ]);

  if (!data) {
    notFound();
  }

  const { movie, selectedList, otherLists, yearTopSummary, director, genre, watchProviders } =
    data;

  const seenIds = session?.user?.id ? await getSeenMovieIds(session.user.id) : [];

  return (
    <>
      <ListMovieBreadcrumbUpdater
        movieTitle={
          movie.originalLanguage === 'es' ? movie.originalTitle : movie.title
        }
        listName={selectedList?.name}
        listId={selectedList?.id}
      />
      <MovieDetail
        movie={movie}
        rank={movie.rank}
        director={director}
        genre={genre}
        seen={seenIds.includes(movie.id)}
        otherLists={otherLists}
        yearTopSummary={yearTopSummary}
        watchProviders={watchProviders}
      />
    </>
  );
}
