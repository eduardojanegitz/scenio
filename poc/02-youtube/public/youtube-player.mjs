// Traduz o player oficial do YouTube (IFrame API) para o que o motor entende.
// Respeita as regras da plataforma: nada é desenhado sobre o vídeo e os controles são os do YouTube.
const YT_ENDED = 0, YT_PLAYING = 1, YT_PAUSED = 2, YT_BUFFERING = 3, YT_CUED = 5;
export const ERRORS = {
  2: 'O link do vídeo é inválido.', 5: 'O player não conseguiu tocar este vídeo.', 100: 'Vídeo não encontrado, removido ou privado.',
  101: 'Este vídeo não pode ser exibido fora do YouTube.', 150: 'Este vídeo não pode ser exibido fora do YouTube.', 153: 'O YouTube não reconheceu esta página.',
};

export function videoIdFrom(text) {
  const t = String(text).trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  try {
    const u = new URL(t), host = u.hostname.replace(/^(www|m|music)\./, '');
    const id = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' ? u.searchParams.get('v') ?? /^\/(?:shorts|embed|live)\/([^/]+)/.exec(u.pathname)?.[1] : null;
    return /^[\w-]{11}$/.test(id ?? '') ? id : null;
  } catch { return null; }
}

export class YouTubePlayer {
  precision = 0.15;
  video = null;
  state = -1;
  wanted = 'pause';
  askedAt = -Infinity; // último play/pause pedido pelo motor
  target = null; // busca em andamento
  parked = null; // busca feita em pausa: a API segue informando a posição antiga
  last = null; // última leitura, para notar avanço feito nos controles do YouTube

  cueing = false; // play antes de o vídeo ficar preparado devolve erro 2
  queued = false;

  constructor({ element, onCued, onNative, onSeek, onError, onBlocked, onDiag }) {
    Object.assign(this, { onCued, onNative, onSeek, onDiag });
    this.ready = new Promise((resolve) => {
      this.yt = new YT.Player(element, {
        width: '100%', height: '100%',
        playerVars: { playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: resolve,
          onStateChange: (e) => this.changed(e.data),
          onError: (e) => { onDiag(`erro ${e.data}`); onError(e.data, ERRORS[e.data] ?? `Erro ${e.data} do YouTube.`); },
          onAutoplayBlocked: () => { onDiag('início automático bloqueado'); onBlocked(); },
        },
      });
    });
    setInterval(() => this.watch(), 200);
  }

  raw() { return this.yt.getCurrentTime?.() ?? 0; }
  get duration() { return this.yt.getDuration?.() ?? 0; }
  get hidden() { return document.hidden; }
  get ended() { return this.state === YT_ENDED && this.wanted === 'play' && this.target == null; }
  /** Os comandos são assíncronos: até o YouTube confirmar, vale o que foi pedido. */
  get paused() {
    if (performance.now() - this.askedAt < 1200) return this.wanted === 'pause';
    if (this.state === YT_PLAYING || this.state === YT_BUFFERING) return false;
    if (this.state === YT_PAUSED || this.state === YT_CUED) return true;
    return this.wanted === 'pause';
  }
  get seeking() {
    if (!this.target) return false;
    const age = performance.now() - this.target.at;
    const there = Math.abs(this.raw() - this.target.pos) < 1.5 && this.state !== YT_BUFFERING;
    if ((there && age > 80) || age > 8000) { this.target = null; this.last = null; }
    return !!this.target;
  }
  /** Quer tocar, mas não anda: carregando ou em anúncio. A API não diferencia os dois. */
  get stalled() { return !this.paused && (this.state !== YT_PLAYING || this.frozenFor > 700); }
  frozenFor = 0;

  position() {
    if (this.target) return this.target.pos;
    const raw = this.raw();
    if (this.parked) {
      const parkedAt = this.parked.pos;
      if (Math.abs(raw - this.parked.before) < 0.02) return parkedAt;
      this.parked = null;
      if (Math.abs(raw - parkedAt) < 1.5) this.last = null; // a API só agora mostrou a NOSSA busca
    }
    return raw;
  }
  sample() { return { pos: this.position(), at: performance.now(), source: 'youtube' }; }

  load(video, pos = 0) {
    this.video = video; this.target = null; this.last = null; this.wanted = 'pause'; this.state = YT_CUED;
    this.cueing = true; this.queued = false;
    this.yt.cueVideoById({ videoId: video, startSeconds: pos });
    this.parked = { pos, before: this.raw() };
    this.cuedAt = pos;
  }
  async play() { this.ask('play'); if (this.cueing) this.queued = true; else this.yt.playVideo(); }
  pause() { this.ask('pause'); this.queued = false; if (this.state !== YT_CUED && this.state !== -1) this.yt.pauseVideo(); }
  ask(what) {
    if (this.wanted !== what || this.paused !== (what === 'pause')) this.askedAt = performance.now();
    this.wanted = what;
    if (what === 'play' && this.parked) { this.target = { pos: this.parked.pos, at: performance.now() }; this.parked = null; }
  }
  seek(pos) {
    this.last = null;
    if (this.state === YT_CUED) { this.load(this.video, pos); return; } // seekTo aqui começaria a tocar sozinho
    if (this.paused) { this.parked = { pos, before: this.raw() }; this.target = null; } else { this.target = { pos, at: performance.now() }; this.parked = null; }
    this.yt.seekTo(pos, true);
  }
  setRate(r) { this.yt.setPlaybackRate(Math.round(r * 20) / 20); }

  changed(state) {
    this.state = state;
    this.onDiag(`estado ${state}`);
    if (state === YT_CUED && this.cueing) {
      this.cueing = false;
      this.onCued();
      if (this.queued) { this.queued = false; this.yt.playVideo(); }
    }
    const matches = (state === YT_PLAYING && this.wanted === 'play') || (state === YT_PAUSED && this.wanted === 'pause');
    if (matches) this.askedAt = -Infinity; // confirmado
    if (state !== YT_PLAYING && state !== YT_PAUSED) return;
    // Arrastar a barra do YouTube gera pausa e play passageiros: espera assentar antes de concluir.
    clearTimeout(this.settle);
    if (!matches) this.settle = setTimeout(() => {
      if (this.state !== state || performance.now() - this.askedAt < 1200) return;
      this.wanted = state === YT_PLAYING ? 'play' : 'pause';
      this.onNative();
    }, 300);
  }

  watch() {
    if (!this.yt.getCurrentTime) return;
    this.position(); // atualiza a busca feita em pausa antes de comparar
    const now = performance.now(), raw = this.raw(), before = this.last;
    this.last = { raw, now };
    if (!before) { this.frozenFor = 0; return; }
    const elapsed = (now - before.now) / 1000, step = raw - before.raw;
    this.frozenFor = this.state === YT_PLAYING && step < elapsed * 0.1 ? this.frozenFor + elapsed * 1000 : 0;
    if (this.target || this.parked || now - this.askedAt < 1200 || this.state === YT_CUED || this.state === -1) return;
    if (step > elapsed * 2 + 1 || step < -1) { this.last = null; this.onSeek(raw); }
  }
}
