'use client';

import { useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, Search } from 'lucide-react';
import type { User } from 'better-auth';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { aboutItem, navItems } from '@/lib/nav-items';
import { isMac, useOpenMovieSearch } from '@/components/movie/movie-search-palette';
import { NavUser } from './nav-user';

const subscribeNever = () => () => {};

function isActive(pathname: string, url: string) {
  return pathname === url || pathname.startsWith(`${url}/`);
}

export function TopNav({ user }: { user: User }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const openSearch = useOpenMovieSearch();
  // Mac is detected after mount so the server and first client render agree.
  const mac = useSyncExternalStore(subscribeNever, isMac, () => false);

  const desktopLink = (item: { title: string; url: string }) => {
    const active = isActive(pathname, item.url);
    return (
      <Link
        key={item.url}
        href={item.url}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex h-full items-center px-4 text-[15px] transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
          active
            ? 'font-semibold text-foreground shadow-[inset_0_-4px_0_hsl(var(--primary))]'
            : 'text-muted-foreground hover:text-foreground',
        )}
      >
        {item.title}
      </Link>
    );
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-[#0a181b] pt-[env(safe-area-inset-top,0px)] pr-[env(safe-area-inset-right,0px)] pl-[env(safe-area-inset-left,0px)]">
      <nav aria-label="Principal" className="flex h-14 items-stretch">
        <Link
          href="/home"
          aria-label="El VIP de MM, ir al inicio"
          className="flex items-center px-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        >
          <Image
            src="/brand/logo.png"
            alt="El VIP de MM"
            width={133}
            height={40}
            priority
            className="hidden h-10 w-auto min-[360px]:block"
          />
          <Image
            src="/brand/mark.png"
            alt="El VIP de MM"
            width={40}
            height={40}
            className="size-10 min-[360px]:hidden"
          />
        </Link>

        <div className="hidden h-full items-stretch lg:flex">
          {navItems.map(desktopLink)}
        </div>

        <div className="ml-auto hidden h-full items-stretch lg:flex">
          {desktopLink(aboutItem)}
        </div>

        <div className="ml-auto flex items-center gap-1 pr-2 lg:ml-0 lg:pl-2">
          <button
            type="button"
            onClick={openSearch}
            aria-label="Buscar (Ctrl+K)"
            className="flex size-10 items-center justify-center text-foreground hover:bg-accent active:bg-accent focus-visible:outline-2 focus-visible:outline-primary lg:hidden"
          >
            <Search className="size-5" />
          </button>
          <button
            type="button"
            onClick={openSearch}
            aria-label="Buscar (Ctrl+K)"
            className="hidden h-9 items-center gap-2 rounded-md border border-border px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary lg:flex"
          >
            <Search className="size-4" />
            <span className="whitespace-nowrap">Buscar…</span>
            <kbd className="ml-2 shrink-0 whitespace-nowrap rounded-sm border border-border bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground">
              {mac ? '⌘K' : 'Ctrl K'}
            </kbd>
          </button>

          <NavUser user={user} />

          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger
              aria-label="Abrir menú"
              className="flex size-11 items-center justify-center text-foreground hover:bg-accent active:bg-accent focus-visible:outline-2 focus-visible:outline-primary lg:hidden"
            >
              <Menu className="size-6" />
            </SheetTrigger>
            <SheetContent side="left" className="w-72 border-border bg-background p-0">
              <SheetTitle className="flex h-14 items-center bg-[#0a181b] px-5">
                <Image
                  src="/brand/logo.png"
                  alt="El VIP de MM"
                  width={133}
                  height={40}
                  className="h-10 w-auto"
                />
              </SheetTitle>
              <SheetDescription className="sr-only">
                Navegación principal
              </SheetDescription>
              <div className="flex flex-col py-2">
                {[...navItems, aboutItem].map((item) => {
                  const active = isActive(pathname, item.url);
                  return (
                    <Link
                      key={item.url}
                      href={item.url}
                      onClick={() => setMenuOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'px-5 py-3 text-base',
                        active
                          ? 'bg-accent font-semibold text-foreground shadow-[inset_4px_0_0_hsl(var(--primary))]'
                          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                      )}
                    >
                      {item.title}
                    </Link>
                  );
                })}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </header>
  );
}
