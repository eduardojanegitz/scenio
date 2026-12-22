// Só usa o que uma pessoa vê: vale para o ensaio local e para o site publicado.
import { expect, test, type Page } from '@playwright/test';

const look = (p: Page) => p.frames().find((f) => f.url().includes('youtube.com/embed'))!.evaluate(() => { const v = document.querySelector('video')!; return { pos: v.currentTime, at: Date.now(), paused: v.paused }; });

test('duas pessoas assistem juntas no site compilado', async ({ browser }) => {
  const problems: string[] = [];
  const open = async () => {
    const p = await (await browser.newContext()).newPage();
    p.on('pageerror', (e) => problems.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && /Content Security|CORS/i.test(m.text()) && !m.location().url.includes('youtube.com')) problems.push(m.text()); });
    return p;
  };
  const a = await open(), b = await open();
  await a.goto('/');
  await a.getByLabel('Link do YouTube').fill('https://www.youtube.com/watch?v=YE7VzlLtp-4');
  await a.getByRole('button', { name: 'Criar sala' }).click();
  await a.getByLabel('Seu nome').fill('Ana'); await a.getByRole('button', { name: 'Entrar' }).click();
  await expect(a.getByAltText('QR Code do convite')).toBeVisible();
  await b.goto(await a.getByLabel('Link do convite').inputValue());
  await b.getByLabel('Seu nome').fill('Beto'); await b.getByRole('button', { name: 'Entrar' }).click();
  await Promise.all([a, b].map((p) => p.getByRole('button', { name: 'Estou pronto' }).click({ timeout: 25_000 })));
  const gap = async () => { const [x, y] = await Promise.all([look(a), look(b)]); return x.paused || y.paused ? Infinity : Math.abs(x.pos - y.pos - (x.at - y.at) / 1000) * 1000; };
  await expect.poll(gap, { timeout: 40_000 }).toBeLessThan(500);
  await a.waitForTimeout(3000);
  const ms: number[] = [];
  for (let i = 0; i < 30; i++) { ms.push(await gap()); await a.waitForTimeout(200); }
  ms.sort((x, y) => x - y); console.log(`p50 ${ms[15].toFixed(0)} ms, p95 ${ms[28].toFixed(0)} ms`);
  expect(ms[28]).toBeLessThan(500);
  await a.getByRole('button', { name: 'Escrever' }).click(); await a.getByLabel('Mensagem').fill('Oi, Beto'); await a.getByLabel('Mensagem').press('Enter');
  await expect(b.locator('.balao')).toHaveText('Oi, Beto', { timeout: 3000 });
  await b.getByRole('button', { name: 'Reagir' }).click(); await b.getByRole('button', { name: 'Risada' }).click();
  await expect(a.locator('.reacao')).toHaveCount(1, { timeout: 2000 });
  await b.getByRole('button', { name: 'Fechar reações' }).click();
  // Aba escondida: o relógio reserva precisa ser aceito pelas regras de segurança do site, e some quando ela volta.
  const hide = (value: boolean) => b.evaluate((v) => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, value);
  await hide(true); await expect.poll(() => b.workers().filter((w) => w.url().includes('batida')).length).toBe(1);
  await hide(false); await expect.poll(() => b.workers().filter((w) => w.url().includes('batida')).length).toBe(0);
  await b.getByRole('button', { name: 'Pausar' }).click();
  await expect.poll(async () => (await look(a)).paused).toBe(true);
  expect(problems).toEqual([]);
});

test('privacidade abre e não existe registro técnico no site publicado', async ({ page }) => {
  await page.goto('/privacidade'); await expect(page.getByRole('heading', { name: 'Privacidade' })).toBeVisible();
  expect(await page.evaluate(() => 'scenio' in window)).toBe(false);
});

test.describe('proteções, só no ensaio local', () => {
  test.skip(!!process.env.SITE);
  const api = 'http://localhost:8987/api/rooms', data = { video: 'YE7VzlLtp-4' }, Origin = 'http://localhost:5373';
  test('recusa outros sites e limita a criação de salas', async ({ request, page }) => {
    expect((await request.post(api, { data })).status()).toBe(403);
    expect((await request.post(api, { data, headers: { Origin: 'https://outro-site.example' } })).status()).toBe(403);
    await page.route(api, (r) => r.fulfill({ status: 503, headers: { 'Access-Control-Allow-Origin': Origin }, json: { error: 'unavailable' } }));
    await page.goto('/'); await page.getByLabel('Link do YouTube').fill('YE7VzlLtp-4'); await page.getByRole('button', { name: 'Criar sala' }).click();
    await expect(page.getByText('volta às 21h')).toBeVisible();
    await page.waitForTimeout(4000); // deixa o outro teste criar a sala dele antes de esgotar o limite
    const codes: number[] = [];
    for (let i = 0; i < 30; i++) codes.push((await request.post(api, { data, headers: { Origin } })).status());
    expect(codes[0]).toBe(201); expect(codes.at(-1)).toBe(429);
  });
});
