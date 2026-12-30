import { MEMBERS } from './data';
import { expect, hydrated, test } from './fixtures';

// Emma's 2026 ballot went in at 01:00Z on 10 March: the 9th in Argentina.
test.use({ member: 'emma' });

test('Oscalos: a ballot shows its Argentina day, with no hydration error', async ({ page }) => {
  await page.goto('/oscars');
  await hydrated(page.getByText('Voto registrado el 9 de marzo de 2026'));

  await page.goto('/oscars/results');
  // The column is hidden on a phone, but the text is rendered there too.
  const sent = page.locator('tr', { hasText: MEMBERS.emma.name }).locator('td').last();
  await expect(sent).toHaveText('9 de mar de 2026');
  await hydrated(sent);
});
