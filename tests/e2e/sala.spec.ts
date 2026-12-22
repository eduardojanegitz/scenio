// Duas pessoas, YouTube real. A posição é lida no <video> interno do player, sem passar pelo nosso código.
import { expect, test, type Browser, type Page } from '@playwright/test';

const VIDEO = 'https://www.youtube.com/watch?v=YE7VzlLtp-4', OTHER = 'https://youtu.be/aqz-KE-bpKQ', MISSING = 'https://youtu.be/AAAAAAAAAAA';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function person(browser: Browser, mobile = false) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { throw e; });
  return page;
}
async function enter(page: Page, name: string) {
  await page.getByLabel('Seu nome').fill(name);
  await page.getByRole('button', { name: 'Entrar' }).click();
}
async function room(browser: Browser) {
  const a = await person(browser), b = await person(browser, true);
  await a.goto('/');
  await a.getByLabel('Link do YouTube').fill(VIDEO);
  await a.getByRole('button', { name: 'Criar sala' }).click();
  await enter(a, 'Ana');
  const invite = await a.getByLabel('Link do convite').inputValue();
  await b.goto(new URL(invite).pathname);
  await expect(b.getByText('Ana está esperando você')).toBeVisible();
  await enter(b, 'Beto');
  return { a, b, invite };
}
const ready = async (p: Page, timeout = 25_000) => { await p.getByRole('button', { name: 'Estou pronto' }).click({ timeout }); };
const look = (p: Page) => p.frames().find((f) => f.url().includes('youtube.com/embed'))!.evaluate(() => { const v = document.querySelector('video')!; return { pos: v.currentTime, at: Date.now(), paused: v.paused }; });
async function gap(a: Page, b: Page) {
  const [x, y] = await Promise.all([look(a), look(b)]);
  return { ms: Math.abs(x.pos - y.pos - (x.paused ? 0 : (x.at - y.at) / 1000)) * 1000, x, y };
}
const version = (p: Page) => p.evaluate(() => (window as any).scenio.view.state.version as number);
/** Espera os dois ficarem como pedido, juntos, por 1 s seguido. Devolve quanto demorou. */
async function together(a: Page, b: Page, paused: boolean, limit = 12_000) {
  const t = Date.now(); let steady = 0, g = await gap(a, b);
  while (Date.now() - t < limit) {
    g = await gap(a, b);
    steady = g.x.paused === paused && g.y.paused === paused && g.ms < 500 ? steady + 1 : 0;
    if (steady === 5) return Date.now() - t - 1000;
    await sleep(200);
  }
  throw new Error(`não ficaram juntos: diferença ${g.ms.toFixed(0)} ms, pausados ${g.x.paused}/${g.y.paused}, posições ${g.x.pos.toFixed(1)}/${g.y.pos.toFixed(1)}`);
}
async function playing(browser: Browser) {
  const r = await room(browser);
  await Promise.all([ready(r.a), ready(r.b)]);
  // Na preparação os dois vídeos também andam por um instante: só vale depois que a sala começou.
  await expect.poll(() => r.a.evaluate(() => (window as any).scenio.view.state.started as boolean), { timeout: 45_000 }).toBe(true);
  await together(r.a, r.b, false, 45_000);
  return r;
}

test('criar, convidar, ficar pronto e começar junto; controles dos dois lados', async ({ browser }) => {
  const { a, b, invite } = await playing(browser);
  expect(invite).not.toContain('localhost');
  let sent = 0;
  const counted = await a.evaluate(() => { const l = (window as any).scenio.link, send = l.send.bind(l); (window as any).sent = 0; l.send = (m: unknown) => { (window as any).sent++; send(m); }; return Date.now(); });
  const ms: number[] = [];
  for (let i = 0; i < 40; i++) { ms.push((await gap(a, b)).ms); await sleep(200); }
  ms.sort((x, y) => x - y);
  console.log(`8 s tocando: p50 ${ms[20].toFixed(0)} ms, p95 ${ms[37].toFixed(0)} ms`);
  expect(ms[37]).toBeLessThan(500);
  sent = await a.evaluate(() => (window as any).sent);
  const rate = sent / ((Date.now() - counted) / 1000);
  console.log(`mensagens por segundo, por aparelho: ${rate.toFixed(2)}`);
  expect(rate).toBeLessThan(0.4); // o plano gratuito depende disto

  let v = await version(a);
  await b.getByRole('button', { name: 'Pausar' }).click();
  console.log(`pausar: ${await together(a, b, true)} ms`);
  expect(await version(a)).toBe(v + 1);
  const from = (await look(a)).pos;
  await a.getByRole('button', { name: 'Avançar 10 s' }).click();
  await b.getByRole('button', { name: 'Tocar' }).click();
  console.log(`avançar e tocar: ${await together(a, b, false)} ms`);
  expect((await look(b)).pos).toBeGreaterThan(from + 9);
  expect(await version(a)).toBe(v + 3);

  v = await version(a); // agora pelos controles do próprio YouTube
  const box = (await a.locator('iframe').boundingBox())!;
  await a.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await together(a, b, true);
  await sleep(1500); expect(await version(a)).toBe(v + 1);
  await a.screenshot({ path: 'test-results/computador.png' }); await b.screenshot({ path: 'test-results/celular.png', fullPage: true });
});

