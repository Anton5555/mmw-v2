import Link from 'next/link';
import { connection } from 'next/server';
import { ListCard } from '@/components/list-card';
import { Skeleton } from '@/components/ui/skeleton';
import { getLists } from '@/lib/api/lists';
import { NEWEST_LISTS, pickHomeLists } from '@/lib/home/now';
import { getArgentinaDateKey } from '@/lib/utils/daily-recommendation';

// A swipeable row on phones, a grid from `sm`. The padding keeps the card's
// hover lift and focus outline inside the scroll container.
const rowClass =
  '-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 py-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 lg:grid-cols-3';
const itemClass = 'relative w-[80vw] min-w-0 shrink-0 snap-start sm:w-auto';

/** The newest published lists and one older list a day; nothing when there is none. */
export async function HomeLists() {
  // The Argentina day is decided per request, so render at request time.
  await connection();
  const lists = await getLists({ publishedOnly: true });
  if (lists.length === 0) return null;

  const { newest, older } = pickHomeLists(
    lists,
    getArgentinaDateKey(new Date())
  );

  return (
    <section className="container mx-auto px-4 lg:px-8 space-y-2">
      <div className="flex items-end justify-between border-b border-border pb-4">
        <h2 className="text-xl font-semibold tracking-tight text-white">Listas</h2>
        <Link
          href="/lists"
          className="text-sm text-zinc-400 transition-colors hover:text-yellow-500"
        >
          Ver todas
        </Link>
      </div>
      <ul className={rowClass}>
        {newest.map((list) => (
          <li key={list.id} className={itemClass}>
            <ListCard list={list} />
          </li>
        ))}
        {older && (
          <li className={itemClass}>
            <span className="pointer-events-none absolute left-3 top-5 z-10 rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground shadow-sm">
              Redescubrí una lista
            </span>
            <ListCard list={older} />
          </li>
        )}
      </ul>
    </section>
  );
}

export function HomeListsSkeleton() {
  return (
    <div className="container mx-auto px-4 lg:px-8 space-y-2">
      <div className="border-b border-border pb-4">
        <Skeleton className="h-7 w-24" />
      </div>
      <div className={rowClass}>
        {Array.from({ length: NEWEST_LISTS + 1 }, (_, i) => (
          <div key={i} className={itemClass}>
            <Skeleton className="aspect-[16/10] w-full rounded-sm" />
          </div>
        ))}
      </div>
    </div>
  );
}
