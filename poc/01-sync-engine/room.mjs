// Sala: única autoridade sobre a intenção. Ordena comandos pela chegada e versiona cada mudança.
import { applyCommand, clamp, positionAt } from './public/core.mjs';

const LOSSY = new Set(['cmd', 'ack', 'state', 'ping', 'pong']); // telemetria do teste não se perde

export class Room {
  constructor({ duration, net = null }) {
    this.epoch = `${Date.now()}`;
    this.state = { version: 0, playing: false, pos: 0, at: 0, duration };
    this.clients = new Map();
    this.seen = new Map(); // id do comando -> versão resultante
    this.log = []; // comandos aceitos
    this.applied = []; // { version, client, at }
    this.net = net;
    this.listeners = new Set();
    this.beat = setInterval(() => this.broadcast(), 1000); // cura estados perdidos
  }
  close() { clearInterval(this.beat); }
  now() { return performance.now(); }

  /** Rede ruim simulada: atraso, variação e perda nos dois sentidos. */
  through(type, fn) {
    if (!this.net) return fn();
    if (LOSSY.has(type) && Math.random() < this.net.loss) return;
    setTimeout(fn, this.net.delay + Math.random() * this.net.jitter);
  }

  attach(ws) {
    let client = null;
    ws.on('message', (raw) => {
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      this.through(m.t, () => {
        if (m.t === 'hello' && typeof m.id === 'string') {
          this.clients.get(m.id)?.ws.close();
          client = { id: m.id, name: String(m.name ?? '?').slice(0, 40), ws, ready: !!m.ready, joinedAt: this.now(), status: null };
          this.clients.set(m.id, client);
          this.sendState(client);
          this.peers();
        } else if (client) this.receive(client, m);
      });
    });
    ws.on('close', () => {
      if (client && this.clients.get(client.id) === client) { this.clients.delete(client.id); this.peers(); }
    });
    ws.on('error', () => {});
  }

  send(client, msg) {
    this.through(msg.t, () => { if (client.ws.readyState === 1) client.ws.send(JSON.stringify(msg)); });
  }
  sendState(c) { this.send(c, { t: 'state', epoch: this.epoch, state: this.state }); }
  broadcast() { for (const c of this.clients.values()) this.sendState(c); }
  all(msg) { for (const c of this.clients.values()) this.send(c, msg); }
  peers() { this.all({ t: 'peers', peers: [...this.clients.values()].map(({ id, name, ready }) => ({ id, name, ready })) }); }

  receive(client, m) {
    if (m.t === 'ping') this.send(client, { t: 'pong', c: m.c, s: this.now() });
    else if (m.t === 'cmd') this.command(client, m);
    else if (m.t === 'applied') this.applied.push({ version: m.version, client: client.id, at: m.at });
    else if (m.t === 'status') {
      if (client.ready !== m.ready) { client.ready = m.ready; this.peers(); }
      if (!client.status || m.at >= client.status.at) client.status = m;
    } else for (const fn of this.listeners) fn(client, m);
  }

  command(client, m) {
    if (typeof m.id !== 'string') return;
    if (!this.seen.has(m.id)) {
      const lead = clamp(Math.max(0, ...[...this.clients.values()].map((c) => (c.status?.rtt ?? 0) / 2)) + 50, 60, 300);
      const before = this.state;
      this.state = applyCommand(before, m, this.now(), lead);
      this.seen.set(m.id, this.state.version);
      if (this.seen.size > 5000) this.seen.delete(this.seen.keys().next().value);
      this.log.push({ version: this.state.version, changed: this.state !== before, kind: m.kind, origin: m.origin, sentAt: m.sentAt, client: client.id });
      if (this.state !== before) this.broadcast();
    }
    this.send(client, { t: 'ack', id: m.id, version: this.seen.get(m.id) });
  }

  /** Diferença (s) entre dois dispositivos, levando as duas medições ao mesmo instante. */
  gap(a, b) {
    const x = this.clients.get(a)?.status, y = this.clients.get(b)?.status;
    if (!x || !y) return null;
    const settled = [x, y].every((s) => s.version === this.state.version && !s.busy && !s.seeking && s.paused === !this.state.playing);
    if (!settled) return null;
    const err = (s) => s.pos - positionAt(this.state, s.at);
    return { between: err(x) - err(y), x: err(x), y: err(y), at: Math.min(x.at, y.at) };
  }
}
