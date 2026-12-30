/** Passkeys with a simulated fingerprint reader (Chromium's virtual authenticator). */
import type { BrowserContext, Page, TestInfo } from '@playwright/test';
import { Client } from 'pg';
import { MEMBERS, PASSWORD } from './data';
import {
  clientIp,
  databaseUrl,
  expect,
  hydrated,
  serverUrl,
  test,
} from './fixtures';

const MEMBER = MEMBERS.gael;

async function query(sql: string, values: unknown[]) {
  const database = new Client({ connectionString: databaseUrl('yearEnd') });
  await database.connect();
  try {
    return await database.query(sql, values);
  } finally {
    await database.end();
  }
}

/** A fingerprint reader that always accepts. */
async function addReader(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send('WebAuthn.enable');
  await session.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

async function signInWithPassword(context: BrowserContext, testInfo: TestInfo) {
  const url = serverUrl('yearEnd');
  const response = await context.request.post(`${url}/api/auth/sign-in/email`, {
    data: { email: MEMBER.email, password: PASSWORD },
    headers: { origin: url, ...clientIp(testInfo) },
  });
  expect(response.status()).toBe(200);
}

const account = (page: Page) =>
  page.getByRole('button', { name: `Cuenta de ${MEMBER.name}` });

async function openSettings(page: Page) {
  await page.goto('/home');
  await (await hydrated(account(page))).click();
  await page.getByRole('menuitem', { name: 'Ajustes' }).click();
  return page.getByRole('dialog', { name: 'Editar Perfil' });
}

async function addPasskey(page: Page) {
  const settings = await openSettings(page);
  await settings.getByRole('button', { name: 'Agregar este dispositivo' }).click();
  await expect(page.getByText('Listo, ya podés entrar con tu huella.')).toBeVisible();
  await expect(settings.getByText(/^Agregada el /)).toBeVisible();
  return settings;
}

async function signOut(page: Page) {
  await page.goto('/home');
  await (await hydrated(account(page))).click();
  await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/$|\/sign-in$/);
}

/** Without the email field's offer, only the button can start the prompt. */
async function useButton(page: Page) {
  await page.addInitScript(() => {
    window.PublicKeyCredential.isConditionalMediationAvailable = async () => false;
  });
  await page.goto('/sign-in');
  await (await hydrated(page.getByRole('button', { name: 'Entrar con huella' }))).click();
}

test.use({ server: 'yearEnd', member: null });

test.beforeEach(async ({ page }, testInfo) => {
  await page.setExtraHTTPHeaders(clientIp(testInfo));
  await addReader(page);
});

// Other tests share the database: leave the member as seeded.
test.afterEach(async () => {
  await query('DELETE FROM "passkey" WHERE "userId" = $1', [MEMBER.id]);
});

test.describe('signing out', () => {
  test.use({ signsOut: true });

  test('add a passkey and sign in with it', async ({ page, context }, testInfo) => {
    await signInWithPassword(context, testInfo);
    await addPasskey(page);
    await signOut(page);

    await useButton(page);
    await expect(page).toHaveURL(/\/home$/);
    await expect(account(page)).toBeVisible();
  });

  test.describe('after deleting it', () => {
    test.use({
      refused: { status: 401, path: '/api/auth/passkey/verify-authentication' },
    });

    test('the passkey is refused', async ({ page, context }, testInfo) => {
      await signInWithPassword(context, testInfo);
      const settings = await addPasskey(page);
      await settings.getByRole('button', { name: 'Eliminar' }).click();
      await settings.getByRole('button', { name: 'Eliminar' }).click();
      await expect(settings.getByText('Todavía no agregaste ninguna.')).toBeVisible();
      await signOut(page);

      await useButton(page);
      await expect(
        page.getByText('Esa huella ya no está registrada. Entrá con tu email o con Google.')
      ).toBeVisible();
      await expect(page).toHaveURL(/\/sign-in$/);
    });
  });
});

test.describe('an old session', () => {
  test.use({
    signsOut: true,
    refused: { status: 403, path: '/api/auth/passkey/generate-register-options' },
  });

  test('is asked to sign in again', async ({ page, context }, testInfo) => {
    await signInWithPassword(context, testInfo);
    const cookie = (await context.cookies()).find(
      ({ name }) => name === 'better-auth.session_token'
    )!;
    const token = decodeURIComponent(cookie.value).split('.')[0];
    const aged = await query(
      `UPDATE "session" SET "createdAt" = "createdAt" - interval '25 hours' WHERE token = $1`,
      [token]
    );
    expect(aged.rowCount).toBe(1);
    // The five minute cache still has the old date.
    await context.clearCookies({ name: 'better-auth.session_data' });

    const settings = await openSettings(page);
    await settings.getByRole('button', { name: 'Agregar este dispositivo' }).click();
    await settings.getByRole('button', { name: 'Volver a entrar' }).click();
    await expect(page).toHaveURL(/\/sign-in$/);

    await (await hydrated(page.getByLabel('Email'))).fill(MEMBER.email);
    await page.getByLabel('Contraseña').fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL(/\/home$/);

    // No reload: the tree was kept, hidden, while signed out.
    await (await hydrated(account(page))).click();
    await page.getByRole('menuitem', { name: 'Ajustes' }).click();
    const again = page.getByRole('dialog', { name: 'Editar Perfil' });
    await expect(again.getByRole('button', { name: 'Agregar este dispositivo' })).toBeVisible();
    await expect(again.getByRole('button', { name: 'Volver a entrar' })).toHaveCount(0);
  });
});
