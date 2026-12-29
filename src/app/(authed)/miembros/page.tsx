import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentSession } from '@/lib/get-session';
import { getMembersDirectory } from '@/lib/api/members';
import { LoadingStatus, RowsSkeleton } from '@/components/shared/page-skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { MembersGrid } from './_components/members-grid';

export default function MiembrosPage() {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <div className="container mx-auto max-w-6xl space-y-6 px-4 pb-10 pt-4">
        <div>
          <h1 className="text-2xl font-bold">Miembros</h1>
          <p className="text-sm text-muted-foreground">La gente del club.</p>
        </div>
        <Suspense
          fallback={
            <LoadingStatus className="space-y-6">
              <Skeleton className="h-9 w-full max-w-sm pointer-coarse:h-11" />
              <RowsSkeleton
                count={12}
                className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
                rowClassName="h-[130px]"
              />
            </LoadingStatus>
          }
        >
          <MiembrosContent />
        </Suspense>
      </div>
    </div>
  );
}

async function MiembrosContent() {
  const session = await getCurrentSession();
  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  const members = await getMembersDirectory();

  return <MembersGrid members={members} />;
}
