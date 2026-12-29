'use client';

import { useState, useSyncExternalStore, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { EASE_OUT } from '@/lib/motion';
import { MotionProvider } from '@/components/shared/motion-provider';
import { Check, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { submitBallotAction } from '@/lib/actions/oscars/submit-ballot';
import { toast } from 'sonner';
import { runAction } from '@/lib/run-action';
import type { OscarCategory } from '@/lib/validations/oscars';
import { AppImage } from '@/components/ui/app-image';
import { intervalToDuration } from 'date-fns';
import { posterSrc } from '@/lib/poster-src';

interface OscarBallotFormProps {
  categories: OscarCategory[];
  editionId: number;
  ceremonyDate: Date | null;
}

// Hours before ceremony when form is blocked (3 hours before)
const HOURS_BEFORE_CEREMONY = 3;

// How often the countdown / cutoff is re-evaluated.
const CLOCK_TICK_MS = 10_000;

function subscribeToClock(onTick: () => void) {
  const interval = setInterval(onTick, CLOCK_TICK_MS);
  return () => clearInterval(interval);
}

// Snapshots are floored so repeated reads within a tick return the same value.
const getClockSnapshot = () =>
  Math.floor(Date.now() / CLOCK_TICK_MS) * CLOCK_TICK_MS;
// `null` on the server keeps the first render identical to hydration.
const getServerClockSnapshot = () => null;

function useClock(): number | null {
  return useSyncExternalStore(
    subscribeToClock,
    getClockSnapshot,
    getServerClockSnapshot,
  );
}

/** Human-readable time until the cutoff (up to the 3 most significant parts). */
function formatTimeUntil(nowMs: number, cutoffMs: number): string {
  const duration = intervalToDuration({ start: nowMs, end: cutoffMs });
  const units: Array<[number | undefined, string, string]> = [
    [duration.years, 'año', 'años'],
    [duration.months, 'mes', 'meses'],
    [duration.weeks, 'semana', 'semanas'],
    [duration.days, 'día', 'días'],
    [duration.hours, 'hora', 'horas'],
    [duration.minutes, 'minuto', 'minutos'],
  ];

  const parts = units
    .filter(([value]) => value && value > 0)
    .slice(0, 3)
    .map(([value, singular, plural]) => `${value} ${value === 1 ? singular : plural}`);

  if (parts.length === 0) return 'menos de un minuto';
  if (parts.length === 1) return parts[0];
  const lastPart = parts.pop();
  return `${parts.join(', ')} y ${lastPart}`;
}

function OscarBallotFormContent({
  categories,
  editionId,
  ceremonyDate,
}: OscarBallotFormProps) {
  const router = useRouter();
  const [currentStep, setCurrentStep] = useState(0);
  const [selections, setSelections] = useState<Record<string, number>>({});
  const [isSubmitting, startSubmit] = useTransition();
  const [hasReachedReview, setHasReachedReview] = useState(false);

  // Form is available from now until 3 hours before the ceremony.
  const now = useClock();
  const cutoffTime = ceremonyDate
    ? new Date(ceremonyDate).getTime() - HOURS_BEFORE_CEREMONY * 60 * 60 * 1000
    : null;
  const isFormAvailable =
    cutoffTime === null || now === null || now < cutoffTime;
  const timeUntilBlocked =
    cutoffTime !== null && now !== null && now < cutoffTime
      ? formatTimeUntil(now, cutoffTime)
      : '';

  const allCategoriesSelected = Object.keys(selections).length === categories.length;
  const isPreviewStep = allCategoriesSelected && currentStep >= categories.length;
  const isLastCategoryStep = currentStep === categories.length - 1;
  const currentCategory = !isPreviewStep ? categories[currentStep] : null;

  const handleSelect = (nomineeId: number, categoryId?: number) => {
    const targetCategoryId = categoryId || currentCategory?.id;
    if (!targetCategoryId) return;
    
    setSelections((prev) => ({
      ...prev,
      [targetCategoryId.toString()]: nomineeId,
    }));
  };

  const handleNext = () => {
    if (!currentCategory) return;
    
    if (isLastCategoryStep && selections[currentCategory.id.toString()]) {
      // Move to preview step
      setCurrentStep(categories.length);
      setHasReachedReview(true);
    } else if (selections[currentCategory.id.toString()]) {
      setCurrentStep((prev) => prev + 1);
    }
  };

  const handlePrevious = () => {
    if (isPreviewStep) {
      // Go back to last category from preview
      setCurrentStep(categories.length - 1);
    } else if (allCategoriesSelected && hasReachedReview) {
      // If all categories are selected and user has reached review, go back to review
      setCurrentStep(categories.length);
    } else if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const handleBackToReview = () => {
    setCurrentStep(categories.length);
  };

  const handleEditCategory = (categoryIndex: number) => {
    setCurrentStep(categoryIndex);
  };

  const handleSubmit = () => {
    if (!isFormAvailable) {
      toast.error('El formulario está bloqueado. Se bloquea 3 horas antes de la ceremonia.');
      return;
    }

    if (!allCategoriesSelected) {
      toast.error('Debes seleccionar un nominado para cada categoría');
      return;
    }

    startSubmit(async () => {
      try {
        // Convert selections to the format expected by the action
        const formattedSelections: Record<string, number> = {};
        for (const [categoryId, nomineeId] of Object.entries(selections)) {
          formattedSelections[categoryId] = nomineeId;
        }

        const result = await runAction(
          submitBallotAction({
            editionId,
            selections: formattedSelections,
          })
        );
        if (!result) return;

        // Redirect with search param to trigger success dialog on the summary page
        router.push('/oscars?submitted=true');
        router.refresh();
      } catch (error) {
        console.error('Error submitting ballot:', error);
        toast.error('Error al enviar Los Oscalos');
      }
    });
  };

  const selectedNomineeId = currentCategory ? selections[currentCategory.id.toString()] : undefined;

  // Determine if this category should show posters (film categories)
  const showPosters = currentCategory ? (
    currentCategory.slug === 'best-picture' ||
    currentCategory.slug === 'animated-feature-film' ||
    currentCategory.slug === 'documentary-feature-film' ||
    currentCategory.slug === 'international-feature-film' ||
    currentCategory.slug === 'visual-effects' ||
    currentCategory.slug === 'production-design' ||
    currentCategory.slug === 'music-original-score' ||
    currentCategory.slug === 'writing-adapted-screenplay' ||
    currentCategory.slug === 'writing-original-screenplay'
  ) : false;

  // Get selected nominee for a category
  const getSelectedNominee = (categoryId: number) => {
    const nomineeId = selections[categoryId.toString()];
    if (!nomineeId) return null;
    const category = categories.find((c) => c.id === categoryId);
    return category?.nominees.find((n) => n.id === nomineeId);
  };

  if (categories.length === 0) {
    return (
      <p className="py-12 text-center text-muted-foreground">
        Todavía no están las nominaciones
      </p>
    );
  }

  return (
    <div className="space-y-8">
      {!isFormAvailable && ceremonyDate && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="p-6 rounded-xl border border-primary/70 bg-card"
        >
          <div className="flex items-center gap-3">
            <Clock className="w-5 h-5 text-yellow-500" />
            <div>
              <h3 className="font-bold text-lg text-yellow-500 mb-1">
                Formulario bloqueado
              </h3>
              <p className="text-zinc-400 text-sm">
                El formulario se bloquea 3 horas antes de la ceremonia. Ya no puedes enviar tus apuestas.
              </p>
              <p className="text-zinc-500 text-xs mt-1">
                Ceremonia: {new Date(ceremonyDate).toLocaleString('es-ES', {
                  dateStyle: 'long',
                  timeStyle: 'short',
                  timeZone: 'America/Los_Angeles',
                })} (hora de Los Ángeles)
              </p>
            </div>
          </div>
        </motion.div>
      )}

      {isFormAvailable && ceremonyDate && timeUntilBlocked && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="p-4 rounded-xl border border-zinc-700/50 bg-zinc-900/30"
        >
          <div className="flex items-center gap-3">
            <Clock className="w-4 h-4 text-zinc-400" />
            <p className="text-zinc-400 text-sm">
              El formulario se bloqueará en: <span className="text-white font-semibold">{timeUntilBlocked}</span>
            </p>
          </div>
        </motion.div>
      )}

      {/* Progress Indicator */}
      <div className={cn('flex gap-1 h-1', !isFormAvailable && 'opacity-50')}>
        {categories.map((_, i) => (
          <div
            key={i}
            className={cn(
              'flex-1 transition-colors duration-200',
              (i <= currentStep || isPreviewStep) ? 'bg-yellow-500' : 'bg-zinc-800'
            )}
          />
        ))}
      </div>

      <AnimatePresence mode="wait">
        {isPreviewStep ? (
          // Preview Step
          <motion.div
            key="preview"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className={cn('space-y-6', !isFormAvailable && 'opacity-50 pointer-events-none')}
          >
            <div className="space-y-2">
              <span className="text-sm font-semibold text-primary">
                Revisión Final
              </span>
              <h2 className="text-3xl font-bold">Revisa tus selecciones</h2>
              <p className="text-zinc-400 text-sm">
                Verifica todas tus predicciones antes de enviar Los Oscalos.
              </p>
            </div>

            <div className="space-y-3 md:max-h-[500px] md:overflow-y-auto md:pr-2">
              {categories.map((category, index) => {
                const selectedNominee = getSelectedNominee(category.id);
                return (
                  <button
                    key={category.id}
                    onClick={() => handleEditCategory(index)}
                    className="w-full text-left p-4 rounded-xl border border-border/60 bg-zinc-900/50 hover:border-white/20 hover:bg-zinc-900/70 transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.99] group select-none"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="mb-1 text-sm font-semibold text-primary">
                          Categoría {index + 1}
                        </div>
                        <div className="font-bold text-lg group-hover:text-yellow-500 transition-colors">
                          {category.name}
                        </div>
                        {selectedNominee && (
                          <div className="mt-2 text-zinc-400">
                            <span className="text-white font-semibold">
                              {selectedNominee.name}
                            </span>
                            {selectedNominee.filmTitle && 
                             selectedNominee.filmTitle.trim() !== selectedNominee.name.trim() && (
                              <span className="text-zinc-500 ml-2">
                                • {selectedNominee.filmTitle}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <ChevronRight className="w-5 h-5 text-zinc-600 group-hover:text-yellow-500 transition-colors flex-shrink-0" />
                    </div>
                  </button>
                );
              })}
            </div>
          </motion.div>
        ) : currentCategory ? (
          // Category Selection Step
          <motion.div
            key={currentCategory.id}
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className={cn('space-y-6', !isFormAvailable && 'opacity-50 pointer-events-none')}
          >
          <div className="space-y-2">
            <span className="text-sm font-semibold text-primary">
              Categoría {currentStep + 1} de {categories.length}
            </span>
            <h2 className="text-3xl font-bold">{currentCategory.name}</h2>
          </div>

          {showPosters ? (
            // Poster Grid Layout
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {currentCategory.nominees.map((nominee) => {
                const isSelected = selectedNomineeId === nominee.id;
                return (
                  <button
                    key={nominee.id}
                    onClick={() => handleSelect(nominee.id)}
                    className={cn(
                      'relative aspect-[2/3] rounded-xl border-2 transition-[border-color,box-shadow,transform] duration-150 ease-out active:scale-[0.98] text-left group overflow-hidden select-none',
                      isSelected
                        ? 'bg-secondary border-primary ring-2 ring-primary/50'
                        : 'bg-zinc-900/50 border-border/60 hover:border-white/20 hover:bg-zinc-900/70'
                    )}
                  >
                    {nominee.movie?.posterUrl ? (
                      <AppImage
                        src={posterSrc(nominee.movie.posterUrl)}
                        alt={nominee.name}
                        fill
                        className="object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-zinc-800 flex items-center justify-center">
                        <span className="text-zinc-500 text-sm text-center px-2">
                          {nominee.name}
                        </span>
                      </div>
                    )}
                    {isSelected && (
                      <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-yellow-500 flex items-center justify-center z-10">
                        <Check className="w-4 h-4 text-black" />
                      </div>
                    )}
                    <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-3">
                      <div className="font-bold text-sm text-white">
                        {nominee.name}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            // Credit Roll List Layout
            <div className="grid grid-cols-1 gap-3">
              {currentCategory.nominees.map((nominee) => {
                const isSelected = selectedNomineeId === nominee.id;
                return (
                  <button
                    key={nominee.id}
                    onClick={() => handleSelect(nominee.id)}
                    className={cn(
                      'flex items-center justify-between p-4 rounded-xl border transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.99] text-left group select-none',
                      isSelected
                        ? 'bg-secondary border-primary text-foreground'
                        : 'bg-zinc-900/50 border-border/60 text-zinc-400 hover:border-white/20 hover:bg-zinc-900/70'
                    )}
                  >
                    <div className="flex-1">
                      <div className="font-bold text-lg group-hover:text-white transition-colors">
                        {nominee.name}
                      </div>
                      {nominee.filmTitle && (
                        <div className="text-sm opacity-60 mt-1">
                          {nominee.filmTitle}
                        </div>
                      )}
                    </div>
                    {isSelected && (
                      <div className="w-6 h-6 rounded-full bg-yellow-500 flex items-center justify-center ml-4">
                        <Check className="w-4 h-4 text-black" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="flex justify-between gap-3 pt-8 border-t border-border">
        <Button
          variant="ghost"
          disabled={currentStep === 0 && !isPreviewStep}
          onClick={handlePrevious}
          className="select-none"
        >
          <ChevronLeft className="w-4 h-4 mr-2" />
          Anterior
        </Button>

        {isPreviewStep ? (
          <Button
            className="px-4 sm:px-8 select-none disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={isSubmitting || !isFormAvailable}
            onClick={handleSubmit}
          >
            {isSubmitting ? (
              'Enviando...'
            ) : !isFormAvailable ? (
              <>
                <Clock className="w-4 h-4 mr-2" />
                Formulario bloqueado
              </>
            ) : (
              'Enviar Los Oscalos'
            )}
          </Button>
        ) : allCategoriesSelected && hasReachedReview ? (
          <Button
            onClick={handleBackToReview}
            className="border border-primary bg-transparent px-4 text-primary hover:bg-primary/10 select-none sm:px-8"
          >
            Volver al Resumen
            <ChevronRight className="w-4 h-4 ml-2" />
          </Button>
        ) : isLastCategoryStep ? (
          <Button
            onClick={handleNext}
            disabled={!selectedNomineeId}
            className="bg-secondary px-4 text-foreground hover:bg-secondary/80 select-none sm:px-8"
          >
            Ver Resumen
            <ChevronRight className="w-4 h-4 ml-2" />
          </Button>
        ) : (
          <div className="flex flex-col items-end gap-2">
            <Button
              onClick={handleNext}
              disabled={!selectedNomineeId}
              className="bg-secondary px-4 text-foreground hover:bg-secondary/80 select-none sm:px-8"
            >
              Siguiente Categoría
              <ChevronRight className="w-4 h-4 ml-2" />
            </Button>
            <p className="text-xs text-zinc-500 text-right">
              Tranqui, podés volver atrás y revisar todo al final
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export function OscarBallotForm(
  props: React.ComponentProps<typeof OscarBallotFormContent>
) {
  return (
    <MotionProvider>
      <OscarBallotFormContent {...props} />
    </MotionProvider>
  );
}
