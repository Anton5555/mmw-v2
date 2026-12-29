'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Clapperboard, Home, Menu, Star, Trophy, type LucideIcon } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { aboutItem, isNavItemActive, mobileTabItems, navItems } from '@/lib/nav-items';
import { WithPathname } from './with-pathname';

const tabIcons: Record<string, LucideIcon> = {
  '/home': Home,
  '/que-veo': Clapperboard,
  '/mam': Trophy,
  '/imdb-lta': Star,
};

const tabClass = (active: boolean) =>
  cn(
    'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
    active ? 'font-semibold text-primary' : 'text-muted-foreground hover:text-foreground',
  );

function TabLinks({ pathname }: { pathname: string | null }) {
  return mobileTabItems.map((item) => {
    const active = isNavItemActive(pathname, item.url);
    const Icon = tabIcons[item.url];
    return (
      <Link
        key={item.url}
        href={item.url}
        aria-current={active ? 'page' : undefined}
        className={tabClass(active)}
      >
        {Icon && <Icon className="size-5" aria-hidden />}
        {item.title}
      </Link>
    );
  });
}

function MoreTrigger({ pathname, open }: { pathname: string | null; open: boolean }) {
  const active = !mobileTabItems.some((item) => isNavItemActive(pathname, item.url)) &&
    [...navItems, aboutItem].some((item) => isNavItemActive(pathname, item.url));

  return (
    <SheetTrigger
      aria-haspopup="dialog"
      aria-expanded={open}
      className={tabClass(active)}
    >
      <Menu className="size-5" aria-hidden />
      Más
      {active && <span className="sr-only"> (sección actual)</span>}
    </SheetTrigger>
  );
}

function MenuLinks({ pathname, onSelect }: { pathname: string | null; onSelect: () => void }) {
  return [...navItems, aboutItem].map((item) => {
    const active = isNavItemActive(pathname, item.url);
    return (
      <Link
        key={item.url}
        href={item.url}
        onClick={onSelect}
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
  });
}

export function MobileTabBar() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <nav
      aria-label="Secciones"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-[#0a181b] pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] lg:hidden"
    >
      <WithPathname>
        {(pathname) => <TabLinks pathname={pathname} />}
      </WithPathname>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <WithPathname>
          {(pathname) => <MoreTrigger pathname={pathname} open={menuOpen} />}
        </WithPathname>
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
          <SheetDescription className="sr-only">Navegación principal</SheetDescription>
          <div className="flex flex-col py-2">
            <WithPathname>
              {(pathname) => (
                <MenuLinks pathname={pathname} onSelect={() => setMenuOpen(false)} />
              )}
            </WithPathname>
          </div>
        </SheetContent>
      </Sheet>
    </nav>
  );
}
