// Traduz o player da Netflix para o que o motor entende. Tocar, pausar, velocidade e leitura usam o
// elemento <video>; avançar passa pela função interna, pois mudar currentTime direto gera erro na Netflix.
const MIN_SEEK_GAP = 1000; // ms: avanços em rajada também geram erro

export class NetflixPlayer {
  precision = 0.3;
  wanted = null;
  askedAt = -Infinity;
  target = null;
  offset = 0; // posição interna menos currentTime
  canSeek = null; // null = ainda não se sabe
  last = null;
  lastSeek = -Infinity;
  userAt = -Infinity;
  seekInput = -Infinity; // última tecla ou clique típico de avanço
  nativeEnd = -Infinity; // fim do último avanço feito na própria Netflix

  constructor({ onNative, onSeek, onDiag }) {
    Object.assign(this, { onNative, onSeek, onDiag });
    document.addEventListener('scenio:answer', (e) => this.answered(e.detail));
    for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, (e) => {
      if (!e.isTrusted) return;
      this.userAt = performance.now();
      if (/^Arrow(Left|Right)$/.test(e.key) || e.target?.closest?.('[data-uia*="timeline"],[data-uia*="forward"],[data-uia*="back10"]')) this.seekInput = this.userAt;
    }, true);
    for (const type of ['play', 'pause']) document.addEventListener(type, (e) => { if (e.target === this.video) this.changed(); }, true);
    // Avanço que não pedimos é da pessoa: segura o motor até terminar, senão ele o desfaria.
    document.addEventListener('seeking', (e) => { if (e.target === this.video && !this.target) { this.native = true; this.lastSeek = performance.now(); } }, true);
    setInterval(() => this.watch(), 200);
    setInterval(() => { if (this.video) this.ask({ kind: 'info' }); }, 2000);
  }
  /** A Netflix pode trocar o elemento: procurar sempre, nunca guardar. */
  get video() { return document.querySelector('video'); }
  get titleId() { return /^\/watch\/(\d+)/.exec(location.pathname)?.[1] ?? null; }
  get usable() { return !!this.titleId && (this.video?.readyState ?? 0) >= 1; }
  get duration() { return this.video?.duration || 0; }
  get hidden() { return false; }
  get ended() { return !!this.video?.ended; }
  get recent() { return performance.now() - this.askedAt < 1200; }
  get paused() { return this.video?.paused ?? true; }
  get stalled() { return !this.video || (!this.video.paused && this.video.readyState < 3); }
  get seeking() {
    if (this.native && !this.target) {
      if (this.video?.seeking || this.stalled || (this.video?.readyState ?? 0) < 3) return true;
      this.native = false;
      this.nativeEnd = performance.now();
      this.compare();
    }
    if (!this.target) return false;
    const v = this.video, age = performance.now() - this.target.at;
    const there = v && !v.seeking && v.readyState >= 3 && Math.abs(this.raw() - this.target.pos) < 1.5;
    if ((there && age > 80) || age > 10_000) {
      if (!there) this.onDiag('avanço não terminou em 10 s');
      this.target = null; this.last = null;
    }
    return !!this.target;
  }
  raw() { return (this.video?.currentTime ?? 0) + this.offset; }
  position() { return this.target ? this.target.pos : this.raw(); }
  sample() { return { pos: this.position(), at: performance.now(), source: 'netflix' }; }

  play() { this.mark('play'); return this.video?.play() ?? Promise.reject(new Error('sem vídeo')); }
  pause() { this.mark('pause'); this.video?.pause(); }
  mark(what) { if (this.wanted !== what || this.paused !== (what === 'pause')) this.askedAt = performance.now(); this.wanted = what; }
  setRate(r) { if (this.video) this.video.playbackRate = r; }
  seek(pos) {
    if (this.canSeek === false) return;
    this.target = { pos, at: performance.now() };
    this.native = false;
    this.last = null;
    this.askedAt = performance.now();
    clearTimeout(this.seekTimer);
    this.seekTimer = setTimeout(() => { this.lastSeek = performance.now(); this.ask({ kind: 'seek', ms: pos * 1000 }); }, Math.max(0, this.lastSeek + MIN_SEEK_GAP - performance.now()));
  }
  ask(what) { document.dispatchEvent(new CustomEvent('scenio:ask', { detail: JSON.stringify(what) })); }
  answered(detail) {
    let a; try { a = JSON.parse(detail); } catch { return; }
    if (this.canSeek !== a.ok) { this.canSeek = !!a.ok; this.onDiag(a.ok ? 'função de avanço disponível' : `sem função de avanço: ${a.error}`); if (!a.ok) this.target = null; }
    if (a.ok && a.kind === 'info' && Number.isFinite(a.ms) && this.video && !this.target && !this.video.seeking) {
      const offset = a.ms / 1000 - this.video.currentTime;
      const next = Math.abs(offset) > 0.5 ? offset : 0; // pequenas diferenças são só atraso de leitura
      if (Math.abs(next - this.offset) > 0.5) { this.onDiag(`posição interna difere do vídeo em ${offset.toFixed(1)} s`); this.offset = next; this.last = null; }
    }
  }

  changed() {
    const asWanted = this.paused === (this.wanted === 'pause');
    if (asWanted) return;
    const byUser = performance.now() - this.userAt < 1000;
    // Logo depois de um comando nosso, a Netflix pode retomar sozinha: repõe o que foi pedido.
    if (this.recent && !byUser) { if (this.wanted === 'pause') this.video.pause(); return; }
    clearTimeout(this.settle);
    this.settle = setTimeout(() => this.judge(this.paused), 300);
  }
  /** Avançar também pausa por um instante. Só é pausa (ou play) da pessoa se durar depois que o avanço termina. */
  judge(seen) {
    if (this.paused !== seen || this.paused === (this.wanted === 'pause')) return;
    const now = performance.now();
    if (this.video?.seeking || this.seeking || now - this.nativeEnd < 800 || (now - this.seekInput < 1500 && this.nativeEnd < this.seekInput)) {
      this.settle = setTimeout(() => this.judge(seen), 100);
      return;
    }
    this.wanted = seen ? 'pause' : 'play';
    this.onNative();
  }
  watch() {
    if (!this.video) this.last = null;
    else if (!this.seeking && !this.video.seeking) this.compare(); // só depois que a busca termina
  }
  /** Um salto em relação à última leitura, sem pedido nosso, é avanço feito na própria Netflix. */
  compare() {
    const now = performance.now(), before = this.last, raw = this.raw();
    this.last = { raw, now };
    if (!before || now - this.askedAt < 500) return;
    const elapsed = (now - before.now) / 1000, step = raw - before.raw;
    if (step > elapsed * 2 + 1 || step < -1) this.onSeek(raw);
  }
}
