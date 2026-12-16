import type { ArchiveCategory } from '@/lib/api/oscars-archive';

export function ArchiveCategories({
  categories,
  ballotCount,
}: {
  categories: ArchiveCategory[];
  ballotCount: number;
}) {
  return (
    <ul className="space-y-3">
      {categories.map((category) => (
        <li
          key={category.id}
          className="rounded-xl border border-border bg-zinc-900/50 p-4"
        >
          <h2 className="text-sm font-semibold text-zinc-400">
            {category.name}
          </h2>
          {category.winner ? (
            <>
              <p className="mt-1 text-lg font-bold">
                {category.winner.name}
                {category.winner.filmTitle && (
                  <span className="font-normal text-zinc-400">
                    {' '}
                    · {category.winner.filmTitle}
                  </span>
                )}
              </p>
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-zinc-300 focus-visible:outline-2 focus-visible:outline-primary">
                  Acertaron {category.hitUsers.length} de {ballotCount}
                </summary>
                {category.hitUsers.length > 0 && (
                  <p className="mt-2 text-zinc-400">
                    {category.hitUsers.map((u) => u.userName).join(', ')}
                  </p>
                )}
              </details>
            </>
          ) : (
            <p className="mt-1 text-zinc-500">Sin ganador cargado</p>
          )}
        </li>
      ))}
    </ul>
  );
}