test('sala espera quem trava, quem sai da página e quem cai', async ({ browser }) => {
  const { a, b } = await playing(browser);
  // Trava: o player de Beto passa a informar que não anda (o YouTube não deixa provocar um anúncio).
  await b.evaluate(() => Object.defineProperty((window as any).scenio.player, 'stalled', { configurable: true, get: () => true }));
  await expect(a.getByText('Esperando Beto. O vídeo volta sozinho.')).toBeVisible({ timeout: 6000 });
  await expect(b.getByText('A sala está esperando você')).toBeVisible();
  await expect.poll(async () => (await look(a)).paused).toBe(true);
  await b.evaluate(() => { delete (window as any).scenio.player.stalled; });
  console.log(`volta depois da trava: ${await together(a, b, false)} ms`);

  const hide = (on: boolean) => b.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  await hide(true);
  await expect(a.getByText('fora da página')).toBeVisible();
  await a.getByRole('button', { name: 'Continuar sem esperar' }).click();
  await expect.poll(async () => (await look(a)).paused).toBe(false);
  await sleep(1500); await hide(false);
  console.log(`volta depois de sair da página: ${await together(a, b, false)} ms`);

  await b.reload(); // perde tudo que estava na memória
  await expect(a.getByText('Esperando Beto')).toBeVisible();
  await ready(b);
  console.log(`depois do novo "Estou pronto": ${await together(a, b, false, 40_000)} ms`);
});

test('queda de rede curta e longa', async ({ browser }) => {
  const { a, b } = await playing(browser);
  const drop = (ms: number) => b.evaluate((t) => {
    const Real = window.WebSocket, end = Date.now() + t;
    window.WebSocket = class extends Real { constructor(url: string | URL) { super(Date.now() < end ? 'ws://127.0.0.1:9' : url); if (Date.now() >= end) window.WebSocket = Real; } } as typeof WebSocket;
    (window as any).scenio.link.ws.close();
  }, ms);
  const v = await version(a);
  await drop(2000);
  await expect(b.getByText('Sem conexão. Tentando voltar…')).toBeVisible();
  await expect(b.getByText('Sem conexão. Tentando voltar…')).toBeHidden({ timeout: 8000 });
  await together(a, b, false);
  expect(await version(a)).toBe(v); // não pausou ninguém
  await drop(9000);
  await expect(a.getByText('Esperando Beto')).toBeVisible({ timeout: 8000 });
  await expect(b.getByText('Sem conexão. Tentando voltar…')).toBeHidden({ timeout: 15_000 });
  console.log(`volta depois da queda longa: ${await together(a, b, false)} ms`);
});

test('trocar o vídeo, vídeo inexistente e link inválido', async ({ browser }) => {
  const { a, b } = await playing(browser);
  const change = async (p: Page, link: string) => { const field = p.getByLabel('Link do YouTube'); if (!(await field.isVisible())) await p.getByRole('button', { name: 'Trocar vídeo' }).click(); await field.fill(link); await p.getByRole('button', { name: 'Trocar para os dois' }).click(); };
  await change(b, 'isto não é um link');
  await expect(b.getByText('Não reconheci esse link do YouTube.')).toBeVisible();
  await change(b, MISSING);
  await Promise.all([a, b].map((p) => ready(p, 4000).catch(() => {}))); // o YouTube pode recusar antes ou só ao tentar tocar
  for (const p of [a, b]) await expect(p.getByText('Escolham outro vídeo.')).toBeVisible({ timeout: 15_000 });
  await a.screenshot({ path: 'test-results/erro.png' });
  await change(a, OTHER);
  await Promise.all([ready(a), ready(b)]);
  console.log(`outro vídeo: ${await together(a, b, false, 40_000)} ms`);
});

