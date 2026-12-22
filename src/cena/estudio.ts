// O estúdio claro: uma tela que flutua e duas poltronas. Quem decide quando desenhar é palco.ts.
import * as THREE from 'three';
import { Rig, Spring, V, type Box, type View } from './camera.ts';
import type { Pose, Shot } from './cena.ts';
import type { Film } from './filme.ts';
import { chairMaker, contactShadows, shellGeometry } from './poltrona.ts';

const SW = 6.4, SH = 3.6, SC = V(0, 2.25, -2.6), X = .98, Z = .75;
export const COLORS = [0xe8552d, 0x1f4fa3].map((c) => new THREE.Color(c));
const clamp = (x: number) => Math.max(0, Math.min(1, x));

function rounded(w: number, h: number, r: number) {
  const s = new THREE.Shape(), x = w / 2 - r, y = h / 2 - r, q = Math.PI / 2;
  s.absarc(x, -y, r, -q, 0); s.absarc(x, y, r, 0, q); s.absarc(-x, y, r, q, 2 * q); s.absarc(-x, -y, r, 2 * q, 3 * q); s.closePath(); return s;
}
/** O filme com as cores exatas, sem luz por cima. A borda some no preto da moldura, sem serrilhado. */
function picture(film: Film) {
  const u = { film: { value: film.texture }, dim: { value: 1 }, r: { value: .115 }, size: { value: new THREE.Vector2(SW, SH) } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;uniform sampler2D film;uniform float dim,r;uniform vec2 size;
      void main(){vec2 q=abs((v-.5)*size)-size*.5+r;float d=length(max(q,0.))+min(max(q.x,q.y),0.)-r,a=r>0.?1.-smoothstep(-1.5*fwidth(d),0.,d):1.;
      gl_FragColor=vec4(pow(textureLod(film,v,0.).rgb*dim*a,vec3(2.2)),1.);
      #include <colorspace_fragment>
      }` }));
  return { mesh, u };
}
/** Fundo sem emenda: parede e chão claros, com o reflexo do filme no chão. Na sala, day vai a 0 e sobra a luz da tela no chão, com a cor de cada pessoa embaixo da sua poltrona. */
function backdrop(film: Film) {
  const u = { film: { value: film.texture }, day: { value: 1 }, on: { value: 1 }, lamp: { value: 0 }, res: { value: new THREE.Vector3(1, 1, 1) }, box: { value: new THREE.Vector4() }, spot: { value: [new THREE.Vector3(), new THREE.Vector3()] }, tint: { value: [new THREE.Color(0), new THREE.Color(0)] } }, f = (n: number) => n.toFixed(2);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: u,
    vertexShader: 'varying vec3 P;void main(){P=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}',
    fragmentShader: `varying vec3 P;uniform float day,on,lamp;uniform vec3 res,spot[2],tint[2];uniform vec4 box;uniform sampler2D film;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
      // Em pixels da página: box é o vídeo (esquerda, topo, largura, altura); spot, o pé de cada poltrona e o raio da luz.
      vec3 room(){vec2 p=vec2(gl_FragCoord.x,res.y*res.z-gl_FragCoord.y)/res.z,c=box.xy+box.zw*.5,q=abs(p-c)-box.zw*.5;float d=length(max(q,0.)),y=p.y-box.y-box.w,x=(p.x-c.x)/(box.z*.62);
        vec3 l=vec3(.66,.74,.90)*(.07*exp(-d/80.)+.23*exp(-x*x*1.3)*smoothstep(-10.,50.,y)*exp(-max(y,0.)/(res.y*.19)));
        for(int i=0;i<2;i++){vec2 s=(p-spot[i].xy)/spot[i].z*vec2(1.,2.1);l+=tint[i]*.30*exp(-dot(s,s)*1.3);}
        return l*lamp*smoothstep(1.,.86,p.y/res.y);}
      void main(){vec3 d=normalize(P-cameraPosition),av=textureLod(film,vec2(.5),9.).rgb,wall=mix(vec3(.955,.96,.968),vec3(.85,.86,.875),smoothstep(-.05,.6,d.y)),c=wall,night=av*.02;
      if(d.y<0.){vec3 q=cameraPosition+d*(-cameraPosition.y/d.y);float far=smoothstep(4.,16.,length(q-vec3(0.,0.,-1.)));
        vec3 r=reflect(d,vec3(0.,1.,0.));float k=(${f(SC.z)}-q.z)/r.z;vec3 s=q+r*k;vec2 w=vec2(s.x/${f(SW)}+.5,(s.y-${f(SC.y - SH / 2)})/${f(SH)}),e=smoothstep(vec2(-.16),vec2(.2),w)*smoothstep(vec2(1.16),vec2(.8),w);
        float m=e.x*e.y*step(0.,k);vec3 re=textureLod(film,clamp(w,.02,.98),clamp(3.+k*.5,3.,7.)).rgb;
        c=mix(vec3(.93,.935,.945),wall,far);c=mix(c,c*(.72+re*.5),m*.42)+(re-.4)*m*.10;
        c=mix(c,c*(.8+av*.42),.5*exp(-length((q-vec3(0.,0.,${f(SC.z + .6)}))*vec3(.32,1.,.55))));
        night+=av*.12*exp(-length((q-vec3(0.,0.,${f(SC.z)}))*vec3(.3,1.,.4)));}
      c=mix(night*on+room(),c,day)+(h(gl_FragCoord.xy)-.5)*.008*max(max(day,on),lamp);gl_FragColor=vec4(pow(max(c,0.),vec3(2.2)),1.);
      #include <colorspace_fragment>
      }` }));
  return { mesh, u };
}
/** Poltrona de vidro no escuro: só os contornos pegam luz. */
const glass = () => new THREE.ShaderMaterial({ uniforms: { o: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: 'varying vec3 N,E;void main(){vec4 m=modelViewMatrix*vec4(position,1.);N=normalMatrix*normal;E=-m.xyz;gl_Position=projectionMatrix*m;}',
  fragmentShader: `varying vec3 N,E;uniform float o;void main(){vec3 n=normalize(N);float k=1.-abs(dot(n,normalize(E)));gl_FragColor=vec4(vec3(.80,.88,1.)*(pow(k,3.)*.62+.035+.12*pow(max(0.,abs(n.y)),6.)*k)*o,1.);
    #include <colorspace_fragment>
    }` });
/** Na sala, a poltrona conta a situação: girada para a tela, de lado, de costas e apagada, ou de vidro. */
const LOOK: Record<Pose, { turn: number; shade: number; opacity: number }> = {
  vazio: { turn: 0, shade: 1, opacity: 0 }, chegou: { turn: 1.35, shade: 1, opacity: 1 }, pronto: { turn: 0, shade: 1, opacity: 1 }, abaixado: { turn: 2.6, shade: .2, opacity: 1 },
};
export type Studio = ReturnType<typeof makeStudio>;
export function makeStudio(film: Film, small: boolean) {
  const scene = new THREE.Scene(), rig = new Rig(), back = backdrop(film); scene.add(back.mesh);
  const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(-4.5, 8, 4.5); key.castShadow = true; key.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(key.shadow, { radius: 9, blurSamples: small ? 12 : 20, bias: -.0004, normalBias: .02 }); Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -4, near: 1, far: 22 });
  const rim = new THREE.DirectionalLight(0xffffff, .9); rim.position.set(5, 4, -5);
  const floor = new THREE.ShadowMaterial({ opacity: .16, color: 0x1b2230 }), ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), floor); ground.rotation.x = -Math.PI / 2; ground.position.y = .001; ground.receiveShadow = true;
  scene.add(key, rim, ground);
  // Tela: lâmina de alumínio com o filme até a borda.
  const contact = contactShadows(), metal = new THREE.MeshStandardMaterial({ metalness: 1, roughness: .28 }), tv = new THREE.Group(), pic = picture(film);
  const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(rounded(SW + .07, SH + .07, .15), { depth: .035, bevelEnabled: true, bevelSize: .018, bevelThickness: .018, bevelSegments: 6, curveSegments: 24 }), metal); slab.position.z = -.11; slab.castShadow = true;
  const face = new THREE.Mesh(new THREE.ShapeGeometry(rounded(SW + .06, SH + .06, .145), 24), new THREE.MeshBasicMaterial({ color: 0x050506 })); face.position.z = -.034; pic.mesh.position.z = -.012;
  const under = contact(SW * 1.15, 1.7); under.position.z = SC.z; tv.position.copy(SC); tv.add(slab, face, pic.mesh); scene.add(tv, under);

  const shell = shellGeometry(small), make = chairMaker(shell, metal);
  const seats = [-1, 1].map((side, i) => {
    const chair = make(), shadow = contact(1.75, 1.75), ghost = new THREE.Mesh(shell, new THREE.MeshPhysicalMaterial({ roughness: .35, transmission: .96, thickness: .12, ior: 1.22, transparent: true, clearcoat: 1, clearcoatRoughness: .2, envMapIntensity: 1.3 }));
    chair.group.position.set(side * X, 0, Z); shadow.position.set(side * X, .008, Z); ghost.position.set(side * X, .34, Z); scene.add(chair.group, shadow, ghost);
    const mini = make(); mini.group.visible = false; mini.group.traverse((o) => { o.castShadow = o.receiveShadow = false; }); const clear = new THREE.Mesh(shell, glass()); clear.position.y = .30; mini.group.add(clear); scene.add(mini.group);
    return { side, i, chair, shadow, ghost, mini, clear, here: new Spring(0, 46, 11), spin: new Spring(0, 30, 9), turn: new Spring(0, 26, 8), rock: new Spring(0, 190, 7), tint: COLORS[i].clone(), opacity: 1, pose: 'vazio' as Pose };
  });
  const rise = new Spring(0, 60, 14), offset = V(0, 0, 0);
  let shot: Shot | null = null, T = 0, W = 1, H = 1, px = 0, py = 0, mx = 0, my = 0, tela: Box | null = null, lugares: Box[] = [];

  function frameOf(s: Shot): View {
    const tall = W / H < .8, wide = Math.min(1.9, W / H);
    if (s === 'sala' && tela) return Rig.fit(V(SC.x, SC.y, SC.z - .012), SH, tela, W, H);
    if (s === 'convite') return tall ? { p: V(4.2, 2.8, 11), l: V(.1, 1.4, -.2), f: 42, sx: 0, sy: .17 } : { p: V(4.2, 2.3, 8.6), l: V(.1, 1.05, .2), f: 27, sx: .20, sy: -.02 };
    if (s === 'chegada') return tall ? { p: V(2.6, 2.4, 12.5), l: V(.1, 1.45, -.6), f: 42, sx: 0, sy: .17 } : { p: V(3.6, 1.9, 9.8), l: V(.5, 1.6, -.8), f: 31, sx: .22, sy: -.02 };
    if (s === 'aviso') return tall ? { p: V(-4, 2.8, 12.5), l: V(0, 1.4, -.4), f: 43, sx: 0, sy: .14 } : { p: V(-4.6, 2.6, 11), l: V(.2, 1.5, -.8), f: 34, sx: .235, sy: -.02 };
    return tall ? { p: V(3.2, 2.9, 14.5), l: V(.1, 1.7, -1), f: 43, sx: 0, sy: -.10 } : { p: V(5.6, 3, 14), l: V(.1, 1.75, -1), f: 29 + (1.9 - wide) * 7, sx: 0, sy: -.125 };
  }
  return {
    scene, camera: rig.camera,
    /** 0 a 1 enquanto a câmera voa; 1 quando chegou. */
    get flight() { return rig.k; },
    /** Aparelho lento: sem sombras projetadas. */
    simplify() { key.castShadow = false; },
    layout(w: number, h: number, t: Box | null, l: Box[], ratio: number) { back.u.res.value.set(w, h, ratio); W = w; H = h; tela = t; lugares = l; if (t) back.u.box.value.set(t.left, t.top, t.width, t.height); l.forEach((b, i) => back.u.spot.value[i]?.set(b.left + b.width / 2, b.top + b.height - 8, b.height * 1.25)); if (shot) rig.retarget(frameOf(shot)); },
    nudge(i: number) { const s = seats[i]; if (s) s.rock.v = 4.5 * s.side; },
    pointer(x: number, y: number) { mx = x; my = y; },
    go(next: Shot, poses: [Pose, Pose], now: boolean) {
      const first = shot === null, before = shot; shot = next;
      if (next !== before) {
        const v = frameOf(next);
        if (now || (first && next !== 'inicio')) rig.jump(v); else if (first) rig.fly(v, 3.4, V(-9, 5.5, 17)); else rig.fly(v, next === 'sala' ? 2.6 : 2);
        if (next === 'sala') film.cut(0);
        if (first && next === 'sala') { back.u.day.value = 0; pic.u.dim.value = 0; }
      }
      seats.forEach((s, i) => {
        const pose = poses[i], arrives = s.pose === 'vazio' && pose !== 'vazio', side = s.side; s.pose = pose; s.here.to = pose === 'vazio' ? 0 : 1; s.turn.to = LOOK[pose].turn * side;
        if (first) { s.here.x = s.here.to; s.turn.x = s.turn.to; s.opacity = LOOK[pose].opacity; } else if (arrives) { s.spin.x = -4.4 * side; if (before === 'sala') s.turn.x += Math.PI * 2 * side; }
      });
      rise.to = next === 'sala' ? 1 : 0;
    },
    /** `still`: vai direto ao fim, sem movimento. */
    update(dt: number, still: boolean) {
      const act = shot === 'sala', sway = act || still ? 0 : 1, e = (c: number, t: number, r: number) => still ? t : c + (t - c) * (1 - Math.exp(-dt * r));
      T += still ? 0 : dt; px = e(px, mx * sway, 3); py = e(py, my * sway, 3);
      rig.step(dt, W, H, offset.set((px * .9 + Math.sin(T * .22) * .35) * sway, -py * .45 * sway, 0), still);
      // O estúdio escurece enquanto a câmera entra na tela. Lá dentro o fundo é preto puro.
      const k = rig.k, landed = act && k >= 1, dusk = act ? clamp((k - .25) / .75 * 1.6) : 0;
      const D = back.u.day.value = e(back.u.day.value, 1 - dusk, act ? 9 : 2.2); back.u.on.value = e(back.u.on.value, landed ? 0 : 1, 3);
      key.intensity = 2.1 * D + .02; rim.intensity = act ? 1.6 : .5 + .4 * D; floor.opacity = .16 * D; under.material.opacity = .5 * D; metal.color.setScalar(.25 + .6 * D); back.u.lamp.value = act ? clamp(rise.x) : 0; back.mesh.visible = act || D > .004 || back.u.on.value > .01;
      scene.environmentIntensity = Math.max(.12 + .78 * D, act ? .62 * rise.x : 0);
      tv.position.y = act ? e(tv.position.y, SC.y, 5) : SC.y + Math.sin(T * .8) * .035 * sway;
      slab.visible = face.visible = !landed; under.visible = ground.visible = !landed;
      // Na chegada, o filme se apaga atrás do player, que aparece no mesmo lugar e com os mesmos cantos.
      pic.u.r.value = act ? .115 * (1 - k) : .115; pic.u.dim.value = act ? (landed ? e(pic.u.dim.value, 0, 5) : 1) : 1; pic.mesh.visible = pic.u.dim.value > .01;
      rise.step(act && k < .8 ? 0 : dt, still);
      for (const s of seats) {
        const a = s.here.step(dt, still), spin = s.spin.step(dt, still), seen = clamp(a * 1.6) * (act ? clamp(1 - k * 3) : 1), { group } = s.chair;
        group.visible = seen > .01; group.position.set(s.side * (X + (act ? (1 - Math.pow(1 - k, 4)) * 2.4 : 0)), Math.max(0, (1 - a) * 3.2), Z); group.rotation.y = -s.side * .14 + spin + Math.sin(T * .5 + s.i * 2) * .045 * sway; if (group.visible) s.chair.paint(COLORS[s.i], seen);
        s.shadow.material.opacity = clamp(a) * D * (act ? seen : 1); s.shadow.visible = s.shadow.material.opacity > .01;
        s.ghost.material.opacity = clamp(1 - a) * .9 * (act ? clamp(1 - k * 3) : 1); s.ghost.visible = s.ghost.material.opacity > .02; s.ghost.rotation.y = -s.side * .14 + Math.sin(T * .7 + s.i) * .05 * sway; s.ghost.position.y = .34 + Math.sin(T * 1.1 + s.i) * .03 * sway;
        const b = lugares[s.i], m = s.mini.group; m.visible = act && rise.x > .01 && !!b && b.height > 0; if (!m.visible) continue;
        const { pos, unit } = rig.at(b.left + b.width / 2, b.top + b.height - 10, 6, W, H), size = (b.height - 8) * unit / 1.78, look = LOOK[s.pose];
        m.scale.setScalar(size); m.position.copy(pos); m.position.y -= (1 - rise.x) * 1.2 * size; m.rotation.set(.10, -s.side * .5 + s.turn.step(dt, still), s.rock.step(dt, still));
        s.opacity = e(s.opacity, look.opacity, 4); s.tint.lerp(scratch.copy(COLORS[s.i]).multiplyScalar(look.shade), still ? 1 : 1 - Math.exp(-dt * 4)); s.mini.paint(s.tint, s.opacity); s.clear.material.uniforms.o.value = 1 - s.opacity; s.clear.visible = s.opacity < .99; back.u.tint.value[s.i].copyLinearToSRGB(s.tint).multiplyScalar(s.opacity);
      }
    },
  };
}
const scratch = new THREE.Color();
