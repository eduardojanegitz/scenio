// Roteiro da PoC: o servidor conduz os DOIS dispositivos reais e mede contra os critérios combinados.
import { percentile } from './public/core.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const TOLERANCE = 0.25; // s

export async function runScenario(room, { minutes = 10, commands = 50, duels = 10, dropMs = 10_000, tolerance = TOLERANCE, latencyLimit = 300, seekRange = 500, spots = [60, 120, 100, 200], rest = 300, say = () => {} } = {}) {
  const [a, b] = [...room.clients.values()].filter((c) => c.ready).map((c) => c.id);
  if (!a || !b) throw new Error('São necessários dois dispositivos prontos.');
  const names = { [a]: room.clients.get(a).name, [b]: room.clients.get(b).name };
  const tell = (id, msg) => { const c = room.clients.get(id); if (c) room.send(c, { t: 'do', ...msg }); };
  const firstLog = room.log.length, firstVersion = room.state.version;
  let issued = 0;
  const order = (id, kind, pos, at) => { issued++; tell(id, { action: 'command', kind, pos, at }); };

  async function until(fn, timeout) {
    const t0 = room.now();
    while (room.now() - t0 < timeout) { const v = fn(); if (v) return v; await sleep(20); }
    return null;
  }
  const aligned = (since) => () => { const g = room.gap(a, b); return g && g.at > since && Math.abs(g.between) <= tolerance && Math.abs(g.x) <= tolerance && Math.abs(g.y) <= tolerance ? g : null; };
  async function go(id, kind, pos) {
    const v = room.state.version, t0 = room.now();
    order(id, kind, pos);
    const accepted = await until(() => room.state.version > v, 5500);
    return !!accepted && !!(await until(aligned(t0), 4000));
  }

  // 1. Comandos alternados entre os dois dispositivos
  say(`Etapa 1 de 5: ${commands} comandos`);
  if (room.state.playing) await go(a, 'pause');
  await go(a, 'seek', 5);
  const startLog = room.log.length;
  let ok = 0;
  const failures = [];
  for (let i = 0; i < commands; i++) {
    const kind = ['play', 'seek', 'pause', 'seek'][i % 4];
    const pos = kind === 'seek' ? 10 + ((i * 37) % seekRange) : undefined;
    const by = i % 2 ? b : a;
    if (await go(by, kind, pos)) ok++; else failures.push({ i, kind, by: names[by] });
    await sleep(rest);
  }
  const mine = room.log.slice(startLog).filter((x) => x.changed);
  await sleep(500);
  const latencies = [], perDevice = { [a]: [], [b]: [] };
  for (const c of mine) for (const x of room.applied.filter((x) => x.version === c.version)) { latencies.push(x.at - c.sentAt); perDevice[x.client]?.push(x.at - c.sentAt); }

  // 2. Reprodução contínua
  say(`Etapa 2 de 5: ${minutes} min de reprodução contínua. Pode filmar as duas telas.`);
  if (room.state.playing) await go(b, 'pause');
  await go(a, 'seek', 0);
  await go(b, 'play');
  await sleep(3000); // acomodação inicial, fora da medição
  const gaps = [];
  let missing = 0;
  const end = room.now() + minutes * 60_000;
  while (room.now() < end) {
    const g = room.gap(a, b);
    if (g) gaps.push(Math.abs(g.between) * 1000); else missing++;
    await sleep(500);
  }

  // 3. Queda de rede, um dispositivo de cada vez, com avanço feito pelo outro durante a queda
  const drops = [];
  for (const [off, on] of [[b, a], [a, b]]) {
    say(`Etapa 3 de 5: queda de ${dropMs / 1000} s em ${names[off]}`);
    tell(off, { action: 'offline', ms: dropMs });
    await until(() => !room.clients.has(off), 3000);
    await sleep(dropMs / 3);
    order(on, 'seek', spots[drops.length]);
    const back = await until(() => room.clients.get(off), dropMs + 15_000);
    const joined = back?.joinedAt;
    const good = back && await until(aligned(joined), 15_000);
    drops.push({ device: names[off], ms: good ? good.at - joined : null });
    await sleep(1000);
  }

  // 4. Entrada com o vídeo em andamento
  const joins = [];
  for (const id of [b, a]) {
    say(`Etapa 4 de 5: ${names[id]} entra com o vídeo em andamento`);
    const old = room.clients.get(id)?.joinedAt;
    tell(id, { action: 'rejoin' });
    const back = await until(() => { const c = room.clients.get(id); return c && c.joinedAt !== old && c; }, 10_000);
    const good = back && await until(aligned(back.joinedAt), 15_000);
    joins.push({ device: names[id], ms: good ? good.at - back.joinedAt : null });
    await sleep(1000);
  }

  // 5. Comandos simultâneos e conflitantes
  let converged = 0;
  for (let i = 0; i < duels; i++) {
    say(`Etapa 5 de 5: conflito ${i + 1} de ${duels}`);
    const at = room.now() + 500, before = room.log.length;
    order(a, i % 2 ? 'seek' : room.state.playing ? 'pause' : 'play', spots[2] + i, at);
    order(b, 'seek', spots[3] + i, at);
    await until(() => room.log.length >= before + 2, 6000);
    if (await until(aligned(room.now()), 4000)) converged++;
    await sleep(rest);
  }
  await sleep(1500); // um laço continuaria gerando comandos aqui

  const log = room.log.slice(firstLog);
  const extra = log.filter((x) => x.origin !== 'roteiro').length;
  const p95gap = percentile(gaps, 95), p95lat = percentile(latencies, 95);
  const coverage = gaps.length / Math.max(1, gaps.length + missing);
  const within = gaps.filter((x) => x <= tolerance * 1000).length / Math.max(1, gaps.length + missing);
  const worst = (xs) => (xs.some((x) => x.ms == null) ? null : Math.max(...xs.map((x) => x.ms)));
  const wDrop = worst(drops), wJoin = worst(joins), rate = ok / commands;
  const r = (x) => (x == null ? null : Math.round(x));
  const checks = [
    { name: `Diferença até ${tolerance * 1000} ms em 95% das medições`, pass: within >= 0.95, value: `${(within * 100).toFixed(1)}% (p50 ${r(percentile(gaps, 50))} ms, p95 ${r(p95gap)} ms, máx ${r(percentile(gaps, 100))} ms)` },
    { name: 'Comandos aplicados nos dois lados, 99% ou mais', pass: rate >= 0.99, value: `${ok}/${commands}` },
    { name: latencyLimit ? `Latência p95 dos comandos até ${latencyLimit} ms` : 'Latência dos comandos (só informativa)', pass: p95lat != null && (!latencyLimit || p95lat <= latencyLimit), value: `p50 ${r(percentile(latencies, 50))} ms, p95 ${r(p95lat)} ms` },
    { name: `Recuperação após queda de ${dropMs / 1000} s em até 5 s`, pass: wDrop != null && wDrop <= 5000, value: drops.map((d) => `${d.device}: ${r(d.ms) ?? 'falhou'} ms`).join(', ') },
    { name: 'Entrada em andamento em até 5 s', pass: wJoin != null && wJoin <= 5000, value: joins.map((d) => `${d.device}: ${r(d.ms) ?? 'falhou'} ms`).join(', ') },
    { name: 'Conflitos convergem, sem laço', pass: converged === duels && extra === 0 && log.length === issued, value: `${converged}/${duels} convergiram; ${extra} comando(s) fora do roteiro; ${log.length}/${issued} recebidos` },
  ];
  return {
    pass: checks.every((c) => c.pass), checks, devices: Object.values(names), minutes, net: room.net,
    detail: { failures, samples: gaps.length, missing, coverage, versions: room.state.version - firstVersion,
      latencyByDevice: Object.fromEntries(Object.entries(perDevice).map(([id, v]) => [names[id], { p50: r(percentile(v, 50)), p95: r(percentile(v, 95)), n: v.length }])) },
  };
}
