'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';

// Tags browser errors with the member id only (never email or name), so an
// issue shows how many members it hit.
export function SentryUser({ id }: { id: string }) {
  useEffect(() => {
    Sentry.setUser({ id });
    return () => {
      Sentry.setUser(null);
    };
  }, [id]);

  return null;
}