test('convite inexistente, sala cheia e aba repetida', async ({ browser }) => {
  const { a, b, invite } = await room(browser);
  await expect(a.getByText('ainda não está pronto')).toHaveCount(2);
  const c = await person(browser);
  await c.goto(new URL(invite).pathname);
  await expect(c.getByText('Esta sala já está completa')).toBeVisible();
  await c.goto(`/s/${'a'.repeat(20)}`); await expect(c.getByText('Esta sala não existe mais')).toBeVisible();
  await c.goto('/s/curto'); await expect(c.getByText('Este convite não é válido')).toBeVisible();
  const copy = await b.context().newPage(), key = await b.evaluate(() => JSON.stringify(sessionStorage));
  await copy.addInitScript((s) => { for (const [k, v] of Object.entries(JSON.parse(s))) sessionStorage.setItem(k, v as string); }, key);
  await copy.goto(new URL(invite).pathname);
  await expect(b.getByText('A sala foi aberta em outra aba')).toBeVisible();
  await expect(copy.getByRole('button', { name: 'Estou pronto' })).toBeEnabled({ timeout: 20_000 });
});

test('tela cheia: vídeo ocupa tudo, controles não o cobrem e a sala segue junta', async ({ browser }) => {
  const { a, b } = await playing(browser);
  const boxes = () => a.evaluate(() => { const r = (s: string) => document.querySelector(s)!.getBoundingClientRect(); const v = r('.stage-video'), c = r('.stage-controls'); return { full: !!document.fullscreenElement, video: v.height, end: v.bottom, controls: c.top, height: c.height, bottom: c.bottom, screen: innerHeight }; });
  await a.getByRole('button', { name: 'Tela cheia' }).click();
  await a.mouse.move(300, 100);
  await a.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect.poll(async () => { const x = await boxes(); return x.full && x.video >= x.screen - 11; }).toBe(true);
  await together(a, b, false);
  await b.getByRole('button', { name: 'Pausar' }).click(); // a outra pessoa pausa: os controles aparecem
  await together(a, b, true);
  await a.screenshot({ path: 'test-results/tela-cheia.png' });
  let x = await boxes();
  expect(x.height).toBeGreaterThan(80); expect(x.controls).toBeGreaterThanOrEqual(x.end - 1); expect(x.bottom).toBeLessThanOrEqual(x.screen + 1);
  await a.getByRole('button', { name: 'Tocar' }).click();
  await together(a, b, false);
  await a.mouse.move(300, 100);
  await a.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect.poll(async () => (await boxes()).height).toBeLessThanOrEqual(11);
  x = await boxes(); await a.mouse.move(300, x.screen - 4); // encostar embaixo traz os controles de volta
  await a.getByRole('button', { name: 'Sair da tela cheia' }).click();
  await expect.poll(async () => (await boxes()).full).toBe(false);
  await together(a, b, false);
});

