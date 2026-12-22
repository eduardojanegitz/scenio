// Traduz o player oficial do YouTube para o motor. Regras da plataforma: nada é desenhado sobre o vídeo.
import { VIDEO_ID } from '../../shared/protocol.ts';
import type { Player } from './sync-engine.ts';

const ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3, CUED = 5;
interface YT {
  playVideo(): void; pauseVideo(): void; seekTo(s: number, allowAhead: boolean): void; setPlaybackRate(r: number): void;
  cueVideoById(o: { videoId: string; startSeconds: number }): void; getCurrentTime?(): number; getDuration?(): number; destroy(): void;
}
declare global { interface Window { YT?: { Player?: new (el: HTMLElement, o: unknown) => YT }; onYouTubeIframeAPIReady?: () => void } }

const ERRORS: Record<number, string> = {
  2: 'O link do vídeo é inválido.', 5: 'O player do YouTube falhou neste aparelho.', 100: 'Vídeo não encontrado, removido ou privado.',
  101: 'O dono deste vídeo não permite assistir fora do YouTube.', 150: 'O dono deste vídeo não permite assistir fora do YouTube.', 153: 'O YouTube não reconheceu esta página.',
};

export function videoIdFrom(text: string): string | null {
  const t = text.trim();
  if (VIDEO_ID.test(t)) return t;
  try {
    const u = new URL(/^https?:/i.test(t) ? t : `https://${t}`), host = u.hostname.replace(/^(www|m|music)\./, '');
    const id = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' ? u.searchParams.get('v') ?? /^\/(?:shorts|embed|live)\/([^/]+)/.exec(u.pathname)?.[1] : null;
    return id && VIDEO_ID.test(id) ? id : null;
  } catch { return null; }
}

let api: Promise<void> | null = null;
export function loadYouTube(): Promise<void> {
  return (api ??= new Promise<void>((ok, fail) => {
    if (window.YT?.Player) return ok();
    window.onYouTubeIframeAPIReady = () => ok();
    const s = Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' });
    const error = () => { api = null; s.remove(); fail(new Error('YouTube indisponível')); };
    s.onerror = error; setTimeout(() => { if (!window.YT?.Player) error(); }, 15_000);
    document.head.append(s);
  }));
}

interface Events { onCued(): void; onNative(): void; onSeek(pos: number): void; onError(code: number, text: string): void; onBlocked(): void; log(text: string): void }

export class YouTubePlayer implements Player {
  readonly precision = 0.15;
  video: string | null = null;
  state = -1;
  ready: Promise<void>;
  private yt!: YT;
  private wanted: 'play' | 'pause' = 'pause';
  private askedAt = -Infinity; // último play/pause pedido pelo motor
  private target: { pos: number; at: number } | null = null; // busca em andamento
  private parked: { pos: number; before: number } | null = null; // busca em pausa: a API segue informando a posição antiga
  private last: { raw: number; now: number } | null = null; // para notar avanço feito nos controles do YouTube
  private cueing = false; // tocar antes de o vídeo ficar preparado devolve erro 2
  private queued = false;
  private frozenFor = 0;
  private settle?: ReturnType<typeof setTimeout>;
  private timer: ReturnType<typeof setInterval>;

  constructor(element: HTMLElement, private on: Events) {
    this.ready = new Promise((resolve) => {
      this.yt = new window.YT!.Player!(element, {
        width: '100%', height: '100%',
        // Com a nossa tela cheia, que mantém avisos e controles da sala, o botão do YouTube sobra. No iPhone só existe o dele.
        playerVars: { playsinline: 1, rel: 0, fs: document.fullscreenEnabled ? 0 : 1, origin: location.origin },
        events: {
          onReady: () => resolve(),
          onStateChange: (e: { data: number }) => this.changed(e.data),
          onError: (e: { data: number }) => { on.log(`erro ${e.data}`); on.onError(e.data, ERRORS[e.data] ?? `O YouTube devolveu o erro ${e.data}.`); },
          onAutoplayBlocked: () => { on.log('início automático bloqueado'); on.onBlocked(); },
        },
      });
    });
    this.timer = setInterval(() => this.watch(), 200);
  }
  destroy() { clearInterval(this.timer); clearTimeout(this.settle); this.yt.destroy(); }

