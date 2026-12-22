import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './room.mjs';
import { runScenario } from './scenario.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/core.mjs': ['core.mjs', 'text/javascript'],
  '/sync-client.mjs': ['sync-client.mjs', 'text/javascript'],
  '/video.mp4': ['video.mp4', 'video/mp4'],
};

function serve(req, res) {
  const entry = FILES[new URL(req.url, 'http://x').pathname];
  const file = entry && path.join(root, 'public', entry[0]);
  if (!file || !fs.existsSync(file)) { res.writeHead(404).end('Não encontrado'); return; }
  const size = fs.statSync(file).size;
  const head = { 'Content-Type': entry[1], 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0, end = size - 1;
  if (range) { // iPhone e avanço dependem de resposta parcial
    start = +range[1]; end = range[2] ? Math.min(+range[2], end) : end;
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    head['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  res.writeHead(range ? 206 : 200, { ...head, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') { res.end(); return; }
  pipeline(fs.createReadStream(file, { start, end }), res, () => {}); // fecha o arquivo se o celular desistir
}

export async function startServer({ port = 4310, host = '0.0.0.0', net = null, duration = 720, diagnostics = false } = {}) {
  const room = new Room({ duration, net });
  const server = http.createServer(serve);
  const wss = new WebSocketServer({ server, maxPayload: 4096 });
  wss.on('connection', (ws) => room.attach(ws));
  let running = false, lines = 0;
  room.listeners.add((client, m) => {
    if (m.t !== 'diag' || !diagnostics || lines++ > 5000) return;
    const text = String(m.text).replace(/[\r\n]/g, ' ').slice(0, 500);
    fs.appendFileSync(path.join(root, 'results/diagnostico.log'), `${new Date().toISOString()} [${client.name}] v${room.state.version} ${text}\n`);
  });
  room.listeners.add(async (client, m) => {
    if (m.t !== 'runTest' || running) return;
    running = true;
    try {
      const report = await runScenario(room, { minutes: m.quick ? 1 : 10, say: (text) => room.all({ t: 'progress', text }) });
      report.finishedAt = new Date().toISOString();
      const file = `results/${report.finishedAt.replace(/[:.]/g, '-')}.json`;
      fs.writeFileSync(path.join(root, file), JSON.stringify(report, null, 2));
      room.all({ t: 'report', report, file });
      console.log(`Teste ${report.pass ? 'aprovado' : 'reprovado'}: ${file}`);
      for (const c of report.checks) console.log(`  ${c.pass ? 'OK   ' : 'FALHA'} ${c.name}: ${c.value}`);
    } catch (e) { room.all({ t: 'progress', text: `Teste interrompido: ${e.message}` }); console.error(e); }
    running = false;
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(port, host, ok));
  return { room, port: server.address().port, close: () => { room.close(); wss.clients.forEach((c) => c.terminate()); wss.close(); server.close(); server.closeAllConnections(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(path.join(root, 'public/video.mp4'))) { console.error('Falta o vídeo de teste. Rode: npm run video'); process.exit(1); }
  const { port } = await startServer({ port: +(process.env.PORT ?? 4310), diagnostics: true });
  console.log(`Computador: http://localhost:${port}`);
  for (const list of Object.values(os.networkInterfaces())) for (const i of list) if (i.family === 'IPv4' && !i.internal) console.log(`Celular (mesmo Wi-Fi): http://${i.address}:${port}`);
}
