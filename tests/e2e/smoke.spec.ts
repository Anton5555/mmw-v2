import { readdirSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { PAGES } from './pages';

test('every signed-in page is listed', () => {
  const authed = path.join(import.meta.dirname, '../../src/app/(authed)');
  const files = readdirSync(authed, { recursive: true, encoding: 'utf8' })
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => file.endsWith('/page.tsx'))
    .map((file) => file.slice(0, -'/page.tsx'.length));

  expect(PAGES.map((page) => page.file).toSorted()).toEqual(files.toSorted());
});

/**
 * What still has to happen before axe can judge the page. It would skip streamed
 * content that React has not revealed yet, and read a half faded text as low
 * contrast. Before hydration an element waiting to fade in has no animation yet,
 * only its inline `opacity: 0`.
 */
function unsettled(page: Page) {
  return page.evaluate(() => {
    const streaming = [
      ...document.querySelectorAll('div[hidden][id^="S:"], template[id^="B:"]'),
    ].map(({ id }) => `streaming ${id}`);
    const animating = document
      .getAnimations()
      .filter(
        ({ playState, effect }) =>
          playState === 'running' && effect?.getComputedTiming().endTime !== Infinity
      )
      .map(({ effect }) => `animating ${(effect as KeyframeEffect).target?.outerHTML.slice(0, 120)}`);
    // Radix keeps a transparent input behind its checkboxes for good.
    const faded = [...document.querySelectorAll<HTMLElement>('[style*="opacity"]:not(input)')]
      .filter(({ style }) => style.opacity !== '' && Number(style.opacity) !== 1)
      .map(({ outerHTML }) => `faded ${outerHTML.slice(0, 120)}`);
    return [...streaming, ...animating, ...faded];
  });
}

/** What axe calls serious or critical: the rule, the element and the reason. */
async function accessibilityProblems(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .flatMap(({ id, nodes }) =>
      nodes.map(({ target, failureSummary }) => `${id} at ${target.join(' ')}: ${failureSummary}`)
    );
}

for (const entry of PAGES) {
  test.describe(entry.file, () => {
    test.use({ server: entry.server, member: entry.member });

    test(`opens ${entry.path}`, async ({ page, traffic }) => {
      await page.goto(entry.path);

      await expect(page).toHaveURL(new URL(entry.endsAt ?? entry.path, page.url()).href);
      await expect(
        page.getByRole('heading', { name: entry.heading }).filter({ visible: true }).first()
      ).toBeVisible();
      if (entry.shows) {
        // Attached, not visible: some of it sits in a closed menu or a hidden column.
        await expect(page.getByText(entry.shows).first()).toBeAttached();
      }
      if (entry.posters) {
        await expect.poll(() => traffic.posters.size).toBeGreaterThan(0);
      }
      await expect(
        page.getByRole('heading', { name: /Algo salió mal|No encontramos esta página/ })
      ).toHaveCount(0);
      await expect.poll(() => unsettled(page), 'the page settles').toEqual([]);
      expect(await accessibilityProblems(page), 'accessibility problems').toEqual([]);
    });
  });
}
