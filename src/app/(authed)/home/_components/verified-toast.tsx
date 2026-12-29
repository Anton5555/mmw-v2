'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';

/** Greets a member who lands on /home from the verification email. */
export function VerifiedToast({ verified }: { verified?: string }) {
  useEffect(() => {
    if (verified === 'true') {
      toast.success('Email verificado. ¡Disfruta de la web!', {
        description: 'Recuerda no romper nada, por favor.',
      });
    }
  }, [verified]);

  return null;
}
