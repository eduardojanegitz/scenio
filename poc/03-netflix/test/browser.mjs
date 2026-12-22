// Dois Chromes com a extensão real numa IMITAÇÃO do player. Nada aqui acessa a Netflix: todo pedido a
// www.netflix.com é respondido localmente. Uso: node test/browser.mjs <controles|sala|semapi|roteiro> [-v] [--janelas]
// --janelas: duas janelas do mesmo Chrome, em vez de dois Chromes separados.
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { startServer } from '../server.mjs';
import { runScenario } from '../../01-sync-engine/scenario.mjs';
import { percentile } from '../../01-sync-engine/public/core.mjs';
import { CHROME } from '../../01-sync-engine/tools/chrome.mjs';

const part = process.argv[2] ?? 'controles', verbose = process.argv.includes('-v'), windows = process.argv.includes('--janelas');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = fs.readFileSync('test/fake-netflix.html', 'utf8');
const video = '../01-sync-engine/public/video.mp4', size = fs.statSync(video).size, fd = fs.openSync(video);
const srv = await startServer({ port: 0, host: '127.0.0.1' });
if (verbose) srv.room.listeners.add((c, m) => m.t === 'diag' && console.log((performance.now() / 1000).toFixed(2), c.name, m.text));
const browsers = [];
let bad = 0;
const check = (ok, text) => { console.log(`${ok ? 'OK   ' : 'FALHA'} ${text}`); if (!ok) bad++; };

