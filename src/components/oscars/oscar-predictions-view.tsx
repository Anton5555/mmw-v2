'use client';

import { motion } from 'motion/react';
import { EASE_OUT, staggerDelay } from '@/lib/motion';
import { MotionProvider } from '@/components/shared/motion-provider';
import type {
  CategoryPredictionStats,
  OscarEdition,
} from '@/lib/validations/oscars';
import { cn } from '@/lib/utils';

interface OscarPredictionsViewProps {
  stats: CategoryPredictionStats[];
  edition: OscarEdition;
}

function OscarPredictionsViewContent({
  stats,
}: OscarPredictionsViewProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: EASE_OUT }}
      className="space-y-8"
    >
      <div className="space-y-8">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {stats.map((category, i) => (
            <motion.div
              key={category.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: EASE_OUT, delay: staggerDelay(i) }}
              className="group relative overflow-hidden rounded-xl border border-border/60 bg-zinc-900/30 p-5 transition-colors hover:border-white/20"
            >
              <div className="relative flex flex-col space-y-4">
                <span className="text-sm font-semibold text-primary">
                  {category.name}
                </span>

                <div className="space-y-3">
                  {category.topPicks.map((pick, idx) => (
                    <div key={pick.nomineeId} className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="shrink-0 pt-0.5 text-xs font-bold text-zinc-400">
                          {idx + 1}.
                        </span>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <span className="block truncate font-semibold leading-tight text-white group-hover:text-yellow-500/90">
                            {pick.nomineeName}
                          </span>
                          {pick.filmTitle &&
                            pick.filmTitle.trim() !==
                              pick.nomineeName.trim() && (
                              <span className="block truncate text-xs text-muted-foreground">
                                {pick.filmTitle}
                              </span>
                            )}
                        </div>
                        <span className="shrink-0 pt-0.5 text-xs text-zinc-500">
                          {pick.percentage}%
                        </span>
                      </div>
                      <div
                        className="h-1.5 overflow-hidden bg-secondary"
                        title={`${pick.count} votos`}
                      >
                        <motion.div
                          className={cn(
                            'h-full w-full origin-left bg-primary',
                            idx === 0 && 'bg-yellow-500/80',
                          )}
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: pick.percentage / 100 }}
                          transition={{ duration: 0.4, ease: EASE_OUT, delay: staggerDelay(i) + 0.1 }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-xs text-zinc-500">
                  {category.totalVotes}{' '}
                  {category.totalVotes === 1 ? 'voto' : 'votos'} en total
                </p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

export function OscarPredictionsView(
  props: React.ComponentProps<typeof OscarPredictionsViewContent>
) {
  return (
    <MotionProvider>
      <OscarPredictionsViewContent {...props} />
    </MotionProvider>
  );
}
