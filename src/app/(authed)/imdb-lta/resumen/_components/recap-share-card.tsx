'use client';

import { useRef } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { toPng } from 'html-to-image';
import { Button } from '@/components/ui/button';

type RecapShareCardProps = {
  memberName: string;
  scoredCount: number;
  myAverage: number | null;
  clubAverage: number | null;
  agreementPhrase: string | null;
  top3: { id: number; title: string; score: number }[];
};

/**
 * The card is plain text on purpose: remote posters taint the canvas and the
 * download would fail. It only holds your own data and the club average.
 */
export function RecapShareCard({
  memberName,
  scoredCount,
  myAverage,
  clubAverage,
  agreementPhrase,
  top3,
}: RecapShareCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  const handleShare = async () => {
    if (!cardRef.current) {
      toast.error('Error al generar la imagen');
      return;
    }
    try {
      toast.loading('Generando imagen...', { id: 'recap-image' });
      const dataUrl = await toPng(cardRef.current, {
        backgroundColor: '#0a0a0a',
        pixelRatio: 2,
        cacheBust: true,
        fontEmbedCSS: '',
      });
      const link = document.createElement('a');
      link.download = `imdb-lta-resumen-${Date.now()}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success('Imagen descargada', { id: 'recap-image' });
    } catch (error) {
      console.error('Error generating recap image:', error);
      toast.error('Error al generar la imagen', { id: 'recap-image' });
    }
  };

  return (
    <section aria-label="Tu tarjeta para compartir" className="space-y-3">
      <div
        ref={cardRef}
        className="space-y-4 rounded-3xl border border-yellow-500/30 bg-zinc-950 p-6"
      >
        <div className="space-y-0.5">
          <p className="text-xs font-bold text-yellow-400">
            IMDB LTA · Temporada cerrada
          </p>
          <p className="text-xl font-black uppercase italic text-zinc-100">
            {memberName}
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-3 text-center">
          <div>
            <dd className="font-mono text-2xl font-black text-zinc-100">
              {scoredCount}
            </dd>
            <dt className="text-xs text-zinc-500">puntuadas</dt>
          </div>
          <div>
            <dd className="font-mono text-2xl font-black text-zinc-100">
              {myAverage?.toFixed(1) ?? '-'}
            </dd>
            <dt className="text-xs text-zinc-500">mi promedio</dt>
          </div>
          <div>
            <dd className="font-mono text-2xl font-black text-zinc-100">
              {clubAverage?.toFixed(1) ?? '-'}
            </dd>
            <dt className="text-xs text-zinc-500">promedio del club</dt>
          </div>
        </dl>
        {top3.length > 0 && (
          <ol className="space-y-1 text-sm text-zinc-200">
            {top3.map((t, index) => (
              <li key={t.id} className="flex gap-2">
                <span className="font-black italic text-yellow-500">
                  #{index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <span className="font-mono text-zinc-400">{t.score}</span>
              </li>
            ))}
          </ol>
        )}
        {agreementPhrase && (
          <p className="text-sm font-bold text-yellow-400">{agreementPhrase}</p>
        )}
      </div>
      <Button type="button" variant="outline" onClick={handleShare}>
        <Download className="mr-2 h-4 w-4" />
        Compartir
      </Button>
    </section>
  );
}
