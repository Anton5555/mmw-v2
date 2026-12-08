import { env } from '@/env';
import { prisma } from '@/lib/db';
import { escapeHtml, sendTelegramMessage } from '@/lib/utils/telegram';
import { sendClaimed } from '@/lib/api/telegram-claims';

/** Telegram claim keys. Close carries the time because a list can be reopened and closed again. */
const openKey = (listId: number) => `list-open:${listId}`;
const closeKey = (listId: number, closedAt: Date) =>
  `list-close:${listId}:${closedAt.toISOString()}`;
const approveKey = (listId: number) => `list-approve:${listId}`;

export function listUrl(listId: number): string {
  return `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/lists/${listId}`;
}

function formatLink(url: string, label: string): string {
  if (url.startsWith('https://')) {
    return `<a href="${escapeHtml(url)}">${label}</a>`;
  }
  return `<code>${escapeHtml(url)}</code>`;
}

function moviesLabel(count: number): string {
  return count === 1 ? '1 película' : `${count} películas`;
}

export function formatListOpenMessage(input: {
  name: string;
  description: string;
  ownerName: string;
  url: string;
}): string {
  return [
    '🎬 <b>NICO ANNIA PRESENTS</b>',
    `<b>MÍRALOS LISTAR</b> · Edición <b>${escapeHtml(input.name)}</b>`,
    '',
    '⚠️ <b>CUMPLAN LAS REGLAS</b>',
    'Primero van las reglas, que se cumplen a rajatabla. No porque yo me ponga la gorra, sino para hacerlo más fácil y laburar entre todos. Bah, un poco sí.',
    '',
    '<b>Reglas</b>',
    `1️⃣ Las películas se agregan en la web: ${formatLink(input.url, 'Abrir la lista')}. Hay un buscador lindo; si la película no aparece, peguen el ID de IMDb (tt…). Cada vez que alguien agrega una, el bot avisa acá quién fue.`,
    '2️⃣ Se cierra en unas horas, cuando un admin quiera.',
    '3️⃣ Después, el dueño o la dueña de la lista la cura y la aprueba cuando esté OK.',
    '━━━━━━━━━━━━━━━━━━',
    `👤 Esta lista es a pedido de <b>${escapeHtml(input.ownerName)}</b>.`,
    `📝 <b>La premisa:</b> <i>${escapeHtml(input.description)}</i>`,
    '',
    'Gracias, vuelvan prontos. 🍿',
  ].join('\n');
}

export function formatListMovieAddedMessage(input: {
  adderName: string;
  title: string;
  year: number | null;
  listName: string;
}): string {
  const year = input.year ? ` (${input.year})` : '';
  return `🎞️ <b>${escapeHtml(input.adderName)}</b> agregó <b>${escapeHtml(input.title)}</b>${year} a <i>${escapeHtml(input.listName)}</i>`;
}

export function formatListClosedMessage(input: {
  name: string;
  movieCount: number;
  ownerName: string | null;
}): string {
  const reviewer = input.ownerName
    ? `<b>${escapeHtml(input.ownerName)}</b>, que puede sumar o sacar lo que haya quedado afuera.`
    : 'un admin.';
  return `🔒 Se cerró <b>${escapeHtml(input.name)}</b> con ${moviesLabel(input.movieCount)}. Ahora la revisa ${reviewer}`;
}

export function formatListApprovedMessage(input: {
  name: string;
  movieCount: number;
  url: string;
}): string {
  return `✅ <b>${escapeHtml(input.name)}</b> está lista: ${moviesLabel(input.movieCount)}. ${formatLink(input.url, 'Verla en la web')}`;
}

function movieYear(releaseDate: Date | null | undefined): number | null {
  if (!releaseDate) return null;
  try {
    return releaseDate.getFullYear();
  } catch {
    return null;
  }
}

async function getListForMessage(listId: number) {
  return await prisma.list.findUnique({
    where: { id: listId },
    select: {
      id: true,
      name: true,
      description: true,
      createdBy: true,
      status: true,
      owner: { select: { name: true } },
    },
  });
}

/** True once the open-list announcement has been claimed (sent). */
export async function isListOpenAnnounced(listId: number): Promise<boolean> {
  const row = await prisma.imdbLtaNotification.findUnique({
    where: { key: openKey(listId) },
    select: { id: true },
  });
  return row !== null;
}

/** Announces an open list once. Lists that are not OPEN are never announced. */
export async function notifyListOpened(listId: number): Promise<void> {
  const list = await getListForMessage(listId);
  if (!list || list.status !== 'OPEN') return;

  await sendClaimed(
    env.TELEGRAM_CHAT_ID,
    openKey(listId),
    formatListOpenMessage({
      name: list.name,
      description: list.description,
      ownerName: list.owner?.name ?? list.createdBy,
      url: listUrl(listId),
    })
  );
}

/** One message per add. A movie can only be in a list once, so there is no claim key. */
export async function notifyListMovieAdded(
  listId: number,
  movieId: number,
  userId: string
): Promise<void> {
  const [list, movie, user] = await Promise.all([
    prisma.list.findUnique({
      where: { id: listId },
      select: { name: true },
    }),
    prisma.movie.findUnique({
      where: { id: movieId },
      select: { title: true, releaseDate: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    }),
  ]);
  if (!list || !movie || !user) return;

  await sendTelegramMessage(
    formatListMovieAddedMessage({
      adderName: user.name,
      title: movie.title,
      year: movieYear(movie.releaseDate),
      listName: list.name,
    }),
    { chatId: env.TELEGRAM_CHAT_ID }
  );
}

export async function notifyListClosed(
  listId: number,
  closedAt: Date
): Promise<void> {
  const [list, movieCount] = await Promise.all([
    getListForMessage(listId),
    prisma.movieList.count({ where: { listId } }),
  ]);
  if (!list) return;

  await sendClaimed(
    env.TELEGRAM_CHAT_ID,
    closeKey(listId, closedAt),
    formatListClosedMessage({
      name: list.name,
      movieCount,
      ownerName: list.owner?.name ?? null,
    })
  );
}

export async function notifyListApproved(listId: number): Promise<void> {
  const [list, movieCount] = await Promise.all([
    getListForMessage(listId),
    prisma.movieList.count({ where: { listId } }),
  ]);
  if (!list) return;

  await sendClaimed(
    env.TELEGRAM_CHAT_ID,
    approveKey(listId),
    formatListApprovedMessage({
      name: list.name,
      movieCount,
      url: listUrl(listId),
    })
  );
}
