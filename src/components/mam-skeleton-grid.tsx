import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** Placeholder for a grid of movie cards: 2:3 poster plus a two-line caption. */
export function MamSkeletonGrid({
  count = 12,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-x-4 gap-y-5',
        className
      )}
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-sm bg-card ring-1 ring-border">
          <Skeleton className="aspect-[2/3] w-full rounded-none" />
          <div className="space-y-1.5 border-t border-border px-3 pb-3 pt-2.5">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-10 w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}
