'use client';

import { useState } from 'react';
import type { User } from 'better-auth';
import { Button } from '@/components/ui/button';
import ProfileForm from '@/components/profile-form';

export function EditProfileButton({ user }: { user: User }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Editar perfil
      </Button>
      <ProfileForm open={open} onOpenChange={setOpen} user={user} />
    </>
  );
}
