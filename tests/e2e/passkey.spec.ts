/** Passkeys with a simulated fingerprint reader (Chromium's virtual authenticator). */
import type { BrowserContext, Page, Response, TestInfo } from '@playwright/test';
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

/** A fingerprint reader that always accepts, until a test says otherwise. */
async function addReader(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send('WebAuthn.enable');
  const options = {
    protocol: 'ctap2',
    transport: 'internal',
    hasResidentKey: true,
    hasUserVerification: true,
    isUserVerified: true,
    automaticPresenceSimulation: true,
  } as const;
  const { authenticatorId } = await session.send('WebAuthn.addVirtualAuthenticator', { options });
  return {
    stopVerifying: () =>
      session.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false }),
    /** Chromium makes no passkey on a reader that has verification and fails it. */
    async replaceWithOneThatCannotVerify() {
      await session.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
      await session.send('WebAuthn.addVirtualAuthenticator', {
        options: { ...options, hasUserVerification: false, isUserVerified: false },
      });
    },
  };
}

/**
 * Changes the options on their way to the page, as an attacker would: asked for
 * `required`, Chromium itself stops an unverified answer before it is sent.
 */
async function tamper(page: Page, endpoint: string, change: object) {
  await page.route(`**/api/auth/passkey/${endpoint}*`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), ...change } });
  });
}

const answerTo = (page: Page, endpoint: string) =>
  page.waitForResponse((response) => response.url().endsWith(`/api/auth/passkey/${endpoint}`));

/** The code tells this refusal from others with the same status, such as a lost challenge. */
async function expectRefused(answer: Response, code: string) {
  expect(answer.status()).toBe(400);
  expect(await answer.json()).toMatchObject({ code });
}

const count = async (table: 'passkey' | 'session') =>
  (await query(`SELECT 1 FROM "${table}" WHERE "userId" = $1`, [MEMBER.id])).rowCount;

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

async function useButton(page: Page) {
  await page.goto('/sign-in');
  await (await hydrated(page.getByRole('button', { name: 'Entrar con huella' }))).click();
}

test.use({ server: 'yearEnd', member: null });

let reader: Awaited<ReturnType<typeof addReader>>;

test.beforeEach(async ({ page }, testInfo) => {
  await page.setExtraHTTPHeaders(clientIp(testInfo));
  reader = await addReader(page);
  // Without the email field's offer, only the button can start the prompt. Set
  // before the first load: signing out reaches /sign-in without a new one.
  await page.addInitScript(() => {
    window.PublicKeyCredential.isConditionalMediationAvailable = async () => false;
  });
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

  test.describe('from a device that did not verify the person', () => {
    test.use({
      refused: { status: 400, path: '/api/auth/passkey/verify-authentication' },
    });

    test('the sign-in is refused', async ({ page, context }, testInfo) => {
      await signInWithPassword(context, testInfo);
      await addPasskey(page);
      await signOut(page);
      await reader.stopVerifying();
      await tamper(page, 'generate-authenticate-options', { userVerification: 'discouraged' });
      const sessions = await count('session');

      const answer = answerTo(page, 'verify-authentication');
      await useButton(page);
      await expectRefused(await answer, 'AUTHENTICATION_FAILED');
      await expect(
        page.getByText('No pudimos entrar con tu huella. Probá de nuevo.')
      ).toBeVisible();
      await expect(page).toHaveURL(/\/sign-in$/);
      expect(await count('session')).toBe(sessions);
    });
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

test.describe('a device that did not verify the person', () => {
  test.use({
    refused: { status: 400, path: '/api/auth/passkey/verify-registration' },
  });

  test('cannot add a passkey', async ({ page, context }, testInfo) => {
    await signInWithPassword(context, testInfo);
    await reader.replaceWithOneThatCannotVerify();
    await tamper(page, 'generate-register-options', {
      authenticatorSelection: { residentKey: 'required', userVerification: 'discouraged' },
    });

    const settings = await openSettings(page);
    const answer = answerTo(page, 'verify-registration');
    await settings.getByRole('button', { name: 'Agregar este dispositivo' }).click();
    await expectRefused(await answer, 'FAILED_TO_VERIFY_REGISTRATION');
    await expect(page.getByText('No pudimos agregar la huella. Probá de nuevo.')).toBeVisible();
    expect(await count('passkey')).toBe(0);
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
