// Conversa com a sala: relógio, reconexão e entrega de comandos.
import type { ClientMessage, Peer, Reaction, Refusal, RoomState, ServerMessage } from '../../shared/protocol.ts';
import { ClockSync } from '../../shared/sync.ts';

const PING_EVERY = 5000, PING_TIMEOUT = 3500;
export type { Refusal };
export const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

interface Events { onState(s: RoomState): void; onPeers(p: Peer[]): void; onChange(): void; onRefused(why: Refusal): void; onWelcome(): void; onSaid(id: string, pid: string, text: string): void; onReacted(pid: string, kind: Reaction): void; lead(): number }

export class Connection {
  readonly clock = new ClockSync();
  pid: string | null = null;
  refused: Refusal | null = null;
  readonly pending = new Map<string, { msg: ClientMessage; born: number }>();
  private ws: WebSocket | null = null;
  private stopped = false;
  private backoff = 250;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private pingTimer?: ReturnType<typeof setInterval>;
  private lastPing = 0;
  private lastPong = 0;

  constructor(private url: string, private key: string, private name: string, private on: Events) {}

  now() { return performance.now() + this.clock.offset; }
  get open() { return this.ws?.readyState === 1 && this.pid !== null; }
  get online() { return this.open && this.clock.ready; }

  start() {
    this.connect();
    this.pingTimer = setInterval(() => this.watch(), 500);
    window.addEventListener('online', this.nudge);
    document.addEventListener('visibilitychange', this.nudge);
  }
  stop() {
    this.stopped = true;
    clearInterval(this.pingTimer); clearTimeout(this.retryTimer);
    window.removeEventListener('online', this.nudge);
    document.removeEventListener('visibilitychange', this.nudge);
    this.ws?.close();
  }
  /** Voltou a rede ou a tela: confere já se a conexão ainda vale. */
  private nudge = () => {
    if (this.stopped || this.refused || document.hidden) return;
    if (this.ws?.readyState === 1) this.ping();
    else if (this.ws?.readyState !== 0) { // vale também para a que está fechando
      clearTimeout(this.retryTimer); this.connect(); }
  };

  private connect() {
    if (this.stopped || this.refused) return;
    this.pid = null;
    const ws = (this.ws = new WebSocket(this.url));
    const giveUp = setTimeout(() => ws.close(), 8000);
    ws.onopen = () => {
      clearTimeout(giveUp);
      this.clock.reset(); // o celular pode ter dormido: amostras antigas não valem
      this.lastPong = performance.now();
      this.send({ t: 'hello', key: this.key, name: this.name });
      for (let i = 0; i < 6; i++) setTimeout(() => { if (ws === this.ws) this.ping(); }, 30 + i * 60);
    };
    ws.onmessage = (e) => { if (ws === this.ws) this.receive(JSON.parse(e.data as string) as ServerMessage); };
    ws.onclose = () => { clearTimeout(giveUp); if (ws === this.ws) this.lost(); };
  }
  private lost() {
    this.ws = null; this.pid = null;
    if (!this.stopped && !this.refused) {
      this.retryTimer = setTimeout(() => this.connect(), this.backoff);
      this.backoff = Math.min(this.backoff * 2, 3000);
    }
    this.on.onChange();
  }

  private receive(m: ServerMessage) {
    switch (m.t) {
      case 'welcome':
        this.pid = m.pid; this.backoff = 250;
        this.on.onWelcome();
        for (const [id, p] of this.pending) if (performance.now() - p.born < 5000) this.send(p.msg); else this.pending.delete(id);
        break;
      case 'refused': this.refused = m.why; this.on.onRefused(m.why); break;
      case 'pong':
        this.lastPong = performance.now();
        this.clock.add(m.c, m.s, this.lastPong);
        this.on.onState(m.state);
        break;
      case 'ack': this.pending.delete(m.id); break;
      case 'said': this.pending.delete(m.id); this.on.onSaid(m.id, m.pid, m.text); break;
      case 'reacted': this.on.onReacted(m.pid, m.kind); break;
      case 'state': this.on.onState(m.state); break;
      case 'peers': this.on.onPeers(m.peers); break;
    }
    this.on.onChange();
  }

  send(m: ClientMessage) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  /** Sem conexão, não guarda o comando: executado depois, surpreenderia a outra pessoa. */
  command(kind: 'play' | 'pause' | 'seek', pos: number) {
    if (!this.online) return false;
    const msg: ClientMessage = { t: 'cmd', id: randomId(), kind, pos: Math.max(0, pos) };
    this.pending.set(msg.id, { msg, born: performance.now() });
    this.send(msg);
    return true;
  }
  /** Fica pendente até a sala confirmar; uma queda curta reenvia sozinha. */
  say(id: string, text: string) {
    const msg: ClientMessage = { t: 'say', id, text };
    this.pending.set(id, { msg, born: performance.now() });
    this.send(msg);
  }
  ping() {
    this.lastPing = performance.now();
    this.send({ t: 'ping', c: this.lastPing, lead: Math.min(5000, this.on.lead() + this.clock.rtt / 2) });
  }
  private watch() {
    const t = performance.now();
    for (const [id, p] of this.pending) if (t - p.born > 5000) this.pending.delete(id);
    if (this.ws?.readyState === 2) return this.lost(); // fechando: não espera a despedida do servidor
    if (this.ws?.readyState !== 1) return;
    if (t - this.lastPing > PING_EVERY) this.ping();
    // Conexão "meio aberta": o navegador acha que está ligado, mas ninguém responde.
    else if (this.lastPong < this.lastPing && t - this.lastPing > PING_TIMEOUT) { const ws = this.ws; this.lost(); ws.close(); }
  }
}
