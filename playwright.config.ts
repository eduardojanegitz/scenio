import { defineConfig } from '@playwright/test';

// Portas próprias: não atrapalha o "npm run dev" que estiver aberto.
// CENA=1 liga a placa de vídeo e testa com o cinema 3D; sem isso, vale a imagem parada.
const port = 5273, rooms = 8887;
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, channel: 'chrome', launchOptions: { args: ['--mute-audio', ...(process.env.CENA ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : [])] }, screenshot: 'only-on-failure' },
  webServer: { command: 'node tools/dev.mjs', url: `http://localhost:${port}`, env: { PORT: String(port), ROOMS_PORT: String(rooms) }, timeout: 60_000, reuseExistingServer: false },
});
