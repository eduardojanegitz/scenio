// Regras puras da sincronia: sem rede, sem DOM, sem relógio próprio.
// A sala guarda a INTENÇÃO ("tocando, na posição X, a partir do instante T"); o que cada player faz é outra coisa.

export interface Timeline { version: number; playing: boolean; pos: number; at: number; duration: number }

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Posição esperada (s) no instante t (ms do servidor). Antes de `at`, fica parada em `pos`. */
export function positionAt(s: Timeline, t: number) {
  const p = s.playing ? s.pos + Math.max(0, t - s.at) / 1000 : s.pos;
  return clamp(p, 0, s.duration);
}

export interface Leads { play: number; seek: number }

/** Aplica um comando. Devolve o MESMO objeto quando não há nada a mudar. */
export function applyCommand<T extends Timeline>(s: T, cmd: { kind: 'play' | 'pause' | 'seek'; pos: number }, now: number, lead: Leads): T {
  const next = (patch: Partial<Timeline>): T => ({ ...s, ...patch, version: s.version + 1 });
  const expected = positionAt(s, now);
  switch (cmd.kind) {
    case 'play': {
      const over = expected >= s.duration;
      if (s.playing && !over) return s;
      return next({ playing: true, pos: over ? 0 : s.pos, at: now + lead.play });
    }
    case 'pause': {
      if (!s.playing) return s;
      // Congela no quadro que a pessoa viu, se o valor informado for plausível.
      const seen = Math.abs(cmd.pos - expected) < 0.5;
      return next({ playing: false, pos: seen ? clamp(cmd.pos, 0, s.duration) : expected, at: now });
    }
    case 'seek':
      return next({ pos: clamp(cmd.pos, 0, s.duration), at: now + (s.playing ? lead.seek : 0) });
  }
}

/** Diferença entre o relógio local e o do servidor; confia na amostra de menor ida e volta. */
export class ClockSync {
  private samples: { rtt: number; offset: number; received: number }[] = [];
  add(sent: number, server: number, received: number) {
    const rtt = received - sent;
    if (rtt < 0) return;
    this.samples.push({ rtt, offset: server - (sent + received) / 2, received });
    this.samples = this.samples.filter((x) => received - x.received < 60_000).slice(-20);
  }
  private get best() { return this.samples.reduce<(typeof this.samples)[number] | null>((a, b) => (!a || b.rtt < a.rtt ? b : a), null); }
  get ready() { return this.samples.length >= 3; }
  get offset() { return this.best?.offset ?? 0; }
  get rtt() { return this.best?.rtt ?? 0; }
  reset() { this.samples = []; }
}

/** Acima disto (s) reposiciona; abaixo, ajusta a velocidade. */
export const HARD_DRIFT = 0.4;
/** Em aparelho que demora a buscar ou a sair do lugar, reposicionar custa mais do que acelerar. */
export const HARD_DRIFT_SLOW = 1.5;
/** Aparelho que congela a cada troca de velocidade: tolera uma diferença pequena e corrige raramente. */
export const COSTLY_DEAD_ZONE = 0.35;

/**
 * Velocidade para absorver a diferença (drift = real - esperado, em s), dada a velocidade atual.
 * Mantém o degrau até zerar: há players que engasgam a cada troca, e alternar anularia o ganho.
 */
export function correctionRate(drift: number, current = 1) {
  const size = Math.abs(drift), direction = -Math.sign(drift);
  const correcting = Math.abs(current - 1) > 0.001 && Math.sign(current - 1) === direction;
  if (size < (correcting ? 0.015 : 0.04)) return 1;
  const step = size > HARD_DRIFT ? 0.25 : size > 0.12 ? 0.12 : 0.05;
  return 1 + direction * (correcting ? Math.max(step, Math.abs(current - 1)) : step);
}
