import { movieTitle } from './data';
import { expect, hydrated, test } from './fixtures';

test('MAM: filter, change page, open a movie and go back', async ({ page, isMobile }) => {
  await page.goto('/mam');
  await expect(page.getByText('de 34 películas')).toBeVisible();

  if (isMobile) {
    await (await hydrated(page.getByRole('button', { name: 'Filtros' }))).click();
  }
  const search = page
    .getByPlaceholder(isMobile ? 'Título' : 'Buscar por título o IMDB...')
    .filter({ visible: true });
  await (await hydrated(search)).fill(movieTitle(7));
  await expect(page.getByText('de 1 películas')).toBeVisible();

  await page.goto('/mam');
  const next = page.getByRole('button', { name: 'Página siguiente' });
  await (await hydrated(next)).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByText('de 2', { exact: true })).toBeVisible();
  const cards = page.locator('[data-poster-card]');
  await expect(cards).toHaveCount(4);

  await (await hydrated(cards.first().getByRole('heading'))).click();
  await expect(page).toHaveURL(/movie=\d+/);
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: /^(La vi|Vista)$/ })).toBeVisible();

  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/mam\?page=2$/);
  await expect(cards).toHaveCount(4);
});
