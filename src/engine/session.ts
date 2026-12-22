// Uma pessoa dentro de uma sala: junta conexão, motor e YouTube, e publica um retrato para a tela.
import type { Peer, Reaction, RoomState, Situation } from '../../shared/protocol.ts';
import { Connection, randomId, type Refusal } from './connection.ts';
import { SyncEngine } from './sync-engine.ts';
import { every, keepBeating, wait } from './timers.ts';
import { loadYouTube, YouTubePlayer } from './youtube-player.ts';

export type Phase = 'loading' | 'waiting-tap' | 'preparing' | 'ready' | 'failed' | 'no-youtube';
/** at: quando apareceu, no relógio deste aparelho. */
export interface Line { id: string; pid: string; name: string; text: string; mine: boolean; at: number; status: 'enviando' | 'ok' | 'falhou' }
export interface Cheer { key: number; pid: string; kind: Reaction }
export interface View {
  phase: Phase; online: boolean; everOnline: boolean; refused: Refusal | null; me: string | null; peers: Peer[]; state: RoomState | null;
  error: string | null; hint: string | null; position: number; duration: number; drift: number; canControl: boolean;
  chat: Line[]; cheers: Cheer[]; unread: number;
}
const SEND_LIMIT = 5500, CHEER_TIME = 2400, CHAT_KEPT = 200; // só na memória desta aba
const STALL_REPORT = 3000; // travada menor que isto não para a sala
const isIOS = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isTouch = matchMedia('(pointer: coarse)').matches;

export const apiBase = (import.meta.env.VITE_ROOMS_URL as string | undefined) ?? location.origin;

/** Explica por que o servidor recusou. */
export const serverMessage = (status: number) => status === 429 ? 'Muitas tentativas em pouco tempo. Espere um minuto e tente de novo.'
  : status >= 500 ? 'O scen.io está indisponível agora. Se o limite gratuito do dia acabou, ele volta às 21h (horário de Brasília).'
  : 'Verifique a conexão e tente de novo.';

/** Segredo desta aba para esta sala: recarregar a página mantém o lugar. */
function seatKey(code: string) {
  const k = `scenio:lugar:${code}`;
  try { const old = sessionStorage.getItem(k); if (old) return old; const fresh = randomId(); sessionStorage.setItem(k, fresh); return fresh; } catch { return randomId(); }
}

export class Session {
  readonly link: Connection;
  player: YouTubePlayer | null = null;
  engine: SyncEngine | null = null;
  view: View;
  private room: RoomState | null = null;
  private peers: Peer[] = [];
  private phase: Phase = 'loading';
  private error: string | null = null;
  private hint: string | null = null;
  private everOnline = false;
  private chat: Line[] = [];
  private cheers: (Cheer & { at: number })[] = [];
  private cheerKey = 0;
  private unread = 0;
  private rehearsal = 0;
  private situation: Situation = 'ok';
  private stuckSince: number | null = null;
  private movingSince: number | null = null;
  private listeners = new Set<() => void>();
  private timers: (() => void)[] = [];
  private lines: string[] = [];
  private closed = false;
  private wake: WakeLockSentinel | null = null;

  constructor(readonly code: string, readonly name: string) {
    this.link = new Connection(`${apiBase.replace(/^http/, 'ws')}/api/rooms/${code}/ws`, seatKey(code), name, {
      onState: (s) => this.adopt(s),
      onPeers: (p) => { this.peers = p; },
      onChange: () => this.publish(),
      onSaid: (id, pid, text) => this.heard(id, pid, text),
      onReacted: (pid, kind) => this.cheer(pid, kind),
      onRefused: () => { this.engine?.reset(); this.player?.pause(); },
      onWelcome: () => { // reconectou: a sala precisa saber de novo como este aparelho está
        if (this.phase === 'ready') this.sendReady(true);
        if (this.situation !== 'ok') this.report(this.situation, true);
      },
      lead: () => this.engine?.startLead ?? 300,
    });
    this.view = this.snapshot();
  }

  start(element: HTMLElement) {
    this.link.start();
    void this.mount(element);
    this.timers.push(every(250, () => { this.watchStalls(); this.tidyChat(); this.publish(); }));
    if (!isTouch) this.timers.push(keepBeating());
    if (import.meta.env.DEV) this.timers.push(every(2000, () => this.flush()), every(1000, () => this.measure()));
    document.addEventListener('visibilitychange', this.visibility);
  }
  stop() {
    this.closed = true; this.rehearsal++;
    this.timers.forEach((stop) => stop());
    document.removeEventListener('visibilitychange', this.visibility);
    this.engine?.stop(); this.link.stop(); this.player?.destroy();
    void this.wake?.release().catch(() => {});
  }
  private async mount(element: HTMLElement) {
    try { await loadYouTube(); } catch { this.phase = 'no-youtube'; this.publish(); return; }
    if (this.closed) return;
    const player = new YouTubePlayer(element, {
      log: (t) => this.log(t),
      onCued: () => { if (this.phase === 'loading') this.phase = 'waiting-tap'; this.publish(); },
      onNative: () => this.engine?.nativeChange(),
      onSeek: (pos) => this.engine?.nativeSeek(pos),
      onError: (code, text) => this.fail(code, text),
      onBlocked: () => { this.hint = 'O navegador pediu um toque: aperte o play no próprio vídeo.'; },
    });
    await player.ready;
    if (this.closed) return;
    this.player = player;
    this.engine = new SyncEngine(player, this.link, (t) => this.log(t));
    this.engine.costlyRate = isIOS; // medido em iPhone real; nos demais o motor descobre sozinho
    this.engine.start();
    if (this.room) this.adopt(this.room, true);
  }

