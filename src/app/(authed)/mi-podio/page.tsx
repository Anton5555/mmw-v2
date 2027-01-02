import { Suspense } from 'react';
import Link from 'next/link';
import { FavoritesEditor } from '@/components/favorites/favorites-editor';
import { PageSkeleton, RowsSkeleton } from '@/components/shared/page-skeletons';
import { getMyFavorites } from '@/lib/api/member-favorites';
import { requireSession } from '@/lib/require-session';
import { memberHref } from '@/lib/users/member-href';

export default function MyFavoritesPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto max-w-3xl px-4 pb-12 pt-6"
          headerClassName="mb-8 pt-4 md:pt-8"
        >
          <RowsSkeleton count={4} rowClassName="h-[106px]" poster />
        </PageSkeleton>
      }
    >
      <MyFavoritesContent />
    </Suspense>
  );
}

async function MyFavoritesContent() {
  const { user } = await requireSession();
  const data = await getMyFavorites(user.id);

  return (
    <div className="container mx-auto max-w-3xl px-4 pb-12 pt-6">
      <div className="mb-8 pt-4 md:pt-8">
        <h1 className="text-balance text-3xl sm:text-4xl md:text-5xl">Mi podio</h1>
        <p className="mt-2 text-pretty text-muted-foreground">
          Tus favoritas de siempre. Se muestran en tu perfil y los cambios se guardan solos.
        </p>
        <Link
          href={memberHref({ slug: null, id: user.id })}
          className="mt-2 inline-block text-sm text-primary underline"
        >
          Ver mi perfil
        </Link>
      </div>
      <FavoritesEditor data={data} />
    </div>
  );
}
