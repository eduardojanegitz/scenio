// Decide quando a cena é desenhada, e com que qualidade.
// Fora da sala ela se move; dentro, só enquanto algo muda. Durante o vídeo fica congelada, para poupar bateria.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Direction, Stage } from './cena.ts';
import type { Box } from './camera.ts';
import { makeStudio } from './estudio.ts';
import { makeFilm } from './filme.ts';

const IDLE = 60_000; // sem ninguém mexer, a cena descansa
export async function makeStage(canvas: HTMLCanvasElement, off: (why: unknown) => void): Promise<Stage> {
  const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)'), small = Math.min(innerWidth, innerHeight) < 600;
  // Sem placa de vídeo, o navegador imitaria o 3D no processador e travaria o vídeo: melhor não usar.
  const context = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true, antialias: true, alpha: false, powerPreference: small ? 'default' : 'high-performance' });
  if (!context) throw new Error('sem aceleração gráfica');
  const renderer = new THREE.WebGLRenderer({ canvas, context }); renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.VSMShadowMap;
  const film = makeFilm(renderer, small), studio = makeStudio(film, small);
  // Luz de estúdio nos materiais. Precisa ser refeita se o aparelho descartar o desenho.
  const lights = () => { const p = new THREE.PMREMGenerator(renderer); studio.scene.environment = p.fromScene(new RoomEnvironment(), .04).texture; p.dispose(); };
  lights();

  let d: Direction | null = null, light = false, frozen = false, raf = 0, last = 0, until = 0, touched = performance.now(), lost = false;
  const samples: number[] = [];
  const still = () => calm.matches || frozen;
  const box = (e: Element, o: DOMRect): Box => { const r = e.getBoundingClientRect(); return { left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height }; };
  let measured = '';
  function measure() {
    const o = canvas.getBoundingClientRect(), w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h || document.fullscreenElement) return false;
    const tela = document.querySelector('[data-tela]'), lugares = [...document.querySelectorAll('[data-lugar]')].map((e) => box(e, o)), pr = light ? 1 : small ? Math.min(devicePixelRatio, 2) : 1.5, t = tela && box(tela, o);
    const key = JSON.stringify([w, h, t, lugares, pr]); if (key === measured) return false; measured = key;
    const size = renderer.getSize(new THREE.Vector2()); if (size.x !== w || size.y !== h || renderer.getPixelRatio() !== pr) { renderer.setPixelRatio(pr); renderer.setSize(w, h, false); }
    studio.layout(w, h, t, lugares, pr); return true;
  }
  function draw(dt: number) {
    root.toggleAttribute('data-voo', d?.shot === 'sala' && studio.flight < 1 && !still());
    film.update(still() ? 0 : dt, d?.shot !== 'sala'); studio.update(dt, still()); renderer.render(studio.scene, studio.camera);
  }
  /** Aparelho lento: primeiro cai a qualidade; se não bastar, a cena fica parada. */
  function judge(dt: number) {
    if (d?.shot === 'sala' || samples.push(dt) < 70) return;
    const typical = samples.splice(0).slice(20).sort((a, b) => a - b)[25];
    if (typical < .026) return;
    if (!light) { light = true; studio.simplify(); root.dataset.cena = 'leve'; measure(); } else { frozen = true; wake(500); }
  }
  function frame(now: number) {
    raf = 0; const gap = (now - last) / 1000; last = now; if (!d || lost) return;
    if (gap < .25) judge(gap); draw(Math.min(.05, gap));
    const free = !d.quiet && !still() && now - touched < IDLE;
    if (free || now < until || (d.shot === 'sala' && studio.flight < 1 && !still())) raf = requestAnimationFrame(frame);
  }
  function wake(ms: number) { until = Math.max(until, performance.now() + ms); if (!raf && d && !lost) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  const touch = () => { touched = performance.now(); if (d && !d.quiet && !still()) wake(0); };
  addEventListener('pointermove', (e) => { studio.pointer(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); touch(); }, { passive: true });
  for (const k of ['pointerdown', 'keydown', 'scroll'] as const) addEventListener(k, touch, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { samples.length = 0; touch(); } });
  calm.addEventListener('change', () => wake(300));
  // Mudar o tamanho apaga o desenho: redesenha no mesmo instante.
  const relayout = () => { if (d && !lost && measure()) { draw(0); wake(200); } };
  const watch = new ResizeObserver(relayout); addEventListener('resize', relayout); document.addEventListener('fullscreenchange', relayout);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; root.dataset.cena = 'parada'; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; lights(); root.dataset.cena = light ? 'leve' : 'viva'; measured = ''; relayout(); wake(500); });

  return {
    nudge(seat) { if (d?.shot === 'sala' && !lost && !still() && !document.fullscreenElement) { studio.nudge(seat); wake(1300); } },
    direct(next) {
      const before = d; d = next; if (!next) return;
      watch.disconnect(); for (const e of [canvas, ...document.querySelectorAll('.stage,.stage-controls,[data-tela],[data-lugar]')]) watch.observe(e);
      measure(); studio.go(next.shot, next.seats, still());
      try { draw(0); } catch (e) { d = null; off(e); return; }
      if (!before && !lost) root.dataset.cena = light ? 'leve' : 'viva';
      touched = performance.now(); wake(next.quiet ? 2600 : 600);
    },
  };
}
