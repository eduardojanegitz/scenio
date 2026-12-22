// O filme da tela, desenhado por código (nenhum vídeo de terceiros). As cores dele refletem no chão do estúdio.
import * as THREE from 'three';
const frag = `
precision highp float; varying vec2 vUv; uniform float t,shot,mixv,next;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
vec3 mar(vec2 u){
  float hz=.36; vec2 p=vec2((u.x-.5)*1.78,u.y-hz); vec2 sun=vec2(.0,.085); float d=length(p-sun);
  vec3 c=mix(vec3(.98,.42,.27),vec3(.10,.16,.34),smoothstep(-.02,.62,p.y));
  c=mix(c,vec3(.80,.22,.36),.45*smoothstep(.0,.25,p.y)*smoothstep(.55,.2,p.y));
  float cl=fbm(vec2(p.x*2.2+t*.03,p.y*9.-t*.01)); c=mix(c,vec3(1.,.63,.42),smoothstep(.5,.85,cl)*.7*smoothstep(.6,.1,p.y));
  c+=vec3(1.,.55,.28)*exp(-d*4.2)*.62; c=mix(c,vec3(1.,.90,.70),smoothstep(.108,.103,d));
  if(p.y<0.){ float z=.06/(-p.y+.012); vec2 w=vec2(p.x*z*5.,z*7.+t*.9);
    float wv=fbm(w)*.65+fbm(w*2.7-t*.4)*.35; vec3 s=mix(vec3(.72,.27,.30),vec3(.03,.10,.17),smoothstep(0.,-.3,p.y));
    float gl=exp(-abs(p.x-sun.x+(wv-.5)*.16)*(8.+p.y*8.)); s+=vec3(1.,.62,.36)*gl*smoothstep(.40,.68,wv)*1.7; s+=vec3(.5,.2,.22)*smoothstep(.55,.8,wv)*.25; c=s; }
  // barco
  vec2 b=p-vec2(-.56+t*.004,.004+sin(t*.9)*.002); b*=1.25; float hull=step(abs(b.x-.004),.040-max(0.,.004-b.y)*1.1-b.x*.12)*step(-.009,b.y)*step(b.y,.004);
  float sy=b.y/.115; float sail=step(.06,sy)*step(sy,1.)*step(-.034*pow(1.-sy,.62),b.x)*step(b.x,-.0015)+step(.10,sy)*step(sy,.82)*step(.0015,b.x)*step(b.x,.030*pow(max(0.,1.-sy/.82),.75)); sail=max(sail,step(abs(b.x),.0011)*step(0.,b.y)*step(sy,1.04)); c=mix(c,vec3(.13,.06,.14),clamp(max(hull,sail),0.,1.));
  return c; }
vec3 serra(vec2 u){
  float x=(u.x-.5)*1.78; vec3 c=mix(vec3(.80,.90,.86),vec3(.10,.38,.48),smoothstep(.3,1.,u.y)); float d=length(vec2(x+.38,u.y-.74)); c=mix(c,vec3(1.,.98,.9),smoothstep(.078,.073,d)); c+=vec3(.9,.8,.6)*exp(-d*6.)*.3;
  c=mix(c,vec3(.96,.97,.92),.5*smoothstep(.5,.8,fbm(vec2(x*1.4+t*.02,u.y*6.))));
  for(int i=0;i<6;i++){float k=float(i); float s=.9+k*.55; float r=.60-k*.095+fbm(vec2(x*s+t*(.010+k*.012)+k*9.3,k*3.))*.30-.10; r+=n(vec2(x*(26.+k*16.)+t*.3*k*.25,k))*.004*k;
    float m=smoothstep(r+.002,r-.002,u.y); vec3 lc=mix(vec3(.50,.74,.74),vec3(.01,.10,.14),k/5.); lc=mix(lc,vec3(.86,.92,.86),.6*smoothstep(.22,0.,u.y-(r-.26))*(1.-k/6.)); c=mix(c,lc,m);} return c; }
vec3 chuva(vec2 u){
  vec2 p=vec2(u.x*1.78,u.y); vec2 g=floor(p*vec2(22.,9.)); vec2 q=p; float dr=0.;
  for(int i=0;i<2;i++){float k=float(i);vec2 s=p*vec2(13.+k*9.,3.4+k*2.);float cx=floor(s.x);s.y+=t*(.22+.2*h(vec2(cx,k)))+h(vec2(cx,k+4.))*9.;vec2 f=fract(s)-.5;f.x+=.3*(h(vec2(cx,floor(s.y)))-.5);float r=length(f*vec2(1.,2.6-k*.4));float m=smoothstep(.17,.03,r);dr=max(dr,m);q+=f*m*-.55;}
  vec3 c=mix(vec3(.10,.03,.09),vec3(.02,.05,.12),q.y);
  for(int i=0;i<26;i++){float k=float(i);vec2 o=vec2(h(vec2(k,1.))*2.0-.1,.12+.72*pow(h(vec2(k,2.)),1.4));o.x=mod(o.x+t*(.012+.03*h(vec2(k,3.))),2.)-.1;float r=.035+.085*h(vec2(k,5.));float d=length(q-o);
    float b=smoothstep(r,r*.9,d)*(.45+.55*smoothstep(r*.5,r,d));float hu=h(vec2(k,7.));vec3 col=hu<.4?vec3(1.,.36,.22):hu<.65?vec3(1.,.72,.42):hu<.85?vec3(.16,.62,.78):vec3(.95,.22,.46);c+=col*b*(.30+.25*sin(t*.6+k*2.));}
  return c+dr*.05; }
vec3 pick(float s,vec2 u){return s<.5?mar(u):s<1.5?serra(u):chuva(u);}
void main(){ vec3 c=pick(shot,vUv); if(mixv>0.)c=mix(c,pick(next,vUv),mixv);
  gl_FragColor=vec4(c,1.); }`;
export type Film = ReturnType<typeof makeFilm>;
export function makeFilm(renderer: THREE.WebGLRenderer, small: boolean) {
  const rt = new THREE.WebGLRenderTarget(small ? 640 : 1024, small ? 360 : 576, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
  const u = { t: { value: 4 }, shot: { value: 0 }, next: { value: 1 }, mixv: { value: 0 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, fragmentShader: frag, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', depthTest: false }));
  const sc = new THREE.Scene(); sc.add(quad); quad.frustumCulled = false; const cam = new THREE.Camera(); let hold = 0;
  return { texture: rt.texture, u,
    cut(n: number) { if (n === u.shot.value && !u.mixv.value) return; u.next.value = n; u.mixv.value = .001; },
    update(dt: number, auto: boolean) {
      u.t.value += dt;
      if (u.mixv.value > 0) { u.mixv.value += dt / 1.6; if (u.mixv.value >= 1) { u.shot.value = u.next.value; u.mixv.value = 0; hold = 0; } }
      else if (auto && (hold += dt) > 8) this.cut((u.shot.value + 1) % 3);
      renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(null);
    } };
}
