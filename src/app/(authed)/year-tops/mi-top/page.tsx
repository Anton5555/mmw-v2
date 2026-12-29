import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageSkeleton, RowsSkeleton } from '@/components/shared/page-skeletons';
import { MyTopEditor } from '@/components/year-tops/my-top-editor';
import { getLatestSeason, getMyYearTop } from '@/lib/api/year-top-submission';
import { getCurrentSession } from '@/lib/get-session';

export default function MyYearTopPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto max-w-3xl px-4 pb-12 pt-6"
          headerClassName="mb-8 pt-4 md:pt-8"
        >
          <RowsSkeleton count={6} rowClassName="h-[106px]" poster />
        </PageSkeleton>
      }
    >
      <MyYearTopContent />
    </Suspense>
  );
}

const STATUS_COPY = {
  OPEN: 'Abierto: tus cambios se guardan solos.',
  CLOSED: 'Cerrado: ya no se pueden cambiar las listas. El borrador sí se puede editar.',
  PUBLISHED: 'Publicado: tus listas ya están en la comunidad. El borrador queda solo para leer.',
} as const;

async function MyYearTopContent() {
  const session = await getCurrentSession();
  if (!session?.user) redirect('/api/auth/clear-session');

  const season = await getLatestSeason();
  if (!season) {
    return (
      <div className="container mx-auto px-4 py-12">
        <h1 className="text-balance text-3xl sm:text-4xl">Mi Top del Año</h1>
        <p className="mt-3 text-muted-foreground">Todavía no se abrió el Top del Año.</p>
        <Link href="/year-tops" className="mt-4 inline-block text-sm text-primary underline">
          Volver a Top del Año
        </Link>
      </div>
    );
  }

  const data = await getMyYearTop(session.user.id, season.year);

  return (
    <div className="container mx-auto max-w-3xl px-4 pb-12 pt-6">
      <div className="mb-8 pt-4 md:pt-8">
        <h1 className="text-balance text-3xl sm:text-4xl md:text-5xl">
          Mi Top del Año {season.year}
        </h1>
        <p className="mt-2 text-pretty text-muted-foreground">{STATUS_COPY[season.status]}</p>
        {season.status === 'OPEN' && season.closesAt && (
          <p className="mt-1 text-sm text-muted-foreground">
            Fecha límite sugerida:{' '}
            {season.closesAt.toLocaleString('es-AR', {
              dateStyle: 'long',
              timeStyle: 'short',
              timeZone: 'America/Argentina/Buenos_Aires',
            })}
            . Hasta que un admin cierre, podés seguir editando.
          </p>
        )}
      </div>
      <MyTopEditor
        year={season.year}
        picksEditable={season.status === 'OPEN'}
        draftsEditable={season.status !== 'PUBLISHED'}
        data={data}
      />
    </div>
  );
}
