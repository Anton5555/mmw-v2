import { betterAuth } from 'better-auth';
import { revalidateTag } from 'next/cache';
import { prisma } from '@/lib/db';
import { env } from '@/env';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { sendForgotPasswordEmail, sendVerificationEmail } from './utils/emails';
import { admin } from 'better-auth/plugins';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { assertVipAllowed, VIP_COOKIE } from '@/lib/vip';
import { assignUserSlugSafely } from '@/lib/users/slug';
import { getAuthBaseURL, getSocialProviders } from '@/lib/auth-config';

const IMAGE_BLOCKED_PATHS = new Set(['/update-user', '/sign-up/email']);

/**
 * Over HTTP, `/update-user` and `/sign-up/email` may not set `image`: the
 * profile action validates and uploads the avatar itself. Server-side
 * `auth.api.updateUser({ headers })` calls carry no `request`, so they keep working.
 */
export const blockClientImage = createAuthMiddleware(async (ctx) => {
  if (!IMAGE_BLOCKED_PATHS.has(ctx.path) || !ctx.request) return;
  if ((ctx.body as { image?: unknown } | undefined)?.image !== undefined) {
    throw new APIError('BAD_REQUEST', {
      message: 'La imagen solo se cambia desde el perfil.',
    });
  }
});

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: 'postgresql',
  }),
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerificationEmail({ to: user.email, url });
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    autoSignIn: true,
    sendResetPassword: async ({ user, url }) => {
      await sendForgotPasswordEmail({ to: user.email, url });
    },
  },
  session: {
    // Long sliding sessions so the installed app (PWA / TWA) feels like an
    // app: 90 days, pushed forward at most once a day while it is used.
    expiresIn: 60 * 60 * 24 * 90,
    updateAge: 60 * 60 * 24,
    // Serve session reads from a signed cookie for 5 minutes instead of the DB
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  socialProviders: getSocialProviders(process.env.VERCEL_ENV, {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    // Sign-in never creates users; only the sign-up flow passes requestSignUp
    disableImplicitSignUp: true,
    prompt: 'select_account' as const,
  }),
  user: {
    additionalFields: {
      // "Dónde verla" country. Read into the session; written only by the
      // profile server action (input: false keeps it out of /update-user).
      watchCountry: { type: 'string', required: false, input: false },
    },
  },
  account: {
    accountLinking: { enabled: true, trustedProviders: ['google'] },
  },
  databaseHooks: {
    user: {
      create: {
        // Single server-side VIP gate for email and Google sign-up
        before: async (user, ctx) => {
          assertVipAllowed(ctx);
          return { data: user };
        },
        after: async (user, ctx) => {
          ctx?.setCookie(VIP_COOKIE, '', { maxAge: 0, path: '/' });
          // Never fails sign-up: errors are only logged
          await assignUserSlugSafely(user);
          try {
            revalidateTag('members', { expire: 0 });
          } catch (error) {
            // The hourly cache life covers it; never fail sign-up
            console.error('[auth] Could not refresh the members cache:', error);
          }
        },
      },
    },
  },
  // Counters live in Postgres so serverless instances share them. Default
  // window/max apply everywhere; the credential endpoints get a stricter cap.
  rateLimit: {
    storage: 'database',
    customRules: {
      // Client session checks are not a brute-force target; skip the DB hit.
      '/get-session': false,
      '/sign-in/email': { window: 60, max: 5 },
      '/sign-up/email': { window: 60, max: 5 },
      '/request-password-reset': { window: 60, max: 5 },
      '/reset-password': { window: 60, max: 5 },
    },
  },
  hooks: { before: blockClientImage },
  secret: env.BETTER_AUTH_SECRET,
  baseURL: getAuthBaseURL(process.env.VERCEL_ENV, env.NEXT_PUBLIC_APP_URL),
  plugins: [admin()],
});
