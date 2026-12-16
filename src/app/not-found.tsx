import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background px-4 text-center text-foreground">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          No encontramos esta página
        </h1>
        <p className="text-muted-foreground">
          Puede que el link esté mal o que la página ya no exista.
        </p>
      </div>
      <Button asChild>
        <Link href="/home">Volver al inicio</Link>
      </Button>
    </div>
  );
}
