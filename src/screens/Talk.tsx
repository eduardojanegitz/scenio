// Conversa e reações: balão junto da poltrona, linha da tela cheia, campo de escrever e painel com a conversa inteira.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { REACTIONS, TEXT_MAX, type Reaction } from '../../shared/protocol.ts';
import type { Cheer, Line, Session, View } from '../engine/session.ts';
import { IconButton } from './Icon.tsx';

/** keyboard: fechado pelo teclado; o foco volta para o botão que abriu. */
type Close = (keyboard: boolean) => void;
const FACES: Record<Reaction, [string, string]> = { amor: ['❤️', 'Amei'], riso: ['😂', 'Risada'], susto: ['😮', 'Surpresa'], choro: ['😢', 'Choro'], palmas: ['👏', 'Palmas'], fogo: ['🔥', 'Fogo'] };
/** Tempo do balão na tela: o bastante para ler. */
const reading = (text: string) => Math.min(11_000, 4000 + text.length * 55);
const fresh = (l: Line | undefined) => l && performance.now() - l.at < reading(l.text) ? l : undefined;
const otherOf = (v: View) => v.peers.find((p) => p.pid !== v.me && p.connected);

/** Embaixo da poltrona, sobre o nome: nunca em cima do vídeo. */
export function Bubble({ v, pid, onOpen }: { v: View; pid: string; onOpen(): void }) {
  const line = fresh(v.chat.findLast((l) => l.pid === pid));
  if (!line) return null;
  return <button key={line.id} type="button" className="balao" onClick={onOpen} title="Abrir a conversa"><span>{line.status === 'falhou' ? 'Não enviada. Toque para ver.' : line.text}</span></button>;
}
export function Cheers({ list }: { list: Cheer[] }) {
  return <div className="reacoes" aria-hidden="true">{list.map((c) => <span key={c.key} className="reacao">{[0, 1, 2].map((i) => <i key={i}>{FACES[c.kind][0]}</i>)}</span>)}</div>;
}

/** Em tela cheia não há poltronas: uma linha embaixo do vídeo mostra o que a outra pessoa disse. */
export function fullscreenLine(v: View) {
  const line = fresh(v.chat.findLast((l) => !l.mine || l.status === 'falhou')), cheers = v.cheers.filter((c) => c.pid !== v.me);
  if (line) return { who: line.mine ? 'Não enviada' : line.name, text: line.text, seat: v.peers.findIndex((p) => p.pid === line.pid), cheers };
  const c = cheers.at(-1); if (!c) return null;
  const seat = v.peers.findIndex((p) => p.pid === c.pid);
  return { who: v.peers[seat]?.name ?? '', text: '', seat, cheers };
}
/** Leitores de tela ouvem a outra pessoa mesmo com o painel fechado. */
export function Spoken({ v }: { v: View }) {
  const line = v.chat.findLast((l) => !l.mine), c = v.cheers.findLast((x) => x.pid !== v.me);
  return <>
    <p className="sr-only" aria-live="polite">{line && `${line.name}: ${line.text}`}</p>
    <p className="sr-only" aria-live="polite">{c && `${v.peers.find((p) => p.pid === c.pid)?.name ?? ''} reagiu: ${FACES[c.kind][1]}`}</p>
  </>;
}

export function Reactions({ session, v, onClose }: { session: Session; v: View; onClose: Close }) {
  return (
    <div className="linha" role="group" aria-label="Reações" onKeyDown={(e) => { if (e.key === 'Escape') onClose(true); }}>
      {REACTIONS.map((k, i) => <button key={k} type="button" autoFocus={i === 0} className="icone carinha" disabled={!v.online} aria-label={FACES[k][1]} title={FACES[k][1]} onClick={() => session.react(k)}>{FACES[k][0]}</button>)}
      <IconButton icon="fechar" label="Fechar reações" onClick={(e) => onClose(e.detail === 0)} />
    </div>
  );
}

export function Composer({ session, v, onClose }: { session: Session; v: View; onClose?: Close }) {
  const [text, setText] = useState(''), field = useRef<HTMLInputElement>(null), other = otherOf(v), left = TEXT_MAX - text.length;
  function send(e: FormEvent) {
    e.preventDefault();
    const clean = text.trim();
    if (clean && other && v.online && session.say(clean)) setText('');
    field.current?.focus();
  }
  return (
    <form className="linha escrever" onSubmit={send} onKeyDown={(e) => { if (e.key === 'Escape') onClose?.(true); }}>
      {onClose && <IconButton icon="fechar" label="Parar de escrever" onClick={(e) => onClose(e.detail === 0)} />}
      <input ref={field} value={text} onChange={(e) => setText(e.target.value)} maxLength={TEXT_MAX} autoFocus autoComplete="off" enterKeyHint="send" disabled={!other} aria-label="Mensagem" placeholder={other ? `Escreva para ${other.name}` : 'Ninguém para ler agora'} />
      {left <= 40 && <span className="text-sm tabular-nums soft" aria-label={`Faltam ${left} letras`}>{left}</span>}
      <IconButton icon="enviar" label="Enviar" submit disabled={!other || !v.online || !text.trim()} />
    </form>
  );
}

export function Conversation({ session, v }: { session: Session; v: View }) {
  const list = useRef<HTMLOListElement>(null), last = v.chat.at(-1)?.id;
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [last]);
  useEffect(() => { session.read(); }, [session, v.unread]);
  return (
    <div className="conversa">
      <h2 className="pr-12 text-2xl">Conversa</h2>
      {v.chat.length ? <ol ref={list} tabIndex={0} aria-label="Mensagens">
        {v.chat.map((l, i) => (
          <li key={l.id} data-minha={l.mine} data-lado={v.peers.findIndex((p) => p.pid === l.pid)}>
            {v.chat[i - 1]?.pid !== l.pid && <span className="text-sm soft">{l.mine ? 'Você' : l.name}</span>}
            <p data-enviando={l.status === 'enviando'}>{l.text}</p>
            {l.status === 'falhou' && <button type="button" className="danger min-h-11 cursor-pointer text-sm underline" disabled={!v.online} onClick={() => session.sayAgain(l.id)}>Não enviada. Tentar de novo</button>}
          </li>
        ))}
      </ol> : <p className="soft">Nenhuma mensagem ainda.</p>}
      <Composer session={session} v={v} />
      <p className="text-sm soft">As mensagens não ficam gravadas. Recarregar a página apaga a conversa neste aparelho.</p>
    </div>
  );
}
