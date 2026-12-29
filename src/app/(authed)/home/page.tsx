import { Suspense } from 'react';
import {
  HomeDailyRecommendation,
  HomeDailyRecommendationSkeleton,
  HomeListsCarousel,
  HomeListsCarouselSkeleton,
  HomeNextEvents,
  HomeNextEventsSkeleton,
} from './_components/home-sections';
import Link from 'next/link';
import {
  ImdbLtaHome,
  ImdbLtaHomeSkeleton,
} from './_components/imdb-lta-home';
import { QueVeoHome } from './_components/que-veo-home';
import { LoadingStatus } from '@/components/shared/page-skeletons';
import { Calendar } from 'lucide-react';
import { staggerDelay } from '@/lib/utils';
import { requireSession } from '@/lib/require-session';

interface HomeProps {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}

export default function Home(props: HomeProps) {
  return (
    <Suspense
      fallback={
        <LoadingStatus>
          <HomeListsCarouselSkeleton />
        </LoadingStatus>
      }
    >
      <HomeContent {...props} />
    </Suspense>
  );
}

async function HomeContent({ searchParams }: HomeProps) {
  await requireSession();

  return (
    <div className="flex flex-col gap-16 pb-20 overflow-x-hidden">
      <section className="relative w-full overflow-hidden animate-fade-in">
        <Suspense fallback={<HomeListsCarouselSkeleton />}>
          <HomeListsCarousel searchParams={searchParams} />
        </Suspense>
      </section>

      <section className="container mx-auto px-4 lg:px-8 animate-fade-in-up" style={staggerDelay(1, 60)}>
        <Suspense fallback={<ImdbLtaHomeSkeleton />}>
          <ImdbLtaHome />
        </Suspense>
      </section>

      <section className="container mx-auto px-4 lg:px-8 animate-fade-in-up" style={staggerDelay(2, 60)}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-8 space-y-6">
            <div className="flex items-center gap-4">
              <h2 className="text-sm font-medium text-zinc-400">
                Recomendación del día
              </h2>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <Suspense fallback={<HomeDailyRecommendationSkeleton />}>
              <HomeDailyRecommendation />
            </Suspense>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div className="sticky top-24 space-y-6">
              <div className="flex items-end justify-between border-b border-border pb-4">
                <div className="space-y-1">
                  <h2 className="text-sm font-medium text-zinc-400">
                    Próximos eventos
                  </h2>
                  <p className="text-xl font-semibold tracking-tight text-white">
                    Agenda
                  </p>
                </div>
                <Link
                  href="/calendar"
                  className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-yellow-500 transition-colors"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Ver calendario
                </Link>
              </div>

              <div className="rounded-xl border border-border bg-zinc-900 p-6 animate-fade-in-up" style={staggerDelay(4, 60)}>
                <Suspense fallback={<HomeNextEventsSkeleton />}>
                  <HomeNextEvents />
                </Suspense>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Suspense fallback={null}>
        <QueVeoHome />
      </Suspense>
    </div>
  );
}
