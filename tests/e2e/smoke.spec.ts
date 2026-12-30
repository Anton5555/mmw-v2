import { readdirSync } from 'node:fs';
import path from 'node:path';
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
    });
  });
}
