// Dois Chromes com o YouTube real. A posição é conferida no <video> interno do player, sem passar pela API.
// Uso: node test/browser.mjs <controles|erro|roteiro>
import puppeteer from 'puppeteer-core';
import { startServer } from '../server.mjs';
import { runScenario } from '../../01-sync-engine/scenario.mjs';
import { percentile } from '../../01-sync-engine/public/core.mjs';
import { CHROME } from '../../01-sync-engine/tools/chrome.mjs';

const part = process.argv[2] ?? 'controles', verbose = process.argv.includes('-v');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = await startServer({ port: 0, host: '127.0.0.1' });
if (verbose) srv.room.listeners.add((c, m) => m.t === 'diag' && console.log((performance.now() / 1000).toFixed(2), c.name, m.text));
const browsers = [];
let bad = 0;
const check = (ok, text) => { console.log(`${ok ? 'OK   ' : 'FALHA'} ${text}`); if (!ok) bad++; };
async function open(name, mobile) {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
  browsers.push(b);
  const p = await b.newPage();
  p.on('pageerror', (e) => check(false, `${name}: ${e.message}`));
  await p.setViewport(mobile ? { width: 390, height: 844, hasTouch: true } : { width: 1000, height: 900 });
  await p.goto(`http://127.0.0.1:${srv.port}/?nome=${name}`);
  await p.waitForFunction('window.client?.online');
  return p;
}
const ready = async (p) => { await p.waitForSelector('#ready:not([disabled])', { timeout: 20_000 }); await p.click('#ready'); await p.waitForFunction('client.ready', { timeout: 45_000 }); };
const frame = (p) => p.frames().find((f) => f.url().includes('youtube.com/embed'));
const look = (p) => frame(p).evaluate(() => { const v = document.querySelector('video'); return { pos: v.currentTime, at: Date.now(), paused: v.paused }; });
const gap = async (a, b) => { const [x, y] = await Promise.all([look(a), look(b)]); return { ms: Math.abs((x.pos - y.pos) - (x.paused ? 0 : (x.at - y.at) / 1000)) * 1000, x, y }; };
try {
  const [a, b] = await Promise.all([open('computador', false), open('celular', true)]);
  if (part === 'erro') {
    await a.type('#link', 'https://youtu.be/kJQP7kiw5Fk'); await a.click('#form button');
    await b.waitForFunction('client.failed', { timeout: 15_000 });
    await sleep(500);
    const texts = await Promise.all([a, b].map((p) => p.$eval('#notice', (e) => e.textContent)));
    check(texts.every((t) => t.includes('fora do YouTube')), `aviso nos dois: "${texts[0]}"`);
    await b.type('#link', 'isto não é um link'); await b.click('#form button');
    check((await b.$eval('#notice', (e) => e.textContent)).includes('Não reconheci'), 'link inválido é recusado');
    await b.$eval('#link', (e) => { e.value = ''; });
    await b.type('#link', 'https://www.youtube.com/watch?v=YE7VzlLtp-4&t=30s'); await b.click('#form button');
    await sleep(1500);
    await Promise.all([ready(a), ready(b)]);
    check(true, 'a sala voltou a funcionar com outro vídeo');
  } else {
    await Promise.all([ready(a), ready(b)]); await sleep(1200);
    if (part === 'roteiro') {
      const rep = await runScenario(srv.room, { minutes: 0.4, commands: 16, duels: 4, dropMs: 4000, tolerance: 0.5, latencyLimit: null, seekRange: 35, spots: [20, 30, 10, 40] });
      for (const c of rep.checks) check(c.pass, `${c.name}: ${c.value}`);
      if (rep.detail.failures.length) console.log(JSON.stringify(rep.detail.failures));
    } else {
      const versions = () => srv.room.log.filter((x) => x.changed).length;
      // Clique e teclado DENTRO do player: são os controles do YouTube, não os nossos.
      const box = await (await a.$('#screen')).boundingBox();
      const tap = () => a.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await tap(); await sleep(6000);
      let g = await gap(a, b);
      check(!g.x.paused && !g.y.paused && g.ms < 500, `tocar pelo YouTube: os dois tocando, diferença ${g.ms.toFixed(0)} ms`);
      check(versions() === 1, `um único comando gerado (${versions()})`);
      const ms = []; for (let i = 0; i < 40; i++) { ms.push((await gap(a, b)).ms); await sleep(250); }
      check(percentile(ms, 95) <= 500, `10 s tocando: p50 ${percentile(ms, 50).toFixed(0)} ms, p95 ${percentile(ms, 95).toFixed(0)} ms`);
      const before = (await look(b)).pos; await a.keyboard.press('ArrowRight'); await a.keyboard.press('ArrowRight'); await a.keyboard.press('ArrowRight'); await sleep(6000);
      g = await gap(a, b);
      check(g.y.pos - before > 17 && g.ms < 500, `avançar pelo teclado do YouTube: o outro foi de ${before.toFixed(1)} para ${g.y.pos.toFixed(1)}, diferença ${g.ms.toFixed(0)} ms`);
      const n = versions(); await tap(); await sleep(2500); g = await gap(a, b);
      check(g.x.paused && g.y.paused && g.ms < 500, `pausar pelo YouTube: os dois pausados, diferença ${g.ms.toFixed(0)} ms`);
      check(versions() === n + 1, 'pausa gerou um único comando');
      await sleep(2000); check(versions() === n + 1, 'sem laço depois da pausa');
      const bb = await (await b.$('#screen')).boundingBox(); await b.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await sleep(5000);
      g = await gap(a, b); check(!g.x.paused && !g.y.paused && g.ms < 500, `retomar pelo outro aparelho: diferença ${g.ms.toFixed(0)} ms`);
      await a.screenshot({ path: 'results/tela-computador.png' }); await b.screenshot({ path: 'results/tela-celular.png' });
    }
  }
} catch (e) {
  check(false, e.message);
  for (const [i, b] of browsers.entries()) await (await b.pages()).at(-1)?.screenshot({ path: `results/falha-${part}-${i}.png` }).catch(() => {});
}
finally { await Promise.all(browsers.map((b) => b.close())); srv.close(); process.exitCode = bad ? 1 : 0; }
