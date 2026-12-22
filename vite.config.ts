import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';

const port = Number(process.env.PORT ?? 5173), rooms = `http://127.0.0.1:${process.env.ROOMS_PORT ?? 8787}`;
const addresses = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
const lan = addresses.find((a) => a.startsWith('192.168.')) ?? addresses.find((a) => a.startsWith('10.')) ?? addresses[0];

/** Só no desenvolvimento: guarda em logs/ o que cada aparelho mediu. */
const deviceLog = (): Plugin => ({
  name: 'registro-dos-aparelhos',
  configureServer(server) {
    server.middlewares.use('/__log', (req, res) => {
      let body = '';
      req.on('data', (d) => { if (body.length < 100_000) body += d; });
      req.on('end', () => { fs.mkdirSync('logs', { recursive: true }); fs.appendFileSync(path.join('logs', `aparelhos-${port}.log`), `${body}\n`); res.end(); });
    });
  },
});

// Sem isto, o site publicado procuraria as salas no endereço errado.
if (process.env.VERCEL && !process.env.VITE_ROOMS_URL) throw new Error('Defina VITE_ROOMS_URL com o endereço do servidor de salas.');

export default defineConfig(({ command }) => ({
  cacheDir: `node_modules/.vite-${port}`, // testes e uso normal ligados ao mesmo tempo
  plugins: [react(), tailwind(), deviceLog()],
  // "localhost" não abre no celular: em desenvolvimento, o convite usa o endereço da rede.
  define: { __LAN_ORIGIN__: JSON.stringify(command === 'serve' && lan ? `http://${lan}:${port}` : null) },
  build: { assetsInlineLimit: 0 }, // a política de segurança do site só aceita letras servidas como arquivo
  server: { host: true, port, strictPort: true, proxy: { '/api': { target: rooms, ws: true } }, watch: { ignored: ['**/poc/**', '**/logs/**', '**/.wrangler/**', '**/test-results/**'] } },
  test: { include: ['tests/*.test.ts'] },
}));
