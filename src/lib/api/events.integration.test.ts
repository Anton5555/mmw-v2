import { beforeEach, describe, expect, it } from 'vitest';
import { prisma, resetDatabase } from '../../../tests/integration/db';
import { createUser } from '../../../tests/integration/factories';
import { getMonthEvents } from './events';

beforeEach(async () => {
  await resetDatabase();
});

describe('Discord columns on Event', () => {
  it('are read back with the link for a synced event', async () => {
    const user = await createUser();
    await prisma.event.create({
      data: {
        id: 'e1',
        title: 'Cine',
        month: 3,
        day: 5,
        year: 2099,
        type: 'DISCORD',
        time: new Date('2099-03-05T23:00:00Z'),
        createdBy: user.id,
        discordSync: true,
        discordEventId: 'd1',
        discordSyncFailed: true,
      },
    });

    const [event] = await getMonthEvents({ month: 3, year: 2099 });
    expect(event).toMatchObject({
      discordSync: true,
      discordEventId: 'd1',
      discordSyncFailed: true,
      discordUrl: expect.stringMatching(/^https:\/\/discord\.com\/events\/[^/]+\/d1$/),
    });
  });
});
