import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type RefObject } from 'react';
import type { Peer } from '../../shared/protocol.ts';
import { nudge, poseOf, useScene } from '../cena/cena.ts';
import { Session, type View } from '../engine/session.ts';
import { videoIdFrom } from '../engine/youtube-player.ts';
import { Logo } from './Estudio.tsx';
import { IconButton } from './Icon.tsx';
import { Invite } from './Invite.tsx';
import { Notice } from './Notice.tsx';
import { Bubble, Cheers, Composer, Conversation, fullscreenLine, Reactions, Spoken } from './Talk.tsx';

const clock = (s: number) => { const t = Math.floor(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(t % 60).padStart(2, '0')}`; };
const list = (names: string[]) => new Intl.ListFormat('pt-BR').format(names);

export function Room({ code, name }: { code: string; name: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [panel, setPanel] = useState<Panel>();
  const screen = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), full = useFullscreen(stage);
  useEffect(() => {
    const s = new Session(code, name), mount = document.createElement('div');
    screen.current!.replaceChildren(mount); // o YouTube troca este elemento por um iframe, fora do controle do React
    setSession(s); s.start(mount);
    if (import.meta.env.DEV) (window as unknown as { scenio: Session }).scenio = s;
    return () => s.stop();
  }, [code, name]);
  return (
    <main className="sala">
      <h1 className="sr-only">Sala do scen.io</h1>
      <header className="flex min-h-11 items-center justify-between"><Logo />{session && <Tabs session={session} panel={panel} setPanel={setPanel} />}</header>
      <div ref={stage} className="stage">
        <div ref={screen} data-tela className="stage-video" />
        {session && <Stage session={session} full={full} panel={panel} setPanel={setPanel} />}
      </div>
      {session && <Side session={session} code={code} panel={panel} setPanel={setPanel} />}
    </main>
  );
}
/** Painel ao lado do vídeo. Sem escolha da pessoa (undefined), o convite fica aberto enquanto falta alguém e a sessão não começou. */
type Panel = 'convite' | 'video' | 'conversa' | null | undefined;
interface PanelProps { panel: Panel; setPanel(p: Panel): void }
const isAlone = (v: View) => v.peers.length > 0 && v.peers.filter((p) => p.connected).length < 2;
function shown(v: View, panel: Panel): Panel {
  if (panel === undefined) return isAlone(v) && !v.state?.started ? 'convite' : null;
  return panel === 'convite' && !isAlone(v) ? null : panel;
}
function Tabs({ session, panel, setPanel }: { session: Session } & PanelProps) {
  const v = useView(session), tab = (p: 'conversa' | 'video') => ({ id: `abre-${p}`, className: 'btn text-sm', 'aria-expanded': panel === p, onClick: () => setPanel(panel === p ? null : p) });
  if (v.refused) return null;
  return (
    <div className="flex gap-2">
      <button {...tab('conversa')}>Conversa{v.unread > 0 && <span className="conta" aria-label={`${v.unread} não ${v.unread === 1 ? 'lida' : 'lidas'}`}>{Math.min(99, v.unread)}</span>}</button>
      <button {...tab('video')}>Trocar vídeo</button>
    </div>
  );
}
interface Full { on: boolean; toggle(): void }
/** Tela cheia do conjunto vídeo + controles. O iPhone não oferece isso: lá vale o botão do próprio YouTube. */
function useFullscreen(target: RefObject<HTMLElement | null>): Full | null {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const change = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return { on, toggle: () => void (document.fullscreenElement ? document.exitFullscreen() : target.current?.requestFullscreen())?.catch(() => {}) };
}
const useView = (session: Session) => useSyncExternalStore(session.subscribe, session.getView);

function status(v: View): string {
  const other = v.peers.find((p) => p.pid !== v.me && p.connected);
  if (!v.online) return v.everOnline ? 'Sem conexão. Tentando voltar…' : 'Entrando na sala…';
  if (v.hint) return v.hint;
  if (v.phase === 'loading') return 'Carregando o vídeo…';
  if (v.phase === 'preparing') return 'Preparando o vídeo neste aparelho…';
  if (v.phase === 'waiting-tap') return v.state?.started ? 'Toque em "Estou pronto" para acompanhar.' : 'O vídeo começa sozinho quando as duas pessoas tocarem em "Estou pronto".';
  if (v.state?.hold) {
    const mine = v.state.hold.includes(v.me ?? ''), names = v.peers.filter((p) => v.state!.hold!.includes(p.pid) && p.pid !== v.me).map((p) => p.name);
    return mine ? 'A sala está esperando você: o vídeo está carregando ou em anúncio.' : `Esperando ${list(names)}. O vídeo volta sozinho.`;
  }
  if (!v.state?.started && !other) return 'Você está pronto. Envie o convite, ou aperte Tocar para assistir sozinho.';
  if (!v.state?.started) return `Esperando ${other!.name} ficar pronto.`;
  return '';
}

function Stage({ session, full, panel, setPanel }: { session: Session; full: Full | null } & PanelProps) {
  const v = useView(session), [drag, setDrag] = useState<number | null>(null), [awake, setAwake] = useState(false), sleep = useRef(0);
  // Por tempo, e não por :hover: ao entrar no player do YouTube, o navegador não avisa que o mouse saiu daqui.
  const wake = () => { setAwake(true); clearTimeout(sleep.current); sleep.current = window.setTimeout(() => setAwake(false), 3000); };
  useEffect(() => () => clearTimeout(sleep.current), []);
  const [mode, setMode] = useState<'escrever' | 'reagir' | null>(null), back = useRef<string | null>(null), cheer = v.cheers.at(-1), seat = cheer ? v.peers.findIndex((p) => p.pid === cheer.pid) : -1;
  useEffect(() => { if (seat >= 0) nudge(seat); }, [cheer?.key]);
  useScene(v.refused ? null : { shot: 'sala', seats: [poseOf(v.peers[0]), poseOf(v.peers[1])], quiet: !!v.state?.started || v.phase === 'preparing' });
  if (v.refused === 'missing') return <Overlay title="Esta sala não existe mais" text="As salas são apagadas 24 horas depois que a última pessoa sai." />;
  if (v.refused === 'full') return <Overlay title="Esta sala já está completa" text="Ela é para duas pessoas." />;
  if (v.refused === 'replaced') return <Overlay title="A sala foi aberta em outra aba" text="Continue por lá, ou recarregue esta página para voltar a usar esta." />;
  const playing = !!v.state?.playing, pos = drag ?? v.position, held = !!v.state?.hold;
  const ended = playing && v.position >= (v.duration || Infinity), invite = isAlone(v) ? () => setPanel(shown(v, panel) === 'convite' ? null : 'convite') : undefined, inviting = shown(v, panel) === 'convite';
  const close = (keyboard: boolean) => { back.current = keyboard ? mode : null; setMode(null); }, open = (m: 'escrever' | 'reagir') => { back.current = null; setMode(m); };
  const line = full?.on ? fullscreenLine(v) : null, talk = () => { if (!full?.on) setPanel('conversa'); };
  const commit = () => { if (drag !== null) { session.seek(drag); setDrag(null); } };
  return (
    // Em tela cheia o vídeo ocupa tudo enquanto toca; os controles só abrem espaço embaixo dele, nunca por cima.
    <section className="stage-controls controles" data-open={!playing || held || v.phase !== 'ready' || !v.online || drag !== null || awake || mode !== null} data-fala={!!line} onPointerMove={wake} onPointerDown={wake} aria-label="Reprodução">
      <Spoken v={v} />
      {line && <div className="fala" aria-hidden="true"><b data-lado={line.seat}>{line.who}</b><span>{line.text}</span><Cheers list={line.cheers} /></div>}
      <Place v={v} seat={0} onTalk={talk} />
      <div className="mesa">
      {v.phase === 'no-youtube' && <p role="alert" className="danger">Não foi possível carregar o YouTube. Verifique a conexão ou um bloqueador e recarregue a página.</p>}
      {v.phase === 'failed' && <p role="alert" className="danger">{v.error} Escolham outro vídeo.</p>}
      <p role="status" className="min-h-6 leading-snug font-medium text-balance text-center soft">{status(v)}</p>
      {(v.phase === 'waiting-tap' || v.phase === 'loading' || v.phase === 'preparing') &&
        <button className="btn-main min-w-56 justify-self-center" disabled={v.phase !== 'waiting-tap' || !v.online} onClick={() => void session.prepare()}>{v.phase === 'preparing' ? 'Preparando…' : 'Estou pronto'}</button>}
      {v.phase === 'ready' && <div className="barra">
        <div className="flex items-center gap-3 text-sm tabular-nums soft">
          <span className="min-w-10 text-right">{clock(pos)}</span>
          <input type="range" min={0} max={Math.max(1, v.duration)} step={1} value={Math.min(pos, v.duration)} disabled={!v.canControl || !v.duration} aria-label="Posição do vídeo" aria-valuetext={`${clock(pos)} de ${clock(v.duration)}`}
            onChange={(e) => setDrag(+e.target.value)} onPointerUp={commit} onKeyUp={commit} onBlur={commit} style={{ '--p': `${v.duration ? Math.min(100, pos / v.duration * 100) : 0}%` } as CSSProperties} className="tempo" />
          <span className="min-w-10">{clock(v.duration)}</span>
        </div>
        {mode === 'escrever' ? <Composer session={session} v={v} onClose={close} /> : mode === 'reagir' ? <Reactions session={session} v={v} onClose={close} /> :
        <div className="botoes">
          <IconButton icon="reagir" label="Reagir" autoFocus={back.current === 'reagir'} onClick={() => open('reagir')} />
          {held ? <div className="flex flex-wrap justify-center gap-1">
            <button className="btn-main" disabled={!v.canControl || v.state!.hold!.includes(v.me ?? '')} onClick={() => session.play()}>Continuar sem esperar</button>
            <button className="btn" disabled={!v.canControl} onClick={() => session.pause()}>Manter pausado</button>
          </div> : <div className="flex items-center gap-1 sm:gap-3">
            <IconButton icon="voltar" label="Voltar 10 s" disabled={!v.canControl} onClick={() => session.seek(Math.max(0, v.position - 10))} />
            <IconButton icon={playing && !ended ? 'pausar' : 'tocar'} label={playing && !ended ? 'Pausar' : 'Tocar'} main disabled={!v.canControl} onClick={() => (playing && !ended ? session.pause() : session.play())} />
            <IconButton icon="avancar" label="Avançar 10 s" disabled={!v.canControl} onClick={() => session.seek(v.position + 10)} />
          </div>}
          <div className="flex">
          <IconButton icon="conversar" label="Escrever" autoFocus={back.current === 'escrever'} onClick={() => open('escrever')} />
          {full && <IconButton icon={full.on ? 'reduzir' : 'ampliar'} label={full.on ? 'Sair da tela cheia' : 'Tela cheia'} onClick={full.toggle} />}
          </div>
        </div>}
      </div>}
      </div>
      <Place v={v} seat={1} onTalk={talk} invite={invite} inviting={inviting} />
    </section>
  );
}
/** Lugar de cada pessoa: a poltrona em 3D e, embaixo, quem é e como está. */
function Place({ v, seat, onTalk, invite, inviting }: { v: View; seat: 0 | 1; onTalk(): void; invite?: () => void; inviting?: boolean }) {
  const peer = v.peers[seat];
  return (
    <div className="lugar" data-lado={seat}>
      <div data-lugar aria-hidden="true" />
      {peer && <Cheers list={v.cheers.filter((c) => c.pid === peer.pid)} />}
      <div className="relative grid gap-0.5">
        <p className="leading-tight font-medium">{peer ? `${peer.name}${peer.pid === v.me ? ' (você)' : ''}` : 'Lugar guardado'}</p>
        {peer && <p className="text-sm leading-tight soft">{describe(peer)}</p>}
        {peer && <Bubble v={v} pid={peer.pid} onOpen={onTalk} />}
      </div>
      {invite && <button id="abre-convite" className="btn mt-1 justify-self-center text-sm" aria-expanded={inviting} onClick={invite}>Convidar</button>}
    </div>
  );
}
const Overlay = (p: { title: string; text: string }) => <div className="fixed inset-0 z-10 overflow-auto bg-(--bg)"><Notice {...p} /></div>;

function describe(p: Peer) {
  if (!p.connected) return 'saiu';
  if (p.situation === 'failed') return 'o vídeo não abriu';
  if (!p.ready) return 'ainda não está pronto';
  return p.situation === 'stalled' ? 'carregando ou em anúncio' : p.situation === 'away' ? 'fora da página' : 'pronto';
}

function Side({ session, code, panel, setPanel }: { session: Session; code: string } & PanelProps) {
  const v = useView(session), [link, setLink] = useState(''), [error, setError] = useState(''), open = shown(v, panel);
  if (!open || v.refused) return null;
  // Fechado, o foco volta para o botão que abriu; o contorno só aparece para quem usa o teclado.
  const close = (keyboard: boolean, next: Panel = null) => { setPanel(next); document.getElementById(`abre-${open}`)?.focus({ focusVisible: keyboard } as FocusOptions); };
  function change(e: FormEvent) {
    e.preventDefault();
    const id = videoIdFrom(link);
    if (!id) return setError('Não reconheci esse link do YouTube.');
    session.changeVideo(id); setLink(''); setError(''); close(false, undefined);
  }
  return (
    <aside key={open} className="painel" onKeyDown={(e) => { if (e.key === 'Escape') close(true); }}>
      <div className="fechar"><IconButton icon="fechar" label="Fechar painel" onClick={(e) => close(e.detail === 0)} /></div>
      {open === 'convite' ? <Invite code={code} /> : open === 'conversa' ? <Conversation session={session} v={v} /> : (
        <form className="grid gap-3" onSubmit={change} noValidate>
          <h2 className="pr-12 text-2xl">Trocar o vídeo</h2>
          <p className="soft">O novo vídeo abre para as duas pessoas.</p>
          <input className="field" value={link} onChange={(e) => { setLink(e.target.value); setError(''); }} inputMode="url" autoComplete="off" autoFocus aria-label="Link do YouTube" placeholder="Cole um link do YouTube" aria-invalid={!!error} aria-describedby="erro-troca" />
          <p id="erro-troca" role="alert" className="danger empty:hidden">{error}</p>
          <button className="btn-main" disabled={!v.online || !link.trim()}>Trocar para os dois</button>
        </form>
      )}
    </aside>
  );
}
