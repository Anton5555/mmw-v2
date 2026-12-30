'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Sentry from '@sentry/nextjs';
import { toast } from 'sonner';
import { Bug, Lightbulb, LogOut, Settings, User as UserIcon, Users } from 'lucide-react';
import { User } from 'better-auth';
import { signOut } from '@/lib/auth-client';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { memberHref } from '@/lib/users/member-href';
import { CONNECTION_ERROR } from '@/lib/run-action';

// The issue forms in .github/ISSUE_TEMPLATE. Filing one needs a GitHub account.
const NEW_ISSUE_URL = 'https://github.com/Anton5555/mmw-v2/issues/new';
const REPORT_BUG_URL = `${NEW_ISSUE_URL}?template=bug.yml`;
const PROPOSE_IDEA_URL = `${NEW_ISSUE_URL}?template=idea.yml`;

// The header is on every page, and the form brings Zod and react-hook-form.
const loadProfileForm = () => import('../profile-form');
const ProfileForm = dynamic(loadProfileForm, { ssr: false });
// A failed preload is ignored: the click loads it again and toasts if that fails.
const preloadProfileForm = () => void loadProfileForm().catch(() => {});

export function NavUser({ user }: { user: User }) {
  const router = useRouter();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  // Stays mounted after the first open, so the close animation plays.
  const [hasOpenedProfile, setHasOpenedProfile] = useState(false);

  // `next/dynamic` renders the form only once it has loaded: a failed download
  // there would reach the error boundary, and stay failed.
  const openProfile = async () => {
    try {
      await loadProfileForm();
    } catch (error) {
      Sentry.captureException(error);
      toast.error(CONNECTION_ERROR);
      return;
    }
    setHasOpenedProfile(true);
    setIsProfileOpen(true);
  };

  const handleLogout = async () => {
    await signOut({
      fetchOptions: {
        onSuccess: () => {
          router.push('/');
        },
      },
    });
  };

  return (
    <>
      {hasOpenedProfile && (
        <ProfileForm
          open={isProfileOpen}
          onOpenChange={setIsProfileOpen}
          user={user}
        />
      )}

      <DropdownMenu
        onOpenChange={(open) => {
          // So "Ajustes" opens without waiting for the download.
          if (open) preloadProfileForm();
        }}
      >
        <DropdownMenuTrigger
          aria-label={`Cuenta de ${user.name}`}
          className="flex size-11 items-center justify-center focus-visible:outline-2 focus-visible:outline-primary"
        >
          <Avatar className="size-9 rounded-sm">
            <AvatarImage src={user.image ?? undefined} alt={user.name} />
            {/* Drawn by CSS: as text, the initials would be a visible label
                that the button's name does not contain. */}
            <AvatarFallback
              data-initials={user.name.substring(0, 2).toUpperCase()}
              className="rounded-sm bg-secondary text-xs font-semibold before:content-[attr(data-initials)]"
            />
          </Avatar>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className="w-64 border-border bg-popover p-2"
          align="end"
          sideOffset={8}
        >
          <DropdownMenuLabel className="px-2 py-3 font-normal">
            <div className="flex flex-col space-y-1">
              <p className="text-sm font-semibold leading-none">{user.name}</p>
              <p className="truncate text-xs leading-normal text-muted-foreground">
                {user.email}
              </p>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem asChild>
              <Link href={memberHref({ slug: null, id: user.id })}>
                <UserIcon className="mr-2 h-4 w-4" />
                Mi perfil
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/miembros">
                <Users className="mr-2 h-4 w-4" />
                Miembros
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={openProfile}>
              <Settings className="mr-2 h-4 w-4" />
              Ajustes
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <a href={REPORT_BUG_URL} target="_blank" rel="noopener noreferrer">
              <Bug className="mr-2 h-4 w-4" />
              Reportar un problema
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={PROPOSE_IDEA_URL} target="_blank" rel="noopener noreferrer">
              <Lightbulb className="mr-2 h-4 w-4" />
              Proponer una idea
            </a>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-red-400 focus:bg-red-500/10 focus:text-red-400"
            onClick={handleLogout}
          >
            <LogOut className="mr-2 h-4 w-4" />
            Cerrar sesión
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
