import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
  CLOUDFLARE_ACCOUNT_ID: undefined as string | undefined,
  CLOUDFLARE_AI_TOKEN: undefined as string | undefined,
}));
vi.mock('@/env', () => ({ env }));

const sentry = vi.hoisted(() => ({ suppressed: false }));
vi.mock('@sentry/nextjs', () => ({
  suppressTracing: <T>(callback: () => T) => {
    sentry.suppressed = true;
    try {
      return callback();
    } finally {
      sentry.suppressed = false;
    }
  },
}));

import { askModel, isModelConfigured } from './model';

const fetchMock = vi.fn();
const TEXT = 'una de terror con nenes malditos';
const OPTIONS = { countries: ['AR', 'US'], year: 2026 };

const ANSWER = {
  genres: ['Horror'],
  countries: [],
  decades: [],
  yearFrom: null,
  yearTo: null,
  maxMinutes: null,
  minMinutes: null,
  director: null,
  keywords: ['evil children', 'supernatural'],
};

const reply = (content: unknown, status = 200) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status });

let logs: unknown[][];

beforeEach(() => {
  env.CLOUDFLARE_ACCOUNT_ID = 'fake-account';
  env.CLOUDFLARE_AI_TOKEN = 'fake-token';
  vi.stubGlobal('fetch', fetchMock);
  logs = [];
  vi.spyOn(console, 'error').mockImplementation((...args) => void logs.push(args));
  vi.spyOn(console, 'warn').mockImplementation((...args) => void logs.push(args));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('isModelConfigured', () => {
  it('needs both the account and the token', () => {
    expect(isModelConfigured()).toBe(true);
    env.CLOUDFLARE_AI_TOKEN = undefined;
    expect(isModelConfigured()).toBe(false);
  });

  it('without a key nothing is requested', async () => {
    env.CLOUDFLARE_ACCOUNT_ID = undefined;

    expect(await askModel(TEXT, OPTIONS)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('askModel', () => {
  it('reads a JSON answer, as text or as an object', async () => {
    fetchMock.mockResolvedValueOnce(reply(JSON.stringify(ANSWER)));
    fetchMock.mockResolvedValueOnce(reply(ANSWER));

    expect(await askModel(TEXT, OPTIONS)).toEqual(ANSWER);
    expect(await askModel(TEXT, OPTIONS)).toEqual(ANSWER);
  });

  it('requests inside suppressTracing, so Sentry never records the URL', async () => {
    fetchMock.mockImplementation(async () => {
      expect(sentry.suppressed).toBe(true);
      return reply(ANSWER);
    });

    expect(await askModel(TEXT, OPTIONS)).toEqual(ANSWER);
  });

  it('sends only the text and the allowed lists', async () => {
    fetchMock.mockResolvedValue(reply(ANSWER));

    await askModel(TEXT, OPTIONS);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://api.cloudflare.com/client/v4/accounts/fake-account/ai/v1/chat/completions'
    );
    expect(init.cache).toBe('no-store');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.headers.Authorization).toBe('Bearer fake-token');
    const body = JSON.parse(init.body);
    expect(Object.keys(body).toSorted()).toEqual([
      'chat_template_kwargs',
      'max_tokens',
      'messages',
      'model',
      'response_format',
      'temperature',
    ]);
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(body.messages).toHaveLength(2);
    expect(body.messages[1]).toEqual({ role: 'user', content: TEXT });
    expect(body.messages[0].content).toContain('Science Fiction');
    expect(body.response_format.json_schema.schema.properties.countries.items.enum).toEqual([
      'AR',
      'US',
    ]);
  });

  it.each([
    ['bad JSON', () => reply(`not json ${TEXT}`)],
    ['the wrong shape', () => reply(JSON.stringify({ genres: 'Horror' }))],
    ['no choices', () => new Response('{}')],
    ['a provider error', () => new Response(TEXT, { status: 500 })],
    ['the daily allowance used up', () => new Response(TEXT, { status: 429 })],
  ])('returns null on %s', async (_, response) => {
    fetchMock.mockResolvedValue(response());

    expect(await askModel(TEXT, OPTIONS)).toBeNull();
  });

  it.each([
    ['a timeout', new DOMException('timed out', 'TimeoutError')],
    [
      'a network error that carries the URL',
      new TypeError(`fetch failed for fake-account ${TEXT}`, {
        cause: new Error('https://api.cloudflare.com/client/v4/accounts/fake-account'),
      }),
    ],
  ])('returns null on %s', async (_, error) => {
    fetchMock.mockRejectedValue(error);

    expect(await askModel(TEXT, OPTIONS)).toBeNull();
  });

  it('never logs the text, the URL, the account or the token', async () => {
    fetchMock.mockResolvedValueOnce(new Response(TEXT, { status: 401 }));
    fetchMock.mockRejectedValueOnce(new TypeError(`fake-account fake-token ${TEXT}`));
    fetchMock.mockResolvedValueOnce(reply(`not json ${TEXT}`));

    await askModel(TEXT, OPTIONS);
    await askModel(TEXT, OPTIONS);
    await askModel(TEXT, OPTIONS);

    expect(logs).toHaveLength(3);
    for (const args of logs) {
      expect(args.every((arg) => typeof arg === 'string' || typeof arg === 'number')).toBe(true);
      expect(args.join(' ')).not.toMatch(/nenes|cloudflare\.com|fake-account|fake-token/);
    }
  });
});
