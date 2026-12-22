import { SyncClient } from '../../01-sync-engine/public/sync-client.mjs';
import { NetflixPlayer } from './netflix-player.mjs';

/** Só segue a sala quando este computador está no mesmo título. */
class TitleClient extends SyncClient {
  adopt(m) {
    this.room = m.state;
    if (m.state.video !== this.player.titleId || !this.player.usable) {
      this.ready = false; this.state = null; this.plan = null; this.motion = null; this.started = false;
      this.onUpdate();
      return;
    }
    super.adopt(m);
    if (this.player.duration && m.state.duration !== this.player.duration) this.send({ t: 'duration', video: m.state.video, duration: this.player.duration });
  }
}

const name = `Computador ${Math.random().toString(36).slice(2, 5)}`;
let client = null, peers = [], server = 'localhost:4330', message = '', open = false, situation = '';
const diag = (text) => client?.send({ t: 'diag', text: `${text} | t=${player.raw().toFixed(2)} pausado=${player.paused} dados=${player.video?.readyState} quer=${player.wanted}` });
const player = new NetflixPlayer({
  onDiag: diag,
  onNative: () => client?.nativeChange(false),
  onSeek: (pos) => { if (client?.ready && !client.plan && !client.launching) { diag(`avanço pela Netflix para ${pos.toFixed(1)}`); client.command('seek', pos, 'nativo'); } },
});

/** Mesma forma de um WebSocket, mas a conexão real fica no processo da extensão. */
function openSocket() {
  const s = { readyState: 0, send: (data) => port.postMessage({ data }), close: () => { port.disconnect(); done(); } };
  const done = () => { if (s.readyState !== 3) { s.readyState = 3; setTimeout(() => s.onclose?.()); } };
  let port;
  try { port = chrome.runtime.connect(); } catch { message = 'A extensão foi atualizada. Recarregue a página.'; done(); return s; }
  port.onMessage.addListener((m) => { if (m.open) { s.readyState = 1; s.onopen?.(); } else s.onmessage?.({ data: m.data }); });
  port.onDisconnect.addListener(done);
  port.postMessage({ open: server });
  return s;
}
function connect(address) {
  client?.stop();
  server = address;
  chrome.storage.local.set({ server });
  peers = []; message = '';
  client = new TitleClient({
    player, name, openSocket, onUpdate: draw, onDiag: diag,
    onMessage(m) {
      if (m.t === 'peers') peers = m.peers;
      if (m.t === 'progress') message = m.text;
      if (m.t === 'report') message = `${m.report.pass ? 'Teste: tudo aprovado.' : 'Teste: há critérios não atendidos.'}\n${m.report.checks.map((c) => `${c.pass ? 'Passou' : 'Falhou'}: ${c.name}: ${c.value}`).join('\n')}`;
      draw();
    },
  });
  client.start();
}

// Painel técnico, isolado do estilo da página. Não é o visual do produto.
const host = document.createElement('div');
const root = host.attachShadow({ mode: 'open' });
root.innerHTML = `<style>
  :host{all:initial;position:fixed;right:12px;top:72px;z-index:2147483647;font:14px/1.45 system-ui,sans-serif;color:#111}
  section{background:#fff;border:1px solid #888;padding:10px;width:290px} button{font:inherit;padding:8px;margin:6px 4px 0 0} input{font:inherit;width:100%;box-sizing:border-box;padding:6px}
  p{margin:6px 0;white-space:pre-wrap} [hidden]{display:none}
</style><button id="toggle">scen.io PoC</button><section id="panel" hidden>
  <label>Servidor <input id="server"></label><button id="connect">Conectar</button>
  <p id="info" role="status"></p>
  <button id="use" hidden>Usar este título na sala</button><button id="go" hidden>Abrir o título da sala</button>
  <button id="ready" hidden>Estou pronto</button><button id="test" hidden>Teste automático (cerca de 5 min)</button>
  <p id="message" role="status"></p></section>`;
const $ = (id) => root.getElementById(id);
for (const type of ['keydown', 'keyup', 'keypress', 'click', 'dblclick', 'pointerdown', 'mousedown']) host.addEventListener(type, (e) => e.stopPropagation()); // não aciona atalhos da Netflix
document.documentElement.append(host);
$('toggle').onclick = () => { open = !open; draw(); };
$('connect').onclick = () => connect($('server').value.trim());
$('use').onclick = () => client.send({ t: 'video', id: player.titleId });
$('go').onclick = () => { location.href = `/watch/${client.room.video}`; };
$('ready').onclick = () => { client.blocked = false; client.ready = true; client.epoch = null; diag('pronto'); draw(); };
$('test').onclick = () => client.send({ t: 'runTest' });

function draw() {
  $('panel').hidden = !open;
  if (!open) return;
  const mine = player.titleId, room = client?.room, same = !!mine && room?.video === mine, others = peers.filter((p) => p.id !== client?.id);
  const on = client?.ws?.readyState === 1;
  $('info').textContent = [
    `Conexão: ${on ? 'ativa' : client ? 'sem resposta do servidor' : 'desligada'}`,
    `Outro computador: ${others.map((p) => (p.ready ? 'pronto' : 'aguardando')).join(', ') || 'nenhum'}`,
    !mine ? 'Abra um filme ou episódio.' : !player.usable ? 'Esperando o vídeo carregar…' : on && !room?.video ? 'A sala ainda não tem título.' : on && !same ? 'A sala está em outro título.' : '',
    client?.ready ? `Sala: ${client.state?.playing ? 'tocando' : 'pausada'}   Diferença: ${(client.drift * 1000).toFixed(0)} ms` : '',
    player.canSeek === false ? 'A Netflix não liberou o avanço: só tocar e pausar funcionam.' : '', situation,
    client?.blocked ? 'O navegador bloqueou o início. Aperte "Estou pronto" de novo.' : '',
  ].filter(Boolean).join('\n');
  $('use').hidden = !(on && mine && player.usable && !same);
  $('go').hidden = !(on && room?.video && !same);
  $('ready').hidden = !(on && same && player.usable && (!client.ready || client.blocked));
  $('test').hidden = !(client?.ready && peers.length === 2 && peers.every((p) => p.ready));
  $('message').textContent = message;
}

let title = player.titleId;
setInterval(() => {
  if (player.titleId !== title) { // troca de episódio sem recarregar a página
    title = player.titleId; player.target = null; player.last = null; player.offset = 0;
    if (client) { client.ready = false; client.state = null; client.epoch = null; client.plan = null; client.motion = null; client.started = false; }
    diag(`título agora é ${title}`);
  }
  const fatal = document.querySelector('[data-uia*="error"], .nfp-fatal-error-view')?.textContent?.match(/\b[A-Z]\d{3,4}(?:-\d+)*\b/)?.[0];
  const next = fatal ? `A Netflix mostrou o erro ${fatal}. Recarregue a página.` : client?.ready && player.stalled ? 'Carregando ou em anúncio.' : '';
  if (next !== situation) { situation = next; diag(next || 'voltou a andar'); }
  if (client?.ready && client.state?.playing) diag(`medida: diferença=${(client.drift * 1000).toFixed(0)}ms rtt=${client.clock.rtt.toFixed(0)} play=${client.startLead.toFixed(0)} busca=${client.seekCost.toFixed(0)} salto=${client.jumpCost.toFixed(0)} vel=${client.rate}`);
  draw();
}, 1000);
chrome.storage.local.get('server').then((s) => { if (client) return; if (s.server) server = s.server; $('server').value ||= server; });
