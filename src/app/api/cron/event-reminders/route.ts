import { NextRequest, NextResponse } from 'next/server';
import { env } from '@/env';
import { getEventsToRemind } from '@/lib/api/telegram-events';
import { sendClaimed } from '@/lib/api/telegram-claims';
import { formatEventReminder } from '@/lib/utils/telegram';
import { logBackgroundTelegramError } from '@/lib/utils/telegram-error';
import { validateCronAuth } from '@/lib/utils/cron-auth';

// The function must outlive hung sends, so a claim is always released.
export const maxDuration = 60;

// No Sentry cron monitor: at one call every 5 minutes it would add too many
// check-ins. Send failures reach Sentry, and cron-job.org reports a 500.
export async function GET(request: NextRequest) {
  const authError = validateCronAuth(request);
  if (authError) return authError;

  // Read the clock once, so the query and the messages agree.
  const now = new Date();
  const events = await getEventsToRemind(now);
  const results = { found: events.length, sent: 0, alreadySent: 0, failed: 0 };

  for (const event of events) {
    try {
      // The start time is in the key, so a rescheduled event is reminded again.
      const sent = await sendClaimed(
        env.TELEGRAM_CHAT_ID,
        `event-reminder:${event.id}:${event.time.toISOString()}`,
        formatEventReminder(event, now)
      );
      if (sent) results.sent += 1;
      else results.alreadySent += 1;
    } catch (error) {
      logBackgroundTelegramError('Event reminder failed:', error);
      results.failed += 1;
    }
  }

  const success = results.failed === 0;
  return NextResponse.json(
    { success, ...results },
    { status: success ? 200 : 500 }
  );
}
