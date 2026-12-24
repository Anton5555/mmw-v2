import { env } from '@/env';
import type { Event } from '@generated/prisma/client';

/**
 * Discord REST API v10, scheduled events only. Server only: the bot token must
 * not reach a client, a log or an error message, so errors carry the method, the
 * status and Discord's numeric error code, and no text from the request or
 * response.
 */
const API = 'https://discord.com/api/v10';
const TIMEOUT_MS = 5000;
const NAME_LIMIT = 100;
const DESCRIPTION_LIMIT = 1000;
const GUILD_ONLY = 2;
const VOICE = 2;

type DiscordConfig = { token: string; guildId: string; channelId: string };

function getConfig(): DiscordConfig | null {
  const {
    DISCORD_BOT_TOKEN: token,
    DISCORD_GUILD_ID: guildId,
    DISCORD_VOICE_CHANNEL_ID: channelId,
  } = env;
  return token && guildId && channelId ? { token, guildId, channelId } : null;
}

export function isDiscordConfigured(): boolean {
  return getConfig() !== null;
}

/** Link to the Discord event of a synced DISCORD event, or null. */
export function discordUrlFor(
  event: Pick<Event, 'type' | 'discordSync' | 'discordEventId'>
): string | null {
  const config = getConfig();
  if (!config || event.type !== 'DISCORD' || !event.discordSync || !event.discordEventId) {
    return null;
  }
  return `https://discord.com/events/${config.guildId}/${event.discordEventId}`;
}

export class DiscordError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: number
  ) {
    super(message);
    this.name = 'DiscordError';
  }
}

/** The numeric `code` of Discord's error JSON. The body may not be JSON. */
async function errorCode(response: Response): Promise<number | undefined> {
  try {
    const body = (await response.json()) as { code?: unknown } | null;
    return typeof body?.code === 'number' ? body.code : undefined;
  } catch {
    return undefined;
  }
}

async function request<T>(
  method: string,
  path: (config: DiscordConfig) => string,
  body?: (config: DiscordConfig) => unknown
): Promise<T> {
  const config = getConfig();
  if (!config) throw new DiscordError('Discord is not configured');

  let response: Response;
  let data: unknown;
  try {
    response = await fetch(`${API}${path(config)}`, {
      method,
      headers: {
        Authorization: `Bot ${config.token}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body(config)) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    data = response.ok && response.status !== 204 ? await response.json() : null;
  } catch (error) {
    // Only the error's name: fetch puts header values in some messages.
    const reason = error instanceof Error ? error.name : 'unknown error';
    throw new DiscordError(`Discord request failed (${method}): ${reason}`);
  }

  if (!response.ok) {
    const code = await errorCode(response);
    const suffix = code === undefined ? '' : ` code ${code}`;
    throw new DiscordError(
      `Discord API error (${method}): ${response.status}${suffix}`,
      response.status,
      code
    );
  }
  return data as T;
}

/** Cuts to `max` characters, ending in "…", without splitting an emoji. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  let result = '';
  for (const character of text) {
    if (result.length + character.length > max - 1) break;
    result += character;
  }
  return `${result}…`;
}

export type DiscordEventInput = { title: string; description: string | null; start: Date };

function eventBody(input: DiscordEventInput, channelId: string) {
  return {
    channel_id: channelId,
    name: cut(input.title, NAME_LIMIT),
    description: input.description ? cut(input.description, DESCRIPTION_LIMIT) : null,
    privacy_level: GUILD_ONLY,
    scheduled_start_time: input.start.toISOString(),
    entity_type: VOICE,
  };
}

const eventsPath = ({ guildId }: DiscordConfig) => `/guilds/${guildId}/scheduled-events`;
const eventPath = (id: string) => (config: DiscordConfig) => `${eventsPath(config)}/${id}`;

export async function createScheduledEvent(input: DiscordEventInput): Promise<string> {
  const created = await request<{ id: string }>('POST', eventsPath, ({ channelId }) => {
    const { description, ...body } = eventBody(input, channelId);
    return description === null ? body : { ...body, description };
  });
  return created.id;
}

export async function modifyScheduledEvent(id: string, input: DiscordEventInput): Promise<void> {
  await request('PATCH', eventPath(id), ({ channelId }) => eventBody(input, channelId));
}

export async function deleteScheduledEvent(id: string): Promise<void> {
  await request('DELETE', eventPath(id));
}

/**
 * The ids of the events this bot created with the same title, channel and start.
 * What a create that timed out but worked leaves behind is among them.
 */
export async function findOwnScheduledEvents(input: DiscordEventInput): Promise<string[]> {
  const events = await request<
    Array<{
      id: string;
      name: string;
      channel_id: string | null;
      scheduled_start_time: string;
      creator_id?: string | null;
    }>
  >('GET', eventsPath);
  const bot = await request<{ id: string }>('GET', () => '/users/@me');
  const channelId = getConfig()?.channelId;
  return events
    .filter(
      (event) =>
        event.creator_id === bot.id &&
        event.channel_id === channelId &&
        event.name === cut(input.title, NAME_LIMIT) &&
        Date.parse(event.scheduled_start_time) === input.start.getTime()
    )
    .map((event) => event.id);
}
