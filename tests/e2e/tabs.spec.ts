/** The tab fade-in of IMDB LTA and Top del Año (#211, step 3). */
import type { Page } from '@playwright/test';
import { movieTitle } from './data';
import { expect, hydrated, test } from './fixtures';

interface Fades {
  /** The elements each fade ran on, one entry per run. */
  targets: Element[];
  /** What was on screen before the tap. */
  old: Element[];
  /** Whether it first appeared inside a running fade. */
  faded: Record<string, boolean>;
}

/**
 * Keeps every tab fade from now on, and says whether each of `watched` faded as
 * it appeared. Looks once per frame, so nothing is missed for longer than that.
 */
async function recordFades(page: Page, watched: Record<string, string> = {}) {
  await page.evaluate((selectors) => {
    const seen = new Set<Animation>();
    const record: Fades = {
      targets: [],
      old: [...document.querySelector('[data-tab-nav]')!.closest('div.contents')!.children],
      faded: {},
    };
    const look = () => {
      const running = document.getAnimations().flatMap((animation) => {
        const target = (animation.effect as KeyframeEffect).target;
        const tab =
          (animation as CSSAnimation).animationName === 'fade-in' &&
          target?.matches('[data-tab-switching] > *, [data-tab-switching] [data-tab-reveal] > *');
        if (!tab) return [];
        if (!seen.has(animation)) {
          seen.add(animation);
          record.targets.push(target!);
        }
        return [target!];
      });
      for (const [name, selector] of Object.entries(selectors)) {
        const found = [...document.querySelectorAll<HTMLElement>(selector)].find(
          (element) => element.getClientRects().length > 0
        );
        if (found) record.faded[name] ??= running.some((target) => target.contains(found));
      }
      requestAnimationFrame(look);
    };
    look();
    (window as unknown as { fades: Fades }).fades = record;
  }, watched);
}

const fades = (page: Page) =>
  page.evaluate(() => (window as unknown as { fades: Fades }).fades.targets.length);

const faded = (page: Page) =>
  page.evaluate(() => (window as unknown as { fades: Fades }).fades.faded);

/** Long enough for a fade that should not happen to have started. */
const settle = (page: Page) => page.waitForTimeout(600);

/** The data arrives late, so the skeleton shows before the content. */
async function slowData(page: Page) {
  await page.route('**/*', async (route) => {
    const headers = route.request().headers();
    if (headers.rsc && !headers['next-router-prefetch']) {
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    await route.fallback();
  });
}

const tab = (page: Page, row: string, name: string) =>
  page.getByRole('navigation', { name: row }).getByRole('link', { name });

const imdbTab = (page: Page, name: string) => tab(page, 'Secciones de IMDB LTA', name);
const yearTab = (page: Page, name: string) => tab(page, 'Listas de 2025', name);

const revisarFilters = (page: Page) =>
  page.getByRole('tablist', { name: 'Filtros de puntajes' });

test('a tab in IMDB LTA fades in the skeleton and then the content', async ({ page }) => {
  await slowData(page);
  await page.goto('/imdb-lta/lote');
  const revisar = await hydrated(imdbTab(page, 'Revisar'));
  await recordFades(page, {
    skeleton: '[data-tab-switching] > [role="status"]',
    content: '[role="tablist"]',
  });
  await revisar.click();

  await expect(page).toHaveURL(/\/imdb-lta\/rate$/);
  await expect(revisarFilters(page)).toBeVisible();
  await expect.poll(() => faded(page)).toEqual({ skeleton: true, content: true });
  await settle(page);
  // The page that was on screen did not run it again.
  const replayed = await page.evaluate(() => {
    const { targets, old } = (window as unknown as { fades: Fades }).fades;
    return targets.filter((target) => old.includes(target)).length;
  });
  expect(replayed).toBe(0);

  // Back to a tab whose page is still mounted, hidden.
  const before = await fades(page);
  await imdbTab(page, 'Lote actual').click();
  await expect(page).toHaveURL(/\/imdb-lta\/lote$/);
  await expect.poll(() => fades(page)).toBeGreaterThan(before);
});

test('a tab in Top del Año fades in, and a filter does not', async ({ page }) => {
  await slowData(page);
  await page.goto('/year-tops/top-10?year=2025');
  const worst = await hydrated(yearTab(page, 'Porongas del Año'));
  await recordFades(page, { movie: `img[alt="${movieTitle(38)}"]` });
  await worst.click();

  await expect(page).toHaveURL(/\/year-tops\/worst-3\?year=2025$/);
  await expect.poll(() => faded(page)).toEqual({ movie: true });
  await settle(page);
  const after = await fades(page);

  const filters = page.getByRole('button', { name: /^Filtros/ });
  if (await filters.isVisible()) await filters.click();
  const title = page
    .getByPlaceholder(/^(Título|Buscar por título o IMDB\.\.\.)$/)
    .filter({ visible: true });
  await title.click();
  await title.pressSequentially('38');
  await expect(page).toHaveURL(/title=38/);
  // By alt: on the phone the filter drawer is still open over the grid.
  await expect(page.getByAltText(movieTitle(38))).toBeVisible();
  await settle(page);
  expect(await fades(page)).toBe(after);
});

test('back, a page change and a filter do not fade', async ({ page }) => {
  // One movie per page, so there is a page to change to.
  await page.goto('/imdb-lta/rate?limit=1');
  const stats = await hydrated(imdbTab(page, 'Estadísticas'));
  await recordFades(page);
  await stats.click();
  await expect(page.getByRole('heading', { name: 'Tus estadísticas' })).toBeVisible();
  await expect.poll(() => fades(page)).toBeGreaterThan(0);
  await settle(page);
  const after = await fades(page);

  await page.goBack();
  await expect(revisarFilters(page)).toBeVisible();
  await settle(page);
  expect(await fades(page)).toBe(after);

  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page).toHaveURL(/page=2/);
  await settle(page);
  expect(await fades(page)).toBe(after);

  await revisarFilters(page).getByRole('tab', { name: /^Ya puntuadas/ }).click();
  await expect(page).toHaveURL(/filter=mine_done/);
  await settle(page);
  expect(await fades(page)).toBe(after);
});

test('a second tab tapped during the fade is not lost', async ({ page, isMobile }) => {
  await page.goto('/year-tops/top-10?year=2025');
  const worst = await hydrated(yearTab(page, 'Porongas del Año'));
  // Slow enough that the second tap surely lands inside it.
  await page.addStyleTag({
    content: '[data-tab-switching] > * { animation-duration: 30s !important }',
  });
  await worst.click();
  await expect(page).toHaveURL(/worst-3/);
  const fading = () =>
    page.evaluate(() =>
      document
        .getAnimations()
        .some((a) => (a as CSSAnimation).animationName === 'fade-in' && a.playState === 'running')
    );
  await expect.poll(fading).toBe(true);

  // A tap at a point, as a finger does: a locator click would wait for the fade.
  const box = (await yearTab(page, 'Duales').boundingBox())!;
  const point = [box.x + box.width / 2, box.y + box.height / 2] as const;
  expect(await fading()).toBe(true);
  await (isMobile ? page.touchscreen.tap(...point) : page.mouse.click(...point));
  await expect(page).toHaveURL(/\/year-tops\/best-and-worst/);
});