  raw() { return this.yt.getCurrentTime?.() ?? 0; }
  get duration() { return this.yt.getDuration?.() ?? 0; }
  get hidden() { return document.hidden; }
  get playing() { return this.state === PLAYING; }
  get ended() { return this.state === ENDED && this.wanted === 'play' && !this.target; }
  /** Os comandos são assíncronos: até o YouTube confirmar, vale o que foi pedido. */
  get paused() {
    if (performance.now() - this.askedAt < 1200) return this.wanted === 'pause';
    if (this.state === PLAYING || this.state === BUFFERING) return false;
    if (this.state === PAUSED || this.state === CUED) return true;
    return this.wanted === 'pause';
  }
  get seeking() {
    if (!this.target) return false;
    const age = performance.now() - this.target.at;
    const there = Math.abs(this.raw() - this.target.pos) < 1.5 && this.state !== BUFFERING;
    if ((there && age > 80) || age > 8000) { this.target = null; this.last = null; }
    return !!this.target;
  }
  /** A API não diferencia carregamento de anúncio: só dá para ver que não anda. */
  get stalled() { return !this.paused && !this.ended && (this.state !== PLAYING || this.frozenFor > 700); }

  position() {
    if (this.target) return this.target.pos;
    const raw = this.raw();
    if (this.parked) {
      const { pos, before } = this.parked;
      if (Math.abs(raw - before) < 0.02) return pos;
      this.parked = null;
      if (Math.abs(raw - pos) < 1.5) this.last = null; // a API só agora mostrou a NOSSA busca
    }
    return raw;
  }

  load(video: string, pos = 0) {
    this.video = video; this.target = null; this.last = null; this.wanted = 'pause'; this.state = CUED;
    this.cueing = true; this.queued = false; this.frozenFor = 0;
    this.yt.cueVideoById({ videoId: video, startSeconds: pos });
    this.parked = { pos, before: this.raw() };
  }
  play() { this.ask('play'); if (this.cueing) this.queued = true; else this.yt.playVideo(); }
  pause() { this.ask('pause'); this.queued = false; if (this.state !== CUED && this.state !== -1) this.yt.pauseVideo(); }
  private ask(what: 'play' | 'pause') {
    if (this.wanted !== what || this.paused !== (what === 'pause')) this.askedAt = performance.now();
    this.wanted = what;
    if (what === 'play' && this.parked) { this.target = { pos: this.parked.pos, at: performance.now() }; this.parked = null; }
  }
  seek(pos: number) {
    this.last = null;
    if (this.state === CUED && this.video) return this.load(this.video, pos); // seekTo aqui começaria a tocar sozinho
    if (this.paused) { this.parked = { pos, before: this.raw() }; this.target = null; } else { this.target = { pos, at: performance.now() }; this.parked = null; }
    this.yt.seekTo(pos, true);
  }
  setRate(r: number) { this.yt.setPlaybackRate(Math.round(r * 20) / 20); }

  private changed(state: number) {
    this.state = state;
    this.on.log(`estado ${state}`);
    if (state === CUED && this.cueing) {
      this.cueing = false;
      this.on.onCued();
      if (this.queued) { this.queued = false; this.yt.playVideo(); }
    }
    const matches = (state === PLAYING && this.wanted === 'play') || (state === PAUSED && this.wanted === 'pause');
    if (matches) this.askedAt = -Infinity; // confirmado
    if (state !== PLAYING && state !== PAUSED) return;
    // Arrastar a barra do YouTube gera pausa e play passageiros: espera assentar antes de concluir.
    clearTimeout(this.settle);
    if (!matches) this.settle = setTimeout(() => {
      if (this.state !== state || performance.now() - this.askedAt < 1200) return;
      this.wanted = state === PLAYING ? 'play' : 'pause';
      this.on.onNative();
    }, 300);
  }
  private watch() {
    if (!this.yt.getCurrentTime) return;
    this.position(); // atualiza a busca feita em pausa antes de comparar
    const now = performance.now(), raw = this.raw(), before = this.last;
    this.last = { raw, now };
    if (!before) { this.frozenFor = 0; return; }
    const elapsed = (now - before.now) / 1000, step = raw - before.raw;
    this.frozenFor = this.state === PLAYING && step < elapsed * 0.1 ? this.frozenFor + elapsed * 1000 : 0;
    if (this.target || this.parked || now - this.askedAt < 1200 || this.state === CUED || this.state === -1) return;
    if (step > elapsed * 2 + 1 || step < -1) { this.last = null; this.on.onSeek(raw); }
  }
}
