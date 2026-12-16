'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  activateOscarEditionAction,
  updateOscarCeremonyDateAction,
} from '@/lib/actions/oscars/edition-setup';
import type { AdminOscarEdition } from '@/lib/api/oscars';
import { utcToArgentinaLocal } from '@/lib/oscars/edition-import';

export function OscarEditionList({ editions }: { editions: AdminOscarEdition[] }) {
  if (editions.length === 0) {
    return (
      <p className="rounded-xl border border-border/60 bg-card/30 px-4 py-6 text-center text-sm text-muted-foreground">
        Todavía no hay ediciones cargadas.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {editions.map((edition) => (
        <EditionRow key={edition.id} edition={edition} />
      ))}
    </ul>
  );
}

function EditionRow({ edition }: { edition: AdminOscarEdition }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [ceremonyLocal, setCeremonyLocal] = useState(
    edition.ceremonyDate ? utcToArgentinaLocal(edition.ceremonyDate) : ''
  );

  const activate = () => {
    startTransition(async () => {
      const result = await activateOscarEditionAction({ editionId: edition.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`La edición ${edition.year} es la activa`);
      router.refresh();
    });
  };

  const saveDate = () => {
    startTransition(async () => {
      const result = await updateOscarCeremonyDateAction({
        editionId: edition.id,
        ceremonyLocal,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Fecha de la ceremonia guardada');
      router.refresh();
    });
  };

  return (
    <li className="space-y-4 rounded-xl border border-border/60 bg-card/50 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold">
            Edición {edition.year}
            {edition.isActive && (
              <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                Activa
              </span>
            )}
          </h3>
          <p className="text-sm text-muted-foreground">
            {edition.categoryCount} categorías · {edition.ballotCount}{' '}
            {edition.ballotCount === 1 ? 'apuesta' : 'apuestas'}
          </p>
        </div>
        {!edition.isActive && (
          <Button
            onClick={activate}
            disabled={isPending || edition.categoryCount === 0}
            className="select-none"
          >
            Activar
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          Ceremonia (hora de Argentina)
          <Input
            type="datetime-local"
            value={ceremonyLocal}
            onChange={(e) => setCeremonyLocal(e.target.value)}
            disabled={isPending}
            className="sm:max-w-xs"
          />
        </label>
        <Button variant="secondary" onClick={saveDate} disabled={isPending} className="select-none">
          Guardar fecha
        </Button>
      </div>
    </li>
  );
}
