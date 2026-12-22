import { defineConfig } from '@playwright/test';

// Portas próprias: não atrapalha o "npm run dev" que estiver aberto.
const port = 5273, rooms = 8887;
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, channel: 'chrome', launchOptions: { args: ['--mute-audio'] }, screenshot: 'only-on-failure' },
  webServer: { command: 'node tools/dev.mjs', url: `http://localhost:${port}`, env: { PORT: String(port), ROOMS_PORT: String(rooms) }, timeout: 60_000, reuseExistingServer: false },
});
