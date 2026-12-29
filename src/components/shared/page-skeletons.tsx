import type { ReactNode } from 'react';
import { MamSkeletonGrid } from '@/components/mam-skeleton-grid';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/*
 * Shared shapes for Suspense fallbacks. Heights follow the real layouts, so
 * nothing jumps when the content arrives. Pages pass their own container and
 * margin classes.
 */

/** Says "Cargando…" to screen readers and hides the shapes. Never nest it. */
export function LoadingStatus({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status">
      <span className="sr-only">Cargando…</span>
      <div aria-hidden="true" className={className}>
        {children}
      </div>
    </div>
  );
}

/**
 * A whole page: optional tab row, optional title and subtitle bars, then the
 * body. Passing `headerClassName` draws the title and subtitle.
 */
export function PageSkeleton({
  className,
  innerClassName,
  tabs = false,
  headerClassName,
  titleClassName,
  subtitleClassName,
  headerExtra,
  children,
}: {
  className: string;
  innerClassName?: string;
  tabs?: boolean;
  headerClassName?: string;
  titleClassName?: string;
  subtitleClassName?: string;
  /** Goes under the subtitle, inside the header. */
  headerExtra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <LoadingStatus className="min-h-svh">
      <div className={className}>
        <div className={innerClassName}>
          {tabs && <Skeleton className="mb-6 h-[45px] w-full sm:mb-8" />}
          {headerClassName && (
            <div className={headerClassName}>
              <Skeleton
                className={cn('h-9 w-2/3 max-w-sm sm:h-10 md:h-12', titleClassName)}
              />
              <Skeleton
                className={cn('mt-2 h-6 w-full max-w-md', subtitleClassName)}
              />
              {headerExtra}
            </div>
          )}
          {children}
        </div>
      </div>
    </LoadingStatus>
  );
}

/** Bordered rows or cards. `className` turns the stack into a grid. */
export function RowsSkeleton({
  count,
  rowClassName,
  className = 'space-y-3',
  poster = false,
}: {
  count: number;
  rowClassName: string;
  className?: string;
  /** Poster thumb on the left of each row. */
  poster?: boolean;
}) {
  return (
    <div className={className}>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className={cn(
            'flex items-center gap-4 rounded-2xl border border-border bg-card p-3',
            rowClassName
          )}
        >
          {poster && <Skeleton className="h-20 w-14 shrink-0" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** An optional avatar and title block, then large panels. */
export function DetailSkeleton({
  header,
  panels,
}: {
  header?: { className: string; avatarClassName: string; lines: string[] };
  /** One height class per panel. */
  panels: string[];
}) {
  return (
    <>
      {header && (
        <div className={cn('flex items-center gap-4', header.className)}>
          <Skeleton
            className={cn('shrink-0 rounded-full', header.avatarClassName)}
          />
          <div className="min-w-0 flex-1">
            {header.lines.map((line) => (
              <Skeleton key={line} className={cn('w-full max-w-xs', line)} />
            ))}
          </div>
        </div>
      )}
      <div className="space-y-6">
        {panels.map((panel, i) => (
          <Skeleton key={i} className={cn('w-full rounded-2xl', panel)} />
        ))}
      </div>
    </>
  );
}

/** The `SectionNav` control, without a count of items. */
export function SectionNavSkeleton({ className }: { className?: string }) {
  return (
    <Skeleton
      aria-hidden="true"
      className={cn(
        'h-[66px] w-full sm:h-[50px] sm:w-80 sm:self-start xl:self-auto',
        className
      )}
    />
  );
}

/** The movie filters: a button on phones, a bar on desktop. */
export function FiltersSkeleton({ className }: { className?: string }) {
  return (
    <Skeleton
      className={cn('mb-6 h-12 w-full md:mb-8 md:h-[54px]', className)}
    />
  );
}

/** The results count row and the movie grid under it. */
export function ResultsSkeleton({ countClassName }: { countClassName?: string }) {
  return (
    <>
      <Skeleton className={cn('mb-6 h-5 w-48', countClassName)} />
      <MamSkeletonGrid />
    </>
  );
}
