import { defineConfig } from '@playwright/test';

// SITE=https://... testa um site publicado; sem isso, ensaia a publicação neste computador.
const site = process.env.SITE;
export default defineConfig({
  testDir: 'tests/producao',
  timeout: 90_000,
  workers: 2,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: site ?? 'http://localhost:5373', channel: 'chrome', launchOptions: { args: ['--mute-audio'] } },
  webServer: site ? undefined : { command: 'node tools/production.mjs', port: 8987, timeout: 60_000, reuseExistingServer: false },
});
