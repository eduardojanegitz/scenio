// A sala: única autoridade. Ordena comandos pela chegada, versiona cada mudança e espera quem ficou para trás.
// Não conhece WebSocket nem Cloudflare; recebe um Host. Assim as regras são testadas sem rede.
import { applyCommand, clamp, positionAt } from './sync.ts';
import type { ClientMessage, Peer, RoomState, RoomSummary, ServerMessage, Situation } from './protocol.ts';

export const SEATS = 2;
/** Tempo para uma reconexão rápida não pausar a sala. */
export const LEAVE_GRACE = 5000;
/** Quem voltou tem este tempo para dizer que continua pronto (quem recarregou a página não consegue). */
export const RETURN_GRACE = 2000;
/** Aparelho que sumiu sem avisar (celular bloqueado, rede morta). */
export const SILENCE = 12_000;
/** Conversa: até TALK_BURST envios seguidos por pessoa; depois, TALK_RATE por segundo. */
export const TALK_BURST = 12;
const TALK_RATE = 2;
const UNKNOWN_DURATION = 43_200;

export interface Member {
  key: string; // segredo do aparelho; nunca vai para a outra pessoa
  pid: string;
  name: string;
  engaged: boolean; // já ficou pronto neste vídeo: a sala espera por ele
  ready: boolean;
  situation: Situation;
  stopped: number | null; // onde parou de acompanhar
  skipped: boolean; // alguém escolheu continuar sem esperar
  lead: number; // ms que o aparelho precisa para começar
  leftAt: number | null;
  backAt: number;
  lastSeen: number;
}
export interface Saved { state: RoomState; members: Member[]; nextPid: number }
export interface Host {
  now(): number;
  send(pid: string, m: ServerMessage): void;
  drop(pid: string): void;
  save(): void;
  /** Chama room.evaluate() depois de ms. */
  wake(ms: number): void;
}

export const newState = (video: string, version = 0): RoomState =>
  ({ version, video, playing: false, pos: 0, at: 0, duration: UNKNOWN_DURATION, started: false, hold: null });

export class Room {
  private seen = new Set<string>();
  private talk = new Map<string, { left: number; at: number }>();
  constructor(private data: Saved, private host: Host) {}

  get saved() { return this.data; }
  get state() { return this.data.state; }
  private get members() { return this.data.members; }
  private get connected() { return this.members.filter((m) => m.leftAt === null); }
  summary(): RoomSummary { return { people: this.connected.map((m) => m.name), full: this.connected.length >= SEATS }; }

  /** Devolve o identificador público, ou null se a sala estiver cheia. */
  join(key: string, name: string): string | null {
    const now = this.host.now();
    let m = this.members.find((x) => x.key === key);
    if (m) Object.assign(m, { name, ready: false, situation: 'ok', leftAt: null, backAt: now, lastSeen: now });
    else {
      if (this.connected.length >= SEATS) return null;
      // Alguém novo ocupa o lugar de quem já tinha saído.
      while (this.members.length >= SEATS) this.members.splice(this.members.findIndex((x) => x.leftAt !== null), 1);
      m = { key, name, pid: `p${this.data.nextPid++}`, engaged: false, ready: false, situation: 'ok', stopped: null, skipped: false, lead: 300, leftAt: null, backAt: now, lastSeen: now };
      this.members.push(m);
    }
    if (m.engaged) this.host.wake(RETURN_GRACE + 50);
    this.host.send(m.pid, { t: 'welcome', pid: m.pid });
    this.host.send(m.pid, { t: 'state', state: this.state });
    this.changed();
    return m.pid;
  }

  leave(pid: string) {
    const m = this.members.find((x) => x.pid === pid);
    if (!m || m.leftAt !== null) return;
    this.markLeft(m, this.host.now());
    this.host.wake(LEAVE_GRACE + 50);
    this.changed();
  }
  private markLeft(m: Member, at: number) {
    if (m.situation === 'ok') m.stopped = positionAt(this.state, at);
    m.leftAt = at;
  }

