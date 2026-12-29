'use client';

import { useForm, useWatch, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MovieSearch } from '@/components/movie-search';
import type { MovieCardData } from '@/lib/api/movies';
import { posterSrc } from '@/lib/poster-src';
import { distinctOriginalTitle } from '@/lib/original-title';
import { cn } from '@/lib/utils';
import {
  CreateListFormValues,
  createListFormSchema,
} from '@/lib/validations/lists';
import { toast } from 'sonner';
import * as Sentry from '@sentry/nextjs';
import { CONNECTION_ERROR } from '@/lib/run-action';
import {
  Loader2,
  ArrowLeft,
  ArrowRight,
  Film,
  Tag,
  Link as LinkIcon,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { createListAction } from '@/lib/actions/lists/create-list';
import {
  previewMoviesAction,
  type MoviePreview,
} from '@/lib/actions/lists/preview-list';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Image from 'next/image';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { AppImage } from '@/components/ui/app-image';

type FormFields = CreateListFormValues & {
  movies?: string;
  exampleMovieId?: string;
};

type OwnerOption = { id: string; name: string };

export function CreateListForm({ users }: { users: OwnerOption[] }) {
  const router = useRouter();
  const [isPreview, setIsPreview] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [moviePreviews, setMoviePreviews] = useState<MoviePreview[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [exampleMovie, setExampleMovie] = useState<MovieCardData | null>(null);

  const form = useForm<FormFields>({
    resolver: zodResolver(createListFormSchema) as Resolver<FormFields>,
    defaultValues: {
      mode: 'open',
      name: '',
      description: '',
      letterboxdUrl: '',
      imgUrl: '',
      tags: '',
      ownerId: '',
      movies: '',
      exampleMovieId: '',
    },
  });
  const { isSubmitting } = form.formState;
  const mode = useWatch({ control: form.control, name: 'mode' });
  const ownerId = useWatch({ control: form.control, name: 'ownerId' });
  const descriptionLength = useWatch({ control: form.control, name: 'description' }).length;
  const ownerName = users.find((u) => u.id === ownerId)?.name;

  const handlePreview = async () => {
    const isValid = await form.trigger();
    if (!isValid) return;

    setIsLoading(true);
    setError(null);
    try {
      const formData = form.getValues();
      const movieIds = (formData.movies ?? '').split(',').map((id) => id.trim());
      const result = await previewMoviesAction(movieIds);
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      setMoviePreviews(result.previews);
      setIsPreview(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      // The call itself failed (network, deploy skew); action failures return above.
      Sentry.captureException(error);
      setError(CONNECTION_ERROR);
      toast.error(CONNECTION_ERROR);
    } finally {
      setIsLoading(false);
    }
  };

  const onSubmit = async (data: FormFields) => {
    setError(null);
    try {
      const result = await createListAction(data);
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      if (result.telegramFailed) {
        toast.warning('Lista creada, pero el anuncio de Telegram falló');
      } else {
        toast.success(
          data.mode === 'open'
            ? 'Lista abierta creada'
            : 'Lista cinematográfica creada'
        );
      }
      router.push('/lists');
    } catch (error) {
      // The call itself failed (network, deploy skew); action failures return above.
      Sentry.captureException(error);
      setError(CONNECTION_ERROR);
      toast.error(CONNECTION_ERROR);
    }
  };

  // --- PREVIEW STATE ---
  if (isPreview) {
    return (
      <div className="space-y-10">
        <header>
          <h2 className="text-2xl font-semibold tracking-tight text-white">
            Vista previa
          </h2>
          <p className="text-zinc-500 text-sm mt-1">
            Revisá la lista antes de publicar.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-zinc-900">
              <Image
                src={form.getValues('imgUrl')}
                alt="List preview"
                fill
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6">
                <h1 className="text-3xl md:text-4xl font-semibold tracking-tight text-white leading-tight">
                  {form.getValues('name')}
                </h1>
              </div>
            </div>

            <div className="bg-zinc-900 border border-border rounded-xl p-6 space-y-4">
              <p className="text-zinc-300 leading-relaxed">
                {form.getValues('description')}
              </p>
              <div className="flex flex-wrap gap-2">
                {form
                  .getValues('tags')
                  .split(',')
                  .map((tag, i) => (
                    <Badge
                      key={i}
                      variant="outline"
                      className="border-zinc-700 text-zinc-400"
                    >
                      #{tag.trim()}
                    </Badge>
                  ))}
              </div>
            </div>
          </div>

          {/* Sidebar Info */}
          <div className="space-y-6">
            <div className="bg-zinc-900 border border-border rounded-xl p-6">
              <h3 className="text-sm font-medium text-zinc-400 mb-4">
                Créditos
              </h3>
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-zinc-500">Pedido por</p>
                  <p className="text-white font-medium">
                    {ownerName}
                  </p>
                </div>
                <Separator className="bg-white/5" />
                <div>
                  <p className="text-xs text-zinc-500">Referencia</p>
                  <p className="text-yellow-500 text-xs truncate underline underline-offset-4 decoration-yellow-500/30">
                    {form.getValues('letterboxdUrl')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Movie Reel Section */}
        <section className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold tracking-tight flex items-center gap-2">
              <Film className="w-5 h-5 text-yellow-500" />
              Películas ({moviePreviews.length})
            </h3>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
            {moviePreviews.map((movie) => (
              <div key={movie.imdbId} className="group relative space-y-2">
                <div className="relative aspect-[2/3] overflow-hidden rounded-lg border border-border">
                  {movie.posterUrl && (
                    <AppImage
                      src={posterSrc(movie.posterUrl)}
                      alt={movie.title}
                      fill
                      className="object-cover"
                      sizes="(max-width: 640px) 50vw, 160px"
                    />
                  )}
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-medium text-zinc-100 truncate leading-tight">
                    {movie.title}
                  </p>
                  {distinctOriginalTitle(movie) && (
                    <p className="text-xs text-zinc-500 truncate">
                      {distinctOriginalTitle(movie)}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {error && (
          <div className="bg-red-950/50 border border-red-500/20 rounded-xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-red-400">
              <AlertCircle className="h-5 w-5" />
              <h3 className="font-medium text-sm">Error</h3>
            </div>
            <p className="text-red-300 text-sm">{error}</p>
          </div>
        )}

        <footer className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-20 flex gap-4 bg-zinc-950 p-4 rounded-xl border border-border">
          <Button
            variant="ghost"
            onClick={() => {
              setIsPreview(false);
              setError(null);
            }}
            disabled={isSubmitting}
            className="text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Volver a editar
          </Button>
          <Button
            className="flex-1 bg-white text-black hover:bg-yellow-500 font-semibold"
            onClick={form.handleSubmit(onSubmit)}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <>
                Publicar lista
                <CheckCircle2 className="ml-2 h-4 w-4" />
              </>
            )}
          </Button>
        </footer>
      </div>
    );
  }

  // --- FORM STATE ---
  return (
    <Form {...form}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === 'open') {
            void form.handleSubmit(onSubmit)();
          } else {
            void handlePreview();
          }
        }}
        className="max-w-4xl mx-auto space-y-12 pb-20"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <h2 className="text-3xl font-semibold tracking-tight text-white">
              Crear lista
            </h2>
            <p className="text-zinc-500 text-sm">
              {mode === 'open'
                ? 'Los socios agregan las películas. El dueño la revisa y la aprueba al cierre.'
                : 'Ingresá los detalles y los IDs de IMDB de las películas.'}
            </p>
          </div>
          <div
            className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-zinc-900 p-1"
            role="radiogroup"
            aria-label="Tipo de lista"
          >
            {(
              [
                ['open', 'Lista abierta'],
                ['complete', 'Lista completa'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                onClick={() => {
                  form.setValue('mode', value);
                  form.clearErrors();
                }}
                className={cn(
                  'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
                  mode === value
                    ? 'bg-yellow-500 text-black'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {error && (
            <div className="bg-red-950/50 border border-red-500/20 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-red-400">
                <AlertCircle className="h-5 w-5" />
                <h3 className="font-medium text-sm">Error</h3>
              </div>
              <p className="text-red-300 text-sm">{error}</p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-zinc-900 p-6 md:p-8 rounded-xl border border-border">
          <div className="space-y-6">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm text-zinc-400">
                    Título de la lista
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Ej: Noir de los 40s"
                      className="bg-zinc-950 border-border h-12"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm text-zinc-400">
                    Descripción
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Cuéntanos de qué trata esta selección..."
                      className="bg-zinc-950 border-border min-h-[120px]"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription
                    className={cn(
                      'text-xs',
                      descriptionLength > 2500 && 'text-destructive'
                    )}
                  >
                    {descriptionLength}/2500
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="space-y-6">
            <FormField
              control={form.control}
              name="imgUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm text-zinc-400">
                    Poster principal (URL)
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="https://..."
                      className="bg-zinc-950 border-border h-12"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    Imagen de cabecera para la lista.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="ownerId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm text-zinc-400">
                    Dueño de la lista
                  </FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger className="bg-zinc-950 border-border h-12">
                        <SelectValue placeholder="Elegí un socio" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {users.map((user) => (
                        <SelectItem key={user.id} value={user.id}>
                          {user.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription className="text-xs">
                    Quien tuvo la idea. Revisa y aprueba la lista al cierre.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>

        {/* Section 2: Metadata & Movies */}
        <div className="space-y-8 p-6 md:p-8 rounded-xl border border-border bg-zinc-900">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <FormField
              control={form.control}
              name="tags"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm text-zinc-400 flex items-center gap-2">
                    <Tag className="w-3 h-3" /> Etiquetas
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="terror, slasher, 80s"
                      className="bg-zinc-950 border-border h-12"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="letterboxdUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm text-zinc-400 flex items-center gap-2">
                    <LinkIcon className="w-3 h-3" /> Letterboxd Reference
                    {mode === 'open' && (
                      <span className="text-xs text-zinc-500">(opcional)</span>
                    )}
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="https://letterboxd.com/..."
                      className="bg-zinc-950 border-border h-12"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {mode === 'complete' ? (
            <FormField
              control={form.control}
              name="movies"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm text-zinc-400">
                    IDs de IMDB
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      placeholder="tt1234567, tt7654321..."
                      className="bg-zinc-950 border-border h-40 font-mono text-xs tracking-wider p-4"
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    Separa los IDs por comas.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-zinc-400">
                Película de ejemplo{' '}
                <span className="text-xs text-zinc-500">(opcional)</span>
              </p>
              <MovieSearch
                onSelect={(movie) => {
                  setExampleMovie(movie);
                  form.setValue('exampleMovieId', movie.imdbId);
                }}
              />
              {exampleMovie && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-zinc-950 p-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-zinc-800">
                      {exampleMovie.posterUrl ? (
                        <AppImage
                          src={posterSrc(exampleMovie.posterUrl, 'w185')}
                          alt={exampleMovie.title}
                          fill
                          className="object-cover"
                          sizes="40px"
                        />
                      ) : null}
                    </div>
                    <p className="truncate text-sm font-medium text-zinc-100">
                      {exampleMovie.title}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setExampleMovie(null);
                      form.setValue('exampleMovieId', '');
                    }}
                  >
                    Quitar
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-6 border-t border-border/60">
          <Button
            type="button"
            variant="ghost"
            className="text-zinc-500 hover:text-white"
            onClick={() => router.push('/lists')}
          >
            Descartar
          </Button>
          <Button
            type="submit"
            className="bg-yellow-500 text-black font-semibold px-8 h-11 hover:bg-yellow-400"
            disabled={isLoading || isSubmitting}
          >
            {isLoading || isSubmitting ? (
              <Loader2 className="h-5 w-5 animate-spin text-black" />
            ) : mode === 'open' ? (
              'Crear lista abierta'
            ) : (
              <>
                Vista previa
                <ArrowRight className="ml-2 h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}
