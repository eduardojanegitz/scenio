// Regras puras do motor: sem rede, sem DOM, sem relógio próprio.
// A sala guarda a INTENÇÃO ("tocando, na posição X, a partir do instante T").
// O estado efetivo de cada player é outra coisa, reportada por cada dispositivo.

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Posição esperada (s) no instante t (ms do servidor). Antes de `at`, fica parada em `pos`. */
export function positionAt(s, t) {
  const p = s.playing ? s.pos + Math.max(0, t - s.at) / 1000 : s.pos;
  return clamp(p, 0, s.duration);
}

/** Aplica um comando. Devolve o MESMO objeto quando não há nada a mudar. */
export function applyCommand(s, cmd, now, lead) {
  const next = (patch) => ({ ...s, ...patch, version: s.version + 1 });
  switch (cmd.kind) {
    case 'play':
      return s.playing ? s : next({ playing: true, pos: s.pos, at: now + lead });
    case 'pause': {
      if (!s.playing) return s;
      const expected = positionAt(s, now);
      // Congela no quadro que a pessoa viu, se o valor informado for plausível.
      const seen = Number.isFinite(cmd.pos) && Math.abs(cmd.pos - expected) < 0.5;
      return next({ playing: false, pos: seen ? clamp(cmd.pos, 0, s.duration) : expected, at: now });
    }
    case 'seek':
      if (!Number.isFinite(cmd.pos)) return s;
      return next({ pos: clamp(cmd.pos, 0, s.duration), at: now + (s.playing ? lead : 0) });
    default:
      return s;
  }
}

/** Diferença entre o relógio local e o do servidor; confia na amostra de menor RTT. */
export class ClockSync {
  samples = [];
  add(sent, server, received) {
    const rtt = received - sent;
    if (rtt < 0) return;
    this.samples.push({ rtt, offset: server - (sent + received) / 2, received });
    this.samples = this.samples.filter((x) => received - x.received < 30_000).slice(-20);
  }
  get best() {
    return this.samples.reduce((a, b) => (!a || b.rtt < a.rtt ? b : a), null);
  }
  get ready() { return this.samples.length >= 3; }
  get offset() { return this.best?.offset ?? 0; }
  get rtt() { return this.best?.rtt ?? 0; }
  reset() { this.samples = []; }
}

// Acima disto (s) reposiciona; abaixo, ajusta a velocidade. A 12% de ajuste, 1 s levaria 8 s para sumir.
export const HARD_DRIFT = 0.4;
// Em aparelho que demora a buscar ou a sair do lugar, reposicionar custa mais do que acelerar.
export const HARD_DRIFT_SLOW = 1.5;

// Aparelho que congela a cada troca de velocidade: tolera uma diferença pequena e corrige raramente, de uma vez só.
export const COSTLY_DEAD_ZONE = 0.35;

/**
 * Velocidade para absorver a diferença (drift = real - esperado, em s), dada a velocidade atual.
 * Mantém o degrau até zerar: há players que engasgam a cada troca, e alternar anularia o ganho.
 */
export function correctionRate(drift, current = 1) {
  const size = Math.abs(drift), direction = -Math.sign(drift);
  const correcting = Math.abs(current - 1) > 0.001 && Math.sign(current - 1) === direction;
  if (size < (correcting ? 0.015 : 0.04)) return 1;
  const step = size > HARD_DRIFT ? 0.25 : size > 0.12 ? 0.12 : 0.05;
  return 1 + direction * (correcting ? Math.max(step, Math.abs(current - 1)) : step);
}

export function percentile(values, p) {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  return v[Math.max(0, Math.ceil((p / 100) * v.length) - 1)];
}
