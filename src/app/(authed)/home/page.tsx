import { Suspense } from 'react';
import { requireSession } from '@/lib/require-session';
import { HomeSections, HomeSkeleton } from './_components/home-sections';
import { VerifiedToast } from './_components/verified-toast';

interface HomeProps {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}

export default function Home(props: HomeProps) {
  return (
    <div className="flex flex-col gap-16 overflow-x-hidden pt-6 pb-20 lg:pt-10">
      <Suspense fallback={<HomeSkeleton />}>
        <HomeContent {...props} />
      </Suspense>
    </div>
  );
}

async function HomeContent({ searchParams }: HomeProps) {
  const { user } = await requireSession();
  const { verified } = await searchParams;

  return (
    <>
      <VerifiedToast verified={verified} />
      <HomeSections userId={user.id} />
    </>
  );
}
