'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  Bell,
  Dices,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  Shield,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { sendBatchDiscussionAction } from '@/lib/actions/imdb-lta/discuss-batch-movie';
import { remindOpenBatchAction } from '@/lib/actions/imdb-lta/remind-batch';
import { rotateBatchNowAction } from '@/lib/actions/imdb-lta/rotate-batch';

type ImdbLtaAdminBatchPanelProps = {
  openBatch: {
    number: number;
    openedAt: string;
    movieCount: number;
    announced: boolean;
    movies: Array<{ id: number; title: string; year: number }>;
  } | null;
  ratingOpen: boolean;
};

function pickRandomMovieId(
  movies: ReadonlyArray<{ id: number }>,
  excludeId: number | null
): number | null {
  const pool =
    movies.length > 1 ? movies.filter((movie) => movie.id !== excludeId) : movies;
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)].id;
}

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ImdbLtaAdminBatchPanel({
  openBatch,
  ratingOpen,
}: ImdbLtaAdminBatchPanelProps) {
  const [isRotating, startRotate] = useTransition();
  const [isReminding, startRemind] = useTransition();
  const [isDiscussing, startDiscuss] = useTransition();
  const [discussionMovieId, setDiscussionMovieId] = useState<number | null>(
    null
  );
  const router = useRouter();
  const isPending = isRotating || isReminding || isDiscussing;
  const batchMovies = openBatch?.movies ?? [];
  const discussionMovie =
    batchMovies.find((movie) => movie.id === discussionMovieId) ?? null;

  const handleRotate = () => {
    if (isPending) return;
    startRotate(async () => {
      try {
        const result = await rotateBatchNowAction();
        if (!result.ok) {
          toast.error(result.error);
          // The lote may have rotated even though the announce failed.
          router.refresh();
          return;
        }
        if (
          !result.rotation.rotated &&
          result.rotation.reason?.includes('anuncio')
        ) {
          toast.success(
            `Anuncio del lote #${result.rotation.openedBatchNumber} enviado`
          );
        } else if (result.rotation.openedBatchNumber) {
          toast.success(`Lote #${result.rotation.openedBatchNumber} abierto`);
        } else if (result.rotation.queueEmpty) {
          toast.message('Cola vacía: no hay más películas para lotear');
        } else {
          toast.message(result.rotation.reason ?? 'Sin cambios');
        }
        router.refresh();
      } catch {
        toast.error('No se pudo rotar el lote');
      }
    });
  };

  const handleRemind = () => {
    if (isPending || !openBatch) return;
    startRemind(async () => {
      try {
        const result = await remindOpenBatchAction();
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success(`Recordatorio del lote #${result.batchNumber} enviado`);
      } catch {
        toast.error('No se pudo mandar el recordatorio');
      }
    });
  };

  const handlePickDiscussion = () => {
    setDiscussionMovieId(pickRandomMovieId(batchMovies, discussionMovieId));
  };

  const handleSendDiscussion = () => {
    if (isPending || !discussionMovie) return;
    startDiscuss(async () => {
      try {
        const result = await sendBatchDiscussionAction(discussionMovie.id);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success(`"Charlemos de ${result.title}" enviado`);
        setDiscussionMovieId(null);
      } catch {
        toast.error('No se pudo mandar el mensaje');
      }
    });
  };

  return (
    <section className="mb-6 rounded-2xl border border-yellow-500/30 bg-yellow-950/20 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Shield className="h-4 w-4 text-yellow-400" />
        <p className="text-xs font-black uppercase tracking-widest text-yellow-400">
          Admin · Lote
        </p>
        {isPending && (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-yellow-400" />
        )}
      </div>

      {openBatch ? (
        <div className="mb-3 space-y-1 text-sm text-yellow-100">
          <p>
            Lote <span className="font-bold">#{openBatch.number}</span> abierto
            · {openBatch.movieCount} películas · desde{' '}
            {formatWhen(openBatch.openedAt)}
          </p>
          {!openBatch.announced && (
            <p className="text-xs text-amber-300">
              Telegram pendiente — el botón reintenta el anuncio sin abrir otro
              lote.
            </p>
          )}
        </div>
      ) : (
        <p className="mb-3 text-sm text-yellow-200/70">
          No hay lote abierto.
          {ratingOpen
            ? ' Usá el botón para abrir el primero.'
            : ' Abrí la fase de puntajes primero.'}
      </p>
      )}

      <p className="mb-3 text-xs text-yellow-200/60">
        La rotación es a mano (vos u otro admin). Cerrás el lote, mandás los
        resultados al grupo de Telegram y abrís el siguiente.
      </p>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={isPending || !ratingOpen}
          onClick={handleRotate}
          className="border-yellow-500/40 bg-yellow-500/10 text-yellow-100 hover:bg-yellow-500/20"
        >
          {isRotating ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 h-4 w-4" />
          )}
          {openBatch && !openBatch.announced
            ? 'Reintentar anuncio Telegram'
            : openBatch
              ? 'Cerrar lote y abrir el siguiente'
              : 'Abrir primer lote'}
        </Button>

        {openBatch?.announced && (
          <Button
            type="button"
            variant="outline"
            disabled={isPending || !ratingOpen}
            onClick={handleRemind}
            className="border-yellow-500/40 bg-yellow-500/10 text-yellow-100 hover:bg-yellow-500/20"
          >
            {isReminding ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Bell className="mr-2 h-4 w-4" />
            )}
            Recordatorio Telegram
          </Button>
        )}

        {openBatch?.announced && !discussionMovie && (
          <Button
            type="button"
            variant="outline"
            disabled={isPending || !ratingOpen || batchMovies.length === 0}
            onClick={handlePickDiscussion}
            className="border-yellow-500/40 bg-yellow-500/10 text-yellow-100 hover:bg-yellow-500/20"
          >
            <MessageCircle className="mr-2 h-4 w-4" />
            Charlemos de…
          </Button>
        )}
      </div>

      {openBatch?.announced && discussionMovie && (
        <div className="mt-4 space-y-3 rounded-xl border border-yellow-500/30 bg-black/20 p-3">
          <p className="text-xs font-black uppercase tracking-widest text-yellow-400">
            Charlemos de…
          </p>
          <Select
            value={String(discussionMovie.id)}
            onValueChange={(value) => setDiscussionMovieId(Number(value))}
            disabled={isPending}
          >
            <SelectTrigger className="border-yellow-500/30 bg-black/30 text-yellow-50">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {batchMovies.map((movie) => (
                <SelectItem key={movie.id} value={String(movie.id)}>
                  {movie.title} ({movie.year})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-yellow-100/80">
            💬 Charlemos de{' '}
            <span className="font-bold">{discussionMovie.title}</span> (
            {discussionMovie.year}), bardeenla, digan por qué les gusta, lo
            que les pinte, quiero ver sangre.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={isPending}
              onClick={handleSendDiscussion}
              className="bg-yellow-500 text-black hover:bg-yellow-400"
            >
              {isDiscussing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              Mandar a Telegram
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isPending || batchMovies.length < 2}
              onClick={handlePickDiscussion}
              className="border-yellow-500/40 text-yellow-100"
            >
              <Dices className="mr-2 h-4 w-4" />
              Otra película
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={isPending}
              onClick={() => setDiscussionMovieId(null)}
              className="text-yellow-200/70"
            >
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
