import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { ExternalLink } from 'lucide-react';

type GlassButtonProps = React.ComponentProps<typeof Link> & {
  href: string;
  children: React.ReactNode;
  showExternalIcon?: boolean;
  variant?: 'default' | 'compact';
  /** Defaults to `_blank` when `showExternalIcon` is set. */
  target?: string;
};

export function GlassButton({
  href,
  children,
  className,
  showExternalIcon = false,
  variant = 'default',
  target,
  ref,
  ...props
}: GlassButtonProps) {
  const baseClasses =
    'group inline-flex items-center gap-2 rounded-sm border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
  const compactClasses = 'px-3 py-1.5 text-xs pointer-coarse:min-h-10';
  // The external icon promises a new tab, so it opens one unless the caller says otherwise.
  const resolvedTarget = target ?? (showExternalIcon ? '_blank' : undefined);

  return (
    <Link
      href={href}
      ref={ref}
      target={resolvedTarget}
      rel={resolvedTarget === '_blank' ? 'noopener noreferrer' : undefined}
      className={cn(
        baseClasses,
        variant === 'compact' && compactClasses,
        className
      )}
      {...props}
    >
      {children}
      {showExternalIcon && (
        <ExternalLink className="h-3 w-3" />
      )}
    </Link>
  );
}