  receive(pid: string, msg: ClientMessage) {
    const m = this.members.find((x) => x.pid === pid);
    if (!m) return;
    const now = this.host.now();
    m.lastSeen = now;
    switch (msg.t) {
      case 'ping':
        m.lead = msg.lead;
        for (const x of this.connected) if (now - x.lastSeen > SILENCE) { this.markLeft(x, x.lastSeen); this.host.drop(x.pid); this.changed(); }
        this.host.send(pid, { t: 'pong', c: msg.c, s: now, state: this.state });
        break;
      case 'cmd':
        // O mesmo comando pode chegar duas vezes depois de uma reconexão.
        if (!this.seen.has(msg.id) && m.ready) {
          this.remember(msg.id);
          this.command(msg);
        }
        this.host.send(pid, { t: 'ack', id: msg.id });
        break;
      case 'video':
        for (const x of this.members) Object.assign(x, { engaged: false, ready: false, situation: 'ok', stopped: null, skipped: false });
        this.setState(newState(msg.id, this.state.version + 1));
        this.changed();
        break;
      case 'ready': {
        if (msg.video !== this.state.video) return; // a sala já trocou de vídeo
        m.ready = msg.ready;
        if (msg.ready) Object.assign(m, { engaged: true, situation: 'ok', stopped: null, skipped: false });
        if (msg.ready && msg.duration > 0 && this.state.duration === UNKNOWN_DURATION) this.setState({ ...this.state, duration: msg.duration, version: this.state.version + 1 });
        const together = this.connected.length === SEATS && this.connected.every((x) => x.ready);
        if (!this.state.started && !this.state.playing && together) this.play();
        this.changed();
        break;
      }
      case 'situation':
        m.situation = msg.kind;
        m.stopped = msg.kind === 'ok' ? null : msg.pos;
        if (msg.kind === 'ok') m.skipped = false;
        this.changed();
        break;
      case 'say': {
        const said = { t: 'said', id: msg.id, pid, text: msg.text } as const;
        if (this.seen.has(msg.id)) { this.host.send(pid, said); break; } // já entregue: só confirma de novo
        if (!this.mayTalk(pid, now)) break; // sem confirmação, o aparelho mostra que não foi enviada
        this.remember(msg.id);
        for (const x of this.connected) this.host.send(x.pid, said);
        break;
      }
      case 'react':
        if (this.mayTalk(pid, now)) for (const x of this.connected) if (x !== m) this.host.send(x.pid, { t: 'reacted', pid, kind: msg.kind });
        break;
      case 'hello': break;
    }
  }

  private remember(id: string) {
    this.seen.add(id);
    if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value!);
  }
  private mayTalk(pid: string, now: number) {
    const b = this.talk.get(pid) ?? { left: TALK_BURST, at: now }, left = Math.min(TALK_BURST, b.left + (now - b.at) / 1000 * TALK_RATE);
    this.talk.set(pid, { left: left < 1 ? left : left - 1, at: now });
    return left >= 1;
  }

  private command(cmd: { kind: 'play' | 'pause' | 'seek'; pos: number }) {
    const now = this.host.now();
    if (cmd.kind === 'play' && this.state.hold) { // "Continuar sem esperar"
      for (const m of this.members) if (this.state.hold.includes(m.pid)) m.skipped = true;
      this.play();
    } else if (cmd.kind === 'pause' && this.state.hold) this.setState({ ...this.state, hold: null, version: this.state.version + 1 });
    else {
      const next = applyCommand(this.state, cmd, now, this.leads());
      if (next !== this.state) this.setState({ ...next, started: next.started || next.playing });
    }
    this.changed();
  }

  /** Começar junto: dá tempo para o aparelho mais lento sair do lugar. */
  private leads() {
    const slowest = Math.max(0, ...this.connected.filter((m) => m.ready).map((m) => m.lead));
    return { play: clamp(slowest + 150, 300, 1200), seek: 150 };
  }
  private play() {
    this.setState({ ...this.state, playing: true, started: true, hold: null, at: this.host.now() + this.leads().play, version: this.state.version + 1 });
  }
  private setState(state: RoomState) {
    this.data.state = state;
    for (const m of this.connected) this.host.send(m.pid, { t: 'state', state });
  }

  private changed() {
    this.evaluate();
    const peers: Peer[] = this.members.map(({ pid, name, leftAt, ready, situation }) => ({ pid, name, connected: leftAt === null, ready, situation }));
    for (const m of this.connected) this.host.send(m.pid, { t: 'peers', peers });
    this.host.save();
  }

  /** Decide se a sala deve parar para esperar alguém, ou voltar a tocar. */
  evaluate() {
    const now = this.host.now(), s = this.state;
    const fine = (m: Member) => m.leftAt === null && m.ready && m.situation === 'ok';
    // A tolerância evita COMEÇAR uma espera; quem já está sendo esperado só sai dela quando voltar de verdade.
    const brief = (m: Member) => !s.hold?.includes(m.pid) && m.situation === 'ok' && (m.leftAt !== null ? now - m.leftAt < LEAVE_GRACE : !m.ready && now - m.backAt < RETURN_GRACE);
    const waiting = this.members.filter((m) => m.engaged && !m.skipped && !fine(m) && !brief(m));
    if (s.hold) {
      const pids = waiting.map((m) => m.pid);
      if (!pids.length) this.play();
      else if (pids.join() !== s.hold.join()) this.setState({ ...s, hold: pids, version: s.version + 1 });
      else return;
    } else {
      const audience = this.members.some(fine) || !this.connected.length;
      const expected = positionAt(s, now);
      if (!s.playing || !waiting.length || !audience || expected >= s.duration) return;
      // Volta ao ponto em que a pessoa parou, para ninguém perder um trecho.
      const stops = waiting.map((m) => m.stopped).filter((p): p is number => p !== null && p <= expected && p > expected - 20);
      this.setState({ ...s, playing: false, pos: Math.min(expected, ...stops), at: now, hold: waiting.map((m) => m.pid), version: s.version + 1 });
    }
    this.host.save();
  }
}
