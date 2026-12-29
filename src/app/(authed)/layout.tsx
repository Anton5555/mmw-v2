import { Suspense } from 'react';
import { TopNav } from '@/components/shared/top-nav';
import { BreadcrumbsNav } from '@/components/shared/breadcrumbs-nav';
import { BreadcrumbProvider } from '@/lib/contexts/breadcrumb-context';
import { FilmSlateProvider } from '@/lib/contexts/film-slate-context';
import { FilmSlateWrapper } from '@/components/shared/film-slate-wrapper';
import { MovieSearchProvider } from '@/components/movie/movie-search-palette';
import { MovieSheetHost } from '@/components/movie/movie-sheet-host';
import { MovieSheetProvider } from '@/components/movie/movie-sheet-context';
import { LoadingSpinner } from '@/components/shared/loading-spinner';
import { MobileTabBar } from '@/components/shared/mobile-tab-bar';
import { NavAccount, NavAccountPlaceholder } from './_components/nav-account';
import { SessionGate } from './_components/session-gate';

// Everything outside the two boundaries is prerendered and sent before the
// session is known, so it must be the same for everyone.
const Layout = ({ children }: { children: React.ReactNode }) => {
  return (
    <MovieSearchProvider>
      <div className="flex min-h-svh min-w-0 flex-col">
        <TopNav
          account={
            <Suspense fallback={<NavAccountPlaceholder />}>
              <NavAccount />
            </Suspense>
          }
        />

        <div className="mb-8 min-w-0 flex-1 pb-[calc(56px+env(safe-area-inset-bottom,0px))] lg:pb-[env(safe-area-inset-bottom,0px)]">
          <Suspense fallback={<LoadingSpinner />}>
            <SessionGate>
              <BreadcrumbProvider>
                <FilmSlateProvider>
                  <FilmSlateWrapper />
                  <BreadcrumbsNav />
                  <MovieSheetProvider>
                    {children}
                    <MovieSheetHost />
                  </MovieSheetProvider>
                </FilmSlateProvider>
              </BreadcrumbProvider>
            </SessionGate>
          </Suspense>
        </div>
        <MobileTabBar />
      </div>
    </MovieSearchProvider>
  );
};

export default Layout;
