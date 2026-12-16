import { getMamMovieDetailData } from '@/lib/api/movie-detail';
import { MovieDetail } from '@/components/movie';
import { MamMovieBreadcrumbUpdater } from '@/components/mam-movie-breadcrumb-updater';
import { notFound } from 'next/navigation';
import { getCurrentSession } from '@/lib/get-session';
import { getSeenMovieIds } from '@/lib/api/movie-seen';

interface MamMoviePageProps {
  params: Promise<{ movieId: string }>;
}

export default async function MamMoviePage({ params }: MamMoviePageProps) {
  const movieId = parseInt((await params).movieId);

  if (isNaN(movieId)) {
    notFound();
  }

  const [data, session] = await Promise.all([
    getMamMovieDetailData(movieId),
    getCurrentSession(),
  ]);

  if (!data) {
    notFound();
  }

  const { movie, otherLists, yearTopSummary, director, genre, watchProviders } = data;

  const seenIds = session?.user?.id ? await getSeenMovieIds(session.user.id) : [];

  return (
    <>
      <MamMovieBreadcrumbUpdater
        movieTitle={
          movie.originalLanguage === 'es' ? movie.originalTitle : movie.title
        }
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
