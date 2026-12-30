import { LoadingStatus } from '@/components/shared/page-skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { getMemberCommon, type CommonMovie } from '@/lib/api/member-common';
import { requireSession } from '@/lib/require-session';
import { Poster, PosterRow, SectionCard } from './member-sections';

function CommonRow({ title, movies }: { title: string; movies: CommonMovie[] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-400">
        {title}
      </h3>
      <PosterRow>
        {movies.map((movie) => (
          <div key={movie.movieId} className="w-28 shrink-0 snap-start space-y-1">
            <Poster
              src={movie.posterUrl}
              title={movie.title}
              href={movie.href}
              sizes="7rem"
            />
            <p className="text-xs leading-snug text-zinc-500">
              {movie.labels.map((label) => (
                <span key={label} className="block">
                  {label}
                </span>
              ))}
            </p>
          </div>
        ))}
      </PosterRow>
    </div>
  );
}

/** Movies you both picked and their picks you have not seen. Posters only. */
export async function MemberCommon({
  memberId,
  name,
}: {
  memberId: string;
  name: string;
}) {
  const { user } = await requireSession();
  const { shared, missing } = await getMemberCommon(user.id, memberId);
  if (shared.length === 0 && missing.length === 0) return null;

  return (
    <div className="mb-4">
      <SectionCard eyebrow="Elegidas" title={`Vos y ${name}`}>
        {shared.length > 0 && <CommonRow title="Coinciden en" movies={shared} />}
        {missing.length > 0 && (
          <CommonRow title="De sus elegidas, te faltan" movies={missing} />
        )}
      </SectionCard>
    </div>
  );
}

export function MemberCommonSkeleton() {
  return (
    <LoadingStatus className="mb-4">
      <Skeleton className="h-72 w-full rounded-3xl" />
    </LoadingStatus>
  );
}
