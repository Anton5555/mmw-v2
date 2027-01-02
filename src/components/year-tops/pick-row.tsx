'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine';
import {
  draggable,
  dropTargetForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { attachClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/attach-closest-edge';
import { extractClosestEdge } from '@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge/extract-closest-edge';
import { cn } from '@/lib/utils';
import {
  PICK_DRAG_KIND,
  PICK_DROP_ROW,
  isPickDrag,
  toEdge,
  type PickDragData,
} from './pick-dnd';

type PickRowProps<Zone extends string> = {
  movieId: number;
  /** Which list the row belongs to; it is the drag origin. */
  from: Zone;
  /** Drag is on only while picks are editable. */
  dragEnabled: boolean;
  /** Rows of a ranked list are drop targets too (drop line between rows). */
  rowDropZone?: Zone;
  isRefused: (source: PickDragData<Zone>) => boolean;
  as?: 'li' | 'div';
  className?: string;
  children: ReactNode;
};

/** A movie row with a grip handle. Only the handle starts a drag, so buttons and page scroll keep working. */
export function PickRow<Zone extends string>({
  movieId,
  from,
  dragEnabled,
  rowDropZone,
  isRefused,
  as: Tag = 'li',
  className,
  children,
}: PickRowProps<Zone>) {
  const rowRef = useRef<HTMLElement>(null);
  const handleRef = useRef<HTMLSpanElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [edge, setEdge] = useState<'top' | 'bottom' | null>(null);

  // The latest refusal rule, read at drag time without re-registering the targets.
  const isRefusedRef = useRef(isRefused);
  useEffect(() => {
    isRefusedRef.current = isRefused;
  });

  useEffect(() => {
    const row = rowRef.current;
    const handle = handleRef.current;
    if (!row || !handle || !dragEnabled) return;

    const cleanups = [
      draggable({
        element: row,
        dragHandle: handle,
        getInitialData: (): PickDragData<Zone> => ({ kind: PICK_DRAG_KIND, movieId, from }),
        onDragStart: () => setIsDragging(true),
        onDrop: () => setIsDragging(false),
      }),
    ];

    if (rowDropZone) {
      cleanups.push(
        dropTargetForElements({
          element: row,
          canDrop: ({ source }) =>
            isPickDrag<Zone>(source.data) && !isRefusedRef.current(source.data),
          getData: ({ input, element }) =>
            attachClosestEdge(
              { kind: PICK_DROP_ROW, zone: rowDropZone, movieId },
              { input, element, allowedEdges: ['top', 'bottom'] }
            ),
          onDragEnter: ({ self, source }) =>
            setEdge(source.data.movieId === movieId ? null : toEdge(extractClosestEdge(self.data))),
          onDrag: ({ self, source }) =>
            setEdge(source.data.movieId === movieId ? null : toEdge(extractClosestEdge(self.data))),
          onDragLeave: () => setEdge(null),
          onDrop: () => setEdge(null),
        })
      );
    }

    return combine(...cleanups);
  }, [dragEnabled, from, movieId, rowDropZone]);

  return (
    <Tag
      ref={rowRef as never}
      className={cn('relative flex items-center gap-3', className, isDragging && 'opacity-50')}
    >
      {dragEnabled && (
        <span
          ref={handleRef}
          title="Arrastrar"
          aria-hidden
          className="-mr-1 flex h-8 w-5 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" aria-hidden />
        </span>
      )}
      {children}
      {edge && (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-x-0 h-0.5 rounded-full bg-primary',
            edge === 'top' ? '-top-[5px]' : '-bottom-[5px]'
          )}
        />
      )}
    </Tag>
  );
}
