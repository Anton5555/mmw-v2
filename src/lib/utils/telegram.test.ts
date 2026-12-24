import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

vi.mock('@/env', () => ({
  env: {
    TELEGRAM_BOT_TOKEN: 'test-bot-token',
    TELEGRAM_CHAT_ID: 'chat-main',
    TELEGRAM_LTA_CHAT_ID: 'chat-lta',
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
  },
}));

import {
  escapeHtml,
  formatEventMessage,
  getLtaTelegramChatId,
  sendTelegramAlbum,
  sendTelegramMessage,
  sendTelegramPhotoUpload,
  toTelegramPosterUrl,
} from './telegram';

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, result: { message_id: 42 } }),
  });
});

describe('telegram helpers', () => {
  it('escapes HTML for Telegram parse_mode', () => {
    expect(escapeHtml('A & B <C> "D"')).toBe('A &amp; B &lt;C&gt; &quot;D&quot;');
  });

  it('prefers TELEGRAM_LTA_CHAT_ID when set', () => {
    expect(getLtaTelegramChatId()).toBe('chat-lta');
  });

  it('builds TMDB poster URLs', () => {
    expect(toTelegramPosterUrl('/abc.jpg')).toBe(
      'https://image.tmdb.org/t/p/w500/abc.jpg'
    );
    expect(toTelegramPosterUrl('https://cdn.example/p.jpg')).toBe(
      'https://cdn.example/p.jpg'
    );
    expect(toTelegramPosterUrl('')).toBeNull();
  });

  it('sendTelegramMessage posts to sendMessage with optional markup', async () => {
    await sendTelegramMessage('hola', {
      chatId: 'chat-lta',
      replyMarkup: {
        inline_keyboard: [[{ text: 'Votar', url: 'https://example.com' }]],
      },
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/sendMessage');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      chat_id: 'chat-lta',
      text: 'hola',
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[{ text: 'Votar', url: 'https://example.com' }]],
      },
    });
  });

  it('sendTelegramAlbum posts a media group with caption on the first photo', async () => {
    await sendTelegramAlbum([
      { url: 'https://img/1.jpg', caption: 'Lote' },
      { url: 'https://img/2.jpg' },
    ]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/sendMediaGroup');
    const body = JSON.parse(init.body as string);
    expect(body.chat_id).toBe('chat-lta');
    expect(body.media).toEqual([
      {
        type: 'photo',
        media: 'https://img/1.jpg',
        caption: 'Lote',
        parse_mode: 'HTML',
      },
      { type: 'photo', media: 'https://img/2.jpg' },
    ]);
  });

  it('sendTelegramAlbum uploads the posters when Telegram cannot fetch a URL', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const image = () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'image/jpeg' }),
      blob: async () => new Blob(['jpeg'], { type: 'image/jpeg' }),
    });
    fetchMock
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          ok: false,
          description:
            'Bad Request: failed to send message #2 with the error message "WEBPAGE_CURL_FAILED"',
        }),
      })
      .mockResolvedValueOnce(image())
      .mockRejectedValueOnce(new Error('connect ETIMEDOUT'))
      .mockResolvedValueOnce(image())
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true, result: [] }),
      });

    await sendTelegramAlbum([
      { url: 'https://img/1.jpg', caption: 'Lote' },
      { url: 'https://img/2.jpg' },
      { url: 'https://img/3.jpg' },
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(5);
    const [url, init] = fetchMock.mock.calls[4] as [string, RequestInit];
    expect(url).toContain('/sendMediaGroup');
    const form = init.body as FormData;
    expect(form.get('chat_id')).toBe('chat-lta');
    expect(JSON.parse(form.get('media') as string)).toEqual([
      {
        type: 'photo',
        media: 'attach://photo0',
        caption: 'Lote',
        parse_mode: 'HTML',
      },
      { type: 'photo', media: 'attach://photo1' },
    ]);
    expect(form.get('photo0')).toBeInstanceOf(Blob);
    expect(form.get('photo1')).toBeInstanceOf(Blob);
    expect(form.get('photo2')).toBeNull();
  });

  it('sendTelegramAlbum does not retry other Telegram errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ ok: false, description: 'Forbidden: bot was kicked' }),
    });
    await expect(
      sendTelegramAlbum([{ url: 'https://img/1.jpg' }, { url: 'https://img/2.jpg' }])
    ).rejects.toThrow('bot was kicked');
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('sendTelegramMessage can reply to another message', async () => {
    await sendTelegramMessage('pista', {
      chatId: 'chat-lta',
      replyToMessageId: 7,
    });
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string
    );
    expect(body.reply_parameters).toEqual({ message_id: 7 });
  });

  it('sendTelegramPhotoUpload posts multipart with optional reply', async () => {
    const result = await sendTelegramPhotoUpload(Buffer.from('jpeg-bytes'), {
      caption: 'Trivia',
      replyToMessageId: 11,
      chatId: 'chat-lta',
    });
    expect(result.result?.message_id).toBe(42);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/sendPhoto');
    expect(init.body).toBeInstanceOf(FormData);
    const form = init.body as FormData;
    expect(form.get('chat_id')).toBe('chat-lta');
    expect(form.get('caption')).toBe('Trivia');
    expect(form.get('reply_parameters')).toBe(
      JSON.stringify({ message_id: 11 })
    );
    expect(form.get('photo')).toBeInstanceOf(Blob);
  });
});

describe('formatEventMessage', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const event = (over: Partial<Parameters<typeof formatEventMessage>[0][number]>) =>
    ({ title: 'Cine', description: null, type: 'OTHER', time: null, ...over }) as Parameters<
      typeof formatEventMessage
    >[0][number];

  it('prints times in Argentina time, whatever the server zone', () => {
    vi.stubEnv('TZ', 'UTC'); // Vercel runs in UTC
    const message = formatEventMessage(
      [event({ time: new Date('2026-03-05T00:00:00Z') })],
      'Eventos'
    );
    expect(message).toContain('\u23f0 21:00');
  });

  it('escapes HTML in the title and description', () => {
    const message = formatEventMessage(
      [event({ title: 'Tom & <Jerry>', description: 'a < b > c & d' })],
      'Eventos'
    );
    expect(message).toContain('<b>Tom &amp; &lt;Jerry&gt;</b>');
    expect(message).toContain('a &lt; b &gt; c &amp; d');
    expect(message).not.toContain('<Jerry>');
  });
});