function answer(req) {
  const u = new URL(req.url());
  if (u.protocol === 'chrome-extension:') return req.continue();
  if (u.hostname !== 'www.netflix.com') return req.abort();
  if (u.pathname === '/fake/video.mp4') {
    const start = +(/bytes=(\d+)/.exec(req.headers().range ?? '')?.[1] ?? 0), end = Math.min(size, start + 1_000_000) - 1;
    const body = Buffer.alloc(end - start + 1);
    fs.readSync(fd, body, 0, body.length, start);
    return req.respond({ status: 206, headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${size}` }, body });
  }
  return req.respond({ status: 200, contentType: 'text/html', body: html });
}
async function open(title, query = '') {
  const shared = windows && browsers[0];
  const b = shared || await puppeteer.launch({ executablePath: CHROME, headless: true, pipe: true, enableExtensions: [path.resolve('dist')], args: ['--mute-audio'] });
  if (!shared) browsers.push(b);
  const p = await b.newPage(windows ? { type: 'window' } : undefined);
  p.on('pageerror', (e) => check(false, `erro na página: ${e.message}`));
  await p.setRequestInterception(true);
  p.on('request', (r) => { Promise.resolve(answer(r)).catch(() => {}); });
  await p.setViewport({ width: 1000, height: 700 });
  await p.goto(`https://www.netflix.com/watch/${title}${query}`);
  await p.waitForSelector('>>> #toggle', { timeout: 10_000 });
  await (await p.$('>>> #toggle')).click();
  await p.waitForFunction(() => document.querySelector('html > div').shadowRoot.getElementById('server').value);
  const field = await p.$('>>> #server');
  await field.click({ count: 3 }); await field.type(`127.0.0.1:${srv.port}`);
  await press(p, 'connect');
  await until(p, 'info', 'Conexão: ativa');
  return p;
}
const text = (p, id) => p.$eval(`>>> #${id}`, (e) => (e.hidden ? '' : e.textContent));
const press = async (p, id) => { const h = await p.waitForSelector(`>>> #${id}`, { visible: true, timeout: 10_000 }); await h.click(); };
async function until(p, id, part, ms = 10_000) { const t = Date.now(); while (Date.now() - t < ms) { if ((await text(p, id)).includes(part)) return true; await sleep(100); } throw new Error(`não apareceu "${part}"; painel: ${await text(p, id)}`); }
const look = (p) => p.evaluate(() => { const v = document.querySelector('video'); return { pos: v.currentTime, at: Date.now(), paused: v.paused, error: document.querySelector('[data-uia]')?.textContent ?? null, seeks }; });
const gap = async (a, b) => { const [x, y] = await Promise.all([look(a), look(b)]); return { ms: Math.abs((x.pos - y.pos) - (x.paused ? 0 : (x.at - y.at) / 1000)) * 1000, x, y }; };
const commands = () => srv.room.log.filter((x) => x.changed).length;
try {
  const query = part === 'semapi' ? '?semapi' : process.argv.find((x) => x.startsWith('?')) ?? ''; // ex.: '?antes=700&depois=400'
  const other = part === 'sala' ? 200 : 100;
  const [a, b] = windows ? [await open(100, query), await open(other, query)] : await Promise.all([open(100, query), open(other, query)]);
  await press(a, 'use');
  if (part === 'sala') {
    await until(b, 'info', 'outro título'); check(true, 'avisa que a sala está em outro título');
    check(!(await b.$eval('>>> #ready', (e) => !e.hidden)), 'não deixa ficar pronto no título errado');
    await Promise.all([b.waitForNavigation(), press(b, 'go')]);
    check(b.url().endsWith('/watch/100'), 'abre o título da sala');
  } else {
    await Promise.all([press(a, 'ready'), press(b, 'ready')]);
    await until(a, 'info', 'Outro computador: pronto'); await sleep(1200);
    const key = (p, k) => p.evaluate(() => document.activeElement?.blur()).then(() => p.keyboard.press(k));
    if (part === 'roteiro') {
      const rep = await runScenario(srv.room, { minutes: 0.3, commands: 12, duels: 3, rest: 800, dropMs: 4000, tolerance: 0.5, latencyLimit: null, seekRange: 300 });
      for (const c of rep.checks) check(c.pass, `${c.name}: ${c.value}`);
      if (rep.detail.failures.length) console.log(JSON.stringify(rep.detail.failures));
    } else if (part === 'semapi') {
      await until(a, 'info', 'só tocar e pausar'); check(true, 'sem a função interna, avisa a limitação');
      await key(a, ' '); await sleep(4000); let g = await gap(a, b);
      check(!g.x.paused && !g.y.paused && g.ms < 500, `tocar ainda funciona: diferença ${g.ms.toFixed(0)} ms`);
      await key(b, ' '); await sleep(2000); g = await gap(a, b);
      check(g.x.paused && g.y.paused, `pausar ainda funciona: diferença ${g.ms.toFixed(0)} ms`);
    } else {
      await key(a, ' '); await sleep(4000); let g = await gap(a, b);
      check(!g.x.paused && !g.y.paused && g.ms < 500, `tocar pelo teclado: diferença ${g.ms.toFixed(0)} ms`);
      check(commands() === 1, `um único comando (${commands()})`);
      const ms = []; for (let i = 0; i < 40; i++) { ms.push((await gap(a, b)).ms); await sleep(250); }
      check(percentile(ms, 95) <= 500, `10 s tocando: p50 ${percentile(ms, 50).toFixed(0)} ms, p95 ${percentile(ms, 95).toFixed(0)} ms`);
      const from = (await look(b)).pos, n = commands(); await key(a, 'ArrowRight'); await sleep(6000); g = await gap(a, b);
      check(g.y.pos - from > 30 && g.ms < 500 && !g.y.paused, `avançar 30 s: o outro foi de ${from.toFixed(1)} para ${g.y.pos.toFixed(1)}, diferença ${g.ms.toFixed(0)} ms`);
      check(commands() === n + 1, `avanço gerou um único comando (${commands() - n})`);
      await key(b, ' '); await sleep(2500); g = await gap(a, b);
      check(g.x.paused && g.y.paused && g.ms < 500, `pausar pelo outro: diferença ${g.ms.toFixed(0)} ms`);
      check(commands() === n + 2, `sem laço (${commands() - n - 2} comando extra)`);
      const c = commands(), at = (await look(a)).pos; await key(b, 'ArrowLeft'); await sleep(3000); g = await gap(a, b);
      check(g.x.paused && g.y.paused && at - g.x.pos > 8 && g.ms < 500, `voltar 10 s em pausa: o outro foi de ${at.toFixed(1)} para ${g.x.pos.toFixed(1)}, diferença ${g.ms.toFixed(0)} ms`);
      check(commands() === c + 1, `um único comando (${commands() - c})`);
      await key(a, ' '); await sleep(4000); g = await gap(a, b);
      check(!g.x.paused && !g.y.paused && g.ms < 500, `retomar: diferença ${g.ms.toFixed(0)} ms`);
      if (g.x.paused || g.y.paused || g.ms >= 500) { // reencontra sozinho?
        const t = Date.now(); let steady = 0;
        while (Date.now() - t < 12_000 && steady < 5) { await sleep(200); const n = await gap(a, b); steady = !n.x.paused && !n.y.paused && n.ms < 500 ? steady + 1 : 0; }
        console.log(steady < 5 ? 'não se reencontraram em 16 s' : `reencontro ${((Date.now() - t) / 1000 + 3).toFixed(1)} s depois do play`);
      }
      await a.screenshot({ path: 'results/tela.png' });
    }
    const end = await gap(a, b);
    check(!end.x.error && !end.y.error, `nenhum erro do player (${end.x.error ?? 'nenhum'}, ${end.y.error ?? 'nenhum'}); avanços: ${end.x.seeks} e ${end.y.seeks}`);
  }
} catch (e) { check(false, e.message); }
finally { await Promise.all(browsers.map((b) => b.close())); srv.close(); process.exitCode = bad ? 1 : 0; }
