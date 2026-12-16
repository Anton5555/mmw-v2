'use client';

import { useState } from 'react';
import type { User } from 'better-auth';
import { Button } from '@/components/ui/button';
import ProfileForm from '@/components/profile-form';

/** Opens the same profile dialog as the user menu. */
export function OpenProfileButton({ user }: { user: User }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <ProfileForm open={open} onOpenChange={setOpen} user={user} />
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        Elegir mis servicios
      </Button>
    </>
  );
}
