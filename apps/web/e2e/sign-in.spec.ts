import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

for (const path of [
  '/',
  '/agents',
  '/connections',
  '/integrations/muse',
  '/integrations/claude',
  '/integrations/chatgpt',
  '/status',
  '/does-not-exist',
]) {
  test(`${path} sends signed-out visitors to sign in`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
  });
}

test('keeps an approval request through sign-in, but no other address', async ({ page }) => {
  await page.goto('/connect?client_id=a&state=b');
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await expect(page.locator('input[name=next]')).toHaveValue('/connect?client_id=a&state=b');
  await page.goto('/sign-in?next=https://evil.example/connect?a=b');
  await expect(page.locator('input[name=next]')).toHaveCount(0);
});

test('refuses live updates to signed-out visitors', async ({ request }) => {
  const id = '00000000-0000-4000-8000-000000000001';
  const url = `/api/live?organizationId=${id}&agentId=${id}`;
  expect((await request.get(url, { maxRedirects: 0 })).status()).toBe(401);
});

test('ignores a forged session cookie', async ({ page, context, baseURL }) => {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const expires = Math.floor(Date.now() / 1000) + 3_600;
  const token = `${encode({ alg: 'ES256', kid: 'x' })}.${encode({ sub: 'x', role: 'authenticated', exp: expires })}.c2ln`;
  const session = { access_token: token, refresh_token: 'x', expires_at: expires, user: {} };
  await context.addCookies([
    { name: 'sb-localhost-auth-token', value: `base64-${encode(session)}`, url: baseURL ?? '' },
  ]);
  await page.goto('/agents');
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('reports a failed sign-in and keeps the email address', async ({ page }) => {
  await page.goto('/sign-in');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByLabel('Email address').fill('person@example.com');
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#sign-in-error')).toContainText('Sign-in is not responding');
  await expect(page.getByLabel('Email address')).toHaveValue('person@example.com');
});
