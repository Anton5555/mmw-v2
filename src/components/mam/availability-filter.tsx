'use client';

import ReactCountryFlag from 'react-country-flag';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { watchCountryName } from '@/lib/watch-countries';

type Scope = 'pais' | 'servicios' | null;

interface AvailabilityFilterProps {
  value: Scope;
  onChange: (value: Scope) => void;
  /** The member's country; null while the session is unknown (control hidden). */
  country: string | null;
  hasServices: boolean;
  className?: string;
}

const segment =
  'inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-sm whitespace-nowrap transition-colors duration-150 aria-pressed:bg-primary aria-pressed:text-primary-foreground not-aria-pressed:text-muted-foreground not-aria-pressed:enabled:hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50';

/** "Todas · Disponible en {país} · En mis servicios" */
export function AvailabilityFilter({
  value,
  onChange,
  country,
  hasServices,
  className,
}: AvailabilityFilterProps) {
  if (!country) return null;

  return (
    <div
      role="group"
      aria-label="Disponibilidad"
      className={cn('inline-flex items-center gap-1', className)}
    >
      <button
        type="button"
        aria-pressed={value === null}
        className={segment}
        onClick={() => onChange(null)}
      >
        Todas
      </button>
      <button
        type="button"
        aria-pressed={value === 'pais'}
        className={segment}
        onClick={() => onChange('pais')}
      >
        <ReactCountryFlag
          countryCode={country}
          svg
          aria-hidden
          className="rounded-[2px]"
          style={{ width: '1rem', height: '0.75rem' }}
        />
        Disponible en {watchCountryName(country)}
      </button>
      {hasServices ? (
        <button
          type="button"
          aria-pressed={value === 'servicios'}
          className={segment}
          onClick={() => onChange('servicios')}
        >
          En mis servicios
        </button>
      ) : (
        <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-disabled
              className={cn(segment, 'cursor-not-allowed opacity-50')}
            >
              En mis servicios
            </button>
          </TooltipTrigger>
          <TooltipContent>Elegí tus servicios en tu perfil</TooltipContent>
        </Tooltip>
        </TooltipProvider>
      )}
    </div>
  );
}
