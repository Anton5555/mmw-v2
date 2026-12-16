'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { memberHref } from '@/lib/users/member-href';
import { toast } from 'sonner';
import { CheckCircle2, Lock, Megaphone, Plus, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { MovieSearch } from '@/components/movie-search';
import { addListMovieAction } from '@/lib/actions/lists/add-list-movie';
import { closeListAction } from '@/lib/actions/lists/close-list';
import { reopenListAction } from '@/lib/actions/lists/reopen-list';
import { approveListAction } from '@/lib/actions/lists/approve-list';
import { resendListAnnouncementAction } from '@/lib/actions/lists/resend-list-announcement';
import {
  canAddMovie,
  canApproveList,
  canCloseList,
  canReopenList,
} from '@/lib/lists/permissions';
import type { ListActionResult } from '@/lib/lists/action-result';
import type { ListStatus } from '@generated/prisma/client';

type ListCollabPanelProps = {
  list: {
    id: number;
    status: ListStatus;
    ownerId: string | null;
    ownerName: string | null;
  };
  viewer: { userId: string; role?: string | null };
  movieIds: number[];
  /** The open-list Telegram announcement was already sent. */
  announced: boolean;
};

type Confirm = 'close' | 'approve' | null;

export function ListCollabPanel({ list, viewer, movieIds, announced }: ListCollabPanelProps) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [isPending, startTransition] = useTransition();

  const canAdd = canAddMovie(list, viewer);
  const canClose = canCloseList(list, viewer);
  const canReopen = canReopenList(list, viewer);
  const canApprove = canApproveList(list, viewer);

  const run = (
    action: () => Promise<ListActionResult>,
    success: string,
    after?: () => void
  ) => {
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
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'No se pudo completar la acción'
        );
      }
    });
  };

  const isOpen = list.status === 'OPEN';
  const canResendAnnouncement =
    isOpen && viewer.role === 'admin' && !announced;

  return (
    <div className="mb-6 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          {isOpen ? (
            <Plus className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          ) : (
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <p className="text-sm text-foreground">
            {isOpen ? (
              'Lista abierta: sumá las películas que creas que van.'
            ) : (
              <>
                Lista cerrada.{' '}
                {list.ownerId ? (
                  <Link
                    href={memberHref({ slug: null, id: list.ownerId })}
                    className="hover:underline"
                  >
                    {list.ownerName ?? 'El dueño'}
                  </Link>
                ) : (
                  'El dueño'
                )}{' '}
                la está revisando.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canClose && (
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setConfirm('close')}
            >
              Cerrar lista
            </Button>
          )}
          {canResendAnnouncement && (
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() =>
                run(
                  () => resendListAnnouncementAction({ listId: list.id }),
                  'Anuncio reenviado'
                )
              }
            >
              <Megaphone />
              Reenviar anuncio
            </Button>
          )}
          {canReopen && (
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() =>
                run(() => reopenListAction({ listId: list.id }), 'Lista reabierta')
              }
            >
              <RotateCcw />
              Reabrir
            </Button>
          )}
          {canApprove && (
            <Button
              type="button"
              disabled={isPending}
              onClick={() => setConfirm('approve')}
            >
              <CheckCircle2 />
              Aprobar
            </Button>
          )}
        </div>
      </div>

      {canAdd && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">
            Agregar película
          </p>
          <MovieSearch
            excludedIds={movieIds}
            disabled={isPending}
            onSelect={async (movie) => {
              const result = await addListMovieAction({
                listId: list.id,
                movieId: movie.id,
              });
              if (!result.ok) return result;
              toast.success(`Agregada: ${movie.title}`);
              router.refresh();
              return result;
            }}
          />
        </div>
      )}

      <Dialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === 'close' ? 'Cerrar lista' : 'Aprobar lista'}
            </DialogTitle>
            <DialogDescription>
              {confirm === 'close'
                ? 'Los demás socios ya no podrán agregar películas. El dueño la revisará antes de publicarla.'
                : 'La lista se publica y queda sin edición. Esta acción no se puede deshacer.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setConfirm(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={isPending}
              onClick={() => {
                const current = confirm;
                if (current === 'close') {
                  run(
                    () => closeListAction({ listId: list.id }),
                    'Lista cerrada',
                    () => setConfirm(null)
                  );
                } else if (current === 'approve') {
                  run(
                    () => approveListAction({ listId: list.id }),
                    'Lista aprobada',
                    () => setConfirm(null)
                  );
                }
              }}
            >
              {confirm === 'close' ? 'Cerrar lista' : 'Aprobar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
