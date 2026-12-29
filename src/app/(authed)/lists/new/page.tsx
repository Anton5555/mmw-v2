import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { CreateListForm } from './_components/create-list-form';
import { getCurrentSession } from '@/lib/get-session';
import { getUsersForPicker } from '@/lib/api/users';
import {
  DetailSkeleton,
  PageSkeleton,
} from '@/components/shared/page-skeletons';

// Increase timeout for list creation with many movies
// Maximum allowed for Vercel Hobby plan is 60 seconds
export const maxDuration = 60; // 60 seconds (max for Hobby plan)

export default function NewListPage() {
  return (
    <Suspense
      fallback={
        <PageSkeleton
          className="container mx-auto px-4 py-8"
          innerClassName="mx-auto max-w-2xl"
        >
          <DetailSkeleton panels={['h-[36rem]']} />
        </PageSkeleton>
      }
    >
      <NewListPageContent />
    </Suspense>
  );
}

async function NewListPageContent() {
  const session = await getCurrentSession();

  if (session?.user.role !== 'admin') {
    redirect('/lists');
  }

  const users = await getUsersForPicker();

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mx-auto max-w-2xl">
        <CreateListForm users={users} />
      </div>
    </div>
  );
}
