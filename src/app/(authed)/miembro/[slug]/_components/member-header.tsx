import type { User } from 'better-auth';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import type { MemberIdentity } from '@/lib/api/member-profile';
import { EditProfileButton } from './edit-profile-button';

export function MemberHeader({
  member,
  isOwn,
  user,
}: {
  member: MemberIdentity;
  isOwn: boolean;
  user: User | null;
}) {
  const month = member.createdAt.toLocaleDateString('es-AR', {
    month: 'long',
    timeZone: 'America/Argentina/Buenos_Aires',
  });
  const year = member.createdAt.toLocaleDateString('es-AR', {
    year: 'numeric',
    timeZone: 'America/Argentina/Buenos_Aires',
  });

  return (
    <header className="mb-10 flex flex-wrap items-center gap-4 pt-4 md:pt-8">
      <Avatar className="size-16 border border-border">
        <AvatarImage src={member.image ?? undefined} alt={member.name} />
        <AvatarFallback className="bg-secondary text-lg font-semibold">
          {member.name.substring(0, 2).toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <h1 className="text-balance break-words text-3xl font-semibold tracking-tight sm:text-4xl">
          {member.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          En el club desde {month} de {year}
        </p>
      </div>
      {isOwn && user && <EditProfileButton user={user} />}
    </header>
  );
}
