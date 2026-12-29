'use client';

import Link from 'next/link';
import { Film } from 'lucide-react';
import { parseAsInteger, useQueryState } from 'nuqs';
import { AppImage } from '@/components/ui/app-image';
import type { YearTopCover, YearTopCovers } from '@/lib/api/year-top';
import { posterSrc } from '@/lib/poster-src';
import { cn } from '@/lib/utils';

interface YearTopsHeroProps {
  availableYears: number[];
  covers: YearTopCovers;
}

interface ArchiveCardProps {
  title: string;
  href: string;
  desc: string;
  covers: YearTopCover[];
}

// Phones: 56 px thumbnails. From `md`: half a card, in 2 then 4 columns.
const COVER_SIZES =
  '(min-width: 1536px) 153px, (min-width: 1280px) 121px, (min-width: 1024px) 89px, (min-width: 768px) 152px, 56px';

function ArchiveCard({ title, href, desc, covers }: ArchiveCardProps) {
  return (
    <Link href={href}>
      <div className="flex h-full items-center gap-4 rounded-xl border border-border bg-card p-6 transition-colors hover:border-white/20 md:flex-col md:items-stretch">
        <div className="min-w-0 flex-1 md:flex-none">
          <h2 className="text-xl font-semibold mb-1 text-foreground">{title}</h2>
          <p className="text-muted-foreground text-sm">{desc}</p>
        </div>
        {covers.length > 0 && (
          <div className="flex shrink-0 gap-2 md:order-first md:grid md:grid-cols-2">
            {covers.map((cover) => (
              <div
                key={cover.id}
                className="relative flex aspect-2/3 w-14 items-center justify-center overflow-hidden rounded-md bg-muted md:w-auto"
              >
                {cover.posterUrl ? (
                  <AppImage
                    src={posterSrc(cover.posterUrl)}
                    alt=""
                    fill
                    sizes={COVER_SIZES}
                    className="object-cover"
                  />
                ) : (
                  <Film className="size-5 text-muted-foreground" aria-hidden />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Link>
  );
}

export function YearTopsHero({ availableYears, covers }: YearTopsHeroProps) {
  const [year, setYear] = useQueryState('year', parseAsInteger);
  // A year that isn't published falls back to the latest one.
  const selectedYear =
    year !== null && availableYears.includes(year) ? year : availableYears[0];
  const yearCovers = covers[selectedYear];

  return (
    <div className="space-y-12">
      <div className="text-center md:text-left">
        <h1 className="text-balance text-3xl sm:text-4xl md:text-5xl font-semibold tracking-tight text-white">
          Top del año
        </h1>
        <p className="mt-2 text-zinc-400">
          Listas anuales de la comunidad.
        </p>

        <div className="mt-6 flex flex-wrap gap-2 justify-center md:justify-start">
          {availableYears.map((year) => (
            <button
              key={year}
              type="button"
              aria-pressed={selectedYear === year}
              onClick={() => setYear(year)}
              className={cn(
                'px-4 py-1.5 rounded-lg border text-sm font-mono transition-colors',
                selectedYear === year
                  ? 'bg-white text-black border-white'
                  : 'bg-transparent text-zinc-500 border-zinc-800 hover:border-zinc-500 hover:text-zinc-300'
              )}
            >
              {year}
            </button>
          ))}
        </div>
      </div>

      {selectedYear === undefined ? (
        <p className="text-muted-foreground">Todavía no hay listas publicadas.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <ArchiveCard
            title="Top del año"
            href={`/year-tops/top-10?year=${selectedYear}`}
            desc="Las mejores de la cosecha."
            covers={yearCovers?.['top-10'] ?? []}
          />
          {selectedYear >= 2025 && (
            <ArchiveCard
              title="Mejor vista"
              href={`/year-tops/best-seen?year=${selectedYear}`}
              desc="Joyas descubiertas este año."
              covers={yearCovers?.['best-seen'] ?? []}
            />
          )}
          <ArchiveCard
            title="Porongas del año"
            href={`/year-tops/worst-3?year=${selectedYear}`}
            desc="Lo más bajo del séptimo arte."
            covers={yearCovers?.['worst-3'] ?? []}
          />
          <ArchiveCard
            title="Duales"
            href={`/year-tops/best-and-worst?year=${selectedYear}`}
            desc="Películas que aparecen en ambos listados."
            covers={yearCovers?.['best-and-worst'] ?? []}
          />
        </div>
      )}
    </div>
  );
}
