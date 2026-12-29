'use client';

import { Maximize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';

interface MovieSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Canonical full-page URL for this movie. */
  fullPageHref: string;
  /**
   * Opened from a card whose poster travels into the sheet: mount in one
   * commit and fade instead of sliding.
   */
  flight?: boolean;
  /** Focused on close. */
  returnFocusTo?: HTMLElement;
  children: React.ReactNode;
}

export function MovieSheet({
  open,
  onClose,
  title,
  fullPageHref,
  flight = false,
  returnFocusTo,
  children,
}: MovieSheetProps) {
  const isMobile = useIsMobile();

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        // Only reached on the client: a flight needs a tap first.
        container={flight ? document.body : undefined}
        // Radix would focus a `Dialog.Trigger`, which this sheet doesn't have.
        onCloseAutoFocus={
          returnFocusTo &&
          ((e) => {
            e.preventDefault();
            returnFocusTo.focus({ preventScroll: true });
          })
        }
        className={cn(
          'overflow-y-auto border-border bg-background p-0 sm:max-w-3xl',
          isMobile && 'max-h-[92dvh]',
          // No slide: the panel only fades in. It leaves through the host's
          // view transition.
          flight &&
            'data-[state=open]:[animation:fade-in_300ms_var(--ease-out)_both]! data-[state=closed]:animate-none!',
          // The poster lands before the sheet's final geometry is known, so it
          // must not depend on the content (phones) or on the scrollbar that
          // the scroll lock removes (desktop; `100vw` includes it).
          flight &&
            (isMobile
              ? 'h-[92dvh]'
              : 'right-auto left-[calc(100vw-min(75vw,48rem))] w-[min(75vw,48rem)]')
        )}
      >
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">
          Detalles de {title}
        </SheetDescription>
        <div className="sticky top-0 z-10 flex h-14 items-center border-b border-border bg-background px-4">
          {/* data-no-sheet: the host's link catcher would otherwise reopen this sheet. */}
          <a
            href={fullPageHref}
            data-no-sheet
            className="-mx-2 inline-flex min-h-10 items-center gap-1.5 px-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary active:text-primary sm:text-xs"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Abrir página completa
          </a>
        </div>
        {children}
      </SheetContent>
    </Sheet>
  );
}
