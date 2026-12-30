import type { Page } from '@playwright/test';
import { movieTitle } from './data';
import { expect, hydrated, test } from './fixtures';

const CLOSE: Record<string, (page: Page) => Promise<unknown>> = {
  'the X button': (page) =>
    page.getByRole('dialog').getByRole('button', { name: 'Close' }).click(),
  Escape: (page) => page.keyboard.press('Escape'),
  back: (page) => page.goBack(),
};

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test.describe(`movie sheet, motion: ${reducedMotion}`, () => {
    test.use({ contextOptions: { reducedMotion } });

    for (const [name, close] of Object.entries(CLOSE)) {
      test(`closes with ${name}`, async ({ page }) => {
        await page.goto('/mam');
        // Otherwise the test would take the path without transitions unnoticed.
        expect(await page.evaluate(() => 'startViewTransition' in document)).toBe(true);
        const card = page.locator('[data-poster-card]').filter({ hasText: movieTitle(1) });
        const poster = card.getByRole('img', { name: movieTitle(1) });
        await expect(poster).toBeVisible();

        await (await hydrated(poster)).click();
        await expect(page).toHaveURL(/movie=1/);
        const sheet = page.getByRole('dialog');
        await expect(sheet.getByRole('button', { name: /^(La vi|Vista)$/ })).toBeVisible();

        await close(page);

        await expect(page).not.toHaveURL(/movie=/);
        await expect(sheet).toHaveCount(0);
        await expect(poster).toBeVisible();
      });
    }
  });
}
