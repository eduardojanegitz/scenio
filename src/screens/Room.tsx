import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import type { Peer } from '../../shared/protocol.ts';
import { Session, type View } from '../engine/session.ts';
import { videoIdFrom } from '../engine/youtube-player.ts';
import { Invite } from './Invite.tsx';
import { Notice } from './Notice.tsx';

const clock = (s: number) => { const t = Math.floor(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(t % 60).padStart(2, '0')}`; };
const list = (names: string[]) => new Intl.ListFormat('pt-BR').format(names);

export function Room({ code, name }: { code: string; name: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const screen = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const s = new Session(code, name), mount = document.createElement('div');
    screen.current!.replaceChildren(mount); // o YouTube troca este elemento por um iframe, fora do controle do React
    setSession(s); s.start(mount);
    if (import.meta.env.DEV) (window as unknown as { scenio: Session }).scenio = s;
    return () => s.stop();
  }, [code, name]);
  return (
    <main className="mx-auto grid max-w-7xl gap-4 p-3 md:p-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <h1 className="sr-only">Sala do scen.io</h1>
      <div className="grid content-start gap-4">
        <div ref={screen} className="aspect-video min-h-[200px] w-full bg-neutral-900 [&_iframe]:block [&_iframe]:size-full" />
        {session && <Stage session={session} />}
      </div>
      {session && <Side session={session} code={code} />}
    </main>
  );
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

function Stage({ session }: { session: Session }) {
  const v = useView(session), [drag, setDrag] = useState<number | null>(null);
  if (v.refused === 'missing') return <Overlay title="Esta sala não existe mais" text="As salas são apagadas 24 horas depois que a última pessoa sai." />;
  if (v.refused === 'full') return <Overlay title="Esta sala já está completa" text="Ela é para duas pessoas." />;
  if (v.refused === 'replaced') return <Overlay title="A sala foi aberta em outra aba" text="Continue por lá, ou recarregue esta página para voltar a usar esta." />;
  const playing = !!v.state?.playing, pos = drag ?? v.position, held = !!v.state?.hold;
  const commit = () => { if (drag !== null) { session.seek(drag); setDrag(null); } };
  return (
    <section className="grid gap-3" aria-label="Reprodução">
      {v.phase === 'no-youtube' && <p role="alert" className="text-red-700">Não foi possível carregar o YouTube. Verifique a conexão ou um bloqueador e recarregue a página.</p>}
      {v.phase === 'failed' && <p role="alert" className="text-red-700">{v.error} Escolham outro vídeo.</p>}
      <p role="status" className="min-h-6 font-medium">{status(v)}</p>
      {(v.phase === 'waiting-tap' || v.phase === 'loading' || v.phase === 'preparing') &&
        <button className="btn-main" disabled={v.phase !== 'waiting-tap' || !v.online} onClick={() => void session.prepare()}>{v.phase === 'preparing' ? 'Preparando…' : 'Estou pronto'}</button>}
      {v.phase === 'ready' && <>
        <label className="grid gap-1 text-sm tabular-nums">
          <span className="sr-only">Posição do vídeo</span>
          <input type="range" min={0} max={Math.max(1, v.duration)} step={1} value={Math.min(pos, v.duration)} disabled={!v.canControl || !v.duration} aria-valuetext={`${clock(pos)} de ${clock(v.duration)}`}
            onChange={(e) => setDrag(+e.target.value)} onPointerUp={commit} onKeyUp={commit} onBlur={commit} className="h-11 w-full accent-neutral-900" />
          <span>{clock(pos)} / {clock(v.duration)}</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {held ? <>
            <button className="btn-main" disabled={!v.canControl || v.state!.hold!.includes(v.me ?? '')} onClick={() => session.play()}>Continuar sem esperar</button>
            <button className="btn" disabled={!v.canControl} onClick={() => session.pause()}>Manter pausado</button>
          </> : <button className="btn-main min-w-28" disabled={!v.canControl} onClick={() => (playing && v.position < (v.duration || Infinity) ? session.pause() : session.play())}>{playing && v.position < (v.duration || Infinity) ? 'Pausar' : 'Tocar'}</button>}
          <button className="btn" disabled={!v.canControl} onClick={() => session.seek(Math.max(0, v.position - 10))}>Voltar 10 s</button>
          <button className="btn" disabled={!v.canControl} onClick={() => session.seek(v.position + 10)}>Avançar 10 s</button>
        </div>
      </>}
    </section>
  );
}
const Overlay = (p: { title: string; text: string }) => <div className="fixed inset-0 z-10 bg-white"><Notice {...p} /></div>;

function describe(p: Peer) {
  if (!p.connected) return 'saiu';
  if (p.situation === 'failed') return 'o vídeo não abriu';
  if (!p.ready) return 'ainda não está pronto';
  return p.situation === 'stalled' ? 'carregando ou em anúncio' : p.situation === 'away' ? 'fora da página' : 'pronto';
}

function Side({ session, code }: { session: Session; code: string }) {
  const v = useView(session), [link, setLink] = useState(''), [error, setError] = useState('');
  const alone = v.peers.filter((p) => p.connected).length < 2;
  function change(e: FormEvent) {
    e.preventDefault();
    const id = videoIdFrom(link);
    if (!id) return setError('Não reconheci esse link do YouTube.');
    session.changeVideo(id); setLink(''); setError('');
  }
  return (
    <aside className="grid content-start gap-6">
      <section className="grid gap-2">
        <h2 className="font-semibold">Na sala</h2>
        <ul className="grid gap-1">
          {v.peers.map((p) => <li key={p.pid} className="flex flex-wrap justify-between gap-x-3"><span className="min-w-0 break-words">{p.name}{p.pid === v.me && ' (você)'}</span><span className="text-neutral-600">{describe(p)}</span></li>)}
        </ul>
      </section>
      {alone && <Invite code={code} />}
      <form className="grid gap-2" onSubmit={change} noValidate>
        <label className="grid gap-1.5 font-semibold">Trocar o vídeo
          <input className="field font-normal" value={link} onChange={(e) => { setLink(e.target.value); setError(''); }} inputMode="url" autoComplete="off" placeholder="Link do YouTube" aria-invalid={!!error} aria-describedby="erro-troca" />
        </label>
        <p id="erro-troca" role="alert" className="text-red-700 empty:hidden">{error}</p>
        <button className="btn" disabled={!v.online || !link.trim()}>Trocar para os dois</button>
      </form>
    </aside>
  );
}
