'use client';

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { WithPathname } from './with-pathname';

/** Calls `arrive` in the commit that brings a new pathname, before paint. */
function OnNewPath({
  pathname,
  arrive,
}: {
  pathname: string | null;
  arrive: () => void;
}) {
  const onPath = useEffectEvent((_pathname: string | null) => arrive());
  useLayoutEffect(() => onPath(pathname), [pathname]);
  return null;
}

/**
 * Fades a section's pages in after a tap on its tab row, and at no other time:
 * any other click, a key press or a history step drops the mark that the CSS
 * fades on. Not a view transition: what it captures cannot be tapped.
 */
export function SectionTransition({ children }: { children: ReactNode }) {
  const [switching, setSwitching] = useState(false);
  const tappedRef = useRef(false);
  const sectionRef = useRef<HTMLDivElement>(null);

  const arrive = () => {
    if (!tappedRef.current) return;
    tappedRef.current = false;
    setSwitching(true);
  };

  // On the document: the top bar, the tab bar and the movie sheet are outside
  // the section. The cleanup also runs when a cached route is hidden.
  useEffect(() => {
    const stop = () => {
      tappedRef.current = false;
      setSwitching(false);
    };
    const onClick = (event: MouseEvent) => {
      stop();
      const link = (event.target as Element).closest<HTMLAnchorElement>(
        '[data-tab-nav] a'
      );
      const opensElsewhere =
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
      tappedRef.current =
        !opensElsewhere &&
        link !== null &&
        !!sectionRef.current?.contains(link) &&
        link.pathname !== window.location.pathname;
    };

    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', stop, true);
    window.addEventListener('popstate', stop);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', stop, true);
      window.removeEventListener('popstate', stop);
      stop();
    };
  }, []);

  return (
    <div
      ref={sectionRef}
      className="contents"
      data-tab-switching={switching ? '' : undefined}
    >
      <WithPathname>
        {(pathname) => <OnNewPath pathname={pathname} arrive={arrive} />}
      </WithPathname>
      {children}
    </div>
  );
}
