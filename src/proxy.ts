import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';
import { BOARD_ENABLED } from '@/lib/config/features';

// Add routes that don't require authentication
const publicRoutes = [
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password',
  '/api/auth/verify-email',
];

// Public for everyone (including signed-in users); needed for Google OAuth brand URLs
const alwaysPublicRoutes = ['/privacy', '/terms'];

// Add routes that are always public (like images, etc).
// The installed app (PWA / Android TWA) needs the manifest, icons, service
// worker, offline page and Digital Asset Links without a session cookie.
const staticRoutes = [
  '/logo.png',
  '/manifest.webmanifest',
  '/icons/',
  '/brand/',
  '/apple-icon',
  '/sw.js',
  '/offline.html',
  '/.well-known/',
];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow static routes
  if (staticRoutes.some((route) => pathname.startsWith(route))) {
    return NextResponse.next();
  }

  // Board is disabled
  if (
    !BOARD_ENABLED &&
    (pathname === '/board' || pathname.startsWith('/board/'))
  ) {
    return NextResponse.redirect(new URL('/home', request.url));
  }

  // Check if the route is public
  const isPublicRoute = publicRoutes.some((route) =>
    pathname.startsWith(route),
  );
  const isAlwaysPublic = alwaysPublicRoutes.some((route) =>
    pathname.startsWith(route),
  );

  // Optimistic check only: the cookie's presence is not proof of a valid
  // session. Pages and actions must still validate with auth.api.getSession.
  const session = getSessionCookie(request);

  // Handle root path
  if (pathname === '/') {
    return session
      ? NextResponse.redirect(new URL('/home', request.url))
      : NextResponse.redirect(new URL('/sign-in', request.url));
  }

  if (isAlwaysPublic) {
    return NextResponse.next();
  }

  // If it's a public route, allow access without session check
  if (isPublicRoute) {
    // Optional: Redirect authenticated users trying to access auth pages back to home
    if (session) {
      return NextResponse.redirect(new URL('/home', request.url));
    }
    return NextResponse.next();
  }

  // If the user is not authenticated and trying to access a protected route
  if (!session) {
    return NextResponse.redirect(new URL('/sign-in', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
