// Liga o servidor de salas (Cloudflare local) e o site. Não usa conta nem internet, exceto o YouTube.
import { spawn } from 'node:child_process';
import net from 'node:net';
const port = process.env.PORT ?? '5173', rooms = process.env.ROOMS_PORT ?? '8787';
const env = { ...process.env, PORT: port, ROOMS_PORT: rooms, CI: '1' };
const run = (file, args) => spawn(process.execPath, [file, ...args], { env, stdio: ['ignore', 'inherit', 'inherit'] });
const answers = () => new Promise((ok) => { const c = net.connect(+rooms, '127.0.0.1', () => { c.destroy(); ok(true); }); c.on('error', () => ok(false)); });
const children = [run('node_modules/wrangler/bin/wrangler.js', ['dev', '--ip', '127.0.0.1', '--port', rooms, '--inspector-port', String(+rooms + 1000), '--persist-to', `.wrangler/state-${rooms}`, '--var', 'ALLOWED_ORIGINS:*'])];
const stop = () => { children.forEach((c) => c.kill()); process.exit(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
children[0].on('exit', stop);
while (!(await answers())) await new Promise((r) => setTimeout(r, 200)); // o site só abre quando as salas respondem
children.push(run('node_modules/vite/bin/vite.js', []));
children[1].on('exit', stop);
