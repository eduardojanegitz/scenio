// Dois Chromes separados tocando o vídeo real. O número do quadro é lido dos PIXELS,
// uma régua independente do motor. Uso: node test/browser.mjs [commands|playback]
import puppeteer from 'puppeteer-core';
import { startServer } from '../server.mjs';
import { runScenario } from '../scenario.mjs';
import { percentile } from '../public/core.mjs';
import { CHROME } from '../tools/chrome.mjs';

const part = process.argv[2] ?? 'commands';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = await startServer({ port: 0, host: '127.0.0.1' });
const browsers = [];
async function open(name, mobile) {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
  browsers.push(b);
  const p = await b.newPage();
  p.on('pageerror', (e) => { console.error(name, e.message); process.exitCode = 1; });
  if (mobile) await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto(`http://127.0.0.1:${srv.port}/?nome=${name}`);
  await p.waitForFunction('document.getElementById("v").readyState >= 3');
  await p.click('#ready');
  await p.waitForFunction('client.ready && client.online');
  return p;
}
// Lê o quadro exibido no instante T (relógio do próprio computador, comum aos dois).
const readFrame = (T) => new Promise((done) => {
  const v = document.getElementById('v');
  const g = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }).getContext('2d', { willReadFrequently: true });
  setTimeout(() => {
    g.drawImage(v, 0, 0, 640, 360);
    const late = Date.now() - T;
    let n = 0;
    for (let i = 0; i < 16; i++) if (g.getImageData(i * 40 + 20, 330, 1, 1).data[0] > 127) n |= 1 << i;
    done({ pos: n / 30 - late / 1000, late });
  }, T - Date.now());
});
try {
  const [a, b] = await Promise.all([open('computador', false), open('celular', true)]);
  await sleep(800);
  if (part === 'commands') {
    const rep = await runScenario(srv.room, { minutes: 0.05, commands: 32, duels: 6, dropMs: 3000 });
    for (const c of rep.checks) console.log(`${c.pass ? 'OK   ' : 'FALHA'} ${c.name}: ${c.value}`);
    console.log(JSON.stringify(rep.detail));
    if (!rep.pass) process.exitCode = 1;
  } else {
    await a.click('[data-k=play]');
    await sleep(3000);
    const real = [], own = [];
    for (let i = 0; i < 80; i++) {
      const T = Date.now() + 150;
      const [x, y] = await Promise.all([a.evaluate(readFrame, T), b.evaluate(readFrame, T)]);
      const g = srv.room.gap(...srv.room.clients.keys());
      real.push(Math.abs(x.pos - y.pos) * 1000);
      if (g) own.push(Math.abs(g.between) * 1000);
      await sleep(350);
    }
    const f = (v) => `p50 ${percentile(v, 50).toFixed(0)} ms, p95 ${percentile(v, 95).toFixed(0)} ms, máx ${Math.max(...v).toFixed(0)} ms (${v.length} medições)`;
    console.log(`Lido nos pixels:   ${f(real)}\nMedido pelo motor: ${f(own)}`);
    if (percentile(real, 95) > 250) process.exitCode = 1;
    await b.click('[data-k=pause]'); await sleep(1500);
    const T = Date.now() + 150;
    const [x, y] = await Promise.all([a.evaluate(readFrame, T), b.evaluate(readFrame, T)]);
    const paused = await Promise.all([a, b].map((p) => p.evaluate('document.getElementById("v").paused')));
    const d = Math.abs(x.pos + x.late / 1000 - y.pos - y.late / 1000) * 1000;
    console.log(`Pausados: ${paused}; diferença entre quadros: ${d.toFixed(0)} ms`);
    if (!paused.every(Boolean) || d > 70) process.exitCode = 1;
    await a.screenshot({ path: 'results/tela-computador.png', fullPage: true });
    await b.screenshot({ path: 'results/tela-celular.png', fullPage: true });
  }
} finally { await Promise.all(browsers.map((b) => b.close())); srv.close(); }
