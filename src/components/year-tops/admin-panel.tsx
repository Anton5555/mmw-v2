'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { openSeasonAction } from '@/lib/actions/year-tops/open-season';
import { closeSeasonAction } from '@/lib/actions/year-tops/close-season';
import { reopenSeasonAction } from '@/lib/actions/year-tops/reopen-season';
import { publishSeasonAction } from '@/lib/actions/year-tops/publish-season';
import { setSeasonDeadlineAction } from '@/lib/actions/year-tops/set-season-deadline';
import type { ListActionResult } from '@/lib/lists/action-result';
import type { SubmissionStatus } from '@/lib/api/year-top-submission';
import type { YearTopSeasonStatus } from '@generated/prisma/client';

type AdminPanelProps = {
  /** The latest season, or null when no year was ever opened in the app. */
  season: {
    year: number;
    status: YearTopSeasonStatus;
    /** ISO string of the soft deadline, if any. */
    closesAt: string | null;
  } | null;
  submissions: { userId: string; name: string; status: SubmissionStatus }[];
  defaultYear: number;
};

const STATUS_LABEL: Record<YearTopSeasonStatus, string> = {
  OPEN: 'Abierto',
  CLOSED: 'Cerrado',
  PUBLISHED: 'Publicado',
};

const SUBMISSION_LABEL: Record<SubmissionStatus, string> = {
  complete: 'Completo',
  incomplete: 'Incompleto',
  none: 'Sin cargar',
};

const ART_ZONE = 'America/Argentina/Buenos_Aires';
/** Argentina has no DST: a fixed UTC-3 offset is exact. */
const ART_OFFSET = '-03:00';

/** ISO instant to `datetime-local` wall time in Argentina, whatever the runtime zone. */
function toLocalInput(iso: string | null) {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ART_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** `datetime-local` value (Argentina wall time) to a Date. */
function fromLocalInput(value: string) {
  return new Date(`${value}:00${ART_OFFSET}`);
}

export function YearTopAdminPanel({ season, submissions, defaultYear }: AdminPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [year, setYear] = useState(String(defaultYear));
  const [deadline, setDeadline] = useState(toLocalInput(season?.closesAt ?? null));
  const [newDeadline, setNewDeadline] = useState('');
  const [confirmPublish, setConfirmPublish] = useState(false);

  const run = (action: () => Promise<ListActionResult>, success: string, after?: () => void) => {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success(success);
        after?.();
        router.refresh();
      } catch {
        toast.error('No se pudo completar la acción');
      }
    });
  };

  const canOpenNew = !season || season.status === 'PUBLISHED';
  const counts = {
    complete: submissions.filter((s) => s.status === 'complete').length,
    incomplete: submissions.filter((s) => s.status === 'incomplete').length,
    none: submissions.filter((s) => s.status === 'none').length,
  };

  return (
    <section
      aria-labelledby="admin-year-top"
      className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
    >
      <h2 id="admin-year-top" className="text-lg font-semibold text-foreground">
        Administrar Top del Año
      </h2>

      {canOpenNew && (
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            run(
              () =>
                openSeasonAction({
                  year: Number(year),
                  closesAt: newDeadline ? fromLocalInput(newDeadline) : null,
                }),
              `Top del Año ${year} abierto`
            );
          }}
        >
          <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
            Año
            <Input
              type="number"
              inputMode="numeric"
              value={year}
              onChange={(event) => setYear(event.target.value)}
              className="w-28"
              min={2000}
              max={2100}
              required
            />
          </label>
          <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
            Fecha límite (hora de Argentina, opcional)
            <Input
              type="datetime-local"
              value={newDeadline}
              onChange={(event) => setNewDeadline(event.target.value)}
            />
          </label>
          <Button type="submit" disabled={isPending}>
            Abrir Top del Año
          </Button>
        </form>
      )}

      {season && (
        <div className="space-y-4">
          <p className="text-sm text-foreground">
            Top del Año {season.year}:{' '}
            <span className="font-semibold">{STATUS_LABEL[season.status]}</span>
          </p>

          {season.status === 'OPEN' && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
                Fecha límite (no bloquea: se puede editar hasta que cierres)
                <Input
                  type="datetime-local"
                  value={deadline}
                  onChange={(event) => setDeadline(event.target.value)}
                />
              </label>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() =>
                  run(
                    () =>
                      setSeasonDeadlineAction({
                        year: season.year,
                        closesAt: deadline ? fromLocalInput(deadline) : null,
                      }),
                    deadline ? 'Fecha límite guardada' : 'Fecha límite quitada'
                  )
                }
              >
                {deadline ? 'Guardar fecha' : 'Quitar fecha'}
              </Button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {season.status === 'OPEN' && (
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() =>
                  run(() => closeSeasonAction({ year: season.year }), 'Top del Año cerrado')
                }
              >
                Cerrar
              </Button>
            )}
            {season.status === 'CLOSED' && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() =>
                    run(() => reopenSeasonAction({ year: season.year }), 'Top del Año reabierto')
                  }
                >
                  Reabrir
                </Button>
                <Button type="button" disabled={isPending} onClick={() => setConfirmPublish(true)}>
                  Publicar
                </Button>
              </>
            )}
          </div>

          {season.status !== 'PUBLISHED' && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                {counts.complete} completos, {counts.incomplete} incompletos, {counts.none} sin
                cargar.
              </p>
              <ul className="grid gap-1 sm:grid-cols-2">
                {submissions.map((row) => (
                  <li
                    key={row.userId}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-1.5 text-sm"
                  >
                    <span className="truncate text-foreground">{row.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {SUBMISSION_LABEL[row.status]}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <Dialog open={confirmPublish} onOpenChange={setConfirmPublish}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publicar Top del Año</DialogTitle>
            <DialogDescription>
              Las listas de todos pasan a ser públicas y se calculan los puntos. No se puede
              deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirmPublish(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isPending || !season}
              onClick={() => {
                if (!season) return;
                run(
                  () => publishSeasonAction({ year: season.year }),
                  'Top del Año publicado',
                  () => setConfirmPublish(false)
                );
              }}
            >
              Publicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
