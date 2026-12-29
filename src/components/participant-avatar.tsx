import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { getInitials } from '@/lib/utils/initials';

interface Participant {
  id: number;
  displayName: string;
  slug: string;
  userId?: string | null;
  user?: {
    image: string | null;
    name: string | null;
  } | null;
}

/**
 * Get the display name for a participant.
 * Returns user.name if available, otherwise falls back to displayName.
 */
export function getParticipantDisplayName(participant: Participant): string {
  return participant.user?.name || participant.displayName;
}

interface ParticipantAvatarProps {
  participant: Participant;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function ParticipantAvatar({
  participant,
  size = 'md',
  className,
}: ParticipantAvatarProps) {
  const sizeClasses = {
    sm: 'h-6 w-6 text-[11px] leading-none tracking-tight',
    md: 'h-8 w-8 text-xs leading-none tracking-tight',
    lg: 'h-10 w-10 text-sm leading-none tracking-tight',
  };

  const getColorFromName = (name: string) => {
    // Muted print inks so a row of initials doesn't read as confetti.
    const colors = [
      'bg-[#a8483a] text-[#f1e9d8]',
      'bg-[#2f6f78] text-[#f1e9d8]',
      'bg-[#547040] text-[#f1e9d8]',
      'bg-[#c99a3a] text-[#0f2226]',
      'bg-[#6e5880] text-[#f1e9d8]',
      'bg-[#925464] text-[#f1e9d8]',
      'bg-[#46628e] text-[#f1e9d8]',
      'bg-[#7f613e] text-[#f1e9d8]',
    ];

    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }

    return colors[Math.abs(hash) % colors.length];
  };

  // Get display name: user.name if available, otherwise fallback to displayName
  const displayName = getParticipantDisplayName(participant);
  const avatarUrl = participant.user?.image || undefined;

  return (
    <Avatar className={cn(sizeClasses[size], className)}>
      <AvatarImage src={avatarUrl} alt={displayName} />
      <AvatarFallback
        className={cn(
          'font-bold select-none',
          getColorFromName(displayName)
        )}
      >
        {getInitials(displayName)}
      </AvatarFallback>
    </Avatar>
  );
}
