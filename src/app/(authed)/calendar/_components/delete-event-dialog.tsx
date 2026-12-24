'use client';

import { DeleteConfirmationDialog } from '@/components/shared/delete-confirmation-dialog';
import { deleteEventAction } from '@/lib/actions/events/delete-event';
import type { Event } from '@generated/prisma/client';
import { toast } from 'sonner';

type DeleteEventDialogProps = {
  event: Event | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
};

export function DeleteEventDialog({
  event,
  open,
  onOpenChange,
  onDeleted,
}: DeleteEventDialogProps) {
  const handleDelete = async () => {
    if (!event) return { ok: true as const };
    const result = await deleteEventAction(event.id);
    if (result.ok && result.discordWarning) toast.warning(result.discordWarning);
    return result;
  };

  return (
    <DeleteConfirmationDialog
      title={event?.title}
      description="Esta acción es definitiva. El evento será removido de la agenda de toda la comunidad."
      open={open}
      onOpenChange={onOpenChange}
      onDelete={handleDelete}
      onDeleted={onDeleted}
      successMessage="Evento cancelado definitivamente"
      loadingText="Borrando..."
    />
  );
}
