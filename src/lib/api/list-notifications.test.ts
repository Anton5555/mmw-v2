import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  imdbLtaNotification: {
    create: vi.fn(),
    deleteMany: vi.fn(),
    findUnique: vi.fn(),
  },
  list: { findUnique: vi.fn() },
  movieList: { count: vi.fn() },
  user: { findUnique: vi.fn() },
  movie: { findUnique: vi.fn() },
}));

const telegram = vi.hoisted(() => ({
  sendTelegramMessage: vi.fn(),
  escapeHtml: (text: string) =>
    text
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;'),
}));

vi.mock('@/lib/db', () => ({ prisma: db }));
vi.mock('@/lib/utils/telegram', () => telegram);

import {
  formatListApprovedMessage,
  formatListClosedMessage,
  formatListMovieAddedMessage,
  formatListOpenMessage,
  isListOpenAnnounced,
  listUrl,
  notifyListApproved,
  notifyListClosed,
  notifyListMovieAdded,
  notifyListOpened,
} from './list-notifications';

const URL = 'https://mmw.example/lists/7';

const openList = {
  id: 7,
  name: 'Noir',
  description: 'Pelis oscuras',
  createdBy: 'Nico',
  status: 'OPEN',
  owner: { name: 'Nico' },
};

beforeEach(() => {
  vi.clearAllMocks();
  telegram.sendTelegramMessage.mockResolvedValue({ ok: true });
  db.imdbLtaNotification.create.mockResolvedValue({});
  db.imdbLtaNotification.deleteMany.mockResolvedValue({ count: 1 });
  db.list.findUnique.mockResolvedValue(openList);
  db.movieList.count.mockResolvedValue(3);
});

describe('formatListOpenMessage', () => {
  it('the announcement includes the rules, the link, the owner and the premise', () => {
    const message = formatListOpenMessage({
      name: 'Noir',
      description: 'Pelis oscuras',
      ownerName: 'Nico',
      url: URL,
    });
    expect(message).toContain('<b>NICO ANNIA PRESENTS</b>');
    expect(message).toContain('Edición <b>Noir</b>');
    expect(message).toContain('<b>Reglas</b>');
    expect(message).toContain(`<a href="${URL}">Abrir la lista</a>`);
    expect(message).toContain('Esta lista es a pedido de <b>Nico</b>.');
    expect(message).toContain('<b>La premisa:</b> <i>Pelis oscuras</i>');
  });

  it('shows the link as code when it is not https', () => {
    const message = formatListOpenMessage({
      name: 'Noir',
      description: 'x',
      ownerName: 'Nico',
      url: 'http://localhost:3000/lists/7',
    });
    expect(message).toContain('<code>http://localhost:3000/lists/7</code>');
    expect(message).not.toContain('<a href');
  });
});

describe('HTML escaping', () => {
  it('user text in messages is HTML-escaped', () => {
    const evil = '<b>&"x"</b>';
    const escaped = '&lt;b&gt;&amp;&quot;x&quot;&lt;/b&gt;';

    const open = formatListOpenMessage({
      name: evil,
      description: evil,
      ownerName: evil,
      url: URL,
    });
    expect(open).not.toContain(evil);
    expect(open.split(escaped).length - 1).toBe(3);

    const added = formatListMovieAddedMessage({
      adderName: evil,
      title: evil,
      year: 1999,
      listName: evil,
    });
    expect(added).not.toContain(evil);
    expect(added.split(escaped).length - 1).toBe(3);

    const closed = formatListClosedMessage({
      name: evil,
      movieCount: 2,
      ownerName: evil,
    });
    expect(closed).not.toContain(evil);

    const approved = formatListApprovedMessage({
      name: evil,
      movieCount: 2,
      url: URL,
    });
    expect(approved).not.toContain(evil);
  });
});

describe('per-add message', () => {
  it('names the adder, the movie, the year and the list', () => {
    expect(
      formatListMovieAddedMessage({
        adderName: 'Ana',
        title: 'Heat',
        year: 1995,
        listName: 'Noir',
      })
    ).toBe('🎞️ <b>Ana</b> agregó <b>Heat</b> (1995) a <i>Noir</i>');
  });

  it('omits the year when unknown', () => {
    expect(
      formatListMovieAddedMessage({
        adderName: 'Ana',
        title: 'Heat',
        year: null,
        listName: 'Noir',
      })
    ).toBe('🎞️ <b>Ana</b> agregó <b>Heat</b> a <i>Noir</i>');
  });
});

describe('close and approve messages', () => {
  it('close message counts movies and names the owner', () => {
    expect(
      formatListClosedMessage({ name: 'Noir', movieCount: 5, ownerName: 'Nico' })
    ).toBe(
      '🔒 Se cerró <b>Noir</b> con 5 películas. Ahora la revisa <b>Nico</b>, que puede sumar o sacar lo que haya quedado afuera.'
    );
  });

  it('uses the singular for one movie and falls back to an admin without owner', () => {
    expect(
      formatListClosedMessage({ name: 'Noir', movieCount: 1, ownerName: null })
    ).toBe(
      '🔒 Se cerró <b>Noir</b> con 1 película. Ahora la revisa un admin.'
    );
  });

  it('approve message links to the list', () => {
    expect(
      formatListApprovedMessage({ name: 'Noir', movieCount: 4, url: URL })
    ).toBe(
      `✅ <b>Noir</b> está lista: 4 películas. <a href="${URL}">Verla en la web</a>`
    );
  });
});

