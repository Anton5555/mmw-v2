import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ isDiscordConfigured: vi.fn() }));

vi.mock('next/server', () => ({ connection: vi.fn() }));
vi.mock('@/lib/db', () => ({ prisma: {} }));
vi.mock('@/lib/api/events', () => ({ getNextEvents: vi.fn(async () => [{ id: 'e1' }]) }));
vi.mock('@/lib/discord/client', () => ({ isDiscordConfigured: mocks.isDiscordConfigured }));

import { HomeNextEvents } from './home-sections';

describe('HomeNextEvents', () => {
  it.each([true, false])('tells the list whether Discord is configured (%s)', async (configured) => {
    mocks.isDiscordConfigured.mockReturnValue(configured);
    const element = (await HomeNextEvents()) as ReactElement<{ discordEnabled: boolean }>;
    expect(element.props.discordEnabled).toBe(configured);
  });
});