  private adopt(state: RoomState, force = false) {
    if (!force && this.room && state.version < this.room.version) return;
    this.room = state;
    if (!this.player || !this.engine) return;
    if (state.video !== this.player.video) this.loadVideo(state);
    this.engine.adopt(state);
  }
  private loadVideo(state: RoomState) {
    this.rehearsal++; this.engine!.reset(); this.phase = 'loading'; this.error = null; this.hint = null; this.situation = 'ok'; this.stuckSince = null;
    const pos = state.playing ? state.pos + Math.max(0, this.link.now() - state.at) / 1000 : state.pos;
    this.player!.load(state.video, this.link.clock.ready ? Math.min(pos, state.duration) : state.pos);
  }
  private fail(code: number, text: string) {
    this.rehearsal++; this.engine?.reset(); this.sendReady(false);
    if (code === 5 && this.room && this.player) { this.phase = 'loading'; this.hint = `${text} Toque em "Estou pronto" para tentar de novo.`; this.player.load(this.room.video, this.room.pos); }
    else { this.phase = 'failed'; this.error = text; this.report('failed'); }
    this.publish();
  }

  /** O toque libera o som no celular; o ensaio mede o aparelho e já absorve o anúncio inicial, se houver. */
  async prepare() {
    const { player, engine } = this;
    if (!player || !engine || this.phase !== 'waiting-tap') return;
    const run = ++this.rehearsal, valid = () => run === this.rehearsal;
    this.phase = 'preparing'; this.hint = null; this.publish();
    const rehearse = async () => {
      const from = player.position(), asked = performance.now();
      player.play();
      // No iPhone a API adianta a posição enquanto ainda carrega: só vale quando está mesmo tocando.
      while (valid() && !(player.playing && player.raw() - from >= 0.1)) {
        if (performance.now() - asked > 5000) this.hint = 'Se aparecer um anúncio, espere terminar. Se nada acontecer, aperte o play no próprio vídeo.';
        await wait(20);
      }
      const cost = performance.now() - asked - (player.raw() - from) * 1000;
      player.pause();
      return cost;
    };
    await rehearse(); if (!valid()) return; await wait(400);
    const cost = await rehearse(); if (!valid()) return; await wait(400);
    if (!valid()) return;
    this.phase = 'ready'; this.hint = null;
    engine.setReady(cost);
    this.log(`pronto (início ${cost.toFixed(0)} ms): ${navigator.userAgent}`);
    this.link.ping(); // informa o tempo de início antes de a sala marcar a largada
    this.sendReady(true);
    if (this.room) engine.adopt(this.room);
    try { this.wake = await navigator.wakeLock?.request('screen') ?? null; } catch { /* opcional */ }
    this.publish();
  }
  private sendReady(ready: boolean) {
    if (this.player?.video) this.link.send({ t: 'ready', ready, video: this.player.video, duration: Math.min(43_200, this.player.duration) });
  }

  private report(kind: Situation, again = false) {
    if (kind === this.situation && !again) return;
    this.situation = kind;
    this.log(`situação: ${kind}`);
    this.link.send({ t: 'situation', kind, pos: Math.max(0, this.player?.position() ?? 0) });
  }
  private watchStalls() {
    const { player, engine } = this;
    if (!player || !engine || this.phase !== 'ready' || this.situation === 'away') return;
    const t = performance.now(), stuck = player.stalled;
    this.stuckSince = stuck ? this.stuckSince ?? t : null;
    this.movingSince = stuck ? null : this.movingSince ?? t;
    if (this.situation === 'ok' && this.stuckSince !== null && t - this.stuckSince > STALL_REPORT) this.report('stalled');
    else if (this.situation === 'stalled' && this.movingSince !== null && t - this.movingSince > 500) { this.report('ok'); if (engine.recovering) engine.recovered(); }
    if (player.playing && !stuck && this.hint) this.hint = null;
  }
  /** No celular, sair da página para o vídeo. No computador ele continua, então a sala também continua. */
  private visibility = () => {
    this.log(document.hidden ? 'página escondida' : 'página visível');
    if (!document.hidden && this.phase === 'ready' && navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { this.wake = w; }, () => {});
    if (!isTouch || this.phase !== 'ready') return;
    this.stuckSince = null; this.movingSince = null;
    this.report(document.hidden ? 'away' : 'ok');
  };

