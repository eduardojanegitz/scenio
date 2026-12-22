// Força comportamentos de celular que o Chrome de computador não apresenta sozinho.
// Uso: node test/phone.mjs <iphone|iphone-troca-cara|sem-dados-em-pausa|play-interrompido|play-bloqueado|busca-lenta|normal>
import puppeteer from 'puppeteer-core';
import { startServer } from '../server.mjs';
import { CHROME } from '../tools/chrome.mjs';

const kind = process.argv[2] ?? 'normal';
const mode = process.argv[3] ?? ''; // iphone-troca-cara: 'sem-correcao' (motor antigo) ou 'com-dica' (como no iPhone real)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = await startServer({ port: 0, host: '127.0.0.1' });
const browsers = [];
async function open(name, quirk) {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
  browsers.push(b);
  const p = await b.newPage();
  p.on('pageerror', (e) => { console.error(name, e.message); process.exitCode = 1; });
  if (quirk) {
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await p.evaluateOnNewDocument((kind) => {
      const M = HTMLMediaElement.prototype, play = M.play;
      let calls = 0;
      M.play = function () {
        calls++;
        if (kind === 'play-interrompido' && calls === 3) return Promise.reject(new DOMException('interrompido', 'AbortError'));
        if (kind === 'play-bloqueado' && calls === 3) return Promise.reject(new DOMException('bloqueado', 'NotAllowedError'));
        return play.call(this);
      };
      if (kind === 'sem-dados-em-pausa') {
        const d = Object.getOwnPropertyDescriptor(M, 'readyState');
        Object.defineProperty(M, 'readyState', { get() { const r = d.get.call(this); return this.paused ? Math.min(r, 1) : r; } });
      }
      if (kind.startsWith('iphone')) {
        // Medido no iPhone real com YouTube: cada troca de velocidade congela cerca de 500 ms.
        const rateFreeze = kind === 'iphone-troca-cara' ? 500 : 30;
        // Baseado no registro do aparelho real: o play demora a andar, a busca é lenta e irregular.
        const s = Object.getOwnPropertyDescriptor(M, 'seeking'), c = Object.getOwnPropertyDescriptor(M, 'currentTime'), r = Object.getOwnPropertyDescriptor(M, 'playbackRate');
        let target = null, rate = 1, n = 0, seekTimer, iceTimer, iced = false;
        window.hiccup = (ms) => freeze(document.getElementById('v'), ms);
        window.seeks = 0; window.pauses = 0; window.rates = 0;
        const freeze = (v, ms) => { iced = true; r.set.call(v, 0); clearTimeout(iceTimer); iceTimer = setTimeout(() => { iced = false; if (target == null) r.set.call(v, rate); }, ms); };
        const p0 = M.play, z0 = M.pause;
        M.play = function () { if (this.paused) freeze(this, 600 + (n++ % 3) * 100); return p0.call(this); };
        M.pause = function () { if (!this.paused) window.pauses++; return z0.call(this); };
        Object.defineProperty(M, 'playbackRate', { get() { return rate; }, set(x) { if (x === rate) return; rate = x; window.rates++; if (target == null && !iced) freeze(this, rateFreeze); } });
        Object.defineProperty(M, 'seeking', { get() { return target != null || s.get.call(this); } });
        Object.defineProperty(M, 'currentTime', { get() { return target ?? c.get.call(this); }, set(x) {
          target = x; window.seeks++; r.set.call(this, 0); clearTimeout(seekTimer);
          seekTimer = setTimeout(() => { c.set.call(this, target); target = null; freeze(this, this.paused ? 0 : 500); }, this.paused ? [600, 2800, 1000][n++ % 3] : 300);
        } });
      }
      if (kind === 'busca-lenta') { // cada busca leva de 1,5 a 4 s, de forma irregular
        // Como num aparelho real: a imagem congela e a posição informada já é a de destino.
        const s = Object.getOwnPropertyDescriptor(M, 'seeking'), c = Object.getOwnPropertyDescriptor(M, 'currentTime'), r = Object.getOwnPropertyDescriptor(M, 'playbackRate');
        let target = null, rate = 1, n = 0, timer;
        Object.defineProperty(M, 'playbackRate', { get() { return rate; }, set(x) { rate = x; if (target == null) r.set.call(this, x); } });
        Object.defineProperty(M, 'seeking', { get() { return target != null || s.get.call(this); } });
        Object.defineProperty(M, 'currentTime', { get() { return target ?? c.get.call(this); }, set(x) {
          target = x; r.set.call(this, 0); clearTimeout(timer);
          timer = setTimeout(() => { c.set.call(this, target); target = null; r.set.call(this, rate); }, [1500, 4000, 2500][n++ % 3]);
        } });
      }
    }, kind);
  }
  await p.goto(`http://127.0.0.1:${srv.port}/?nome=${name}`);
  await p.waitForFunction('document.getElementById("v").duration > 0');
  await p.click('#ready');
  await p.waitForFunction('client.ready && client.online');
  return p;
}
try {
  const [a, b] = await Promise.all([open('computador', false), open('celular', true)]);
  if (mode === 'sem-correcao') await b.evaluate('client.checkRateCost = () => {}');
  await b.evaluate(`client.costlyRate = ${mode === 'com-dica'}`);
  await sleep(500);
  const look = () => b.evaluate(() => { const v = document.getElementById('v'); return { pos: v.currentTime, paused: v.paused, drift: client.drift, again: !document.getElementById('ready').hidden }; });
  await b.click('[data-k=play]'); await sleep(3000);
  if (kind === 'play-bloqueado') {
    const s = await look();
    if (!s.again) throw new Error('o botão "Estou pronto" não voltou');
    await b.click('#ready'); await sleep(2500);
  }
  if (kind === 'play-interrompido') { // o motor pode parar um instante se ficou adiantado; depois tem que seguir 2 s sem parar
    let steady = 0;
    for (let i = 0; i < 25 && steady < 10; i++) { steady = (await look()).paused ? 0 : steady + 1; await sleep(200); }
    if (steady < 10) throw new Error('não se recuperou sozinho');
  }
  await b.click('[data-j="10"]'); await sleep(kind === 'busca-lenta' ? 16000 : 8000);
  if (kind.startsWith('iphone')) {
    const limit = kind === 'iphone' ? 250 : 400;
    // Um engasgo forçado garante que haja diferença a corrigir; sem ele o teste passa por sorte.
    if (kind !== 'iphone') { await b.evaluate('hiccup(450)'); await sleep(9000); } // tempo para o motor aprender que a troca custa caro
    const count = () => b.evaluate('({ seeks, pauses, rates })');
    const c0 = await count(), drifts = [];
    for (let i = 0; i < 40; i++) { drifts.push(Math.abs((await look()).drift * 1000)); await sleep(250); }
    const c1 = await count(), worst = Math.max(...drifts);
    console.log(`       em 10 s já estabilizado: ${c1.seeks - c0.seeks} buscas, ${c1.pauses - c0.pauses} pausas, ${c1.rates - c0.rates} trocas de velocidade, pior diferença ${worst.toFixed(0)} ms`);
    if (c1.seeks > c0.seeks || c1.pauses > c0.pauses || worst > limit || (kind !== 'iphone' && c1.rates > c0.rates)) process.exitCode = 1;
  }
  const x = await look(); await sleep(1000); const y = await look();
  const moved = y.pos - x.pos, ok = !y.paused && moved > 0.7 && Math.abs(y.drift) < (kind === 'iphone-troca-cara' ? 0.4 : 0.25);
  const loop = srv.room.log.filter((l) => l.origin === 'nativo').length;
  console.log(`${ok && !loop && !process.exitCode ? 'OK   ' : 'FALHA'} ${kind} ${mode}: andou ${moved.toFixed(2)} s em 1 s, pausado=${y.paused}, diferença ${(y.drift * 1000).toFixed(0)} ms, comandos nativos indevidos: ${loop}`);
  if (!ok || loop) process.exitCode = 1;
} catch (e) { console.log(`FALHA ${kind}: ${e.message}`); process.exitCode = 1; }
finally { await Promise.all(browsers.map((b) => b.close())); srv.close(); }
