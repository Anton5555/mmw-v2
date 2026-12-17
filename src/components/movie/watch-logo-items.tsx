import { AppImage } from '@/components/ui/app-image';

export type WatchLogoProvider = {
  id: number;
  name: string;
  logoPath: string | null;
  isMine: boolean;
};

const SIZES = {
  sm: { image: 'size-6', box: 'h-6', text: 'px-1.5 text-[10px] text-zinc-300', px: 24, divider: 'h-5' },
  md: { image: 'size-10', box: 'h-10', text: 'px-2.5 text-xs', px: 40, divider: 'h-8' },
} as const;

export type WatchLogoSize = keyof typeof SIZES;

function WatchLogo({
  provider,
  size,
}: {
  provider: WatchLogoProvider;
  size: WatchLogoSize;
}) {
  const s = SIZES[size];
  const mineRing = provider.isMine ? 'ring-2 ring-yellow-500' : '';
  const title = provider.isMine
    ? `En tus servicios: ${provider.name}`
    : provider.name;

  return provider.logoPath ? (
    <AppImage
      src={`https://image.tmdb.org/t/p/w92${provider.logoPath}`}
      alt={provider.name}
      title={title}
      width={s.px}
      height={s.px}
      className={`${s.image} rounded-md ${mineRing}`}
    />
  ) : (
    <span
      title={title}
      className={`flex ${s.box} items-center rounded-md border border-border ${s.text} ${mineRing}`}
    >
      {provider.name}
    </span>
  );
}

/**
 * The `<li>`s of a provider list: the member's own services first with a yellow
 * ring, then (after a thin divider) the others dimmed. Shared by the Revisar card
 * row and the detail "Dónde verla" section so they cannot drift. The caller
 * provides the `<ul>` and decides which providers to show; `extra` is a "+N"
 * counter for providers it left out.
 */
export function WatchLogoItems({
  mine,
  others,
  size,
  extra = 0,
}: {
  mine: WatchLogoProvider[];
  others: WatchLogoProvider[];
  size: WatchLogoSize;
  extra?: number;
}) {
  // Dim the rest only when there is a group of the member's own to tell apart.
  const dimOthers = mine.length > 0;

  return (
    <>
      {mine.map((provider) => (
        <li key={provider.id}>
          <WatchLogo provider={provider} size={size} />
        </li>
      ))}
      {mine.length > 0 && (others.length > 0 || extra > 0) && (
        <li
          aria-hidden="true"
          data-testid="watch-divider"
          className={`mx-1 w-px bg-border ${SIZES[size].divider}`}
        />
      )}
      {others.map((provider) => (
        <li key={provider.id} className={dimOthers ? 'opacity-60' : undefined}>
          <WatchLogo provider={provider} size={size} />
        </li>
      ))}
      {extra > 0 && (
        <li
          className={`text-xs font-bold text-zinc-400 ${dimOthers ? 'opacity-60' : ''}`}
        >
          +{extra}
        </li>
      )}
    </>
  );
}
