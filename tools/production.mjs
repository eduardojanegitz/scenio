// Ensaio da publicação neste computador: site compilado, com as regras do vercel.json, e salas em outro endereço.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
const port = 5373, rooms = 8987, origin = `http://localhost:${port}`, api = `http://localhost:${rooms}`, out = 'node_modules/.ensaio';
const build = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', out], { env: { ...process.env, VITE_ROOMS_URL: api }, stdio: 'inherit' });
if (build.status) process.exit(1);
const worker = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', String(rooms), '--inspector-port', String(rooms + 1000), '--persist-to', '.wrangler/state-ensaio', '--var', `ALLOWED_ORIGINS:${origin}`], { env: { ...process.env, CI: '1' }, stdio: ['ignore', 'inherit', 'inherit'] });
const headers = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers[0].headers.map(({ key, value }) => [key, value.replace(/https:\/\/\S+\.workers\.dev wss:\/\/\S+\.workers\.dev/, `${api} ${api.replace('http', 'ws')}`)]);
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8' };
http.createServer((req, res) => {
  const wanted = path.join(out, path.normalize(new URL(req.url, origin).pathname)), file = fs.existsSync(wanted) && fs.statSync(wanted).isFile() ? wanted : path.join(out, 'index.html');
  for (const [k, v] of headers) res.setHeader(k, v);
  res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
}).listen(port);
const stop = () => { worker.kill(); process.exit(); };
worker.on('exit', stop); process.on('SIGINT', stop); process.on('SIGTERM', stop);
