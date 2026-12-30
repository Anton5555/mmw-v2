/**
 * Every test runs with these rules: nothing leaves the machine, every TMDB
 * image is well formed, no console error or crash, and the browser is on its
 * server's date.
 */
import path from 'node:path';
import {
  expect,
  test as base,
  type ConsoleMessage,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { SERVERS, type MemberKey, type ServerName } from './data';

export { expect };

export function serverUrl(server: ServerName) {
  const url = process.env[`E2E_${server.toUpperCase()}_URL`];
  if (!url) throw new Error('Run the browser tests with `pnpm test:e2e`.');
  return url;
}

export const databaseUrl = (server: ServerName) =>
  process.env[`E2E_${server.toUpperCase()}_DATABASE_URL`]!;

export const statePath = (server: ServerName, member: MemberKey) =>
  path.join('test-results', 'auth', `${server}-${member}.json`);

/**
 * Sign-in is limited to 5 a minute per IP. Each attempt says it comes from its
 * own, so tests and retries never use up each other's.
 */
export const clientIp = (testInfo: TestInfo) => ({
  'x-forwarded-for': `10.${testInfo.workerIndex % 250}.${testInfo.retry}.${
    [...testInfo.testId].reduce((sum, char) => (sum + char.charCodeAt(0)) % 250, 1)
  }`,
});

/** A poster or logo from TMDB's CDN, with a width. Never `original`. */
const TMDB_IMAGE = /^https:\/\/image\.tmdb\.org\/t\/p\/w\d+\/[^/]+\.(jpg|png|svg)$/;

/**
 * The one ignored console error, and only in a test that signs out. Next is
 * still prefetching the menu's links then: the proxy redirects those to
 * /sign-in, where a prefetch made for another page gets a 404. Nothing is seen
 * on screen. It shows up on a slow machine.
 */
function isSignOutPrefetch(message: ConsoleMessage) {
  const { url } = message.location();
  return (
    message.text() ===
      'Failed to load resource: the server responded with a status of 404 (Not Found)' &&
    /\/sign-in\?_rsc=[\w-]+$/.test(url)
  );
}

/**
 * Waits for React to attach to an element before a test uses it. Earlier, a
 * click or a fill takes another path (a full page load, a native form submit)
 * or does nothing.
 */
export async function hydrated(element: Locator) {
  await expect
    .poll(() =>
      element.evaluate((node) =>
        Object.keys(node).some((key) => key.startsWith('__reactProps$'))
      )
    )
    .toBe(true);
  return element;
}

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);
const FLAG = '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>';

/** TMDB images a page holds but has not requested yet (lazy ones). */
function imagesInDom(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('img')]
      .flatMap((img) => [
        img.getAttribute('src') ?? '',
        ...(img.getAttribute('srcset') ?? '').split(', ').map((entry) => entry.split(' ')[0]),
      ])
      // The optimizer's own URLs are checked by the runner's refused hosts.
      .filter((src) => src.includes('image.tmdb.org') && !src.startsWith('/_next/'))
  );
}

/** A request a test expects the server to refuse: the browser logs those. */
interface Refused {
  status: number;
  path: string;
}

function isExpectedRefusal(message: ConsoleMessage, refused: Refused) {
  const { url } = message.location();
  // The status text after the number differs between servers and browsers.
  return (
    message
      .text()
      .startsWith(
        `Failed to load resource: the server responded with a status of ${refused.status} (`
      ) &&
    URL.canParse(url) &&
    new URL(url).pathname === refused.path
  );
}

interface Options {
  server: ServerName;
  /** Whose saved session the test starts with; null for a visitor. */
  member: MemberKey | null;
  signsOut: boolean;
  refused: Refused | null;
}

interface Traffic {
  /** Every TMDB image the pages asked for. */
  posters: Set<string>;
}

export const test = base.extend<Options & { traffic: Traffic }>({
  server: ['season', { option: true }],
  member: ['abril', { option: true }],
  signsOut: [false, { option: true }],
  refused: [null, { option: true }],
  baseURL: async ({ server }, provide) => provide(serverUrl(server)),
  storageState: async ({ server, member }, provide) =>
    provide(member ? statePath(server, member) : { cookies: [], origins: [] }),

  traffic: [
    async ({ context, page, server, signsOut, refused }, provide) => {
      const posters = new Set<string>();
      const outside: string[] = [];
      const errors: string[] = [];
      const own = [serverUrl('season'), serverUrl('yearEnd')];

      await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (own.includes(url.origin)) return route.fallback();
        if (url.hostname === 'image.tmdb.org') {
          posters.add(url.href);
          return route.fulfill({ contentType: 'image/png', body: PIXEL });
        }
        if (url.href.startsWith('https://cdn.jsdelivr.net/gh/lipis/flag-icons')) {
          return route.fulfill({ contentType: 'image/svg+xml', body: FLAG });
        }
        outside.push(url.origin);
        return route.abort();
      });
      // The Oscars results listen on Supabase Realtime: a socket that stays quiet.
      await context.routeWebSocket(/.*/, (socket) => {
        if (!socket.url().startsWith('ws://localhost:54321/')) {
          outside.push(new URL(socket.url()).origin);
        }
      });
      context.on('console', (message) => {
        if (
          message.type() === 'error' &&
          !(signsOut && isSignOutPrefetch(message)) &&
          !(refused && isExpectedRefusal(message, refused))
        ) {
          errors.push(`${message.text()} (${message.location().url})`);
        }
      });
      context.on('weberror', (error) => errors.push(`crash: ${error.error().message}`));
      // Only the date is fixed; timers keep running.
      await page.clock.setFixedTime(new Date(SERVERS[server].now));

      await provide({ posters });

      if (!page.isClosed() && page.url().startsWith('http')) {
        for (const src of await imagesInDom(page)) posters.add(src);
      }
      expect.soft([...posters].filter((src) => !TMDB_IMAGE.test(src)), 'TMDB images').toEqual([]);
      expect.soft(outside, 'requests to other hosts').toEqual([]);
      expect.soft(errors, 'console errors and crashes').toEqual([]);
    },
    { auto: true },
  ],
});
