import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { Calendar } from 'lucide-react';
import { getOpenListToFill } from '@/lib/api/lists';
import { getNextEvents } from '@/lib/api/events';
import { getDailyRecommendation } from '@/lib/api/daily-recommendation';
import { getArgentinaDateKey } from '@/lib/utils/daily-recommendation';
import { isDiscordConfigured } from '@/lib/discord/client';
import { getCurrentSession } from '@/lib/get-session';
import { pickHomeNow } from '@/lib/home/now';
import { cn, staggerDelay } from '@/lib/utils';
import { NextEvents } from '@/app/(authed)/calendar/_components/next-events';
import { DailySpotlight } from '@/components/daily-spotlight';
import { LoadingStatus } from '@/components/shared/page-skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { getHomeLote } from './home-lote';
import { HomeLists, HomeListsSkeleton } from './home-lists';
import { HomeNow, HomeNowSkeleton } from './home-now';
import { ImdbLtaHome, ImdbLtaHomeSkeleton } from './imdb-lta-home';
import { QueVeoHome, QueVeoHomeSkeleton } from './que-veo-home';

/**
 * The "now" item is chosen before any section is drawn, so the choice never
 * moves a section. Each section then loads on its own.
 */
export async function HomeContent() {
  await connection();
  const session = await getCurrentSession();
  const userId = session?.user?.id;
  const todayKey = getArgentinaDateKey(new Date());
  const [lote, events, openList] = await Promise.all([
    userId ? getHomeLote(userId) : null,
    getNextEvents(todayKey),
    userId ? getOpenListToFill(userId) : null,
  ]);
  const now = pickHomeNow({ lote, events, openList, todayKey });

  return (
    <>
      {now && (
        <section className="container mx-auto px-4 lg:px-8">
          <HomeNow now={now} />
        </section>
      )}

      <TodayGrid
        leading={!now}
        recommendation={
          <Suspense fallback={<HomeDailyRecommendationSkeleton />}>
            <HomeDailyRecommendation leading={!now} />
          </Suspense>
        }
        events={
          <Suspense fallback={<HomeNextEventsSkeleton />}>
            <HomeNextEvents />
          </Suspense>
        }
      />

      <Suspense fallback={<QueVeoHomeSkeleton />}>
        <QueVeoHome />
      </Suspense>

      {now?.kind !== 'lote' && (
        <section className="container mx-auto px-4 lg:px-8">
          <Suspense fallback={<ImdbLtaHomeSkeleton />}>
            <ImdbLtaHome />
          </Suspense>
        </section>
      )}

      <Suspense fallback={<HomeListsSkeleton />}>
        <HomeLists />
      </Suspense>
    </>
  );
}

export function HomeSkeleton() {
  return (
    <LoadingStatus className="flex flex-col gap-16">
      <div className="container mx-auto px-4 lg:px-8">
        <HomeNowSkeleton />
      </div>
      <TodayGrid
        leading
        recommendation={<HomeDailyRecommendationSkeleton />}
        events={<HomeNextEventsSkeleton />}
      />
      <QueVeoHomeSkeleton />
      <div className="container mx-auto px-4 lg:px-8">
        <ImdbLtaHomeSkeleton />
      </div>
      <HomeListsSkeleton />
    </LoadingStatus>
  );
}

/** Recommendation and next events. When it leads the page it does not fade in. */
function TodayGrid({
  recommendation,
  events,
  leading = false,
}: {
  recommendation: ReactNode;
  events: ReactNode;
  leading?: boolean;
}) {
  const fadeIn = !leading && 'animate-fade-in-up';

  return (
    <section
      className={cn('container mx-auto px-4 lg:px-8', fadeIn)}
      style={staggerDelay(1, 60)}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div className="lg:col-span-8 space-y-6">
          <div className="flex items-center gap-4">
            <h2 className="text-sm font-medium text-zinc-400">
              Recomendación del día
            </h2>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          {recommendation}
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

            <div
              className={cn('rounded-xl border border-border bg-zinc-900 p-6', fadeIn)}
              style={staggerDelay(2, 60)}
            >
              {events}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

async function HomeDailyRecommendation({
  leading,
}: {
  leading: boolean;
}) {
  // The Argentina day is decided per request, so render at request time.
  await connection();
  const dailyRecommendation = await getDailyRecommendation(
    getArgentinaDateKey(new Date())
  );

  if (!dailyRecommendation) {
    return (
      <div className="relative aspect-video overflow-hidden rounded-2xl border border-border bg-zinc-900 flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="text-lg font-medium text-zinc-400">
            No hay recomendación disponible hoy
          </p>
          <p className="text-sm text-zinc-500">
            La recomendación se actualiza diariamente
          </p>
        </div>
      </div>
    );
  }

  return (
    <DailySpotlight
      recommendation={dailyRecommendation}
      leading={leading}
    />
  );
}

function HomeDailyRecommendationSkeleton() {
  return <Skeleton className="aspect-[4/5] w-full rounded-2xl sm:aspect-video" />;
}

async function HomeNextEvents() {
  await connection();
  const todayKey = getArgentinaDateKey(new Date());
  const nextEvents = await getNextEvents(todayKey);

  if (nextEvents.length === 0) {
    return (
      <div className="py-8 text-center">
        <p className="text-zinc-400">No hay eventos próximos.</p>
        <Link
          href="/calendar"
          className="mt-3 inline-block text-sm text-yellow-500 hover:text-yellow-400"
        >
          Crear un evento
        </Link>
      </div>
    );
  }

  return (
    <NextEvents
      events={nextEvents}
      todayKey={todayKey}
      showTitle={false}
      discordEnabled={isDiscordConfigured()}
    />
  );
}

/** Same grid as `NextEvents`, for its five events. */
function HomeNextEventsSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-[74px] w-full rounded-xl" />
      ))}
    </div>
  );
}
