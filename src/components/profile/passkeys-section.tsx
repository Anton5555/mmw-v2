'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { passkey, signOut } from '@/lib/auth-client';
import { detectDeviceName } from '@/lib/passkey-device';
import { isPasskeyCancel } from '@/lib/passkey-errors';
import { CONNECTION_ERROR } from '@/lib/run-action';
import { usePasskeySupport } from '@/lib/use-passkey-support';

const ADD_FAILED = 'No pudimos agregar la huella. Probá de nuevo.';
const DELETE_FAILED = 'No pudimos eliminar la huella. Probá de nuevo.';

interface SavedPasskey {
  id: string;
  name?: string | null;
  createdAt?: Date | string | null;
}

const addedOn = (date: Date | string) =>
  new Date(date).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

async function fetchPasskeys(): Promise<SavedPasskey[] | 'error'> {
  try {
    const { data } = await passkey.listUserPasskeys();
    return data ?? 'error';
  } catch {
    // No connection: offer to retry.
    return 'error';
  }
}

interface PasskeysSectionProps {
  /** Closes the profile dialog: the page keeps it mounted, hidden, after leaving. */
  onSignedOut: () => void;
}

/** Previews have no passkeys, as they have no Google sign-in. */
export function PasskeysSection(props: PasskeysSectionProps) {
  if (process.env.NEXT_PUBLIC_VERCEL_ENV === 'preview') return null;
  return <Passkeys {...props} />;
}

/** The member's passkeys. It saves on its own, without the form's "Guardar". */
function Passkeys({ onSignedOut }: PasskeysSectionProps) {
  const router = useRouter();
  const canAdd = usePasskeySupport();
  // null while the first load (or a retry) runs.
  const [list, setList] = useState<SavedPasskey[] | 'error' | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [oldSession, setOldSession] = useState(false);
  const [isAdding, startAdding] = useTransition();
  const [isDeleting, startDeleting] = useTransition();

  const reload = async () => setList(await fetchPasskeys());

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const next = await fetchPasskeys();
      if (!cancelled) setList(next);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const add = () =>
    startAdding(async () => {
      try {
        // Not `name`: it would replace the email in the device's passkey picker.
        const result = await passkey.addPasskey({
          context: detectDeviceName(navigator.userAgent, navigator.maxTouchPoints),
        });
        const error = result?.error;
        if (!error) {
          toast.success('Listo, ya podés entrar con tu huella.');
          await reload();
          return;
        }
        const code = 'code' in error ? String(error.code) : '';
        if (code === 'SESSION_NOT_FRESH') setOldSession(true);
        else if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
          toast.error('Este dispositivo ya está agregado.');
        } else if (!isPasskeyCancel(code)) toast.error(ADD_FAILED);
      } catch {
        toast.error(ADD_FAILED);
      }
    });

  const remove = (id: string) =>
    startDeleting(async () => {
      try {
        const { error } = await passkey.deletePasskey({ id });
        if (error) toast.error(DELETE_FAILED);
        else toast.success('Huella eliminada.');
      } catch {
        toast.error(DELETE_FAILED);
      }
      setConfirming(null);
      await reload();
    });

  const signInAgain = async () => {
    try {
      await signOut({
        fetchOptions: {
          // The proxy sends /sign-in back to /home while the session exists.
          onSuccess: () => {
            setOldSession(false);
            onSignedOut();
            router.push('/sign-in');
          },
          onError: () => {
            toast.error(CONNECTION_ERROR);
          },
        },
      });
    } catch {
      toast.error(CONNECTION_ERROR);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-black uppercase tracking-widest text-zinc-500">
        Huella o cara
      </p>
      <p className="text-xs text-zinc-500">
        Entrá sin contraseña con la huella, la cara o el PIN de tu dispositivo. Tu
        huella nunca sale de él.
      </p>

      {list === null ? (
        <Loader2 className="size-4 animate-spin text-zinc-600" aria-label="Cargando huellas" />
      ) : list === 'error' ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-xs text-red-400">
            No pudimos cargar tus huellas.
          </p>
          <Button
            type="button"
            variant="ghost"
            className="h-10 text-xs text-yellow-500"
            onClick={() => {
              setList(null);
              void reload();
            }}
          >
            Reintentar
          </Button>
        </div>
      ) : list.length === 0 ? (
        <p className="text-xs text-zinc-500">Todavía no agregaste ninguna.</p>
      ) : (
        <ul className="space-y-2">
          {list.map((saved) => (
            <li key={saved.id} className="rounded-lg border border-border/60 bg-zinc-900/50 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-zinc-200">{saved.name || 'Dispositivo'}</p>
                  {saved.createdAt && (
                    <p className="text-xs text-zinc-500">
                      Agregada el {addedOn(saved.createdAt)}
                    </p>
                  )}
                </div>
                {confirming !== saved.id && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-10 shrink-0 text-xs text-red-400 hover:bg-red-500/10 hover:text-red-400"
                    onClick={() => setConfirming(saved.id)}
                  >
                    Eliminar
                  </Button>
                )}
              </div>
              {confirming === saved.id && (
                <div role="group" aria-label="Confirmar eliminación" className="mt-2 space-y-2">
                  <p className="text-xs text-zinc-300">
                    ¿Eliminar esta huella? Ya no vas a poder entrar con ella.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      className="h-10 text-xs"
                      disabled={isDeleting}
                      onClick={() => remove(saved.id)}
                    >
                      Eliminar
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-10 text-xs"
                      disabled={isDeleting}
                      onClick={() => setConfirming(null)}
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {canAdd &&
        (oldSession ? (
          <div className="space-y-2">
            <p role="alert" className="text-xs text-yellow-500">
              Por seguridad, para agregar una huella tenés que haber iniciado sesión en
              las últimas 24 horas.
            </p>
            <Button type="button" variant="outline" className="h-11" onClick={signInAgain}>
              Volver a entrar
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={isAdding}
            onClick={add}
          >
            {isAdding && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Agregar este dispositivo
          </Button>
        ))}
    </div>
  );
}
