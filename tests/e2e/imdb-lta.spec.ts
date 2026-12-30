/** IMDB LTA in `RATING_OPEN`: no member sees what the group scored. */
import { ABRIL_AVERAGE, CLUB_FIGURES, HIDDEN_AVERAGE_MOVIE, movieTitle } from './data';
import type { Page } from '@playwright/test';
import { Client } from 'pg';
import { databaseUrl, expect, hydrated, test } from './fixtures';

/** In HTML the quotes of the payload are escaped, so backslashes are allowed. */
const AVERAGE_IN_DATA = /7[.,]33|averageScore\\*":\s*\d/;
const COUNT_IN_DATA = /ratingCount\\*":\s*[1-9]/;

/** A club average or count, as a number on its own, with a dot or a comma. */
const CLUB_FIGURE = new RegExp(
  `(?<![\\w./#-])(?:${CLUB_FIGURES.flatMap(({ count, average }) => [
    String(count),
    average.toFixed(1).replace('.', '[.,]'),
    average.toFixed(2).replace('.', '[.,]'),
    // As the data would hold it, not rounded: 8.537037...
    `${Math.floor(average * 100) / 100}\\d*`.replace('.', '[.,]'),
  ]).join('|')})(?![\\w%-]|/(?!10\\b)|\\.\\d)`
);

test('the pattern finds a club figure however it is written', () => {
  for (const { count, average } of CLUB_FIGURES) {
    expect(`"n":${count},`).toMatch(CLUB_FIGURE);
    expect(`"club":${average},`).toMatch(CLUB_FIGURE);
    expect(`${average.toFixed(1).replace('.', ',')}/10`).toMatch(CLUB_FIGURE);
  }
});

/** From MAM, on the link of the bottom bar (phone) or the top bar (desktop). */
async function tapImdbLta(page: Page) {
  await page.goto('/mam');
  const link = page.getByRole('link', { name: 'IMDB LTA', exact: true }).filter({ visible: true });
  await (await hydrated(link)).click();
}

const sectionTab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Secciones de IMDB LTA' }).getByRole('link', { name });

test('the IMDB LTA tab opens the lote at /imdb-lta', async ({ page }) => {
  await tapImdbLta(page);
  await expect(page.getByRole('heading', { name: movieTitle(48) }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/imdb-lta$/);
  await expect(sectionTab(page, 'Lote actual')).toHaveAttribute('aria-current', 'page');
});

test.describe('a vote cast at /imdb-lta/lote', () => {
  // "No la vi" sends nothing to Telegram. Other tests expect the movie unvoted.
  test.afterEach(async () => {
    const database = new Client({ connectionString: databaseUrl('season') });
    await database.connect();
    await database.query(`DELETE FROM "ImdbLtaSkip" WHERE "userId" = 'abril' AND "movieId" = 48`);
    await database.end();
  });

  const comeBack = {
    'the nav tab': async (page: Page) => {
      await page.getByRole('link', { name: 'IMDB LTA', exact: true }).filter({ visible: true }).click();
    },
    Back: async (page: Page) => {
      await page.goBack();
      await expect(page).toHaveURL(/\/imdb-lta\/rate$/);
      await page.goBack();
    },
  };

  for (const [way, go] of Object.entries(comeBack)) {
    test(`is not offered again at /imdb-lta, reached by ${way}`, async ({ page }) => {
      const movie = (id: number) => page.getByRole('heading', { name: movieTitle(id) });
      // The lote at /imdb-lta first, so it stays mounted next to the other one.
      await tapImdbLta(page);
      await expect(movie(48)).toBeVisible();
      await sectionTab(page, 'Revisar').click();
      await expect(page).toHaveURL(/\/imdb-lta\/rate$/);
      await sectionTab(page, 'Lote actual').click();
      await expect(page).toHaveURL(/\/imdb-lta\/lote$/);

      await (await hydrated(page.getByRole('button', { name: 'No la vi' }))).click();
      await expect(page.getByText('Marcada como no vista')).toBeVisible();
      await expect(movie(49)).toBeVisible();

      await go(page);
      await expect(page).toHaveURL(/\/imdb-lta$/);
      await expect(movie(49)).toBeVisible();
      await expect(movie(48)).toHaveCount(0);
    });
  }
});

test.describe('once ratings close', () => {
  test.use({ server: 'yearEnd', member: 'clara' });

  test('the IMDB LTA tab opens the ranking at /imdb-lta', async ({ page }) => {
    await tapImdbLta(page);
    await expect(page.getByRole('heading', { name: 'Ranking IMDB LTA' })).toBeVisible();
    await expect(page).toHaveURL(/\/imdb-lta$/);
    await expect(sectionTab(page, 'Ranking')).toHaveAttribute('aria-current', 'page');
  });
});

test('the ranking redirects to the lote', async ({ page }) => {
  await page.goto('/imdb-lta/ranking');
  await expect(page).toHaveURL(/\/imdb-lta\/lote$/);
});

for (const [path, movie] of [
  ['/imdb-lta', 48],
  ['/imdb-lta/rate', HIDDEN_AVERAGE_MOVIE],
  ['/imdb-lta/rate?filter=mine_done', 42],
  ['/imdb-lta/stats', null],
] as const) {
  test(`${path} holds no group average or count`, async ({ page, request }) => {
    await page.goto(path);
    await expect(
      movie
        ? page.getByRole('heading', { name: movieTitle(movie) }).first()
        : page.getByRole('heading', { name: 'Tus estadísticas' })
    ).toBeVisible();

    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/(?<![\d.,])7[.,]3/);
    expect(text).not.toMatch(CLUB_FIGURE);
    // The positive control: the page does show figures, the member's own.
    const own = ABRIL_AVERAGE.toFixed(1).replace('.', ',');
    if (!movie) expect(text).toContain(own);
    for (const headers of [{}, { RSC: '1' }] as Record<string, string>[]) {
      const sent = await (await request.get(path, { headers })).text();
      expect(sent).toContain(movie ? movieTitle(movie) : own);
      expect(sent).not.toMatch(AVERAGE_IN_DATA);
      expect(sent).not.toMatch(COUNT_IN_DATA);
      expect(sent).not.toMatch(CLUB_FIGURE);
    }
  });
}

test.describe('admin', () => {
  test.use({ member: 'nadia' });

  // The positive control: the seed has that average, and the checks can see it.
  test('the admin page shows the average', async ({ page, request }) => {
    await page.goto('/imdb-lta/admin');
    await expect(page.getByText('7.3').first()).toBeVisible();

    const sent = await (await request.get('/imdb-lta/admin', { headers: { RSC: '1' } })).text();
    expect(sent).toMatch(AVERAGE_IN_DATA);
    expect(sent).toMatch(COUNT_IN_DATA);
  });
});
