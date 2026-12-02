import { defineConfig, devices } from '@playwright/test'
import { ADMIN_PORT, ADMIN_URL, API_DIR, API_PORT, API_URL, apiBuilt, TEST_DATABASE_URL } from './e2e/env'

/**
 * Admin end-to-end tests. Starts the built API (noctis-api/dist, never built from here) on 4100 against
 * noctis_test and the admin (next build + next start) on 5210. One worker: 8 GB machine, shared DB.
 * Set E2E_SKIP_BUILD=1 to reuse an existing .next build made with the same API_URL.
 */
const adminCommand = `${process.env.E2E_SKIP_BUILD ? '' : 'npm run build && '}npx next start --hostname 127.0.0.1 --port ${ADMIN_PORT}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: ADMIN_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    ...(apiBuilt
      ? [
          {
            name: 'api',
            command: 'node e2e/start-api.cjs',
            url: `${API_URL}/health`,
            reuseExistingServer: false,
            timeout: 60_000,
            stdout: 'pipe' as const,
            env: {
              E2E_API_DIR: API_DIR,
              DATABASE_URL: TEST_DATABASE_URL,
              DIRECT_URL: TEST_DATABASE_URL,
              // Not "test": that switches off real behaviour (logging, mail capture) in the API
              NODE_ENV: 'development',
              PORT: String(API_PORT),
              JWT_SECRET: 'e2e-only-jwt-secret-0123456789abcdefghijklmnopqr',
              ADMIN_ORIGIN: ADMIN_URL,
              ARGON_TIME_COST: '2',
              ARGON_MEMORY_COST: '4096',
            },
          },
        ]
      : []),
    {
      name: 'admin',
      command: adminCommand,
      url: `${ADMIN_URL}/login`,
      reuseExistingServer: false,
      timeout: 300_000,
      env: { API_URL, NEXT_TELEMETRY_DISABLED: '1' },
    },
  ],
})
