import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from '../01-sync-engine/room.mjs';
import { runScenario } from '../01-sync-engine/scenario.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const UNKNOWN = 43_200;

class TitleRoom extends Room {
  constructor(options) { super(options); this.setVideo(null); }
  setVideo(video) { this.state = { version: this.state.version + 1, playing: false, pos: 0, at: 0, duration: UNKNOWN, video }; this.broadcast(); }
  receive(client, m) {
    if (m.t === 'video') { if (/^\d{1,12}$/.test(m.id)) this.setVideo(m.id); }
    else if (m.t === 'duration') { if (m.video === this.state.video && this.state.duration === UNKNOWN && m.duration > 0 && m.duration < UNKNOWN) this.state = { ...this.state, duration: m.duration }; }
    else super.receive(client, m);
  }
}

export async function startServer({ port = 4330, host = '0.0.0.0', diagnostics = false } = {}) {
  const room = new TitleRoom({ duration: UNKNOWN });
  const server = http.createServer((_, res) => res.end('Servidor da PoC 3 ligado.'));
  // Só extensões conversam com a sala: uma página qualquer aberta no navegador é recusada.
  const wss = new WebSocketServer({ server, maxPayload: 4096, verifyClient: ({ origin }) => /^chrome-extension:\/\//.test(origin ?? '') });
  wss.on('connection', (ws) => room.attach(ws));
  let running = false, lines = 0;
  room.listeners.add(async (client, m) => {
    if (m.t === 'diag' && diagnostics && lines++ < 8000) fs.appendFileSync(path.join(root, 'results/diagnostico.log'), `${new Date().toISOString()} [${client.name}] v${room.state.version} ${String(m.text).replace(/[\r\n]/g, ' ').slice(0, 400)}\n`);
    if (m.t !== 'runTest' || running) return;
    running = true;
    try {
      const report = await runScenario(room, { minutes: 2, commands: 12, duels: 3, rest: 1500, tolerance: 0.5, latencyLimit: null, seekRange: 300, say: (text) => room.all({ t: 'progress', text }) });
      report.finishedAt = new Date().toISOString();
      fs.writeFileSync(path.join(root, `results/${report.finishedAt.replace(/[:.]/g, '-')}.json`), JSON.stringify(report, null, 2));
      room.all({ t: 'report', report });
      for (const c of report.checks) console.log(`${c.pass ? 'OK   ' : 'FALHA'} ${c.name}: ${c.value}`);
    } catch (e) { room.all({ t: 'progress', text: `Teste interrompido: ${e.message}` }); }
    running = false;
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, host, ok));
  return { room, port: server.address().port, close: () => { room.close(); wss.clients.forEach((c) => c.terminate()); wss.close(); server.close(); server.closeAllConnections(); } };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port } = await startServer({ port: +(process.env.PORT ?? 4330), diagnostics: true });
  console.log(`Neste computador, use no painel: localhost:${port}`);
  for (const list of Object.values(os.networkInterfaces())) for (const i of list) if (i.family === 'IPv4' && !i.internal) console.log(`No outro computador (mesmo Wi-Fi): ${i.address}:${port}`);
}
