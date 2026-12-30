'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  User as UserIcon,
  Loader2,
  Camera,
  Save,
  Mail,
  ShieldCheck,
  Tv,
} from 'lucide-react';
import ReactCountryFlag from 'react-country-flag';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DEFAULT_WATCH_COUNTRY,
  isWatchCountry,
  watchCountryOptions,
} from '@/lib/watch-countries';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ProfileFormValues, profileFormSchema } from '@/lib/validations/users';
import { toast } from 'sonner';
import {
  AVATAR_ACCEPT,
  AVATAR_ERRORS,
  AVATAR_MAX_BYTES,
} from '@/lib/uploads/avatar';
import { updateUserAction } from '@/lib/actions/users/update-user';
import { runAction } from '@/lib/run-action';
import { User } from 'better-auth';
import { useWatch } from 'react-hook-form';
import { cn } from '@/lib/utils';
import { StreamingProvidersField } from '@/components/profile/streaming-providers-field';
import { PasskeysSection } from '@/components/profile/passkeys-section';

interface ProfileFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: User;
}

export default function ProfileForm({
  open,
  onOpenChange,
  user,
}: ProfileFormProps) {
  const [imagePreview, setImagePreview] = useState<string | null>(
    user?.image || null
  );

  const savedCountry = (user as User & { watchCountry?: string | null })
    ?.watchCountry;

  // Saved services are read from the database on open; saving waits for them.
  const [providersReady, setProvidersReady] = useState(false);

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      name: user?.name ?? '',
      email: user?.email ?? '',
      image: user?.image ?? null,
      watchCountry: isWatchCountry(savedCountry)
        ? savedCountry
        : DEFAULT_WATCH_COUNTRY,
      streamingProviderIds: [],
    },
  });

  const watchedCountry = useWatch({ control: form.control, name: 'watchCountry' });

  // Watch name for live preview
  const watchedName = useWatch({
    control: form.control,
    name: 'name',
  });

  const handleImageChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: { onChange: (value: File | string | null) => void }
  ) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > AVATAR_MAX_BYTES) {
        toast.error(AVATAR_ERRORS.size);
        return;
      }

      if (!AVATAR_ACCEPT.split(',').includes(file.type)) {
        toast.error(AVATAR_ERRORS.type);
        return;
      }

      field.onChange(file);
      const reader = new FileReader();
      reader.onloadend = () => setImagePreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const onSubmit = async (data: ProfileFormValues) => {
    const result = await runAction(updateUserAction(data), {
      success: 'Perfil actualizado.',
    });
    if (!result) return;
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl p-0 sm:p-0 bg-zinc-950 border-border shadow-2xl">
        <div className="flex flex-col md:min-h-[450px] md:flex-row">
          {/* LEFT PANEL: The "Studio Pass" Preview */}
          <div className="w-full md:w-5/12 bg-zinc-900/50 p-5 md:p-8 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-border/60">
            <div className="relative group">
              <Avatar className="size-24 md:size-32 rounded-2xl border-2 border-border shadow-2xl ring-offset-4 ring-offset-zinc-950 ring-2 ring-yellow-500/20">
                <AvatarImage
                  src={imagePreview ?? undefined}
                  className="object-cover"
                />
                <AvatarFallback className="text-3xl bg-zinc-800 text-zinc-400">
                  {user.name.substring(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>

              <label
                htmlFor="image-upload"
                className="absolute -bottom-2 -right-2 flex size-10 items-center justify-center bg-yellow-500 hover:bg-yellow-400 text-black rounded-xl cursor-pointer shadow-lg transition-transform duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:hover:scale-105 active:scale-95"
              >
                <Camera className="size-5" />
              </label>
            </div>

            <div className="mt-4 md:mt-6 w-full min-w-0 text-center space-y-1">
              <h3 className="text-xl font-bold tracking-tight text-white">
                {watchedName || 'Sin Nombre'}
              </h3>
              <div className="flex min-w-0 items-center justify-center gap-1.5 text-zinc-500">
                <Mail className="w-3 h-3 shrink-0" />
                <span className="min-w-0 truncate text-xs font-mono">{user.email}</span>
              </div>
            </div>

            <div className="mt-5 md:mt-8 w-full">
              <div className="rounded-xl border border-border/60 bg-black/20 p-4">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-black uppercase tracking-widest text-zinc-500">
                    {(user as User & { role?: string | null })?.role === 'ADMIN'
                      ? 'Admin'
                      : 'MAM Member'}
                  </span>
                  <ShieldCheck
                    className={cn(
                      'w-4 h-4',
                      (user as User & { role?: string | null })?.role ===
                        'ADMIN'
                        ? 'text-yellow-500'
                        : 'text-yellow-500/50'
                    )}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT PANEL: The Form Editor */}
          <div className="flex-1 p-5 md:p-8">
            <DialogHeader className="mb-6 md:mb-8 pr-8">
              <DialogTitle className="text-2xl font-black tracking-tighter uppercase italic">
                Editar Perfil
              </DialogTitle>
              <DialogDescription className="text-zinc-500">
                Ajusta tu información de identidad en la plataforma.
              </DialogDescription>
            </DialogHeader>

            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-6"
              >
                {/* Image Hidden Input (Triggered by label above) */}
                <FormField
                  control={form.control}
                  name="image"
                  render={({ field }) => (
                    <input
                      id="image-upload"
                      type="file"
                      className="hidden"
                      accept={AVATAR_ACCEPT}
                      onChange={(e) => handleImageChange(e, field)}
                    />
                  )}
                />

                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <FormLabel className="text-xs font-black uppercase tracking-widest text-zinc-500">
                        Nombre de Usuario
                      </FormLabel>
                      <div className="relative group">
                        <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-600 group-focus-within:text-yellow-500 transition-colors" />
                        <FormControl>
                          <Input
                            placeholder="Tu nombre"
                            className="pl-10 bg-zinc-900/50 border-border h-11 focus:border-yellow-500 transition-colors"
                            {...field}
                          />
                        </FormControl>
                      </div>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="watchCountry"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <FormLabel className="text-xs font-black uppercase tracking-widest text-zinc-500">
                        País para "Dónde verla"
                      </FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger className="h-11 bg-zinc-900/50 border-border focus:border-yellow-500">
                            <SelectValue placeholder="Elegí un país" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className="max-h-72">
                          {watchCountryOptions().map((country) => (
                            <SelectItem key={country.code} value={country.code}>
                              <span className="flex items-center gap-2">
                                <ReactCountryFlag
                                  countryCode={country.code}
                                  svg
                                  aria-hidden
                                  className="rounded-[2px] shadow-sm"
                                  style={{ width: '1.1rem', height: '0.8rem' }}
                                />
                                {country.name}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="flex items-start gap-1.5 text-xs text-zinc-500">
                        <Tv className="mt-0.5 size-3 shrink-0" />
                        Las plataformas de cada película se muestran para este
                        país. Si cambiás a un país nuevo, puede tardar un día en
                        completarse.
                      </p>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="streamingProviderIds"
                  render={({ field }) => (
                    <FormItem>
                      <StreamingProvidersField
                        country={watchedCountry}
                        usingDefaultCountry={!isWatchCountry(savedCountry)}
                        value={field.value}
                        onChange={field.onChange}
                        onReadyChange={setProvidersReady}
                      />
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />

                <div className="space-y-1.5">
                  <FormLabel className="text-xs font-black uppercase tracking-widest text-zinc-500 opacity-50">
                    Email Personal
                  </FormLabel>
                  <Input
                    value={user.email}
                    disabled
                    className="bg-zinc-950 border-border/60 text-zinc-700 h-11 cursor-not-allowed italic"
                  />
                  <p className="text-xs text-zinc-500">
                    El correo electrónico está vinculado a tu cuenta y no puede
                    cambiarse.
                  </p>
                </div>

                <PasskeysSection onSignedOut={() => onOpenChange(false)} />

                <div className="pt-4 flex gap-3">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => onOpenChange(false)}
                    className="flex-1 text-zinc-500 hover:text-white hover:bg-white/5"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    className="flex-2 bg-white text-black hover:bg-zinc-200 font-bold px-8 shadow-[0_0_20px_rgba(255,255,255,0.1)]"
                    disabled={form.formState.isSubmitting || !providersReady}
                  >
                    {form.formState.isSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        <Save className="w-4 h-4 mr-2" />
                        Guardar
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </Form>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
