import { getMamMovieDetailData } from '@/lib/api/movie-detail';
import { MovieDetail } from '@/components/movie';
import { BreadcrumbLabel } from '@/components/breadcrumb-label';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/require-session';
import { getSeenMovieIds } from '@/lib/api/movie-seen';

interface MamMoviePageProps {
  params: Promise<{ movieId: string }>;
}

export default async function MamMoviePage({ params }: MamMoviePageProps) {
  const session = await requireSession();
  const movieId = parseInt((await params).movieId);

  if (isNaN(movieId)) {
    notFound();
  }

  const data = await getMamMovieDetailData(movieId);

  if (!data) {
    notFound();
  }

  const { movie, otherLists, yearTopSummary, director, genre, watchProviders } = data;

  const seenIds = await getSeenMovieIds(session.user.id);

  return (
    <>
      <BreadcrumbLabel
        label={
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
