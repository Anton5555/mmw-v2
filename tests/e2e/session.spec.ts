import type { APIRequestContext } from '@playwright/test';
import { Client } from 'pg';
import { MARKER, MEMBERS, PASSWORD } from './data';
import {
  clientIp,
  databaseUrl,
  expect,
  hydrated,
  serverUrl,
  test,
} from './fixtures';
import { PAGES } from './pages';

const SIGN_IN = /\/sign-in$/;

/** Every body on the way, following the app's own redirects. */
async function fetchAll(
  request: APIRequestContext,
  url: URL,
  headers: Record<string, string>
) {
  let bodies = '';
  for (let hop = 0; hop < 5; hop++) {
    const response = await request.get(url.href, { headers, maxRedirects: 0 });
    bodies += await response.text();
    const { location } = response.headers();
    if (!location) return bodies;
    const next = new URL(location, url);
    expect(next.origin).toBe(url.origin);
    url = next;
  }
  throw new Error(`Too many redirects from ${url.pathname}`);
}

test.describe('sign in and out', () => {
  test.use({ server: 'yearEnd', member: null });

  test.describe('with the form', () => {
    test.use({ signsOut: true });

    test('to /home and back to sign-in', async ({ page }, testInfo) => {
      await page.setExtraHTTPHeaders(clientIp(testInfo));
      await page.goto('/sign-in');
      await (await hydrated(page.getByLabel('Email'))).fill(MEMBERS.clara.email);
      await page.getByLabel('Contraseña').fill(PASSWORD);
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();

      await expect(page).toHaveURL(/\/home$/);
      await expect(page.getByRole('heading', { name: 'Recomendación del día' })).toBeVisible();

      const account = page.getByRole('button', { name: `Cuenta de ${MEMBERS.clara.name}` });
      await (await hydrated(account)).click();
      await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
      await expect(page).toHaveURL(SIGN_IN);
      await page.goto('/home');
      await expect(page).toHaveURL(SIGN_IN);
    });
  });

  test('without a session /home goes to sign-in', async ({ page }) => {
    await page.goto('/home');
    await expect(page).toHaveURL(SIGN_IN);
  });

  test('an expired session goes to sign-in', async ({ page, context }, testInfo) => {
    const url = serverUrl('yearEnd');
    const response = await context.request.post(`${url}/api/auth/sign-in/email`, {
      data: { email: MEMBERS.dante.email, password: PASSWORD },
      headers: { origin: url, ...clientIp(testInfo) },
    });
    expect(response.status()).toBe(200);
    const cookie = (await context.cookies()).find(
      ({ name }) => name === 'better-auth.session_token'
    )!;
    const token = decodeURIComponent(cookie.value).split('.')[0];

    const database = new Client({ connectionString: databaseUrl('yearEnd') });
    await database.connect();
    const expired = await database.query(
      `UPDATE "session" SET "expiresAt" = '2000-01-01' WHERE token = $1`,
      [token]
    );
    await database.end();
    expect(expired.rowCount).toBe(1);
    // The five minute cache would still answer for the session.
    await context.clearCookies({ name: 'better-auth.session_data' });

    await page.goto('/home');
    await expect(page).toHaveURL(SIGN_IN);
  });
});

for (const entry of PAGES) {
  test.describe(`invented cookie: ${entry.file}`, () => {
    test.use({ server: entry.server, member: entry.member });

    test(`${entry.path} shows nothing`, async ({ page, context, request, playwright, baseURL }, testInfo) => {
      const invented = 'better-auth.session_token=invented.invented';

      // The data sent does not depend on the screen size.
      if (testInfo.project.name === 'desktop') {
        const stranger = await playwright.request.newContext({
          extraHTTPHeaders: { cookie: invented },
        });
        const url = new URL(entry.path, baseURL);
        for (const headers of [{}, { RSC: '1' }] as Record<string, string>[]) {
          const kind = headers.RSC ? 'RSC' : 'HTML';
          const sent = await fetchAll(stranger, url, headers);
          expect(sent.toLowerCase(), kind).not.toContain(MARKER.toLowerCase());
          // The same request with a session: proof that we look for the right thing.
          // Some pages redirect in the page body, so ask for where they end up.
          if (entry.shows) {
            const real = new URL(entry.endsAt ?? entry.path, baseURL);
            expect(await fetchAll(request, real, headers), kind).toContain(entry.shows);
          }
        }
        await stranger.dispose();
      }

      const [name, value] = invented.split('=');
      await context.clearCookies();
      await context.addCookies([{ name, value, url: baseURL! }]);
      await page.goto(entry.path);
      await expect(page).toHaveURL(SIGN_IN);
    });
  });
}
