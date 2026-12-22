// Faz o player seguir a intenção da sala. Não conhece o YouTube: fala com qualquer Player.
import type { RoomState } from '../../shared/protocol.ts';
import { clamp, correctionRate, COSTLY_DEAD_ZONE, HARD_DRIFT, HARD_DRIFT_SLOW, positionAt } from '../../shared/sync.ts';
import type { Connection } from './connection.ts';

export interface Player {
  /** Erro (s) aceitável ao posicionar parado. */
  readonly precision: number;
  readonly paused: boolean;
  readonly seeking: boolean;
  /** Quer tocar, mas não anda: carregando ou em anúncio. */
  readonly stalled: boolean;
  readonly hidden: boolean;
  readonly ended: boolean;
  position(): number;
  play(): void;
  pause(): void;
  seek(pos: number): void;
  setRate(rate: number): void;
}

export class SyncEngine {
  state: RoomState | null = null;
  /** Este aparelho já passou pelo "Estou pronto"? */
  ready = false;
  /** O navegador exige um toque antes de tocar. */
  blocked = false;
  /** Trocar a velocidade congela o vídeo? (informado ou descoberto) */
  costlyRate = false;
  drift = 0;
  rate = 1;
  startLead = 40; // ms para sair do lugar
  seekCost = 200; // ms para reposicionar parado
  jumpCost = 100; // ms para reposicionar tocando
  /** A sala espera por este aparelho: ele segue tentando tocar até o vídeo andar. */
  recovering = false;
  private plan: { pos: number; at: number; asked: number; landed?: boolean } | null = null;
  private launching = false;
  private started = false;
  private motion: { kind: 'play' | 'jump'; from: number; asked: number } | null = null;
  private known = { startLead: false, jumpCost: false };
  private costs: number[] = [];
  private probe: { asked: number; since: number; expected: number; pos: number } | null = null;
  private rateLosses = 0;
  private repeats = 0;
  private lastJump = -Infinity;
  private settledAt = -Infinity;
  private pausedSince: number | null = null;
  private timer?: ReturnType<typeof setInterval>;

  constructor(private player: Player, private link: Connection, private log: (text: string) => void) {}
  start() { this.timer = setInterval(() => this.tick(), 25); }
  stop() { clearInterval(this.timer); }

  get busy() { return !!this.plan || this.launching; }
  get expected() { return this.state ? positionAt(this.state, this.link.now()) : 0; }

  /** Vídeo novo ou saída da sala: esquece o que estava em andamento, mantém o que aprendeu do aparelho. */
  reset() {
    this.state = null; this.ready = false; this.plan = null; this.motion = null; this.started = false; this.recovering = false; this.probe = null;
    this.setRate(1);
  }
  setReady(startLead: number) {
    if (startLead > 0) { this.startLead = Math.min(2500, startLead); this.known.startLead = true; }
    this.blocked = false; this.ready = true; this.state = null;
  }

  adopt(state: RoomState) {
    if (this.state && state.version <= this.state.version) return;
    this.state = state;
    if (!this.ready) return;
    this.repeats = 0; this.lastJump = -Infinity; // comando novo: pode corrigir logo
    if (state.hold && this.link.pid && state.hold.includes(this.link.pid) && !this.player.paused && this.player.stalled) this.recovering = true;
    if (this.recovering && state.hold) return;
    this.recovering = false;
    this.follow(state);
  }
  /** O vídeo voltou a andar: alinha-se à sala, que ainda está parada. */
  recovered() { this.recovering = false; if (this.state) this.follow(this.state); }

  private follow(state: RoomState) {
    const { player } = this, running = this.started && !player.paused && !player.ended;
    if (state.playing && running) {
      // Quem avançou pelo controle do próprio player já está no lugar.
      if (Math.abs(player.position() - positionAt(state, this.link.now())) >= 0.3) this.jump();
    } else if (state.playing) this.schedule(state.pos, state.at);
    else {
      this.started = false; this.motion = null; this.plan = null;
      this.setRate(1);
      player.pause();
      if (Math.abs(player.position() - state.pos) > player.precision) player.seek(state.pos);
    }
  }

  /** Posiciona parado e toca na hora marcada: play, entrada tardia e reconexão. */
  private schedule(pos: number, at: number) {
    this.started = false; this.motion = null; this.probe = null;
    this.setRate(1);
    this.player.pause();
    if (Math.abs(this.player.position() - pos) > this.player.precision) this.player.seek(pos);
    this.plan = { pos, at, asked: performance.now() };
  }
  /** Reposiciona sem pausar, mirando onde a sala estará quando o player terminar de buscar. */
  private jump() {
    this.plan = null; this.probe = null;
    this.setRate(1);
    const from = positionAt(this.state!, this.link.now() + this.jumpCost);
    this.motion = { kind: 'jump', from, asked: performance.now() };
    this.player.seek(from);
  }
  private catchUp(now: number) {
    const worst = Math.min(6000, Math.max(this.seekCost * 1.5, ...this.costs));
    const at = now + worst + this.startLead + 100;
    this.schedule(positionAt(this.state!, at), at);
  }

  private get slow() { return Math.max(this.startLead, this.seekCost, this.jumpCost) > 350; }
  private get hardDrift() { return this.costlyRate ? COSTLY_DEAD_ZONE : this.slow ? HARD_DRIFT_SLOW : HARD_DRIFT; }

