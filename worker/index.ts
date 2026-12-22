import { DurableObject } from 'cloudflare:workers';
import { ClientMessage, CreateRoom, ROOM_CODE, type Refusal, type RoomSummary } from '../shared/protocol.ts';
import { newState, Room, type Saved } from '../shared/room.ts';

interface Env {
  ROOMS: DurableObjectNamespace<RoomObject>;
  /** Sites autorizados, separados por vírgula. "*" só no desenvolvimento local. */
  ALLOWED_ORIGINS: string;
  CREATE_LIMIT: RateLimit;
  ROOM_LIMIT: RateLimit;
}
const DAY = 86_400_000;
function refuse(ws: WebSocket, why: Refusal) {
  try { ws.send(JSON.stringify({ t: 'refused', why })); ws.close(4000, why); } catch { /* já fechada */ }
}
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function newCode() {
  let code = '';
  while (code.length < 20) for (const b of crypto.getRandomValues(new Uint8Array(32))) {
    if (b < ALPHABET.length * 4 && code.length < 20) code += ALPHABET[b % ALPHABET.length]; // descarta o resto para não viciar
  }
  return code;
}

async function route(req: Request, env: Env, json: (body: unknown, status?: number) => Response): Promise<Response> {
  const [, api, rooms, code, tail] = new URL(req.url).pathname.split('/');
  if (api !== 'api' || rooms !== 'rooms') return json({ error: 'not_found' }, 404);
  if (code && !ROOM_CODE.test(code)) return json({ error: 'missing' }, 404);
  const who = req.headers.get('CF-Connecting-IP') ?? 'local';
  if (!(await (code ? env.ROOM_LIMIT : env.CREATE_LIMIT).limit({ key: who })).success) return json({ error: 'too_many' }, 429);
  if (!code) {
    if (req.method !== 'POST') return json({ error: 'method' }, 405);
    const body = CreateRoom.safeParse(await req.json().catch(() => null));
    if (!body.success) return json({ error: 'invalid_video' }, 400);
    const fresh = newCode();
    await env.ROOMS.getByName(fresh).create(body.data.video);
    return json({ code: fresh }, 201);
  }
  const room = env.ROOMS.getByName(code);
  if (tail === 'ws') return req.headers.get('Upgrade') === 'websocket' ? room.fetch(req) : json({ error: 'upgrade' }, 426);
  const summary = await room.summary();
  return summary ? json(summary) : json({ error: 'missing' }, 404);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin'), allowed = env.ALLOWED_ORIGINS.split(',').map((x) => x.trim());
    if (!allowed.includes('*') && !(origin && allowed.includes(origin))) return new Response('Origem não autorizada', { status: 403 });
    const cors: Record<string, string> = origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' } : {};
    const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { ...cors, 'Cache-Control': 'no-store' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try { return await route(req, env, json); } catch { return json({ error: 'unavailable' }, 503); } // inclui o fim do limite gratuito do dia
  },
} satisfies ExportedHandler<Env>;

/** Uma sala = um objeto. Dorme sem custo quando ninguém fala e é apagada 24 h depois que a última pessoa sai. */
export class RoomObject extends DurableObject<Env> {
  private room: Room | null = null;
  private budget = new WeakMap<WebSocket, { tokens: number; at: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Saved>('room');
      if (!saved) return;
      const alive = new Set(ctx.getWebSockets().map((ws) => ws.deserializeAttachment()));
      for (const m of saved.members) {
        m.lastSeen = Date.now();
        if (!alive.has(m.pid)) m.leftAt ??= Date.now();
      }
      this.open(saved);
    });
  }
  private open(saved: Saved) {
    const sockets = (pid: string) => this.ctx.getWebSockets().filter((ws) => ws.deserializeAttachment() === pid);
    this.room = new Room(saved, {
      now: () => Date.now(),
      send: (pid, m) => { for (const ws of sockets(pid)) try { ws.send(JSON.stringify(m)); } catch { /* fechando */ } },
      drop: (pid) => { for (const ws of sockets(pid)) { ws.serializeAttachment(null); ws.close(1001, 'sem resposta'); } },
      save: () => { void this.ctx.storage.put('room', this.room!.saved); },
      wake: (ms) => { setTimeout(() => this.room?.evaluate(), ms); },
    });
  }

  async create(video: string) {
    this.open({ state: newState(video), members: [], nextPid: 1 });
    await this.ctx.storage.put('room', this.room!.saved);
    await this.ctx.storage.setAlarm(Date.now() + DAY);
  }
  summary(): RoomSummary | null { return this.room?.summary() ?? null; }

  async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    if (!this.room || this.ctx.getWebSockets().length >= 8) { // aceita só para explicar o motivo ao site
      server.accept();
      refuse(server, this.room ? 'full' : 'missing');
    } else this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (!this.room) return refuse(ws, 'missing');
    if (typeof raw !== 'string' || raw.length > 1024 || !this.allow(ws)) return;
    let data: unknown;
    try { data = JSON.parse(raw); } catch { return; }
    const parsed = ClientMessage.safeParse(data);
    if (!parsed.success) return;
    const pid = ws.deserializeAttachment() as string | null;
    if (pid) return this.room.receive(pid, parsed.data);
    if (parsed.data.t !== 'hello') return;

    const { key, name } = parsed.data;
    const known = this.room.saved.members.find((m) => m.key === key)?.pid ?? null;
    // Mesmo aparelho em outra aba ou reconectando: vale a conexão nova.
    if (known) for (const old of this.ctx.getWebSockets()) if (old !== ws && old.deserializeAttachment() === known) { old.serializeAttachment(null); refuse(old, 'replaced'); }
    if (known) ws.serializeAttachment(known);
    else {
      const next = `p${this.room.saved.nextPid}`;
      ws.serializeAttachment(next); // antes de entrar, para receber as boas-vindas
    }
    if (!this.room.join(key, name)) { ws.serializeAttachment(null); refuse(ws, 'full'); }
  }
  private allow(ws: WebSocket) {
    const now = Date.now(), b = this.budget.get(ws) ?? { tokens: 40, at: now };
    b.tokens = Math.min(40, b.tokens + ((now - b.at) / 1000) * 10); b.at = now;
    this.budget.set(ws, b);
    if (b.tokens < 1) return false;
    b.tokens--;
    return true;
  }

  async webSocketClose(ws: WebSocket) {
    try { ws.close(1000); } catch { /* já fechada */ } // sem isto o navegador fica preso em "fechando"
    await this.gone(ws);
  }
  async webSocketError(ws: WebSocket) { await this.gone(ws); }
  private async gone(ws: WebSocket) {
    const pid = ws.deserializeAttachment() as string | null;
    if (pid) this.room?.leave(pid);
    if (!this.ctx.getWebSockets().some((x) => x !== ws && x.readyState === 1)) await this.ctx.storage.setAlarm(Date.now() + DAY);
  }
  async alarm() {
    if (this.ctx.getWebSockets().length) return; // ao sair, a última pessoa agenda de novo
    this.room = null;
    await this.ctx.storage.deleteAll();
  }
}
