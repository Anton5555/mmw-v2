'use client';

import { useTransition } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import type { ActionResult } from '@/lib/errors';
import { runAction } from '@/lib/run-action';

type DeleteConfirmationDialogProps = {
  title: string | null | undefined;
  description: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: () => Promise<ActionResult>;
  onDeleted?: () => void;
  successMessage: string;
  loadingText?: string;
};

export function DeleteConfirmationDialog({
  title,
  description,
  open,
  onOpenChange,
  onDelete,
  onDeleted,
  successMessage,
  loadingText = 'Eliminando...',
}: DeleteConfirmationDialogProps) {
  const [isDeleting, startDelete] = useTransition();

  const handleDelete = () => {
    if (!title) return;
    startDelete(async () => {
      const result = await runAction(onDelete(), { success: successMessage });
      if (!result) return;
      onOpenChange(false);
      onDeleted?.();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-border bg-zinc-950 sm:max-w-md">
        <DialogHeader className="space-y-2">
          <DialogTitle className="text-xl font-semibold tracking-tight text-white">
            ¿Eliminar &ldquo;{title}&rdquo;?
          </DialogTitle>
          <DialogDescription className="text-zinc-400 text-sm">
            {description}
          </DialogDescription>
        </DialogHeader>

        <div className="flex justify-end gap-3 pt-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={isDeleting}
            className="text-zinc-400 hover:text-white"
          >
            Cancelar
          </Button>

          <Button
            type="button"
            variant="destructive"
            onClick={handleDelete}
            disabled={isDeleting}
            className="bg-red-600 hover:bg-red-500"
          >
            {isDeleting ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                {loadingText}
              </span>
            ) : (
              'Eliminar'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
