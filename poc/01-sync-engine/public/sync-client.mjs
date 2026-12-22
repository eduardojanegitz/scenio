// Cliente do motor. Não conhece <video>: fala com um "player" que oferece
// paused, seeking, stalled (tocando sem dados), hidden, ended, position(), play(), pause(), seek(s), setRate(r), sample().
import { ClockSync, positionAt, correctionRate, HARD_DRIFT, HARD_DRIFT_SLOW, COSTLY_DEAD_ZONE, clamp } from './core.mjs';

let counter = 0;
const uid = () => `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export class SyncClient {
  constructor({ player, openSocket, name, onUpdate = () => {}, onMessage = () => {}, onDiag = () => {} }) {
    Object.assign(this, { player, openSocket, name, onUpdate, onMessage, onDiag });
    this.id = uid();
    this.clock = new ClockSync();
    this.state = null;
    this.epoch = null;
    this.pending = new Map(); // comandos ainda sem confirmação
    this.plan = null; // início agendado: { pos, at }
    this.started = false; // o motor já mandou tocar nesta versão?
    this.reported = -1;
    this.startLead = 40; // ms que este player leva para sair do lugar (aprendido)
    this.seekCost = 200; // ms que este player leva para reposicionar parado (aprendido)
    this.jumpCost = 100; // ms que leva para reposicionar tocando e voltar a andar (aprendido)
    this.costlyRate = false; // trocar a velocidade congela o vídeo? (informado ou aprendido)
    this.rateLosses = 0;
    this.motion = null; // play ou salto pedido, ainda sem o vídeo andar: { kind, from, asked }
    this.ready = false;
    this.offlineUntil = 0;
    this.drift = 0;
    this.rate = 1;
  }

  now() { return performance.now() + this.clock.offset; }
  get online() { return this.ws?.readyState === 1 && this.clock.ready && !!this.state; }

  start() {
    this.connect();
    this.timers = [
      setInterval(() => this.tick(), 25),
      setInterval(() => this.sendStatus(), 250),
      setInterval(() => this.ping(), 2000),
      setInterval(() => this.retry(), 200),
    ];
  }
  stop() {
    this.stopped = true;
    this.timers.forEach(clearInterval);
    clearTimeout(this.reconnectTimer);
    this.ws?.close();
  }

  connect() {
    if (this.stopped) return;
    const wait = this.offlineUntil - performance.now();
    if (wait > 0) { this.reconnectTimer = setTimeout(() => this.connect(), wait); return; }
    const ws = (this.ws = this.openSocket());
    ws.onopen = () => {
      this.backoff = 250;
      this.clock.reset(); // o celular pode ter dormido: amostras antigas não valem
      this.send({ t: 'hello', id: this.id, name: this.name, ready: this.ready });
      for (let i = 0; i < 6; i++) setTimeout(() => this.ping(), i * 40);
    };
    ws.onmessage = (e) => { if (ws === this.ws) this.receive(JSON.parse(e.data)); };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (ws !== this.ws) return;
      this.backoff = Math.min((this.backoff ?? 250) * 2, 2000);
      this.reconnectTimer = setTimeout(() => this.connect(), this.backoff);
      this.onUpdate();
    };
  }

  /** Simula queda de rede: o vídeo continua sozinho até a conexão voltar. */
  goOffline(ms) {
    this.offlineUntil = performance.now() + ms;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    clearTimeout(this.reconnectTimer);
    this.connect();
  }

  /** Volta como quem acabou de chegar: sem estado nem relógio aprendido. */
  rejoin() {
    this.player.pause();
    this.player.seek(0);
    this.state = null; this.epoch = null; this.plan = null; this.motion = null; this.started = false;
    this.goOffline(0);
  }

  send(msg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  ping() { this.send({ t: 'ping', c: performance.now() }); }

  command(kind, pos, origin = 'botao') {
    if (!this.online) return false; // sem fila offline: um comando velho surpreenderia a outra pessoa
    const cmd = { t: 'cmd', id: uid(), kind, pos: pos ?? this.player.position(), origin, sentAt: this.now() };
    this.pending.set(cmd.id, { cmd, last: performance.now(), born: performance.now() });
    this.send(cmd);
    return true;
  }
  retry() {
    const t = performance.now();
    for (const [id, p] of this.pending) {
      if (t - p.born > 5000) this.pending.delete(id);
      else if (t - p.last > 400) { p.last = t; this.send(p.cmd); } // mesmo id: o servidor descarta repetidos
    }
  }

  receive(m) {
    if (m.t === 'pong') this.clock.add(m.c, m.s, performance.now());
    else if (m.t === 'ack') this.pending.delete(m.id);
    else if (m.t === 'state') this.adopt(m);
    else if (m.t === 'do') this.perform(m);
    else this.onMessage(m);
  }

  adopt({ epoch, state }) {
    // Versão repetida ou atrasada é ignorada; época nova significa que o servidor reiniciou.
    if (epoch === this.epoch && this.state && state.version <= this.state.version) return;
    this.epoch = epoch;
    this.state = state;
    this.repeats = 0; this.lastJump = -Infinity; // comando novo: pode corrigir logo
    const running = this.started && !this.player.paused && !this.player.ended;
    if (state.playing && running && Math.abs(this.player.position() - positionAt(state, this.now())) < 0.3) {
      // Quem avançou pelo controle do próprio player já está no lugar: não busca de novo.
    } else if (state.playing && running) this.jump();
    else if (state.playing) this.schedule(state.pos, state.at);
    else {
      this.started = false;
      this.motion = null;
      this.plan = null;
      this.setRate(1);
      this.player.pause();
      if (Math.abs(this.player.position() - state.pos) > this.tolerance(0.02)) this.player.seek(state.pos);
    }
    this.onUpdate();
  }

  perform(m) {
    if (m.action === 'offline') this.goOffline(m.ms);
    else if (m.action === 'rejoin') this.rejoin();
    else if (m.action === 'command') {
      const wait = m.at ? Math.max(0, m.at - this.now()) : 0;
      setTimeout(() => this.command(m.kind, m.pos, 'roteiro'), wait);
    }
  }

  /** Posiciona parado e toca na hora marcada: serve para play, seek, entrada tardia e reconexão. */
  schedule(pos, at) {
    this.started = false;
    this.motion = null;
    this.setRate(1);
    this.probe = null;
    this.player.pause();
    if (Math.abs(this.player.position() - pos) > this.tolerance(0.02)) this.player.seek(pos);
    this.plan = { pos, at, asked: performance.now() };
  }
  /** Nem todo player para no quadro exato: `precision` (s) evita buscar para sempre. */
  tolerance(base) { return Math.max(base, this.player.precision ?? 0); }

  get slow() { return Math.max(this.startLead, this.seekCost, this.jumpCost) > 350; }
  get hardDrift() { return this.costlyRate ? COSTLY_DEAD_ZONE : this.slow ? HARD_DRIFT_SLOW : HARD_DRIFT; }

  /** Mede quanto o player demorou de verdade para andar, descontando o que ele já andou. */
  learnMotion(position) {
    const { kind, from, asked } = this.motion;
    const cost = clamp(performance.now() - asked - (position - from) * 1000, 0, 2500);
    const key = kind === 'play' ? 'startLead' : 'jumpCost', known = (this.known ??= {});
    this[key] = known[key] ? this[key] * 0.5 + cost * 0.5 : cost;
    known[key] = true;
    this.motion = null;
    this.settledAt = performance.now();
    this.onDiag(`${kind} levou ${cost.toFixed(0)} ms para andar`);
  }

  /** Reposiciona sem pausar, mirando onde a sala estará quando o player terminar de buscar. */
  jump() {
    this.plan = null;
    this.setRate(1);
    this.probe = null;
    const from = positionAt(this.state, this.now() + this.jumpCost);
    this.motion = { kind: 'salto', from, asked: performance.now() };
    this.player.seek(from);
  }
  learnSeek(asked) {
    const cost = performance.now() - asked;
    this.seekCost = clamp(this.seekCost * 0.6 + cost * 0.4, 10, 2000);
    this.costs = [...(this.costs ?? []), cost].slice(-4);
  }
  setRate(r) {
    if (r === this.rate) return;
    const t = performance.now();
    // Trocas próximas entram na mesma medição: senão, cada uma apagaria a perda da anterior.
    if (this.probe) { this.probe.expected += ((t - this.probe.since) / 1000) * this.rate; this.probe.since = t; }
    else this.probe = { asked: t, since: t, expected: 0, pos: this.player.position() };
    this.rate = r;
    this.player.setRate(r);
  }
  /** Compara o que o vídeo andou com o que deveria ter andado depois de uma troca de velocidade. */
  checkRateCost() {
    const p = this.probe, t = performance.now();
    if (!p || t - p.asked < 700) return;
    this.probe = null;
    const lost = p.expected + ((t - p.since) / 1000) * this.rate - (this.player.position() - p.pos);
    this.rateLosses = lost > 0.2 ? this.rateLosses + 1 : 0;
    if (this.rateLosses < 2) return;
    this.costlyRate = true;
    this.onDiag(`trocar a velocidade congela ${(lost * 1000).toFixed(0)} ms: deixa de ser usada`);
  }
  /** Correções seguidas ficam cada vez mais espaçadas: melhor uma pequena diferença do que travar sempre. */
  mayCorrect() {
    const t = performance.now(), since = t - (this.lastJump ?? -Infinity);
    if (since < (this.costlyRate ? Math.min(30_000, 4000 * 2 ** (this.repeats ?? 0)) : 1500)) return false;
    this.repeats = since < 60_000 ? (this.repeats ?? 0) + 1 : 0;
    this.lastJump = t;
    return true;
  }

  tick() {
    const { player, state } = this;
    if (!state || !this.clock.ready || !this.ready) return;
    const now = this.now();
    const expected = positionAt(state, now);
    this.drift = player.position() - expected;

    if (this.plan) {
      if (player.seeking) return;
      if (!this.plan.landed) {
        this.plan.landed = true;
        this.learnSeek(this.plan.asked);
      }
      const wait = this.plan.at - this.startLead - now;
      if (wait > 25) return;
      // Chegou tarde demais (entrada tardia, reconexão): marca novo encontro mais à frente.
      if (wait < -this.hardDrift * 1000) return this.catchUp(now);
      this.plan = null;
      this.launching = true;
      setTimeout(() => {
        this.launching = false;
        if (this.plan || !this.state?.playing) return;
        this.started = true;
        this.motion = { kind: 'play', from: player.position(), asked: performance.now() };
        Promise.resolve(player.play()).catch((e) => {
          this.onDiag(`play recusado: ${e?.name}`);
          this.started = false;
          // Só a recusa por falta de toque exige a pessoa; o resto a vigilância abaixo tenta de novo.
          if (e?.name === 'NotAllowedError') this.blocked = true;
          this.onUpdate();
        });
      }, Math.max(0, wait));
      return;
    }
    if (this.launching) return;

    if (!state.playing) {
      if (this.pending.size) return; // idem: espera o servidor aceitar o que a pessoa fez aqui
      if (!player.seeking && player.paused && Math.abs(this.drift) > this.tolerance(0.05)) player.seek(state.pos);
      else if (!player.seeking && player.paused) this.reportApplied(now);
      return;
    }
    if (expected >= state.duration || player.ended) return;
    if (player.paused) { // deveria estar tocando: play interrompido ou aparelho que acabou de voltar
      if (this.blocked || player.hidden || player.seeking || this.pending.size) { this.pausedSince = null; return; }
      this.pausedSince ??= performance.now();
      if (performance.now() - this.pausedSince > 800) { this.pausedSince = null; this.onDiag('parado sem motivo, retomando'); this.catchUp(now); }
      return;
    }
    this.pausedSince = null;
    // Sem dados, reposicionar de novo só recomeçaria o carregamento.
    if (player.seeking || player.stalled) { this.probe = null; return; }
    // Só conta como aplicado quando o vídeo volta a ANDAR, não quando a busca ou o play "termina".
    if (player.position() > Math.max(state.pos, this.motion?.from ?? 0) + 0.001) this.reportApplied(now);
    if (this.motion) {
      if (player.position() - this.motion.from > 0.08) this.learnMotion(player.position());
      else if (performance.now() - this.motion.asked > 5000) { this.onDiag('não andou em 5 s'); this.catchUp(now); }
      return;
    }
    if (performance.now() - this.settledAt < 100) return;

    if (this.pending.size) return; // há um comando daqui a caminho: corrigir agora desfaria o que a pessoa fez
    if (!this.costlyRate) this.checkRateCost();
    // Adiantado: espera parado, sem buscar. Atrasado demais: reposiciona. No resto, ajusta a velocidade.
    const ahead = this.drift > Math.min(HARD_DRIFT, this.hardDrift) && this.drift < 5;
    if (ahead || Math.abs(this.drift) > this.hardDrift) {
      // Salto recente que não acertou: aparelho irregular. Para adiante e espera a sala chegar.
      const missed = performance.now() - (this.lastJump ?? -Infinity) < 10_000;
      if (this.mayCorrect()) {
        const here = player.position();
        if (ahead) return this.schedule(here, state.at + (here - state.pos) * 1000);
        return missed && !this.costlyRate ? this.catchUp(now) : this.jump();
      }
    }
    this.setRate(this.costlyRate ? 1 : correctionRate(this.drift, this.rate));
  }

  catchUp(now) {
    const worst = Math.min(6000, Math.max(this.seekCost * 1.5, ...(this.costs ?? [])));
    const at = now + worst + this.startLead + 100;
    this.schedule(positionAt(this.state, at), at);
  }

  reportApplied(at) {
    if (this.reported === this.state.version) return;
    this.reported = this.state.version;
    this.send({ t: 'applied', version: this.state.version, at });
  }

  /** Evento nativo (fone, tecla de mídia). Só vira comando se contrariar o que o motor quer. */
  nativeChange(hidden) {
    if (!this.state || !this.ready || this.plan || this.launching || this.player.ended || hidden) return;
    if (this.state.playing && this.started && this.player.paused) this.command('pause', undefined, 'nativo');
    else if (!this.state.playing && !this.player.paused) this.command('play', undefined, 'nativo');
  }

  sendStatus() {
    this.onUpdate();
    if (!this.state || !this.clock.ready) return;
    const s = this.player.sample(); // { pos, at (relógio local), source }
    this.send({
      t: 'status', pos: s.pos, at: s.at + this.clock.offset, source: s.source, ready: this.ready,
      version: this.state.version, paused: this.player.paused, seeking: this.player.seeking,
      busy: !!this.plan || !!this.launching || !!this.motion, rate: this.rate, rtt: this.clock.rtt,
    });
  }
}
