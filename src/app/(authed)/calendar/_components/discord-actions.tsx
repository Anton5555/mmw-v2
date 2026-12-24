'use client';

import { useTransition } from 'react';
import { ExternalLink, Loader2, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import type { CalendarEvent } from '@/lib/api/events';
import { retryDiscordSyncAction } from '@/lib/actions/events/retry-discord-sync';
import { runAction } from '@/lib/run-action';
import { isTodayOrLater } from '@/lib/utils/event-time';
import { cn } from '@/lib/utils';

type DiscordActionsProps = {
  event: CalendarEvent;
  isOwner: boolean;
  discordEnabled: boolean;
  className?: string;
};

const itemClass =
  'flex h-8 items-center gap-1.5 rounded-md px-2 text-xs transition-colors hover:bg-white/5 active:scale-[0.97] pointer-coarse:h-10';

/** Link to the Discord event, and the creator's retry after a failed sync. */
export function DiscordActions({
  event,
  isOwner,
  discordEnabled,
  className,
}: DiscordActionsProps) {
  const [isRetrying, startRetry] = useTransition();
  const url = event.time && isTodayOrLater(event.time) ? event.discordUrl : null;
  const canRetry = discordEnabled && isOwner && event.discordSyncFailed;

  if (!url && !canRetry) return null;

  const retry = () => {
    startRetry(async () => {
      const result = await runAction(retryDiscordSyncAction(event.id));
      if (result?.discordWarning) toast.warning(result.discordWarning);
    });
  };

  return (
    <div className={cn('mt-1.5 flex flex-wrap gap-1', className)}>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(itemClass, '-ml-2 text-indigo-300 hover:text-indigo-200')}
        >
          <ExternalLink aria-hidden className="size-3" /> Abrir en Discord
        </a>
      )}
      {canRetry && (
        <button
          type="button"
          onClick={retry}
          disabled={isRetrying}
          className={cn(itemClass, 'text-amber-400 hover:text-amber-300 disabled:opacity-50', !url && '-ml-2')}
        >
          {isRetrying ? (
            <Loader2 aria-hidden className="size-3 animate-spin" />
          ) : (
            <RotateCw aria-hidden className="size-3" />
          )}
          Reintentar en Discord
        </button>
      )}
    </div>
  );
}
