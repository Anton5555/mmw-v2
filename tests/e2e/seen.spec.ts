import { expect, hydrated, test } from './fixtures';

test('"La vi" raises the progress and stays after a reload', async ({ page }) => {
  await page.goto('/mam');
  const progress = page.getByRole('progressbar', { name: 'Películas vistas' });
  const before = Number(await progress.getAttribute('aria-valuenow'));

  const cards = page.locator('[data-poster-card]');
  const title = await cards
    .filter({ has: page.getByRole('button', { name: 'Marcar como vista' }) })
    .first()
    .getByRole('heading')
    .innerText();
  const card = cards.filter({ hasText: title });
  const mark = card.getByRole('button', { name: 'Marcar como vista' });
  await (await hydrated(mark)).click();

  // The progress comes from the server, so it moving means the mark is saved.
  await expect(progress).toHaveAttribute('aria-valuenow', String(before + 1));

  await page.reload();
  await expect(progress).toHaveAttribute('aria-valuenow', String(before + 1));
  await expect(card.getByRole('button', { name: 'Quitar de vistas' })).toBeVisible();
});
