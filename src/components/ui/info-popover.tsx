'use client';

import * as React from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useIsTouch } from '@/hooks/use-mobile';
import { cn } from '@/lib/utils';

interface InfoPopoverProps {
  children: React.ReactNode;
  content: React.ReactNode;
  className?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export function InfoPopover({ children, content, className, side = 'top' }: InfoPopoverProps) {
  const isTouch = useIsTouch();
  const [open, setOpen] = React.useState(false);
  const [tooltipOpen, setTooltipOpen] = React.useState(false);

  if (!isTouch) {
    return (
      <TooltipProvider>
        <Tooltip delayDuration={200} open={tooltipOpen} onOpenChange={setTooltipOpen}>
          <TooltipTrigger
            asChild
            onClick={(e) => {
              // Radix closes the tooltip on click, which would leave keyboard
              // users (detail 0: Enter or Space) no way to open it again.
              if (e.detail === 0) {
                e.preventDefault();
                setTooltipOpen(true);
              }
            }}
          >
            {children}
          </TooltipTrigger>
          <TooltipContent 
            side={side} 
            className={cn('z-50 w-64 p-3 bg-zinc-950/95 backdrop-blur-md border-border max-w-xs break-words text-popover-foreground', className)}
          >
            {content}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild onClick={(e) => e.stopPropagation()}>
        {children}
      </PopoverTrigger>
      <PopoverContent 
        side={side} 
        className={cn('z-50 w-64 p-3 bg-zinc-950/95 backdrop-blur-md border-border', className)}
      >
        {content}
      </PopoverContent>
    </Popover>
  );
}
