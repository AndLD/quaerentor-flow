import { defineConfig, devices } from '@playwright/test'

// The end-to-end specs of the web (record 0007): the built app behind an edge like Caddy's, over the built API with a stub of Cognito, a
// desktop and a 360-pixel phone. CI installs Playwright's Chromium; on a developer's machine the installed Chrome is used, so nothing is
// downloaded. The backend needs Docker (PostgreSQL and Redis in containers).
const EDGE_PORT = 3100
const WEB_PORT = 3102
const API_PORT = 3101
const CI = Boolean(process.env['CI'])
const channel = CI ? {} : { channel: 'chrome' }

const server = (port: number, path: string): { url: string; reuseExistingServer: boolean; timeout: number } => ({
  url: `http://127.0.0.1:${String(port)}${path}`,
  reuseExistingServer: !CI,
  timeout: 300000
})

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${String(EDGE_PORT)}`, trace: 'retain-on-failure', ...channel },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } } }
  ],
  webServer: [
    {
      // The API and what it needs are built here, so that the command alone is enough on a fresh checkout
      command:
        'npm run build -w @quaerentor/kernel -w @quaerentor/contracts -w @quaerentor/modules -w @quaerentor/api -w @quaerentor/runner && node ../api/test/e2e/support/backend.mjs',
      env: { E2E_API_PORT: String(API_PORT), E2E_SITE_URL: `http://localhost:${String(EDGE_PORT)}` },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 60000 },
      ...server(API_PORT, '/api/ready')
    },
    {
      command: `npm run build && npm run start -- --port ${String(WEB_PORT)}`,
      env: { API_URL: `http://127.0.0.1:${String(API_PORT)}/api` },
      ...server(WEB_PORT, '/uk')
    },
    {
      command: 'node e2e/support/edge.mjs',
      env: { E2E_EDGE_PORT: String(EDGE_PORT), E2E_WEB_PORT: String(WEB_PORT), E2E_API_PORT: String(API_PORT) },
      ...server(EDGE_PORT, '/uk')
    }
  ]
})
