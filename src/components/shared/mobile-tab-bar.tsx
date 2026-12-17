'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Clapperboard, Home, Menu, Star, Trophy, type LucideIcon } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { aboutItem, mobileTabItems, navItems } from '@/lib/nav-items';

const tabIcons: Record<string, LucideIcon> = {
  '/home': Home,
  '/que-veo': Clapperboard,
  '/mam': Trophy,
  '/imdb-lta': Star,
};

function isActive(pathname: string, url: string) {
  return pathname === url || pathname.startsWith(`${url}/`);
}

const tabClass = (active: boolean) =>
  cn(
    'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
    active ? 'font-semibold text-primary' : 'text-muted-foreground hover:text-foreground',
  );

export function MobileTabBar() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  const moreActive = !mobileTabItems.some((item) => isActive(pathname, item.url)) &&
    [...navItems, aboutItem].some((item) => isActive(pathname, item.url));

  return (
    <nav
      aria-label="Secciones"
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-[#0a181b] pr-[env(safe-area-inset-right,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] lg:hidden"
    >
      {mobileTabItems.map((item) => {
        const active = isActive(pathname, item.url);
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
      })}

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetTrigger
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          className={tabClass(moreActive)}
        >
          <Menu className="size-5" aria-hidden />
          Más
          {moreActive && <span className="sr-only"> (sección actual)</span>}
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
          <SheetDescription className="sr-only">Navegación principal</SheetDescription>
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
    </nav>
  );
}
