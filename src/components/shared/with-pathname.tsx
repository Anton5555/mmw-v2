'use client';

import { Suspense, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

type Render = (pathname: string | null) => ReactNode;

function Current({ children }: { children: Render }) {
  return children(usePathname());
}

/**
 * `usePathname` suspends while prerendering routes such as `/miembro/[slug]`.
 * The prerender gets the same markup with no pathname (nothing marked active).
 */
export function WithPathname({ children }: { children: Render }) {
  return (
    <Suspense fallback={children(null)}>
      <Current>{children}</Current>
    </Suspense>
  );
}