  private learnMotion(position: number) {
    const { kind, from, asked } = this.motion!;
    const cost = clamp(performance.now() - asked - (position - from) * 1000, 0, 2500), key = kind === 'play' ? 'startLead' : 'jumpCost';
    this[key] = this.known[key] ? this[key] * 0.5 + cost * 0.5 : cost;
    this.known[key] = true;
    this.motion = null; this.settledAt = performance.now();
    this.log(`${kind === 'play' ? 'início' : 'salto'} levou ${cost.toFixed(0)} ms para andar`);
  }
  private learnSeek(asked: number) {
    const cost = performance.now() - asked;
    this.seekCost = clamp(this.seekCost * 0.6 + cost * 0.4, 10, 2000);
    this.costs = [...this.costs, cost].slice(-4);
  }
  private setRate(r: number) {
    if (r === this.rate) return;
    const t = performance.now();
    // Trocas próximas entram na mesma medição: senão, cada uma apagaria a perda da anterior.
    if (this.probe) { this.probe.expected += ((t - this.probe.since) / 1000) * this.rate; this.probe.since = t; }
    else this.probe = { asked: t, since: t, expected: 0, pos: this.player.position() };
    this.rate = r;
    this.player.setRate(r);
  }
  /** Compara o que o vídeo andou com o que deveria ter andado depois de uma troca de velocidade. */
  private checkRateCost() {
    const p = this.probe, t = performance.now();
    if (!p || t - p.asked < 700) return;
    this.probe = null;
    const lost = p.expected + ((t - p.since) / 1000) * this.rate - (this.player.position() - p.pos);
    this.rateLosses = lost > 0.2 ? this.rateLosses + 1 : 0;
    if (this.rateLosses < 2) return;
    this.costlyRate = true;
    this.log(`trocar a velocidade congela ${(lost * 1000).toFixed(0)} ms: deixa de ser usada`);
  }
  /** Correções seguidas ficam cada vez mais espaçadas: melhor uma pequena diferença do que travar sempre. */
  private mayCorrect() {
    const t = performance.now(), since = t - this.lastJump;
    if (since < (this.costlyRate ? Math.min(30_000, 4000 * 2 ** this.repeats) : 1500)) return false;
    this.repeats = since < 60_000 ? this.repeats + 1 : 0;
    this.lastJump = t;
    return true;
  }

  private tick() {
    const { player, state } = this;
    if (!state || !this.link.clock.ready || !this.ready || this.recovering) return;
    const now = this.link.now(), expected = positionAt(state, now);
    this.drift = player.position() - expected;

    if (this.plan) return this.tickPlan(this.plan, now);
    if (this.launching) return;
    if (this.link.pending.size) { this.pausedSince = null; return; } // há um comando daqui a caminho: corrigir agora desfaria o que a pessoa fez
    if (!state.playing) {
      if (!player.seeking && player.paused && Math.abs(this.drift) > player.precision) player.seek(state.pos);
      return;
    }
    if (expected >= state.duration || player.ended) return;
    if (player.paused) { // deveria estar tocando: início interrompido ou aparelho que acabou de voltar
      if (this.blocked || player.hidden || player.seeking) { this.pausedSince = null; return; }
      this.pausedSince ??= performance.now();
      if (performance.now() - this.pausedSince > 800) { this.pausedSince = null; this.log('parado sem motivo, retomando'); this.catchUp(now); }
      return;
    }
    this.pausedSince = null;
    // Sem dados, reposicionar de novo só recomeçaria o carregamento.
    if (player.seeking || player.stalled) { this.probe = null; return; }
    if (this.motion) {
      if (player.position() - this.motion.from > 0.08) this.learnMotion(player.position());
      else if (performance.now() - this.motion.asked > 5000) { this.log('não andou em 5 s'); this.catchUp(now); }
      return;
    }
    if (performance.now() - this.settledAt < 100) return;
    if (!this.costlyRate) this.checkRateCost();
    // Adiantado: espera parado, sem buscar. Atrasado demais: reposiciona. No resto, ajusta a velocidade.
    const ahead = this.drift > Math.min(HARD_DRIFT, this.hardDrift) && this.drift < 5;
    if (ahead || Math.abs(this.drift) > this.hardDrift) {
      const missed = performance.now() - this.lastJump < 10_000; // salto recente que não acertou
      if (this.mayCorrect()) {
        const here = player.position();
        if (ahead) return this.schedule(here, state.at + (here - state.pos) * 1000);
        return missed && !this.costlyRate ? this.catchUp(now) : this.jump();
      }
    }
    this.setRate(this.costlyRate ? 1 : correctionRate(this.drift, this.rate));
  }
  private tickPlan(plan: NonNullable<SyncEngine['plan']>, now: number) {
    if (this.player.seeking) return;
    if (!plan.landed) { plan.landed = true; this.learnSeek(plan.asked); }
    const wait = plan.at - this.startLead - now;
    if (wait > 25) return;
    if (wait < -this.hardDrift * 1000) return this.catchUp(now); // tarde demais: marca novo encontro mais à frente
    this.plan = null; this.launching = true;
    setTimeout(() => {
      this.launching = false;
      if (this.plan || !this.state?.playing || !this.ready) return;
      this.started = true;
      this.motion = { kind: 'play', from: this.player.position(), asked: performance.now() };
      this.player.play();
    }, Math.max(0, wait));
  }

  /** Toque nos controles do próprio player. Só vira comando se contrariar o que a sala quer. */
  nativeChange() {
    if (!this.state || !this.ready || this.busy || this.recovering || this.player.ended || this.player.hidden) return;
    if (this.state.playing && this.started && this.player.paused) this.link.command('pause', this.player.position());
    else if (!this.state.playing && !this.player.paused) this.link.command('play', this.player.position());
  }
  nativeSeek(pos: number) {
    if (this.ready && !this.busy && !this.recovering) this.link.command('seek', pos);
  }
}
