import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { getTomorrowEvents } from '@/lib/api/telegram-events';
import { sendTelegramMessage, formatEventMessage } from '@/lib/utils/telegram';
import { validateCronAuth } from '@/lib/utils/cron-auth';
import { calculateAndSaveDailyRecommendation } from '@/lib/api/calculate-daily-recommendation';
import { getArgentinaDateKey } from '@/lib/utils/daily-recommendation';

function emptyRecommendation() {
  return {
    dateKey: null as string | null,
    success: false,
    type: null as string | null,
    created: false,
    error: null as string | null,
  };
}

export async function GET(request: NextRequest) {
  // Validate authorization
  const authError = validateCronAuth(request);
  if (authError) return authError;

  const results = {
    events: {
      success: false,
      eventsCount: 0,
      skipped: false,
      error: null as string | null,
    },
    recommendation: {
      success: false,
      error: null as string | null,
      today: emptyRecommendation(),
      tomorrow: emptyRecommendation(),
    },
  };

  // Handle events (existing functionality)
  try {
    const events = await getTomorrowEvents();
    if (events.length === 0) {
      results.events.success = true;
      results.events.skipped = true;
    } else {
      // Get tomorrow in UTC-3 timezone to match the events query
      const now = new Date();
      const utc3Millis = now.getTime() - 3 * 60 * 60 * 1000;
      const utc3Date = new Date(utc3Millis);

      // Get tomorrow's date components in UTC-3
      let year = utc3Date.getUTCFullYear();
      let month = utc3Date.getUTCMonth();
      let day = utc3Date.getUTCDate();

      // Add 1 day
      day += 1;
      const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      if (day > daysInMonth) {
        day = 1;
        month += 1;
        if (month > 11) {
          month = 0;
          year += 1;
        }
      }

      // Create a date object for formatting (using UTC since we've already adjusted)
      const tomorrowDate = new Date(Date.UTC(year, month, day));

      // Format the date (the date already represents tomorrow in UTC-3)
      const tomorrowFormatted = tomorrowDate.toLocaleDateString('es', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      });

      const message = formatEventMessage(
        events,
        `Eventos de mañana - ${tomorrowFormatted}`
      );
      await sendTelegramMessage(message);

      results.events.success = true;
      results.events.eventsCount = events.length;
    }
  } catch (error) {
    console.error('Daily events cron job failed:', error);
    results.events.error =
      error instanceof Error ? error.message : 'Unknown error';
  }

  // Make sure a recommendation exists for Argentina today and tomorrow.
  // Create-only, so a late or repeated run never changes what members saw.
  try {
    const now = new Date();
    const slots = [
      [results.recommendation.today, getArgentinaDateKey(now)],
      [results.recommendation.tomorrow, getArgentinaDateKey(now, 1)],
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
