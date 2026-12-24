import { env } from '@/env';
import { getArgentinaDateKey } from '@/lib/utils/daily-recommendation';
import { discordUrlFor } from '@/lib/discord/client';
import type { Event } from '@generated/prisma/client';

type TelegramReplyMarkup = {
  inline_keyboard: Array<
    Array<{ text: string; url?: string; callback_data?: string }>
  >;
};

// A hung text message fails, so its claim is released and it can be retried.
// Albums have no timeout: Telegram downloads the posters before answering, so a
// late answer may mean the album was posted.
const MESSAGE_TIMEOUT_MS = 10_000;

type CallTelegramOptions = {
  chatId?: string;
};

export type TelegramMessageResult = {
  message_id: number;
  chat?: { id: number };
};

type TelegramApiResponse<T = unknown> = {
  ok: boolean;
  description?: string;
  result?: T;
};

async function callTelegram<T = unknown>(
  method: string,
  payload: Record<string, unknown>,
  timeoutMs?: number
): Promise<TelegramApiResponse<T>> {
  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
  });

  const data = (await response.json()) as TelegramApiResponse<T>;

  if (!response.ok || !data.ok) {
    throw new Error(
      `Telegram API error (${method}): ${data.description ?? response.status}`
    );
  }

  return data;
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function getLtaTelegramChatId(): string {
  return env.TELEGRAM_LTA_CHAT_ID ?? env.TELEGRAM_CHAT_ID;
}

export function toTelegramPosterUrl(posterUrl: string): string | null {
  if (!posterUrl) return null;
  if (posterUrl.startsWith('http')) return posterUrl;
  return `https://image.tmdb.org/t/p/w500${posterUrl}`;
}

export async function sendTelegramMessage(
  message: string,
  options: {
    chatId?: string;
    replyMarkup?: TelegramReplyMarkup;
    replyToMessageId?: number;
  } = {}
) {
  try {
    return await callTelegram<TelegramMessageResult>(
      'sendMessage',
      {
        chat_id: options.chatId ?? env.TELEGRAM_CHAT_ID,
        text: message,
        parse_mode: 'HTML',
        ...(options.replyMarkup
          ? { reply_markup: options.replyMarkup }
          : {}),
        ...(options.replyToMessageId != null
          ? {
              reply_parameters: {
                message_id: options.replyToMessageId,
              },
            }
          : {}),
      },
      MESSAGE_TIMEOUT_MS
    );
  } catch (error) {
    console.error('Failed to send Telegram message:', error);
    throw error;
  }
}

export async function sendTelegramAlbum(
  photos: Array<{ url: string; caption?: string }>,
  options: CallTelegramOptions = {}
) {
  if (photos.length === 0) {
    throw new Error('sendTelegramAlbum requires at least one photo');
  }

  const media = photos.slice(0, 10).map((photo, index) => ({
    type: 'photo' as const,
    media: photo.url,
    ...(index === 0 && photo.caption
      ? { caption: photo.caption, parse_mode: 'HTML' as const }
      : {}),
  }));

  const chatId = options.chatId ?? getLtaTelegramChatId();

  try {
    return await callTelegram('sendMediaGroup', { chat_id: chatId, media });
  } catch (error) {
    if (error instanceof Error && UNREACHABLE_MEDIA_URL.test(error.message)) {
      // Telegram could not download one of the URLs (host blocks it, times
      // out, or the file is gone). Download them here and upload the bytes.
      console.warn(
        'Telegram could not fetch a photo URL; uploading the album instead:',
        error.message
      );
      try {
        return await uploadTelegramAlbum(photos.slice(0, 10), chatId);
      } catch (uploadError) {
        console.error('Failed to upload Telegram album:', uploadError);
        throw uploadError;
      }
    }
    console.error('Failed to send Telegram album:', error);
    throw error;
  }
}

const UNREACHABLE_MEDIA_URL =
  /WEBPAGE_|failed to get HTTP URL content|wrong file identifier\/HTTP URL/i;

const PHOTO_DOWNLOAD_TIMEOUT_MS = 8000;

async function downloadPhoto(url: string): Promise<Blob | null> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(PHOTO_DOWNLOAD_TIMEOUT_MS),
    });
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !type.startsWith('image/')) {
      console.warn(`Skipping album photo ${url}: ${response.status} ${type}`);
      return null;
    }
    return await response.blob();
  } catch (error) {
    console.warn(`Skipping album photo ${url}:`, error);
    return null;
  }
}

/**
 * Same album as sendTelegramAlbum, but the photos are downloaded here and sent
 * as multipart. Photos that cannot be downloaded are left out; the caption
 * moves to the first photo that remains.
 */
