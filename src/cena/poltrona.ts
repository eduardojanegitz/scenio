// A poltrona do scen.io, desenhada por código: concha de tecido, almofada e pé de metal.
import * as THREE from 'three';

const PI = Math.PI, smooth = (x: number) => x * x * (3 - 2 * x), v2 = (p: number[][]) => p.map(([a, b]) => new THREE.Vector2(a, b));

/** Concha: um perfil fechado (fora, borda, dentro, base) varrido em volta do assento, mais alto nas costas. */
export function shellGeometry(small: boolean) {
  const U = small ? 64 : 96, L = small ? 48 : 64, pos: number[] = [], uv: number[] = [], idx: number[] = [], span = 128 * PI / 180;
  for (let i = 0; i <= U; i++) {
    const a = (i / U - .5) * 2 * span, k = Math.abs(i / U - .5) * 2;
    const top = .56 + .78 * smooth(Math.max(0, 1 - k * 1.32)) - .10 * smooth(Math.max(0, (k - .8) / .2)), thick = .075 * Math.sqrt(Math.max(.02, 1 - Math.pow(k, 14)));
    for (let j = 0; j < L; j++) {
      const q = j / L; let v: number, side: number;
      if (q < .46) { v = q / .46; side = 1; }
      else if (q < .5) { const r = (q - .46) / .04 * PI; v = 1 + .5 * Math.sin(r) * .045 / top; side = Math.cos(r); }
      else if (q < .96) { v = 1 - (q - .5) / .46; side = -1; }
      else { v = 0; side = -Math.cos((q - .96) / .04 * PI); }
      const y = v * top, bowl = Math.pow(Math.sin(Math.min(1, (y + .02) / .52) * PI / 2), .62), r = .10 + .56 * bowl + .10 * y + thick * side * .5;
      const x = Math.sin(a) * r * 1.04, h = y - (side < 0 ? 0 : .03) * (1 - Math.min(1, y * 3)), z = Math.cos(a) * r * (.98 + .12 * y);
      pos.push(x, h, z); uv.push(Math.atan2(x, z) * 1.3, h * 1.6);
    }
  }
  for (let i = 0; i < U; i++) for (let j = 0; j < L; j++) { const a = i * L + j, b = i * L + (j + 1) % L, c = a + L, d = b + L; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Trama do tecido, usada como relevo. */
function weave() {
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d')!, d = x.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const a = i % n, b = Math.floor(i / n), w = Math.sin(a * PI / 4) * ((b >> 2) % 2 ? 1 : -1) + Math.sin(b * PI / 4) * ((a >> 2) % 2 ? 1 : -1), v = 128 + w * 34 + (Math.random() - .5) * 60;
    d.data.set([v, v, v, 255], i * 4);
  }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); t.anisotropy = 8; return t;
}
/** Sombra macia onde o objeto encosta no chão. */
export function contactShadows() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(20,24,34,.62)'); g.addColorStop(.35, 'rgba(20,24,34,.26)'); g.addColorStop(1, 'rgba(20,24,34,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(c);
  return (w: number, d: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -PI / 2; m.position.y = .008; return m; };
}
export interface Chair { group: THREE.Group; paint(color: THREE.Color, opacity: number): void }
export function chairMaker(shell: THREE.BufferGeometry, metal: THREE.Material) {
  const bumpMap = weave(), white = new THREE.Color(0xffffff);
  const pad = new THREE.LatheGeometry(new THREE.SplineCurve(v2([[0, .115], [.25, .118], [.42, .10], [.515, .045], [.525, -.02], [.47, -.09], [0, -.11]])).getPoints(48), 64);
  const stem = new THREE.CylinderGeometry(.032, .04, .32, 32), foot = new THREE.LatheGeometry(v2([[0, .035], [.05, .035], [.30, .018], [.335, .008], [.335, 0], [0, 0]]), 72);
  const base = new THREE.MeshStandardMaterial({ color: 0xe4e6ea, metalness: .55, roughness: .38 });
  const cloth = () => new THREE.MeshPhysicalMaterial({ roughness: .86, sheen: .7, sheenRoughness: .5, bumpMap, bumpScale: 1.1, transparent: true, side: THREE.DoubleSide });
  return (): Chair => {
    const group = new THREE.Group(), a = cloth(), b = cloth(), body = new THREE.Mesh(shell, a), seat = new THREE.Mesh(pad, b), s = new THREE.Mesh(stem, metal), f = new THREE.Mesh(foot, base);
    body.position.y = .30; seat.position.set(0, .66, -.05); seat.scale.set(1, 1.1, 1.06); s.position.y = .185; f.position.y = .015;
    group.add(body, seat, s, f); group.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    return { group, paint(color, opacity) {
      a.color.copy(color); b.color.copy(color).lerp(white, .10); a.sheenColor.copy(color).lerp(white, .45).multiplyScalar(.2 + .8 * Math.max(color.r, color.g, color.b)); b.sheenColor.copy(a.sheenColor);
      a.opacity = opacity; b.opacity = opacity; seat.visible = opacity > .5; // poltrona de vidro não tem almofada
    } };
  };
}
