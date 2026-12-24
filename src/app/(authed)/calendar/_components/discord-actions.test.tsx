// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/actions/events/retry-discord-sync', () => ({
  retryDiscordSyncAction: vi.fn(),
}));

import type { CalendarEvent } from '@/lib/api/events';
import { DiscordActions } from './discord-actions';

const event = {
  id: 'e1',
  time: new Date('2099-03-05T23:00:00Z'),
  discordUrl: 'https://discord.com/events/g/d1',
  discordSyncFailed: true,
} as CalendarEvent;

const link = () => screen.queryByRole('link', { name: 'Abrir en Discord' });
const retry = () => screen.queryByRole('button', { name: 'Reintentar en Discord' });

describe('DiscordActions', () => {
  it('shows the link to everyone and the retry to the creator', () => {
    render(<DiscordActions event={event} isOwner discordEnabled />);
    expect(link()).toHaveAttribute('href', event.discordUrl);
    expect(retry()).toBeInTheDocument();
  });

  it('has no retry for other members, and no link for a past day', () => {
    const past = { ...event, time: new Date('2020-03-05T23:00:00Z') };
    render(<DiscordActions event={past} isOwner={false} discordEnabled />);
    expect(link()).toBeNull();
    expect(retry()).toBeNull();
  });

  it('has no retry without Discord configured', () => {
    render(<DiscordActions event={event} isOwner discordEnabled={false} />);
    expect(retry()).toBeNull();
  });
});
