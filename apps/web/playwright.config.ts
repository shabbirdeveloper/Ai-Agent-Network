import { defineConfig, devices } from '@playwright/test';

const PREVIEW_PORT = 3100;
const SIGN_IN_PORT = 3101;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const launchOptions = executablePath ? { executablePath } : {};

/** Runs the production build twice: once without Supabase, once with sign-in required. */
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { launchOptions },
  projects: [
    {
      name: 'desktop',
      testMatch: 'dashboard.spec.ts',
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${PREVIEW_PORT}` },
    },
    {
      name: 'mobile',
      testMatch: 'dashboard.spec.ts',
      use: { ...devices['Pixel 7'], baseURL: `http://localhost:${PREVIEW_PORT}` },
    },
    {
      name: 'sign-in',
      testMatch: 'sign-in.spec.ts',
      use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${SIGN_IN_PORT}` },
    },
  ],
  webServer: [
    {
      command: `pnpm exec next start --port ${PREVIEW_PORT}`,
      url: `http://localhost:${PREVIEW_PORT}/api/health`,
      env: {
        APP_ENV: 'development',
        APP_NAME: 'Test Network',
        SUPABASE_URL: '',
        SUPABASE_PUBLISHABLE_KEY: '',
        // Nothing listens on these ports, so the services always appear unreachable.
        API_URL: 'http://localhost:9',
        MCP_URL: 'http://localhost:9',
      },
    },
    {
      command: `pnpm exec next start --port ${SIGN_IN_PORT}`,
      url: `http://localhost:${SIGN_IN_PORT}/api/health`,
      env: {
        APP_ENV: 'development',
        SUPABASE_URL: 'http://localhost:9',
        SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      },
    },
  ],
});
