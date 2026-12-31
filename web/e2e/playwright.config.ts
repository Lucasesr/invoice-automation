import { defineConfig } from '@playwright/test';

// Testa o build estático publicado (dist-web) sob /demos/invoice-automation/. Porta 4761.
// PW_CHROME aponta para um Chromium já instalado, se o do Playwright não estiver disponível.
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts/,
  workers: 2,
  timeout: 45_000,
  use: {
    baseURL: 'http://127.0.0.1:4761',
    launchOptions: process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {},
  },
  webServer: {
    command: 'node web/e2e/serve-dist.mjs',
    cwd: '../../',
    url: 'http://127.0.0.1:4761/demos/invoice-automation/',
    reuseExistingServer: true,
    env: { PORT: '4761' },
  },
});
