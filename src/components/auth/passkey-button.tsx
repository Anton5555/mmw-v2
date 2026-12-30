'use client';

import { useEffect, useEffectEvent, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Fingerprint, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { signIn } from '@/lib/auth-client';
import { isPasskeyCancel } from '@/lib/passkey-errors';

const GONE = 'Esa huella ya no está registrada. Entrá con tu email o con Google.';
const FAILED = 'No pudimos entrar con tu huella. Probá de nuevo.';

/**
 * One passkey sign-in: the button's prompt, or the offer in the email field's
 * autofill (`autoFill`). `message` is null when there is nothing to say.
 */
async function attempt(
  autoFill: boolean,
  retry = !autoFill
): Promise<{ ok: true } | { ok: false; message: string | null }> {
  // True once a passkey was picked and sent: from then on a failure is real.
  // Before that it is a cancelled or aborted prompt, or a background request.
  let sent = false;
  // The autofill offer was not asked for, so it fails quietly until then.
  const quiet = () => autoFill && !sent;
  try {
    const { error } = await signIn.passkey({
      autoFill,
      fetchOptions: {
        onRequest: () => {
          sent = true;
        },
      },
    });
    if (!error) return { ok: true };

    const code = 'code' in error ? String(error.code) : '';
    // The autofill offer's prompt can start after the button's and abort it.
    if (retry && !sent && code === 'ERROR_CEREMONY_ABORTED') return attempt(false, false);
    if (quiet() || (!sent && isPasskeyCancel(code))) return { ok: false, message: null };
    return { ok: false, message: code === 'PASSKEY_NOT_FOUND' ? GONE : FAILED };
  } catch {
    return { ok: false, message: quiet() ? null : FAILED };
  }
}

/** Shown only where the browser supports passkeys and the app has them. */
export function PasskeyButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const finish = (result: Awaited<ReturnType<typeof attempt>>) => {
    if (result.ok) router.push('/home');
    else if (result.message) toast.error(result.message);
  };
  const finishAutofill = useEffectEvent(finish);

  useEffect(() => {
    // False after unmounting, and in the first of strict mode's two runs.
    let active = true;
    const offer = async () => {
      const available =
        await window.PublicKeyCredential.isConditionalMediationAvailable?.();
      if (!available || !active) return;
      const result = await attempt(true);
      if (active) finishAutofill(result);
    };
    void offer();
    return () => {
      active = false;
    };
  }, []);

  return (
    <Button
      type="button"
      variant="outline"
      disabled={isPending}
      onClick={() => startTransition(async () => finish(await attempt(false)))}
      className="w-full h-11 bg-transparent border-border text-white hover:bg-white/5 hover:text-white rounded-lg"
    >
      {isPending ? (
        <Loader2 className="animate-spin h-5 w-5" aria-label="Entrando" />
      ) : (
        <>
          <Fingerprint className="h-4 w-4" aria-hidden />
          Entrar con huella
        </>
      )}
    </Button>
  );
}
