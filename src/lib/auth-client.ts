import { createAuthClient } from 'better-auth/react';
import { adminClient } from 'better-auth/client/plugins';
import { passkeyClient } from '@better-auth/passkey/client';

const authClient = createAuthClient({
  plugins: [adminClient(), passkeyClient()],
});

export const {
  signIn,
  signOut,
  signUp,
  passkey,
  useSession,
  requestPasswordReset,
  resetPassword,
} = authClient;
