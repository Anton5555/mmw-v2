import { expect, test as setup } from '@playwright/test';
import { MEMBERS, PASSWORD, SESSIONS } from './data';
import { clientIp, serverUrl, statePath } from './fixtures';

for (const [server, member] of SESSIONS) {
  setup(`sign in ${member} on ${server}`, async ({ playwright }, testInfo) => {
    const url = serverUrl(server);
    const request = await playwright.request.newContext({
      baseURL: url,
      extraHTTPHeaders: { origin: url, ...clientIp(testInfo) },
    });
    const response = await request.post('/api/auth/sign-in/email', {
      data: { email: MEMBERS[member].email, password: PASSWORD },
    });
    expect(response.status()).toBe(200);
    await request.storageState({ path: statePath(server, member) });
    await request.dispose();
  });
}
