'use client';

import { useEffect, useState, ReactNode } from 'react';
import { MamSkeletonGrid } from './mam-skeleton-grid';
import { useYearTopParams } from '@/lib/hooks/useYearTopParams';
import { startTransition } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { EASE_OUT } from '@/lib/motion';
import { MotionProvider } from '@/components/shared/motion-provider';

interface YearTopMovieGridWrapperProps {
  initialParams: {
    year: number;
    pickType: string;
    title: string;
    imdb: string;
    participants: string[];
    page: number;
    limit: number;
  };
  children?: ReactNode;
}

function YearTopMovieGridWrapperContent({
  initialParams,
  children,
}: YearTopMovieGridWrapperProps) {
  const { params: clientParams } = useYearTopParams();
  const [renderedParams, setRenderedParams] = useState(initialParams);

  // Update rendered params when server params (initialParams) change
  useEffect(() => {
    const paramsChanged =
      initialParams.year !== renderedParams.year ||
      // pickType is determined by route, not URL params, so exclude from comparison
      initialParams.title !== renderedParams.title ||
      initialParams.imdb !== renderedParams.imdb ||
      JSON.stringify(initialParams.participants) !==
        JSON.stringify(renderedParams.participants) ||
      initialParams.page !== renderedParams.page;

    if (paramsChanged) {
      startTransition(() => {
        setRenderedParams(initialParams);
      });
    }
  }, [initialParams, renderedParams]);

  // Check if client params differ from rendered params (user is typing)
  // pickType is determined by route, not URL params, so exclude from comparison
  const paramsDiffer =
    clientParams.year !== renderedParams.year ||
    clientParams.title !== renderedParams.title ||
    clientParams.imdb !== renderedParams.imdb ||
    JSON.stringify(clientParams.participants) !==
      JSON.stringify(renderedParams.participants) ||
    clientParams.page !== renderedParams.page;

  // Show skeleton immediately when client params differ (user is typing, URL hasn't updated yet)
  if (paramsDiffer) {
    return <MamSkeletonGrid />;
  }

  // Render children (server component) with motion animations when params match
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={renderedParams.year}
        // The grid replaces its skeleton in here: see `SectionTransition`.
        data-tab-reveal
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: EASE_OUT }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function YearTopMovieGridWrapper(
  props: React.ComponentProps<typeof YearTopMovieGridWrapperContent>
) {
  return (
    <MotionProvider>
      <YearTopMovieGridWrapperContent {...props} />
    </MotionProvider>
  );
}
