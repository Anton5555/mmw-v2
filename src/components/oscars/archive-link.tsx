import Link from 'next/link';

export function ArchiveLink() {
  return (
    <Link
      href="/oscars/archivo"
      className="inline-block text-sm text-zinc-400 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-primary"
    >
      Ediciones anteriores
    </Link>
  );
}
