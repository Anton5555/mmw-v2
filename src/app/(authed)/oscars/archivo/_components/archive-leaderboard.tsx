'use client';

import { useQueryState, parseAsString } from 'nuqs';
import { Check, X } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';
import type { LeaderboardEntry } from '@/lib/api/oscars';
import type {
  ArchiveBallot,
  ArchiveCategory,
  EditionArchive,
} from '@/lib/api/oscars-archive';

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

function BallotDetail({
  ballot,
  categories,
  nominees,
}: {
  ballot: ArchiveBallot;
  categories: ArchiveCategory[];
  nominees: EditionArchive['nominees'];
}) {
  const pickByCategory = new Map(
    ballot.picks.map((p) => [p.categoryId, p.nomineeId]),
  );

  return (
    <ul className="divide-y divide-border/60">
      {categories.map((category) => {
        const nomineeId = pickByCategory.get(category.id);
        const pick = nomineeId != null ? nominees[nomineeId] : undefined;
        const hit =
          category.winner != null && nomineeId === category.winner.nomineeId;
        const missed = category.winner != null && !hit;

        return (
          <li key={category.id} className="flex items-start gap-3 py-2.5">
            <span className="mt-0.5 w-4 shrink-0">
              {hit && (
                <Check
                  className="size-4 text-green-500"
                  aria-label="Acertó"
                />
              )}
              {missed && (
                <X className="size-4 text-red-500" aria-label="Falló" />
              )}
            </span>
            <div className="min-w-0 text-sm">
              <p className="text-xs text-zinc-500">{category.name}</p>
              <p className="font-medium">
                {pick ? pick.name : 'Sin voto'}
                {pick?.filmTitle && (
                  <span className="font-normal text-zinc-400">
                    {' '}
                    · {pick.filmTitle}
                  </span>
                )}
              </p>
              {missed && category.winner && (
                <p className="text-xs text-zinc-500">
                  Ganó: {category.winner.name}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function ArchiveLeaderboard({
  leaderboard,
  ballots,
  categories,
  nominees,
  categoriesWithWinner,
  currentUserId,
}: {
  leaderboard: LeaderboardEntry[];
  ballots: ArchiveBallot[];
  categories: ArchiveCategory[];
  nominees: EditionArchive['nominees'];
  categoriesWithWinner: number;
  currentUserId: string;
}) {
  const [miembro, setMiembro] = useQueryState('miembro', parseAsString);
  const isMobile = useIsMobile();

  const selectedBallot = ballots.find((b) => b.userId === miembro) ?? null;

  const toggle = (userId: string) =>
    setMiembro(miembro === userId ? null : userId);

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-border bg-zinc-900/50">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border bg-zinc-900/80">
              <th className="px-3 py-3 text-xs font-semibold text-muted-foreground sm:px-4">
                #
              </th>
              <th className="px-3 py-3 text-xs font-semibold text-muted-foreground sm:px-4">
                Participante
              </th>
              <th className="px-3 py-3 text-xs font-semibold text-muted-foreground sm:px-4">
                Pts
              </th>
            </tr>
          </thead>
          <tbody>
            {leaderboard.map((entry) => {
              const isOpen = selectedBallot?.userId === entry.userId;
              const isMine = entry.userId === currentUserId;
              const ballot = ballots.find((b) => b.userId === entry.userId);

              return (
                <ArchiveRows
                  key={entry.userId}
                  isOpen={isOpen}
                  inline={!isMobile}
                  detail={
                    ballot && (
                      <>
                        <h3 className="mb-1 text-sm font-semibold">
                          Boleta de {ballot.userName}
                        </h3>
                        <BallotDetail
                          ballot={ballot}
                          categories={categories}
                          nominees={nominees}
                        />
                      </>
                    )
                  }
                >
                  <tr
                    className={cn(
                      'border-b border-border/60 transition-colors last:border-b-0 hover:bg-white/5',
                      isMine &&
                        'bg-secondary/60 shadow-[inset_3px_0_0_hsl(var(--primary))]',
                    )}
                  >
                    <td className="px-3 py-3 sm:px-4">
                      <span
                        className={cn(
                          'font-bold tabular-nums',
                          entry.isWinner ? 'text-yellow-500' : 'text-zinc-400',
                        )}
                      >
                        {entry.rank}
                      </span>
                    </td>
                    <td className="px-3 py-3 sm:px-4">
                      <button
                        type="button"
                        onClick={() => toggle(entry.userId)}
                        aria-expanded={isOpen}
                        className="flex items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        <Avatar className="h-8 w-8 border border-border">
                          {entry.userImage && (
                            <AvatarImage
                              src={entry.userImage}
                              alt={entry.userName}
                            />
                          )}
                          <AvatarFallback className="bg-zinc-800 text-xs font-medium text-zinc-300">
                            {getInitials(entry.userName)}
                          </AvatarFallback>
                        </Avatar>
                        <span
                          className={cn(
                            'font-medium',
                            entry.isWinner && 'text-yellow-500',
                          )}
                        >
                          {entry.userName}
                        </span>
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 font-mono font-semibold tabular-nums sm:px-4">
                      {entry.score}/{categoriesWithWinner}
                    </td>
                  </tr>
                </ArchiveRows>
              );
            })}
          </tbody>
        </table>
      </div>

      {isMobile && (
        <Drawer
          open={selectedBallot != null}
          onOpenChange={(open) => {
            if (!open) setMiembro(null);
          }}
        >
          <DrawerContent className="max-h-[85svh]">
            <DrawerHeader>
              <DrawerTitle>
                Boleta de {selectedBallot?.userName}
              </DrawerTitle>
              <DrawerDescription className="sr-only">
                Las elecciones de este participante en cada categoría.
              </DrawerDescription>
            </DrawerHeader>
            <div className="overflow-y-auto px-4 pb-6">
              {selectedBallot && (
                <BallotDetail
                  ballot={selectedBallot}
                  categories={categories}
                  nominees={nominees}
                />
              )}
            </div>
          </DrawerContent>
        </Drawer>
      )}
    </>
  );
}

/** A leaderboard row plus, on desktop, its expanded ballot row. */
function ArchiveRows({
  children,
  isOpen,
  inline,
  detail,
}: {
  children: React.ReactNode;
  isOpen: boolean;
  inline: boolean;
  detail: React.ReactNode;
}) {
  return (
    <>
      {children}
      {inline && isOpen && (
        <tr className="border-b border-border/60 bg-zinc-950/60">
          <td colSpan={3} className="px-4 py-3">
            {detail}
          </td>
        </tr>
      )}
    </>
  );
}
