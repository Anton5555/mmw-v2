import { ExternalLink } from 'lucide-react';
import ReactCountryFlag from 'react-country-flag';
import { watchCountryName } from '@/lib/watch-countries';
import { WatchLogoItems } from '@/components/movie/watch-logo-items';
import type {
  MovieWatchProvidersView,
  WatchProviderKind,
} from '@/lib/api/watch-providers';

const KIND_LABELS: Record<WatchProviderKind, string> = {
  flatrate: 'Suscripción',
  free: 'Gratis',
  ads: 'Con anuncios',
  rent: 'Alquiler',
};

const KIND_ORDER: WatchProviderKind[] = ['flatrate', 'free', 'ads', 'rent'];

export function WatchProvidersSection({
  watchProviders,
}: {
  watchProviders: MovieWatchProvidersView;
}) {
  const { country, link, providers, myProviderIds } = watchProviders;
  const myIds = new Set(myProviderIds);
  const groups = KIND_ORDER.filter((kind) => providers[kind].length > 0);

  return (
    <section className="space-y-3" aria-labelledby="watch-providers-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="watch-providers-title" className="text-lg font-bold">
          Dónde verla
        </h2>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ReactCountryFlag
            countryCode={country}
            svg
            aria-hidden
            className="rounded-[2px] shadow-sm"
            style={{ width: '1.1rem', height: '0.8rem' }}
          />
          {watchCountryName(country)}
        </span>
      </div>

      {/* Groups sit side by side and wrap only when there is no room. */}
      <div className="flex flex-wrap gap-px overflow-hidden rounded-sm border border-border bg-border">
        {groups.map((kind) => (
          <div key={kind} className="min-w-36 flex-1 space-y-2.5 bg-card p-4">
            <h3 className="font-sans text-xs text-muted-foreground">{KIND_LABELS[kind]}</h3>
            <ul className="flex flex-wrap items-center gap-2">
              <WatchLogoItems
                mine={providers[kind]
                  .filter((p) => myIds.has(p.id))
                  .map((p) => ({ ...p, isMine: true }))}
                others={providers[kind]
                  .filter((p) => !myIds.has(p.id))
                  .map((p) => ({ ...p, isMine: false }))}
                size="md"
              />
            </ul>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        {link ? (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline-offset-2 hover:text-primary hover:underline"
          >
            Ver todas las opciones
            <ExternalLink className="size-3" />
          </a>
        ) : (
          <span />
        )}
        <span>Datos de JustWatch</span>
      </div>
    </section>
  );
}
