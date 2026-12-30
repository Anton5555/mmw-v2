import { EVENTS, LISTS } from './data';
import { expect, test } from './fixtures';

/** The "now" card is the one that says "Ahora". */
const NOW = 'Ahora';

test.describe('open lote with votes missing', () => {
  test('leads /home', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByText(NOW, { exact: true })).toBeVisible();
    await expect(page.getByText('Votaste 1 de 4')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Votar el lote' })).toBeVisible();
  });
});

test.describe('event today', () => {
  test.use({ member: 'bruno' });

  test('leads /home once the lote is done', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByText(NOW, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: EVENTS.today }).first()).toBeVisible();
    await expect(page.getByText(/^Hoy( ·|$)/).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Votar el lote' })).toHaveCount(0);
  });
});

test.describe('open list to fill', () => {
  test.use({ server: 'yearEnd', member: 'clara' });

  test('leads /home', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByText(NOW, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: LISTS.open }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Agregar películas' })).toBeVisible();
  });
});

test.describe('nothing pending', () => {
  test.use({ server: 'yearEnd', member: 'dante' });

  test('/home has no "now" card', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: 'IMDB LTA' })).toBeVisible();
    await expect(page.getByText(NOW, { exact: true })).toHaveCount(0);
  });
});

test.describe('calendar at year end', () => {
  test.use({ server: 'yearEnd', member: 'clara' });

  test('next year events show under "Próximos eventos"', async ({ page }) => {
    await page.goto('/calendar');
    await expect(
      page.getByRole('heading', { name: 'Próximos eventos' }).filter({ visible: true })
    ).toBeVisible();
    for (const event of [EVENTS.january, EVENTS.januaryBirthday]) {
      await expect(
        page.getByRole('heading', { name: event }).filter({ visible: true })
      ).toBeVisible();
    }
  });
});
