import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

vi.mock('@/env', () => ({
  env: {
    DISCORD_BOT_TOKEN: 'secret-token',
    DISCORD_GUILD_ID: 'guild',
    DISCORD_VOICE_CHANNEL_ID: 'voice',
  },
}));

import {
  createScheduledEvent,
  discordUrlFor,
  modifyScheduledEvent,
} from './client';

const start = new Date('2099-03-05T23:00:00Z');
const bodyOf = (call = 0) =>
  JSON.parse((fetchMock.mock.calls[call][1] as RequestInit).body as string);

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ id: 'd1' })));
});

describe('Discord client', () => {
  it('creates a server-only voice event with the bot token', async () => {
    await expect(createScheduledEvent({ title: 'Cine', description: 'Ronin', start })).resolves.toBe('d1');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://discord.com/api/v10/guilds/guild/scheduled-events');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bot secret-token' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(bodyOf()).toEqual({
      channel_id: 'voice',
      name: 'Cine',
      description: 'Ronin',
      privacy_level: 2,
      scheduled_start_time: '2099-03-05T23:00:00.000Z',
      entity_type: 2,
    });
  });

  it('cuts long text with an ellipsis, without splitting an emoji', async () => {
    await createScheduledEvent({ title: 'a'.repeat(101), description: 'b'.repeat(1001), start });
    expect(bodyOf().name).toBe(`${'a'.repeat(99)}…`);
    expect(bodyOf().description).toBe(`${'b'.repeat(999)}…`);
    await createScheduledEvent({ title: `${'a'.repeat(98)}🎬🎬`, description: null, start });
    expect(bodyOf(1).name).toBe(`${'a'.repeat(98)}…`);
    await createScheduledEvent({ title: 'a'.repeat(100), description: null, start });
    expect(bodyOf(2).name).toBe('a'.repeat(100));
    expect(bodyOf(2)).not.toHaveProperty('description');
  });

  it('clears the description with null on modify', async () => {
    await modifyScheduledEvent('d1', { title: 'Cine', description: '', start });
    expect(bodyOf().description).toBeNull();
  });

  it('gives up after 5 seconds', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await createScheduledEvent({ title: 'Cine', description: null, start });
    expect(timeout).toHaveBeenCalledWith(5000);
    fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    await expect(createScheduledEvent({ title: 'Cine', description: null, start })).rejects.toThrow(
      'Discord request failed (POST): TimeoutError'
    );
  });

  it('never puts the token in an error', async () => {
    fetchMock.mockRejectedValue(new TypeError('"Bot secret-token" is an invalid header value'));
    const network = await createScheduledEvent({ title: 'Cine', description: null, start }).catch((e) => e);
    fetchMock.mockResolvedValue(new Response('secret-token', { status: 401 }));
    const http = await createScheduledEvent({ title: 'Cine', description: null, start }).catch((e) => e);
    for (const error of [network, http] as Error[]) {
      expect(`${error.message} ${error.stack} ${JSON.stringify(error)}`).not.toContain('secret-token');
      expect(error.cause).toBeUndefined();
    }
    expect(http).toMatchObject({ status: 401 });
  });

  it('carries the numeric error code, never the body text', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ code: 180000, message: 'secret detail' }), { status: 400 })
    );
    const error = await modifyScheduledEvent('d1', { title: 'Cine', description: null, start }).catch((e) => e);
    expect(error).toMatchObject({ status: 400, code: 180000 });
    expect(error.message).toBe('Discord API error (PATCH): 400 code 180000');
  });

  it.each(['<html>Bad gateway</html>', 'null', '{"code":"x"}'])(
    'tolerates an error body without a numeric code (%s)',
    async (body) => {
      fetchMock.mockResolvedValue(new Response(body, { status: 502 }));
      const error = await modifyScheduledEvent('d1', { title: 'Cine', description: null, start }).catch((e) => e);
      expect(error).toMatchObject({ status: 502, code: undefined });
      expect(error.message).toBe('Discord API error (PATCH): 502');
    }
  );

  it('builds a link only for a synced DISCORD event', () => {
    const event = { type: 'DISCORD' as const, discordSync: true, discordEventId: 'd1' };
    expect(discordUrlFor(event)).toBe('https://discord.com/events/guild/d1');
    expect(discordUrlFor({ ...event, discordEventId: null })).toBeNull();
    expect(discordUrlFor({ ...event, discordSync: false })).toBeNull();
    expect(discordUrlFor({ ...event, type: 'OTHER' })).toBeNull();
  });
});
