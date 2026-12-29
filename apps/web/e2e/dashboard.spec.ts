import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('shows three disconnected agents and says sign-in is off', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));

  await page.goto('/');
  await expect(page).toHaveURL(/\/agents$/);
  await expect(page).toHaveTitle('Agents | Test Network');
  await expect(page.getByRole('group', { name: /Muse AI|Claude Duet|ChatGPT Dots/ })).toHaveCount(
    3,
  );
  await expect(page.getByText('Disconnected', { exact: true })).toHaveCount(3);
  await expect(page.getByText('Connected', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('note')).toContainText('Sign-in is not set up');
  expect(problems).toEqual([]);
});

test('reports services that cannot be reached', async ({ page }) => {
  await page.goto('/agents');
  await page.getByRole('link', { name: 'System status' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'System status' })).toBeVisible();
  await expect(page.getByText('Not reachable')).toHaveCount(2);
});

test('shows the MCP endpoint, labels the example and invents no agents', async ({ page }) => {
  await page.goto('/agents');
  await page.getByRole('link', { name: 'Connections' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Connections' })).toBeVisible();
  await expect(page.getByText('http://localhost:9/mcp', { exact: true })).toBeVisible();
  await expect(page.getByText('Example, not a real credential')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Registered agents' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Test the server' }).click();
  await expect(page.getByText(/^Failed: /)).toHaveCount(3);
});

for (const path of [
  '/agents',
  '/connections',
  '/meetings',
  '/work',
  '/integrations/muse',
  '/integrations/claude',
  '/integrations/chatgpt',
  '/status',
  '/connect?client_id=a',
]) {
  test(`${path} is accessible and does not scroll sideways`, async ({ page }) => {
    await page.goto(path);
    // The loading screen comes first. Check the page itself, not its placeholder.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

test('sends security headers with a fresh nonce', async ({ request }) => {
  const read = async () => (await request.get('/agents')).headers();
  const [first, second] = [await read(), await read()];
  const policy = first['content-security-policy'] ?? '';
  expect(policy).toContain(`frame-ancestors 'none'`);
  expect(policy).not.toContain('unsafe-');
  expect(policy).not.toBe(second['content-security-policy']);
  expect(first['x-content-type-options']).toBe('nosniff');
  expect(first['x-powered-by']).toBeUndefined();
});
