// Movimento: molas e a câmera que voa entre os planos.
import * as THREE from 'three';

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180, ease = (x: number) => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
export interface Box { left: number; top: number; width: number; height: number }
/** p: posição; l: para onde olha; f: abertura; sx, sy: deslocamento do quadro, em frações da tela. */
export interface View { p: THREE.Vector3; l: THREE.Vector3; f: number; sx: number; sy: number }

export class Spring {
  x: number; to: number; private v = 0;
  constructor(value: number, private k: number, private c: number) { this.x = this.to = value; }
  step(dt: number, still: boolean) {
    if (still) { this.x = this.to; this.v = 0; } else for (let i = 0; i < 4; i++) { this.v += ((this.to - this.x) * this.k - this.v * this.c) * dt / 4; this.x += this.v * dt / 4; }
    return this.x;
  }
}
export class Rig {
  readonly camera = new THREE.PerspectiveCamera(30, 1, 1, 90);
  readonly view: View = { p: V(0, 1, 9), l: V(0, 1, 0), f: 30, sx: 0, sy: 0 };
  /** 0 a 1 enquanto voa; 1 quando chegou. */
  k = 1;
  private from = this.view; private goal = this.view; private secs = 1;
  private set(v: View) { Object.assign(this.view, { ...v, p: v.p.clone(), l: v.l.clone() }); }
  jump(v: View) { this.goal = v; this.k = 1; this.set(v); }
  fly(v: View, secs: number, from?: THREE.Vector3) { if (from) this.set({ ...v, p: from }); this.from = { ...this.view, p: this.view.p.clone(), l: this.view.l.clone() }; this.goal = v; this.secs = secs; this.k = 0; }
  /** A tela mudou de tamanho: mesmo plano, novo enquadramento. */
  retarget(v: View) { if (this.k < 1) this.goal = v; else this.jump(v); }
  /** Plano em que um retângulo da cena, de altura h e centro c, cobre exatamente a caixa b da página. */
  static fit(c: THREE.Vector3, h: number, b: Box, W: number, H: number): View {
    const f = 30; return { p: V(c.x, c.y, c.z + h * H / (2 * Math.tan(f * RAD / 2) * b.height)), l: c.clone(), f, sx: (b.left + b.width / 2) / W - .5, sy: .5 - (b.top + b.height / 2) / H };
  }
  step(dt: number, W: number, H: number, offset: THREE.Vector3, still: boolean) {
    const { view: v, from: a, goal: b, camera } = this;
    if (still && this.k < 1) this.jump(b);
    if (this.k < 1) { this.k = Math.min(1, this.k + dt / this.secs); const q = ease(this.k); v.p.lerpVectors(a.p, b.p, q); v.l.lerpVectors(a.l, b.l, q); for (const n of ['f', 'sx', 'sy'] as const) v[n] = a[n] + (b[n] - a[n]) * q; }
    camera.fov = v.f; camera.aspect = W / H; camera.position.copy(v.p).add(offset); camera.lookAt(v.l); camera.setViewOffset(W, H, -v.sx * W, v.sy * H, W, H);
  }
  /** Ponto da cena sob o pixel (x, y), a uma distância da câmera parada de frente, e quanto mede um pixel ali. */
  at(x: number, y: number, dist: number, W: number, H: number) {
    const { p, f, sx, sy } = this.view, unit = 2 * dist * Math.tan(f * RAD / 2) / H;
    return { pos: V(p.x + (x - W * (.5 + sx)) * unit, p.y - (y - H * (.5 - sy)) * unit, p.z - dist), unit };
  }
}
