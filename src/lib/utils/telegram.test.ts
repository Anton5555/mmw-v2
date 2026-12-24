import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

vi.mock('@/env', () => ({
  env: {
    TELEGRAM_BOT_TOKEN: 'test-bot-token',
    TELEGRAM_CHAT_ID: 'chat-main',
    TELEGRAM_LTA_CHAT_ID: 'chat-lta',
    DISCORD_BOT_TOKEN: 'test-discord-token',
    DISCORD_GUILD_ID: 'guild',
    DISCORD_VOICE_CHANNEL_ID: 'voice',
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
  },
}));

import {
  escapeHtml,
  formatEventMessage,
  formatEventReminder,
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

  it('sendTelegramMessage gives its call an abort signal', async () => {
    const signal = new AbortController().signal;
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(signal);
    await sendTelegramMessage('hola');
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].signal).toBe(signal);
    timeout.mockRestore();
  });

  it('sendTelegramAlbum has no abort signal, since Telegram fetches the posters first', async () => {
    await sendTelegramAlbum([
      { url: 'https://img/1.jpg' },
      { url: 'https://img/2.jpg' },
    ]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/sendMediaGroup');
    expect(init.signal).toBeUndefined();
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

describe('formatEventReminder', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const event = (over: Partial<Parameters<typeof formatEventReminder>[0]> = {}) => ({
    title: 'Noche de Discord',
    description: 'Vemos Ronin',
    type: 'DISCORD' as const,
    time: new Date('2026-03-06T00:00:00Z'), // 21:00 on 5 March in Argentina
    discordSync: false,
    discordEventId: null as string | null,
    ...over,
  });
  const now = new Date('2026-03-05T23:00:00Z'); // 20:00 on 5 March in Argentina

  it('gives the Argentina clock time, whatever the server zone', () => {
    vi.stubEnv('TZ', 'UTC');
    expect(formatEventReminder(event(), now)).toBe(
      '\u23f0 Hoy a las 21:00\n\u{1f4ac} <b>Noche de Discord</b>\nVemos Ronin'
    );
  });

  it('drops "Hoy" when the event is on the next Argentina date', () => {
    const message = formatEventReminder(
      event({ time: new Date('2026-03-06T03:30:00Z') }), // 00:30 on 6 March
      new Date('2026-03-06T02:30:00Z') // 23:30 on 5 March
    );
    expect(message.split('\n')[0]).toBe('\u23f0 A las 00:30');
  });

  it('escapes HTML in the title and description', () => {
    const message = formatEventReminder(
      event({ title: 'Tom & <Jerry>', description: 'a < b > c & d' }),
      now
    );
    expect(message).toContain('<b>Tom &amp; &lt;Jerry&gt;</b>');
    expect(message).toContain('a &lt; b &gt; c &amp; d');
  });

  it('ends with the Discord link when the event has a Discord event', () => {
    const message = formatEventReminder(event({ discordSync: true, discordEventId: 'd1' }), now);
    expect(message.endsWith(
      'Vemos Ronin\n<a href="https://discord.com/events/guild/d1">Abrir en Discord</a>'
    )).toBe(true);
    expect(formatEventReminder(event({ discordSync: true }), now)).not.toContain('discord.com');
  });

  it.each([null, ''])('leaves no trailing line without a description (%j)', (description) => {
    const message = formatEventReminder(event({ description }), now);
    expect(message.endsWith('</b>')).toBe(true);
  });
});

describe('formatEventMessage Discord link', () => {
  const event = {
    id: 'e1',
    title: 'Cine',
    description: 'Ronin',
    type: 'DISCORD' as const,
    time: new Date('2099-03-05T23:00:00Z'),
    discordSync: true,
    discordEventId: 'd1',
  } as Parameters<typeof formatEventMessage>[0][number];
  const link = '<a href="https://discord.com/events/guild/d1">Abrir en Discord</a>';

  it('adds the link under an event that has a Discord event', () => {
    expect(formatEventMessage([event], 'Mañana')).toContain(`Ronin\n${link}`);
    expect(formatEventMessage([{ ...event, description: null }], 'Mañana')).toContain(
      `20:00\n${link}`
    );
  });

  it.each([
    ['no Discord event', { discordEventId: null }],
    ['the control off', { discordSync: false }],
    ['another type', { type: 'OTHER' as const }],
  ])('has no link with %s', (_name, change) => {
    expect(formatEventMessage([{ ...event, ...change }], 'Mañana')).not.toContain('discord.com');
  });
});
