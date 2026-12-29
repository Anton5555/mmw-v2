import Link from 'next/link';
import { connection } from 'next/server';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getCurrentSession } from '@/lib/get-session';
import { getHomeLote } from './home-lote';

function SlimCard({
  title,
  text,
  href,
  action,
}: {
  title: string;
  text: string;
  href: string;
  action: string;
}) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-zinc-900 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight text-white">
          {title}
        </h2>
        <p className="text-sm text-zinc-400">{text}</p>
      </div>
      <Button asChild className="w-full sm:w-auto">
        <Link href={href}>{action}</Link>
      </Button>
    </div>
  );
}

/**
 * Small IMDB LTA card, shown when the lote is not the "now" item: the member
 * finished the open lote, or a teaser.
 */
export async function ImdbLtaHome() {
  await connection();
  const session = await getCurrentSession();
  const lote = session?.user ? await getHomeLote(session.user.id) : null;

  if (lote && lote.total > 0 && lote.doneCount >= lote.total) {
    return (
      <SlimCard
        title={`Lote #${lote.batchNumber}`}
        text="Ya votaste este lote"
        href="/imdb-lta/rate"
        action="Ver Revisar"
      />
    );
  }

  return (
    <SlimCard
      title="IMDB LTA"
      text="El ranking del club con las películas que nominamos entre todos."
      href="/imdb-lta"
      action="Ir a IMDB LTA"
    />
  );
}

export function ImdbLtaHomeSkeleton() {
  return <Skeleton className="h-[166px] w-full rounded-xl sm:h-[86px]" />;
}
