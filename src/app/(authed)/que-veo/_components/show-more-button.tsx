'use client';

import { useTransition } from 'react';
import { parseAsInteger, useQueryState } from 'nuqs';
import { Button } from '@/components/ui/button';

/** "Ver más": raises the page counter of one section (the server returns the first 24 * page). */
export function ShowMoreButton({
  param,
  page,
}: {
  param: 'pagina' | 'paginaListas' | 'paginaLta';
  page: number;
}) {
  const [, setPage] = useQueryState(
    param,
    parseAsInteger.withDefault(1).withOptions({ shallow: false, scroll: false })
  );
  const [pending, startTransition] = useTransition();

  return (
    <div className="mt-6 flex justify-center">
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() => startTransition(async () => {
            await setPage(page + 1);
          })}
      >
        Ver más
      </Button>
    </div>
  );
}
