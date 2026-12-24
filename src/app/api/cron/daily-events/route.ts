import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { env } from '@/env';
import { getTomorrowEvents } from '@/lib/api/telegram-events';
import { sendClaimed } from '@/lib/api/telegram-claims';
import { formatEventMessage } from '@/lib/utils/telegram';
import { logBackgroundTelegramError } from '@/lib/utils/telegram-error';
import { validateCronAuth } from '@/lib/utils/cron-auth';
import { calculateAndSaveDailyRecommendation } from '@/lib/api/calculate-daily-recommendation';
import {
  dateKeyToUTCDate,
  getArgentinaDateKey,
} from '@/lib/utils/daily-recommendation';

// The function must outlive hung sends, so a claim is always released.
export const maxDuration = 60;

function emptyRecommendation() {
  return {
    dateKey: null as string | null,
    success: false,
    type: null as string | null,
    created: false,
    error: null as string | null,
  };
}

// Thrown inside the Sentry monitor so a 500 result marks the check-in failed;
// the route still returns the same response.
class CronJobFailed extends Error {
  constructor(readonly response: NextResponse) {
    super('Daily events cron job reported failure');
  }
}

export async function GET(request: NextRequest) {
  // Validate authorization (before the monitor, so unauthorized calls do not
  // create check-ins)
  const authError = validateCronAuth(request);
  if (authError) return authError;

  // cron-job.org only calls production. A manual call on a preview would
  // create a `preview` monitor environment that then reports a missed run
  // every day, so only production sends check-ins.
  if (process.env.VERCEL_ENV !== 'production') return runDailyEvents();

  try {
    // Matches the cron-job.org job: 22:00, and 22:20 as the retry.
    return await Sentry.withMonitor(
      'daily-events',
      async () => {
        const response = await runDailyEvents();
        if (!response.ok) throw new CronJobFailed(response);
        return response;
      },
      {
        schedule: { type: 'crontab', value: '0,20 22 * * *' },
        timezone: 'America/Argentina/Buenos_Aires',
        checkinMargin: 10,
        maxRuntime: 5,
        failureIssueThreshold: 1,
        recoveryThreshold: 1,
      },
    );
  } catch (error) {
    if (error instanceof CronJobFailed) return error.response;
    throw error;
  }
}

async function runDailyEvents() {
  const results = {
    events: {
      success: false,
      eventsCount: 0,
      skipped: false,
      alreadySent: false,
      error: null as string | null,
    },
    recommendation: {
      success: false,
      error: null as string | null,
      today: emptyRecommendation(),
      tomorrow: emptyRecommendation(),
    },
  };

  // Read the clock once, so every date in this run agrees.
  const now = new Date();
  const tomorrowKey = getArgentinaDateKey(now, 1);

  // Announce tomorrow's events, once per event date.
  try {
    const events = await getTomorrowEvents(tomorrowKey);
    if (events.length === 0) {
      results.events.success = true;
      results.events.skipped = true;
    } else {
      const tomorrowFormatted = dateKeyToUTCDate(tomorrowKey).toLocaleDateString(
        'es',
        {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          timeZone: 'UTC',
        }
      );

      const message = formatEventMessage(
        events,
        `Eventos de mañana - ${tomorrowFormatted}`
      );
      const sent = await sendClaimed(
        env.TELEGRAM_CHAT_ID,
        `events:${tomorrowKey}`,
        message
      );

      results.events.success = true;
      results.events.alreadySent = !sent;
      results.events.eventsCount = events.length;
    }
  } catch (error) {
    logBackgroundTelegramError('Daily events cron job failed:', error);
    results.events.error =
      error instanceof Error ? error.message : 'Unknown error';
  }

  // Make sure a recommendation exists for Argentina today and tomorrow.
  // Create-only, so a late or repeated run never changes what members saw.
  try {
    const slots = [
      [results.recommendation.today, getArgentinaDateKey(now)],
      [results.recommendation.tomorrow, tomorrowKey],
    ] as const;
    let anyCreated = false;

    for (const [slot, dateKey] of slots) {
      slot.dateKey = dateKey;
      try {
        const result = await calculateAndSaveDailyRecommendation(dateKey);
        slot.success = result.success;
        slot.type = result.type || null;
        slot.created = result.created ?? false;
        slot.error = result.error || null;
        anyCreated ||= slot.created;
      } catch (error) {
        console.error('Daily recommendation cron job failed:', error);
        slot.error = error instanceof Error ? error.message : 'Unknown error';
      }
    }

    // A fallback result may be cached under today's key; drop it now.
    if (anyCreated) revalidateTag('daily-recommendation', { expire: 0 });

    results.recommendation.success =
      results.recommendation.today.success && results.recommendation.tomorrow.success;
    results.recommendation.error =
      results.recommendation.today.error || results.recommendation.tomorrow.error;
  } catch (error) {
    console.error('Daily recommendation cron job failed:', error);
    results.recommendation.error =
      error instanceof Error ? error.message : 'Unknown error';
  }

  // Return combined results
  const allSuccess = results.events.success && results.recommendation.success;
  return NextResponse.json(
    {
      success: allSuccess,
      events: results.events,
      recommendation: results.recommendation,
    },
    { status: allSuccess ? 200 : 500 }
  );
}
