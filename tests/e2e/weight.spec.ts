/**
 * How heavy the main pages are: the JavaScript they download and the posters
 * they ask for, on a phone and on a desktop.
 */
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { PAGES } from './pages';

/** Compressed JavaScript of one page load, prefetching included. */
const MAX_SCRIPT_KB = 750;
/** A poster this wide or narrower is always fine. */
const SMALL_POSTER = 342;
/** A wider one may be at most this many times the device pixels showing it. */
const MAX_POSTER_RATIO = 2;

const MEASURED = [
  '/home',
  '/mam',
  '/mam/movie/1',
  '/lists/1',
  '/que-veo',
  '/imdb-lta',
  '/imdb-lta/rate',
  '/imdb-lta/lote',
  '/year-tops/top-10?year=2025',
  '/miembro/emma',
  '/calendar',
  '/oscars',
];

/** Counts the bytes of every script the page downloads from now on. */
async function countScripts(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const scripts = new Set<string>();
  let bytes = 0;
  cdp.on('Network.responseReceived', ({ requestId, type }) => {
    if (type === 'Script') scripts.add(requestId);
  });
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    if (scripts.has(requestId)) bytes += encodedDataLength;
  });
  await cdp.send('Network.enable');
  return () => Math.round(bytes / 1024);
}

/**
 * Every loaded TMDB poster in an `<img>`: the width asked for and the device
 * pixels showing it. Not measured: CSS backgrounds, hidden images and lazy ones
 * below the fold.
 */
function shownPosters(page: Page) {
  return page.evaluate(() =>
    [...document.images].flatMap((img) => {
      const asked = /^https:\/\/image\.tmdb\.org\/t\/p\/w(\d+)\//.exec(img.currentSrc)?.[1];
      const width = img.getBoundingClientRect().width;
      if (!asked || width === 0) return [];
      return [{ src: img.currentSrc, asked: Number(asked), shown: width * devicePixelRatio }];
    })
  );
}

for (const path of MEASURED) {
  const entry = PAGES.find((page) => page.path === path)!;

  test.describe(path, () => {
    test.use({ server: entry.server, member: entry.member });

    test(`is not too heavy: ${path}`, async ({ page }) => {
      const scriptKb = await countScripts(page);
      await page.goto(path);
      // So prefetched scripts are counted too, and the posters have loaded.
      await page.waitForLoadState('networkidle');

      const kb = scriptKb();
      expect(kb, 'JavaScript was measured').toBeGreaterThan(0);
      expect.soft(kb, 'KB of compressed JavaScript').toBeLessThanOrEqual(MAX_SCRIPT_KB);

      const posters = await shownPosters(page);
      if (entry.posters) expect(posters.length, 'posters were measured').toBeGreaterThan(0);
      const tooBig = posters
        .filter(
          ({ asked, shown }) => asked > SMALL_POSTER && asked > shown * MAX_POSTER_RATIO
        )
        .map(({ src, asked, shown }) => `w${asked} shown at ${Math.round(shown)} px: ${src}`);
      expect.soft(tooBig, 'posters much bigger than shown').toEqual([]);
    });
  });
}
