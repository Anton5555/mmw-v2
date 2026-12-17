import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentSession } from '@/lib/get-session';
import { getMembersDirectory } from '@/lib/api/members';
import { LoadingSpinner } from '@/components/shared/loading-spinner';
import { MembersGrid } from './_components/members-grid';

export default function MiembrosPage() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <MiembrosContent />
    </Suspense>
  );
}

async function MiembrosContent() {
  const session = await getCurrentSession();
  if (!session?.user) {
    redirect('/api/auth/clear-session');
  }

  const members = await getMembersDirectory();

  return (
    <div className="min-h-svh bg-background text-foreground">
      <div className="container mx-auto max-w-6xl space-y-6 px-4 pb-10 pt-4">
        <div>
          <h1 className="text-2xl font-bold">Miembros</h1>
          <p className="text-sm text-muted-foreground">La gente del club.</p>
        </div>
        <MembersGrid members={members} />
      </div>
    </div>
  );
}
