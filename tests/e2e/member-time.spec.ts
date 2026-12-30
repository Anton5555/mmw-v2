import type { Page } from '@playwright/test';
import { expect, hydrated, test } from './fixtures';

/** The calendar renders "Próximos eventos" twice, one per screen size. */
const visible = (page: Page, text: string) =>
  page.getByText(text, { exact: true }).filter({ visible: true });

// Bruno has no votes missing, so today's event leads his home page.
test.use({ member: 'bruno' });

test.describe('a browser in Argentina', () => {
  test('reads event times as Argentina time', async ({ page }) => {
    await page.goto('/home');
    await expect(visible(page, 'Hoy · 21:00 hs (hora argentina)')).toBeVisible();

    await page.goto('/calendar');
    await expect(visible(page, '21:00 hs').first()).toBeVisible();
    await expect(page.getByText('(tu hora)')).toHaveCount(0);
  });
});

test.describe('a browser in Madrid', () => {
  test.use({ timezoneId: 'Europe/Madrid' });

  test('reads event times as its own, on the Argentina day', async ({ page }) => {
    await page.goto('/home');
    await expect(visible(page, 'Hoy · 01:00 hs del 16 dic (tu hora)')).toBeVisible();

    await page.goto('/calendar');
    await expect(visible(page, '01:00 hs del 23 dic (tu hora)')).toBeVisible();
  });
});

// Only the year-end server's active edition has a ceremony still to come.
test.describe('Oscalos ceremony', () => {
  test.use({ server: 'yearEnd', member: 'clara' });

  test('reads as Argentina time in Argentina', async ({ page }) => {
    await page.goto('/oscars/results');
    await hydrated(
      page.getByText('Ceremonia: 14 de marzo de 2027 a las 21:00 (hora de Argentina)')
    );
  });

  test.describe('from Madrid', () => {
    test.use({ timezoneId: 'Europe/Madrid' });

    test('reads as its own time', async ({ page }) => {
      await page.goto('/oscars/results');
      await hydrated(page.getByText('Ceremonia: 15 de marzo de 2027 a las 01:00 (tu hora)'));
    });
  });
});