describe('listUrl', () => {
  it('points at the list page on the app url', () => {
    expect(listUrl(7)).toBe('http://localhost:3000/lists/7');
  });
});

describe('notifyListOpened', () => {
  it('the announcement is sent once per list', async () => {
    await notifyListOpened(7);
    expect(db.imdbLtaNotification.create).toHaveBeenCalledWith({
      data: { key: 'list-open:7' },
    });
    expect(telegram.sendTelegramMessage).toHaveBeenCalledTimes(1);

    db.imdbLtaNotification.create.mockRejectedValue({ code: 'P2002' });
    await notifyListOpened(7);
    expect(telegram.sendTelegramMessage).toHaveBeenCalledTimes(1);
  });

  it('a failed announcement releases the claim so it can be resent', async () => {
    telegram.sendTelegramMessage.mockRejectedValueOnce(new Error('telegram down'));
    await expect(notifyListOpened(7)).rejects.toThrow('telegram down');
    expect(db.imdbLtaNotification.deleteMany).toHaveBeenCalledWith({
      where: { key: 'list-open:7' },
    });

    await notifyListOpened(7);
    expect(telegram.sendTelegramMessage).toHaveBeenCalledTimes(2);
  });

  it('does not announce a list that is not open', async () => {
    db.list.findUnique.mockResolvedValue({ ...openList, status: 'PUBLISHED' });
    await notifyListOpened(7);
    expect(db.imdbLtaNotification.create).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('messages go to TELEGRAM_CHAT_ID', async () => {
    await notifyListOpened(7);
    expect(telegram.sendTelegramMessage).toHaveBeenCalledWith(
      expect.any(String),
      { chatId: 'test-chat-id' }
    );
  });
});

describe('notifyListMovieAdded', () => {
  it('posts the adder, the movie and the list to TELEGRAM_CHAT_ID without a claim', async () => {
    db.user.findUnique.mockResolvedValue({ name: 'Ana' });
    db.movie.findUnique.mockResolvedValue({
      title: 'Heat',
      releaseDate: new Date('1995-12-15T12:00:00Z'),
    });
    await notifyListMovieAdded(7, 5, 'u1');
    expect(db.imdbLtaNotification.create).not.toHaveBeenCalled();
    expect(telegram.sendTelegramMessage).toHaveBeenCalledWith(
      '🎞️ <b>Ana</b> agregó <b>Heat</b> (1995) a <i>Noir</i>',
      { chatId: 'test-chat-id' }
    );
  });
});

describe('notifyListClosed', () => {
  it('claims a key and counts the movies', async () => {
    const closedAt = new Date('2026-12-08T10:00:00.000Z');
    await notifyListClosed(7, closedAt);
    expect(db.imdbLtaNotification.create).toHaveBeenCalledWith({
      data: { key: 'list-close:7:2026-12-08T10:00:00.000Z' },
    });
    expect(telegram.sendTelegramMessage).toHaveBeenCalledWith(
      expect.stringContaining('con 3 películas'),
      { chatId: 'test-chat-id' }
    );
  });

  it('a reopened list that closes again posts a second close message', async () => {
    await notifyListClosed(7, new Date('2026-12-08T10:00:00.000Z'));
    await notifyListClosed(7, new Date('2026-12-09T10:00:00.000Z'));
    const keys = db.imdbLtaNotification.create.mock.calls.map(
      (call) => call[0].data.key
    );
    expect(new Set(keys).size).toBe(2);
    expect(telegram.sendTelegramMessage).toHaveBeenCalledTimes(2);
  });
});

describe('notifyListApproved', () => {
  it('is sent once per list and links to it', async () => {
    await notifyListApproved(7);
    expect(db.imdbLtaNotification.create).toHaveBeenCalledWith({
      data: { key: 'list-approve:7' },
    });
    expect(telegram.sendTelegramMessage).toHaveBeenCalledWith(
      expect.stringContaining('/lists/7'),
      { chatId: 'test-chat-id' }
    );
  });
});

describe('isListOpenAnnounced', () => {
  it('reads the list-open claim', async () => {
    db.imdbLtaNotification.findUnique.mockResolvedValue({ id: 1 });
    await expect(isListOpenAnnounced(7)).resolves.toBe(true);
    expect(db.imdbLtaNotification.findUnique).toHaveBeenCalledWith({
      where: { key: 'list-open:7' },
      select: { id: true },
    });
    db.imdbLtaNotification.findUnique.mockResolvedValue(null);
    await expect(isListOpenAnnounced(7)).resolves.toBe(false);
  });
});
