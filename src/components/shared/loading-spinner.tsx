'use client';

export function LoadingSpinner() {
  return (
    <div
      role="status"
      className="flex min-h-[60svh] animate-fade-in-delayed flex-col items-center justify-center gap-6"
    >
      <div className="size-8 rounded-full border-[3px] border-zinc-800 border-t-yellow-500 animate-spin-smooth" />
      <p className="text-sm text-muted-foreground">Cargando…</p>
    </div>
  );
}