test('conversa e reações: chegam, não cobrem o vídeo, sobrevivem a uma queda e não mexem na sala', async ({ browser }) => {
  const { a, b } = await playing(browser);
  const v = await version(a), write = async (p: Page, text: string) => { await p.getByLabel('Mensagem').fill(text); await p.getByLabel('Mensagem').press('Enter'); };
  await a.getByRole('button', { name: 'Escrever' }).click(); await b.getByRole('button', { name: 'Escrever' }).click();
  await write(a, 'Oi, <b>Beto</b> https://exemplo.com');
  const bubble = b.locator('.balao');
  await expect(bubble).toHaveText('Oi, <b>Beto</b> https://exemplo.com', { timeout: 1500 }); // texto puro: nem HTML, nem link
  expect(await b.locator('.balao a, .balao b').count()).toBe(0);
  await write(b, 'palavra'.repeat(42)); // sem espaços, perto do limite
  await expect(a.locator('.balao')).toHaveCount(2);
  for (const p of [a, b]) {
    const x = await p.evaluate(() => ({ video: document.querySelector('.stage-video')!.getBoundingClientRect().bottom, tops: [...document.querySelectorAll('.balao')].map((e) => e.getBoundingClientRect().top), wide: document.documentElement.scrollWidth > innerWidth }));
    expect(Math.min(...x.tops)).toBeGreaterThan(x.video); expect(x.wide).toBe(false);
  }
  await b.getByRole('button', { name: 'Parar de escrever' }).click();
  await b.getByRole('button', { name: 'Reagir' }).click(); await b.getByRole('button', { name: 'Risada' }).click();
  await expect(a.locator('.reacao')).toHaveCount(1, { timeout: 1500 });
  const clip = await a.evaluate(() => { const r = document.querySelector('.reacoes:has(.reacao)')!; return { y: getComputedStyle(r).overflowY, top: r.getBoundingClientRect().top - document.querySelector('.stage-video')!.getBoundingClientRect().bottom }; });
  expect(clip.y).toBe('clip'); expect(clip.top).toBeGreaterThanOrEqual(0);
  // Queda no meio do envio: chega uma vez só, sem a pessoa fazer nada.
  await a.evaluate(() => { (window as any).scenio.link.ws.close(); });
  await write(a, 'depois da queda');
  await b.getByRole('button', { name: /^Conversa/ }).click();
  const list = b.getByRole('list', { name: 'Mensagens' });
  await a.getByRole('button', { name: /^Conversa/ }).click();
  if (!(await list.getByText('depois da queda').count())) { // digitada sem conexão: fica no campo, nada se perde
    await expect.poll(async () => { if (await list.getByText('depois da queda').count()) return true; await a.getByLabel('Mensagem').first().press('Enter'); return false; }, { timeout: 8000 }).toBe(true);
  }
  await sleep(1500); await expect(list.getByText('depois da queda')).toHaveCount(1);
  await expect(list.getByRole('listitem')).toHaveCount(3);
  const size = b.viewportSize()!;
  for (const width of [320, 360]) { await b.setViewportSize({ width, height: 740 }); await expect.poll(() => b.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width); }
  await b.setViewportSize(size);
  // As duas falam ao mesmo tempo, várias vezes: a ordem final é a mesma nos dois aparelhos.
  for (let i = 0; i < 4; i++) { await Promise.all([a, b].map((p, k) => p.evaluate((t) => (window as any).scenio.say(t), `${k ? 'b' : 'a'}${i}`))); await sleep(300); }
  const texts = (p: Page) => p.getByRole('list', { name: 'Mensagens' }).locator('li p').allInnerTexts();
  await expect.poll(async () => (await texts(a)).length).toBe(11);
  expect(await texts(a)).toEqual(await texts(b));
  await together(a, b, false);
  expect(await version(a)).toBe(v); // conversar não pausa nem muda a reprodução
  // Só com o teclado: fechar devolve o foco a quem abriu.
  for (const name of [/^Conversa/, /^Trocar vídeo/]) {
    const tab = a.getByRole('button', { name }); if (await tab.getAttribute('aria-expanded') !== 'true') { await tab.focus(); await a.keyboard.press('Enter'); }
    await a.locator('.painel input').focus(); await a.keyboard.press('Escape'); await expect(tab).toBeFocused();
  }
  await a.getByRole('button', { name: 'Parar de escrever' }).click();
  for (const name of ['Escrever', 'Reagir']) { const open = a.getByRole('button', { name, exact: true }); await open.focus(); await a.keyboard.press('Enter'); await expect(open).toHaveCount(0); await a.keyboard.press('Escape'); await expect(open).toBeFocused(); }
});

test('mensagem em tela cheia abre uma faixa embaixo do vídeo e ela some sozinha', async ({ browser }) => {
  const { a, b } = await playing(browser);
  const box = () => a.evaluate(() => { const r = (s: string) => document.querySelector(s)!.getBoundingClientRect(); return { video: r('.stage-video').bottom, top: r('.stage-controls').top, height: r('.stage-controls').height }; });
  await a.getByRole('button', { name: 'Tela cheia' }).click();
  await a.mouse.move(300, 100); await a.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect.poll(async () => (await box()).height, { timeout: 10_000 }).toBeLessThanOrEqual(11);
  await b.getByRole('button', { name: 'Escrever' }).click(); await b.getByLabel('Mensagem').fill('Olha isso'); await b.getByLabel('Mensagem').press('Enter');
  await expect(a.locator('.fala')).toContainText('Olha isso');
  const x = await box(); expect(x.height).toBeGreaterThan(40); expect(x.top).toBeGreaterThanOrEqual(x.video - 1);
  await expect.poll(async () => (await box()).height, { timeout: 10_000 }).toBeLessThanOrEqual(11);
  await together(a, b, false);
});
