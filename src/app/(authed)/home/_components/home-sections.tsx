import Link from 'next/link';
import { connection } from 'next/server';
import { shuffle } from '@/lib/utils';
import { getLists } from '@/lib/api/lists';
import { getNextEvents } from '@/lib/api/events';
import { getDailyRecommendation } from '@/lib/api/daily-recommendation';
import { getArgentinaDateKey } from '@/lib/utils/daily-recommendation';
import { isDiscordConfigured } from '@/lib/discord/client';
import { ListsCarousel } from '@/components/lists-carousel';
import { NextEvents } from '@/app/(authed)/calendar/_components/next-events';
import { DailySpotlight } from '@/components/daily-spotlight';
import { Skeleton } from '@/components/ui/skeleton';

export async function HomeListsCarousel({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | undefined }>;
}) {
  // Read the request first so the lists query never runs during prerender.
  const params = await searchParams;
  // Random order on every request, server-side so hydration matches.
  const lists = shuffle(await getLists({ publishedOnly: true }));

  return <ListsCarousel lists={lists} verified={params.verified === 'true'} />;
}

export function HomeListsCarouselSkeleton() {
  return <Skeleton className="h-[60svh] min-h-[450px] w-full rounded-none lg:h-[75svh]" />;
}

export async function HomeDailyRecommendation() {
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
          <p className="text-sm text-zinc-600">
            La recomendación se actualiza diariamente
          </p>
        </div>
      </div>
    );
  }

  return <DailySpotlight recommendation={dailyRecommendation} />;
}

export function HomeDailyRecommendationSkeleton() {
  return <Skeleton className="aspect-video w-full rounded-2xl" />;
}

export async function HomeNextEvents() {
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

export function HomeNextEventsSkeleton() {
  return (
    <div className="space-y-4">
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
    </div>
  );
}