async function uploadTelegramAlbum(
  photos: Array<{ url: string; caption?: string }>,
  chatId: string
) {
  const caption = photos.find((photo) => photo.caption)?.caption;
  const blobs = (await Promise.all(photos.map((p) => downloadPhoto(p.url)))).filter(
    (blob): blob is Blob => blob !== null
  );

  if (blobs.length === 0) {
    throw new Error('No se pudo descargar ningún póster para Telegram');
  }

  if (blobs.length === 1) {
    // sendMediaGroup needs at least two items.
    return sendTelegramPhotoUpload(Buffer.from(await blobs[0].arrayBuffer()), {
      chatId,
      caption,
      filename: 'poster.jpg',
    });
  }

  const form = new FormData();
  form.append('chat_id', chatId);
  form.append(
    'media',
    JSON.stringify(
      blobs.map((_, index) => ({
        type: 'photo',
        media: `attach://photo${index}`,
        ...(index === 0 && caption ? { caption, parse_mode: 'HTML' } : {}),
      }))
    )
  );
  blobs.forEach((blob, index) => {
    form.append(`photo${index}`, blob, `poster${index}.jpg`);
  });

  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMediaGroup`;
  const response = await fetch(url, { method: 'POST', body: form });
  const data = (await response.json()) as TelegramApiResponse;

  if (!response.ok || !data.ok) {
    throw new Error(
      `Telegram API error (sendMediaGroup upload): ${data.description ?? response.status}`
    );
  }

  return data;
}

/**
 * Upload a local image buffer as a Telegram photo (multipart/form-data).
 */
export async function sendTelegramPhotoUpload(
  buffer: Buffer,
  options: {
    caption?: string;
    chatId?: string;
    replyToMessageId?: number;
    filename?: string;
  } = {}
) {
  const chatId = options.chatId ?? getLtaTelegramChatId();
  const form = new FormData();
  form.append('chat_id', chatId);
  form.append(
    'photo',
    new Blob([new Uint8Array(buffer)], { type: 'image/jpeg' }),
    options.filename ?? 'trivia.jpg'
  );
  if (options.caption) {
    form.append('caption', options.caption);
    form.append('parse_mode', 'HTML');
  }
  if (options.replyToMessageId != null) {
    form.append(
      'reply_parameters',
      JSON.stringify({ message_id: options.replyToMessageId })
    );
  }

  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      body: form,
    });
    const data = (await response.json()) as TelegramApiResponse<TelegramMessageResult>;

    if (!response.ok || !data.ok) {
      throw new Error(
        `Telegram API error (sendPhoto): ${data.description ?? response.status}`
      );
    }

    return data;
  } catch (error) {
    console.error('Failed to send Telegram photo upload:', error);
    throw error;
  }
}

export function formatEventMessage(events: Event[], title: string): string {
  if (events.length === 0) {
    return `📅 <b>${title}</b>\n\nNo hay eventos programados.`;
  }

  const eventList = events
    .map((event) => {
      const time = event.time ? formatArgentinaTime(event.time) : '';

      const icon = getEventIcon(event.type);
      const timeText = time ? ` ⏰ ${time}` : '';

      const description = escapeHtml(event.description || '');
      const link = discordLink(event);
      const linkText = link ? `${description ? '\n' : ''}${link}` : '';

      return `${icon} <b>${escapeHtml(event.title)}</b>${timeText}\n${description}${linkText}`;
    })
    .join('\n\n');

  return `📅 <b>${title}</b>\n\n${eventList}`;
}

/**
 * The reminder posted shortly before an event starts. It gives the clock time,
 * so it stays true when the post is late. "Hoy" only when the event is on the
 * same Argentina date as `now`.
 */
export function formatEventReminder(
  event: Pick<
    Event,
    'title' | 'description' | 'type' | 'discordSync' | 'discordEventId'
  > & { time: Date },
  now: Date
): string {
  const isToday = getArgentinaDateKey(event.time) === getArgentinaDateKey(now);
  const lines = [
    `⏰ ${isToday ? 'Hoy a las' : 'A las'} ${formatArgentinaTime(event.time)}`,
    `${getEventIcon(event.type)} <b>${escapeHtml(event.title)}</b>`,
  ];
  if (event.description) lines.push(escapeHtml(event.description));
  const link = discordLink(event);
  if (link) lines.push(link);

  return lines.join('\n');
}

/** The "Abrir en Discord" anchor of a synced event, or null. */
function discordLink(event: Parameters<typeof discordUrlFor>[0]): string | null {
  const url = discordUrlFor(event);
  return url ? `<a href="${escapeHtml(url)}">Abrir en Discord</a>` : null;
}

/** `HH:mm` (00:00 to 23:59) in Argentina. */
function formatArgentinaTime(date: Date): string {
  return new Date(date).toLocaleTimeString('es', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/Argentina/Buenos_Aires',
  });
}

function getEventIcon(type: Event['type']): string {
  const icons: Record<Event['type'], string> = {
    BIRTHDAY: '🎂',
    ANNIVERSARY: '💕',
    DISCORD: '💬',
    IN_PERSON: '👥',
    OTHER: '📌',
  };
  return icons[type] || '📌';
}
