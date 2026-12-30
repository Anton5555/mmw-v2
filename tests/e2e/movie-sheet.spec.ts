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

// The other poster cards, on their server: one way of closing each is enough.
const PAGES = [
  { path: '/que-veo', server: 'season', member: 'abril', opener: 'button', close: 'the X button' },
  { path: '/lists/1', server: 'season', member: 'abril', opener: 'a', close: 'Escape' },
  { path: '/year-tops/top-10?year=2025', server: 'season', member: 'abril', opener: 'a', close: 'back' },
] as const;

for (const { path, server, member, opener, close } of PAGES) {
  test.describe(`movie sheet from ${path}`, () => {
    test.use({ server, member });

    test(`closes with ${close}`, async ({ page }) => {
      await page.goto(path);
      const card = page.locator('[data-poster-card]').filter({ hasText: movieTitle(35) }).first();
      const poster = card.locator('.poster-box img');
      await expect(poster).toBeVisible();
      // On lists the card attributes are on the link itself.
      const trigger = path.startsWith('/lists') ? card : card.locator(opener).first();

      await (await hydrated(trigger)).click();
      await expect(page).toHaveURL(/movie=35/);
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByRole('button', { name: /^(La vi|Vista)$/ })).toBeVisible();
      await expect(poster).toHaveCount(0);

      await CLOSE[close](page);

      await expect(page).not.toHaveURL(/movie=/);
      await expect(sheet).toHaveCount(0);
      await expect(poster).toBeVisible();
    });
  });
}
