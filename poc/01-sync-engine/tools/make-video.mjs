// Gera public/video.mp4 (12 min) com o tempo na tela, um bipe por segundo e o número
// do quadro em código de barras, para que a medição não dependa do próprio motor.
import http from 'node:http';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { CHROME } from './chrome.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const muxer = at('../node_modules/mp4-muxer/build/mp4-muxer.mjs');
const page = `<!doctype html><script type="module">
import { Muxer, ArrayBufferTarget } from '/muxer.mjs';
const W=640,H=360,FPS=30,SECS=720;
window.run = async () => {
  const audioCfg={codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:1,bitrate:96000};
  const audio=(await AudioEncoder.isConfigSupported(audioCfg)).supported;
  const m=new Muxer({target:new ArrayBufferTarget(),fastStart:'in-memory',video:{codec:'avc',width:W,height:H,frameRate:FPS},...(audio?{audio:{codec:'aac',sampleRate:48000,numberOfChannels:1}}:{})});
  let err=null; const error=e=>err=e;
  const ve=new VideoEncoder({output:(c,x)=>m.addVideoChunk(c,x),error});
  ve.configure({codec:'avc1.42E01E',width:W,height:H,bitrate:500000,framerate:FPS,avc:{format:'avc'},latencyMode:'realtime'});
  const g=Object.assign(document.createElement('canvas'),{width:W,height:H}).getContext('2d');
  const p=(n,l=2)=>String(n).padStart(l,'0');
  for(let i=0;i<SECS*FPS;i++){
    if(err) throw err;
    const ms=Math.round(i*1000/FPS), s=Math.floor(ms/1000);
    g.fillStyle='#111';g.fillRect(0,0,W,H);
    g.fillStyle='#fff';g.textAlign='center';g.font='bold 104px Consolas,monospace';
    g.fillText(p(Math.floor(s/60))+':'+p(s%60)+'.'+p(ms%1000,3),W/2,190);
    g.font='28px Consolas,monospace';g.fillText('quadro '+i,W/2,240);
    g.fillStyle='#f5c542';g.fillRect(0,270,W*(ms%1000)/1000,14);
    if(ms%1000<100) g.fillRect(0,0,W,40);
    for(let b=0;b<16;b++){g.fillStyle=(i>>b)&1?'#fff':'#000';g.fillRect(b*40,300,40,60);}
    const f=new VideoFrame(g.canvas,{timestamp:Math.round(i*1e6/FPS),duration:Math.round(1e6/FPS)});
    ve.encode(f,{keyFrame:i%30===0});f.close();
    while(ve.encodeQueueSize>30) await new Promise(r=>setTimeout(r,1));
  }
  await ve.flush();
  if(audio){
    const ae=new AudioEncoder({output:(c,x)=>m.addAudioChunk(c,x),error});ae.configure(audioCfg);
    for(let s=0;s<SECS;s++){
      const d=new Float32Array(48000);for(let i=0;i<4800;i++)d[i]=.2*Math.sin(i/48000*2*Math.PI*(s%10?880:1320));
      const a=new AudioData({format:'f32',sampleRate:48000,numberOfFrames:48000,numberOfChannels:1,timestamp:s*1e6,data:d});ae.encode(a);a.close();
      while(ae.encodeQueueSize>20) await new Promise(r=>setTimeout(r,1));
    }
    await ae.flush();
  }
  if(err) throw err;
  m.finalize();
  await fetch('/save',{method:'POST',body:m.target.buffer});
  return {audio,bytes:m.target.buffer.byteLength};
};
</script>`;
const srv = http.createServer((q, r) => {
  if (q.url === '/save') { q.pipe(fs.createWriteStream(at('../public/video.mp4'))).on('finish', () => r.end('ok')); return; }
  if (q.url === '/muxer.mjs') { r.setHeader('Content-Type', 'text/javascript'); fs.createReadStream(muxer).pipe(r); return; }
  r.setHeader('Content-Type', 'text/html'); r.end(page);
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 600_000 });
try {
  const tab = await browser.newPage();
  await tab.goto(`http://localhost:${srv.address().port}/`);
  await tab.waitForFunction('window.run');
  console.log('Vídeo gerado:', await tab.evaluate('run()'));
} finally { await browser.close(); srv.close(); }
