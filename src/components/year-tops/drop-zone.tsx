'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { cn } from '@/lib/utils';
import {
  PICK_DROP_ZONE,
  isPickDrag,
  type PickDragData,
} from './pick-dnd';

type DropZoneProps<Zone extends string> = {
  zone: Zone;
  enabled: boolean;
  /** A pick is being dragged (from anywhere); used to dim zones that would refuse it. */
  dragging: PickDragData<Zone> | null;
  isRefused: (source: PickDragData<Zone>) => boolean;
  labelledBy: string;
  className?: string;
  children: ReactNode;
};

/** A whole section as a drop target, so an empty list or the space around rows accepts a drop. */
export function DropZone<Zone extends string>({
  zone,
  enabled,
  dragging,
  isRefused,
  labelledBy,
  className,
  children,
}: DropZoneProps<Zone>) {
  const ref = useRef<HTMLElement>(null);
  const [isOver, setIsOver] = useState(false);

  const isRefusedRef = useRef(isRefused);
  useEffect(() => {
    isRefusedRef.current = isRefused;
  });

  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;

    return dropTargetForElements({
      element,
      canDrop: ({ source }) =>
        isPickDrag<Zone>(source.data) && !isRefusedRef.current(source.data),
      getData: () => ({ kind: PICK_DROP_ZONE, zone }),
      onDragEnter: () => setIsOver(true),
      onDragLeave: () => setIsOver(false),
      onDrop: () => setIsOver(false),
    });
  }, [enabled, zone]);

  const refusing = dragging !== null && isRefused(dragging);

  return (
    <section
      ref={ref}
      aria-labelledby={labelledBy}
      className={cn(
        className,
        'rounded-xl transition-opacity motion-reduce:transition-none',
        refusing && 'opacity-60',
        isOver && !refusing && 'ring-2 ring-primary/60 ring-offset-4 ring-offset-background'
      )}
    >
      {children}
    </section>
  );
}
