import { Suspense } from 'react';
import { HomeContent, HomeSkeleton } from './_components/home-sections';
import { VerifiedToast } from './_components/verified-toast';

type SearchParams = Promise<{ [key: string]: string | undefined }>;

async function VerifiedToastFromUrl({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { verified } = await searchParams;
  return <VerifiedToast verified={verified} />;
}

export default function Home({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="flex flex-col gap-16 overflow-x-hidden pt-6 pb-20 lg:pt-10">
      <Suspense fallback={null}>
        <VerifiedToastFromUrl searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<HomeSkeleton />}>
        <HomeContent />
      </Suspense>
    </div>
  );
}
