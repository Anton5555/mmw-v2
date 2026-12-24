'use client';

import Image from 'next/image';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { runAction } from '@/lib/run-action';
import { Film, Loader2, Lock, Shield, Ticket } from 'lucide-react';
import { useOpenMovieSheet } from '@/components/movie/movie-sheet-host';
import { Button } from '@/components/ui/button';
import { posterSrc } from '@/lib/poster-src';
import {
  closeBonusNominationWindowAction,
  openBonusNominationWindowAction,
} from '@/lib/actions/imdb-lta/bonus-nomination';
import { IMDB_LTA_BONUS_DEADLINE_LABEL } from '@/lib/validations/imdb-lta';

type BonusStatus = 'inactive' | 'open' | 'expired' | 'closed';

type ImdbLtaAdminBonusPanelProps = {
  ratingOpen: boolean;
  window: {
    status: BonusStatus;
    openedAt: string | null;
    endsAt: string | null;
    closedAt: string | null;
  };
  openAnnounced: boolean;
  closeAnnounced: boolean;
  eligibleCount: number;
  usedCount: number;
  picks: {
    id: number;
    movieId: number;
    title: string;
    year: number;
    posterUrl: string;
    nominatorName: string;
    createdAt: string;
  }[];
};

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

const buttonClass =
  'border-yellow-500/40 bg-yellow-500/10 text-yellow-100 hover:bg-yellow-500/20';

export function ImdbLtaAdminBonusPanel({
  ratingOpen,
  window,
  openAnnounced,
  closeAnnounced,
  eligibleCount,
  usedCount,
  picks,
}: ImdbLtaAdminBonusPanelProps) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const openMovie = useOpenMovieSheet();

  const handleOpen = () => {
    if (isPending) return;
    startTransition(async () => {
      const result = await runAction(openBonusNominationWindowAction());
      if (result) {
        toast.success(
          result.changed
            ? 'Nominación extra abierta y anunciada'
            : 'Anuncio de la nominación extra enviado'
        );
      }
      // The window may have opened even though the announce failed.
      router.refresh();
    });
  };

  const handleClose = () => {
    if (isPending) return;
    startTransition(async () => {
      const result = await runAction(closeBonusNominationWindowAction());
      if (result) {
        toast.success(
          result.changed
            ? 'Nominación extra cerrada y anunciada'
            : 'Anuncio de cierre enviado'
        );
      }
      // The window may have closed even though the announce failed.
      router.refresh();
    });
  };

  const { status } = window;
  const usage = (
    <p>
      <span className="font-bold">{usedCount}</span> de {eligibleCount}{' '}
      nominadores ya eligieron su película extra.
    </p>
  );

  const pickList = (
    <div className="space-y-2 py-2">
      <h3 className="text-[11px] font-black uppercase tracking-widest text-yellow-400/90">
        Películas sumadas
      </h3>
      {picks.length === 0 ? (
        <p className="text-xs text-zinc-500">Nadie sumó una película todavía.</p>
      ) : (
        <ul className="max-h-[28rem] space-y-2 overflow-y-auto pr-1">
          {picks.map((pick) => {
            const src = posterSrc(pick.posterUrl, 'w185');
            return (
              <li key={pick.id}>
                <button
                  type="button"
                  onClick={() => openMovie(pick.movieId)}
                  className="flex w-full gap-3 rounded-xl border border-border bg-zinc-950/50 p-2 text-left hover:border-yellow-500/40"
                >
                  <span className="relative block h-14 w-10 shrink-0 overflow-hidden rounded-md border border-border bg-zinc-900">
                    {src ? (
                      <Image
                        src={src}
                        alt=""
                        fill
                        className="object-cover"
                        sizes="40px"
                        unoptimized
                      />
                    ) : (
                      <Film className="m-auto mt-4 h-4 w-4 text-zinc-600" />
                    )}
                  </span>
                  <span className="block min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-zinc-100">
                      {pick.title}
                    </span>
                    <span className="block text-[11px] text-zinc-500">
                      {pick.year}
                    </span>
                    <span className="block text-[11px] text-zinc-400">
                      {pick.nominatorName} · {formatWhen(pick.createdAt)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  return (
    <section className="mb-6 rounded-2xl border border-yellow-500/30 bg-yellow-950/20 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Shield className="h-4 w-4 text-yellow-400" />
        <p className="text-xs font-black uppercase tracking-widest text-yellow-400">
          Admin · Nominación extra
        </p>
        {isPending && (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-yellow-400" />
        )}
      </div>

      {status === 'inactive' && (
        <>
          <p className="mb-3 text-xs text-yellow-200/60">
            Una sola vez por temporada. Quienes nominaron en la primera fase
            pueden sumar una película que nadie haya nominado, hasta el{' '}
            {IMDB_LTA_BONUS_DEADLINE_LABEL}. Los lotes y los puntajes siguen
            como siempre.
          </p>
          {!ratingOpen && (
            <p className="mb-3 text-sm text-yellow-200/70">
              Abrí la fase de puntajes primero.
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={isPending || !ratingOpen}
            onClick={handleOpen}
            className={`${buttonClass} h-auto min-h-9 whitespace-normal pointer-coarse:h-auto pointer-coarse:min-h-11`}
          >
            <Ticket className="mr-2 h-4 w-4" />
            Abrir nominación extra (hasta el {IMDB_LTA_BONUS_DEADLINE_LABEL})
          </Button>
        </>
      )}

      {(status === 'open' || status === 'expired') && (
        <>
          <div className="mb-3 space-y-1 text-sm text-yellow-100">
            {status === 'open' ? (
              <p>
                Abierta hasta el{' '}
                <span className="font-bold">{formatWhen(window.endsAt!)}</span>
              </p>
            ) : (
              <p>
                El plazo terminó el{' '}
                <span className="font-bold">{formatWhen(window.endsAt!)}</span>
                . Nadie más puede sumar; cerrala para avisar al grupo.
              </p>
            )}
            {usage}
            {pickList}
            {!openAnnounced && (
              <p className="text-xs text-amber-300">
                Telegram pendiente: el anuncio de apertura no salió.
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {status === 'open' && !openAnnounced && (
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={handleOpen}
                className={buttonClass}
              >
                Reintentar anuncio Telegram
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={handleClose}
              className={buttonClass}
            >
              <Lock className="mr-2 h-4 w-4" />
              Cerrar subfase
            </Button>
          </div>
        </>
      )}

      {status === 'closed' && (
        <div className="space-y-2 text-sm text-yellow-100/80">
          <p>Subfase cerrada el {formatWhen(window.closedAt!)}.</p>
          {usage}
          {pickList}
          {!closeAnnounced && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs text-amber-300">
                Telegram pendiente: el aviso de cierre no salió.
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={handleClose}
                className={buttonClass}
              >
                Reintentar anuncio Telegram
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