  play() { this.command('play', this.engine?.expected ?? 0); }
  pause() { this.command('pause', this.player?.position() ?? 0); }
  seek(pos: number) { this.command('seek', Math.min(pos, this.view.duration || pos)); }
  private command(kind: 'play' | 'pause' | 'seek', pos: number) { if (this.phase === 'ready') this.link.command(kind, pos); this.publish(); }
  changeVideo(id: string) { this.link.send({ t: 'video', id }); }

  say(text: string) {
    const id = randomId(), pid = this.link.pid;
    if (!pid) return false;
    this.add({ id, pid, name: this.name, text, mine: true, at: performance.now(), status: 'enviando' });
    this.unread = 0; this.link.say(id, text); this.publish();
    return true;
  }
  sayAgain(id: string) {
    const line = this.chat.find((l) => l.id === id);
    if (!line || !this.link.open) return;
    this.mark(id, { status: 'enviando', at: performance.now() }); this.link.say(id, line.text); this.publish();
  }
  react(kind: Reaction) {
    const last = this.cheers.at(-1), pid = this.link.pid;
    if (!pid || (last?.pid === pid && performance.now() - last.at < 200)) return;
    this.cheer(pid, kind); this.link.send({ t: 'react', kind }); this.publish();
  }
  read() { if (this.unread) { this.unread = 0; this.publish(); } }
  private add(line: Line) { this.chat = [...this.chat, line].slice(-CHAT_KEPT); }
  private mark(id: string, change: Partial<Line>) { this.chat = this.chat.map((l) => l.id === id ? { ...l, ...change } : l); }
  private heard(id: string, pid: string, text: string) {
    const own = this.chat.find((l) => l.id === id);
    if (own) { // vale a ordem em que a sala entregou, igual nos dois aparelhos; o que falta confirmar fica no fim
      if (own.status === 'ok') return;
      const rest = this.chat.filter((l) => l !== own), end = rest.findLastIndex((l) => l.status === 'ok') + 1;
      this.chat = [...rest.slice(0, end), { ...own, status: 'ok' }, ...rest.slice(end)];
      return;
    }
    this.add({ id, pid, name: this.peers.find((p) => p.pid === pid)?.name ?? '', text, mine: pid === this.link.pid, at: performance.now(), status: 'ok' });
    if (pid !== this.link.pid) this.unread++;
  }
  private cheer(pid: string, kind: Reaction) { this.cheers = [...this.cheers, { key: ++this.cheerKey, pid, kind, at: performance.now() }].slice(-12); }
  private tidyChat() {
    const now = performance.now();
    if (this.cheers.some((c) => now - c.at > CHEER_TIME)) this.cheers = this.cheers.filter((c) => now - c.at <= CHEER_TIME);
    for (const l of this.chat) if (l.status === 'enviando' && now - l.at > SEND_LIMIT) this.mark(l.id, { status: 'falhou', at: now });
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getView = () => this.view;
  private publish() { this.view = this.snapshot(); this.listeners.forEach((fn) => fn()); }
  private snapshot(): View {
    if (this.link.online) this.everOnline = true;
    const s = this.room, engine = this.engine;
    return {
      phase: this.phase, online: this.link.online, everOnline: this.everOnline, refused: this.link.refused, me: this.link.pid, peers: this.peers, state: s,
      error: this.error, hint: this.hint, drift: engine?.drift ?? 0, canControl: this.phase === 'ready' && this.link.online,
      chat: this.chat, cheers: this.cheers, unread: this.unread,
      position: s ? Math.min(s.duration, s.playing ? s.pos + Math.max(0, this.link.now() - s.at) / 1000 : s.pos) : 0,
      duration: s && s.duration < 43_200 ? s.duration : this.player?.duration ?? 0,
    };
  }

  // Registro técnico, só no desenvolvimento local: ajuda a entender o que aconteceu no celular.
  private log(text: string) {
    if (!import.meta.env.DEV) return;
    const p = this.player;
    this.lines.push(`${new Date().toISOString()} [${isIOS ? 'iPhone' : isTouch ? 'celular' : 'computador'} ${this.name}] v${this.room?.version ?? '-'} ${text} | t=${p?.raw().toFixed(2)} estado=${p?.state}`);
  }
  private measure() {
    const e = this.engine;
    if (e && this.room?.playing && this.phase === 'ready') this.log(`medida: diferença=${(e.drift * 1000).toFixed(0)}ms rtt=${this.link.clock.rtt.toFixed(0)} início=${e.startLead.toFixed(0)} salto=${e.jumpCost.toFixed(0)} vel=${e.rate}`);
  }
  private flush() {
    if (!this.lines.length) return;
    void fetch('/__log', { method: 'POST', body: this.lines.splice(0).join('\n') }).catch(() => {});
  }
}
