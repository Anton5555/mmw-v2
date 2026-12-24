import { describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  imdbLtaNotification: { create: vi.fn(), deleteMany: vi.fn() },
}));
const send = vi.hoisted(() => vi.fn());
vi.mock('@/lib/db', () => ({ prisma: db }));
vi.mock('@/lib/utils/telegram', () => ({ sendTelegramMessage: send }));

import { sendClaimed } from './telegram-claims';

describe('sendClaimed', () => {
  it('returns true when it sends', async () => {
    db.imdbLtaNotification.create.mockResolvedValue({});
    await expect(sendClaimed('chat', 'key', 'hola')).resolves.toBe(true);
    expect(send).toHaveBeenCalledWith('hola', { chatId: 'chat' });
  });

  it('returns false and sends nothing when the key is already claimed', async () => {
    db.imdbLtaNotification.create.mockRejectedValue({ code: 'P2002' });
    await expect(sendClaimed('chat', 'key', 'hola')).resolves.toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});
