import { getYearTopMovieDetailData } from '@/lib/api/movie-detail';
import { MovieDetail } from '@/components/movie';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/require-session';
import { getSeenMovieIds } from '@/lib/api/movie-seen';

interface YearTopMoviePageProps {
  params: Promise<{ movieId: string }>;
}

export default async function YearTopMoviePage({
  params,
}: YearTopMoviePageProps) {
  const session = await requireSession();
  const movieId = parseInt((await params).movieId);

  if (isNaN(movieId)) {
    notFound();
  }

  const data = await getYearTopMovieDetailData(movieId);

  if (!data) {
    notFound();
  }

  const { movie, otherLists, yearTopSummary, director, genre, watchProviders } = data;

  const seenIds = await getSeenMovieIds(session.user.id);

  return (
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
  );
}
