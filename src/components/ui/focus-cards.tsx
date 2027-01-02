'use client';

import { AppImage } from '@/components/ui/app-image';
import Link from 'next/link';
import React, { useState } from 'react';
import { cn } from '@/lib/utils';
import { SeenCheckButton } from '@/components/movie/seen-check-button';
import { CardPoster, usePosterCard } from '@/components/movie/poster-card';
import {
  SelectableCard,
  useSeenSelecting,
} from '@/components/movie/seen-selection';

const SIZES = '(max-width: 768px) 50vw, (max-width: 1200px) 33vw, 20vw';

export const Card = ({
  card,
  index,
  hovered,
  setHovered,
  className,
}: {
  card: Card;
  index: number;
  hovered: number | null;
  setHovered: React.Dispatch<React.SetStateAction<number | null>>;
  className?: string;
}) => {
  const poster = usePosterCard({
    movieId: card.id,
    title: card.title,
    posterUrl: card.src,
    sizes: SIZES,
  });
  const cardContent = (
    <div
      onMouseEnter={() => setHovered(index)}
      onMouseLeave={() => setHovered(null)}
      className={cn(
        'group relative aspect-[2/3] overflow-hidden rounded-xl transition-opacity duration-200 ease-out',
        hovered !== null && hovered !== index && 'opacity-50',
        card.href && 'cursor-pointer',
        className
      )}
    >
      <div className="poster-box h-full w-full relative" {...poster.boxProps}>
        {card.src && (
          <CardPoster role={poster.role}>
            <AppImage
              src={card.src}
              alt={card.title}
              data-title={card.title}
              fill
              className={cn(
                'object-cover transition-transform duration-300 ease-out',
                hovered === index && '[@media(hover:hover)_and_(pointer:fine)]:scale-105'
              )}
              sizes={SIZES}
            />
          </CardPoster>
        )}

        <div
          className={cn(
            'absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent transition-opacity duration-300',
            hovered === index ? 'opacity-100' : 'opacity-0'
          )}
        />

        <div
          className={cn(
            'absolute inset-x-0 bottom-0 p-4 transition-[opacity,transform] duration-200 ease-out',
            hovered === index
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-2'
          )}
        >
          <p className="text-sm font-semibold tracking-tight text-white line-clamp-2">
            {card.title}
          </p>
        </div>

        <div className="pointer-events-none absolute inset-0 rounded-xl border border-border transition-colors duration-200 group-hover:border-white/30" />
      </div>
    </div>
  );

  if (card.href) {
    return (
      <Link href={card.href} className="block" {...poster.cardProps}>
        {cardContent}
      </Link>
    );
  }

  return cardContent;
};

Card.displayName = 'Card';

type Card = {
  id: number;
  title: string;
  src: string;
  href?: string;
  /** Rendered under the poster, outside the link (labels, buttons). */
  footer?: React.ReactNode;
  /** Seen state of the signed-in member. Leave out to hide the check button. */
  seen?: boolean;
};

export function FocusCards({
  cards,
  className,
}: {
  cards: Card[];
  className?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  // No hover dimming while picking movies.
  const selecting = useSeenSelecting();

  return (
    <div
      className={cn(
        'isolate grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 mx-auto',
        className
      )}
    >
      {cards.map((card, index) => (
        <div key={card.id} className="group relative min-w-0">
          <SelectableCard movieId={card.id} title={card.title}>
            <Card
              card={card}
              index={index}
              hovered={selecting ? null : hovered}
              setHovered={setHovered}
            />
            {card.seen !== undefined && (
              <SeenCheckButton movieId={card.id} seen={card.seen} />
            )}
            {card.footer}
          </SelectableCard>
        </div>
      ))}
    </div>
  );
}
