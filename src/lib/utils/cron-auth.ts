import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { env } from '@/env';

export function validateCronAuth(request: NextRequest): NextResponse | null {
  const authHeader = Buffer.from(request.headers.get('Authorization') ?? '');
  const expectedAuth = Buffer.from(`Bearer ${env.CRON_SECRET}`);

  if (
    authHeader.length !== expectedAuth.length ||
    !timingSafeEqual(authHeader, expectedAuth)
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return null; // Authorization successful
}
