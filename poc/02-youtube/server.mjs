import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from '../01-sync-engine/room.mjs';
import { runScenario } from '../01-sync-engine/scenario.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const JS = 'text/javascript';
const FILES = {
  '/': ['public/index.html', 'text/html; charset=utf-8'], '/youtube-player.mjs': ['public/youtube-player.mjs', JS], '/room-client.mjs': ['public/room-client.mjs', JS],
  '/engine/sync-client.mjs': ['../01-sync-engine/public/sync-client.mjs', JS], '/engine/core.mjs': ['../01-sync-engine/public/core.mjs', JS],
};
const UNKNOWN = 43_200; // duração ainda não informada pelo player

class YouTubeRoom extends Room {
  constructor(options) { super(options); this.setVideo(options.video); }
  setVideo(video) {
    this.state = { version: this.state.version + 1, playing: false, pos: 0, at: 0, duration: UNKNOWN, video };
    this.broadcast();
  }
  receive(client, m) {
    if (m.t === 'video') { if (/^[\w-]{11}$/.test(m.id)) this.setVideo(m.id); }
    else if (m.t === 'duration') {
      if (m.video === this.state.video && this.state.duration === UNKNOWN && m.duration > 0 && m.duration < UNKNOWN) this.state = { ...this.state, duration: m.duration };
    } else if (m.t === 'situation') this.all({ t: 'situation', id: client.id, name: client.name, text: String(m.text ?? '').slice(0, 120) });
    else super.receive(client, m);
  }
}

export async function startServer({ port = 4320, host = '0.0.0.0', video = 'aqz-KE-bpKQ', diagnostics = false, scenario = {} } = {}) {
  const room = new YouTubeRoom({ duration: UNKNOWN, video });
  const server = http.createServer((req, res) => {
    const entry = FILES[new URL(req.url, 'http://x').pathname];
    if (!entry) { res.writeHead(404).end('Não encontrado'); return; }
    // O YouTube exige saber qual página incorpora o player.
    res.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': 'no-store', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    fs.createReadStream(path.join(root, entry[0])).pipe(res);
  });
  const wss = new WebSocketServer({ server, maxPayload: 4096 });
  wss.on('connection', (ws) => room.attach(ws));
  let running = false, lines = 0;
  room.listeners.add(async (client, m) => {
    if (m.t === 'diag' && diagnostics && lines++ < 8000) {
      fs.appendFileSync(path.join(root, 'results/diagnostico.log'), `${new Date().toISOString()} [${client.name}] v${room.state.version} ${String(m.text).replace(/[\r\n]/g, ' ').slice(0, 500)}\n`);
    }
    if (m.t !== 'runTest' || running) return;
    running = true;
    try {
      const report = await runScenario(room, { minutes: 2, commands: 20, duels: 5, tolerance: 0.5, latencyLimit: null, seekRange: 300, ...scenario, say: (text) => room.all({ t: 'progress', text }) });
      Object.assign(report, { video: room.state.video, finishedAt: new Date().toISOString() });
      const file = `results/${report.finishedAt.replace(/[:.]/g, '-')}.json`;
      fs.writeFileSync(path.join(root, file), JSON.stringify(report, null, 2));
      room.all({ t: 'report', report, file });
      for (const c of report.checks) console.log(`${c.pass ? 'OK   ' : 'FALHA'} ${c.name}: ${c.value}`);
    } catch (e) { room.all({ t: 'progress', text: `Teste interrompido: ${e.message}` }); }
    running = false;
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, host, ok));
  return { room, port: server.address().port, close: () => { room.close(); wss.clients.forEach((c) => c.terminate()); wss.close(); server.close(); server.closeAllConnections(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port } = await startServer({ port: +(process.env.PORT ?? 4320), diagnostics: true });
  console.log(`Computador: http://localhost:${port}`);
  for (const list of Object.values(os.networkInterfaces())) for (const i of list) if (i.family === 'IPv4' && !i.internal) console.log(`Celular (mesmo Wi-Fi): http://${i.address}:${port}`);
}
