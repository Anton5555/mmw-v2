import Link from 'next/link';

export function RecapMovieLink({
  movie,
}: {
  movie: { id: number; title: string };
}) {
  return (
    <Link
      href={`/imdb-lta/movie/${movie.id}`}
      className="truncate font-bold text-zinc-100 hover:text-yellow-400"
    >
      {movie.title}
    </Link>
  );
}
