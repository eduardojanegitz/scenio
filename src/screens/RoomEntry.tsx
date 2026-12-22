import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { NAME_MAX, type RoomSummary } from '../../shared/protocol.ts';
import { apiBase, serverMessage } from '../engine/session.ts';
import type { Pose } from '../cena/cena.ts';
import { Estudio } from './Estudio.tsx';
import { Notice } from './Notice.tsx';
import { Room } from './Room.tsx';

const read = (s: () => Storage, k: string) => { try { return s().getItem(k) ?? ''; } catch { return ''; } };
const write = (s: () => Storage, k: string, v: string) => { try { s().setItem(k, v); } catch { /* navegação privada */ } };

export function RoomEntry({ code }: { code: string }) {
  const [name, setName] = useState(() => read(() => localStorage, 'scenio:nome'));
  // Quem já estava na sala e recarregou volta direto.
  const [inside, setInside] = useState(() => !!read(() => sessionStorage, `scenio:lugar:${code}`) && !!name.trim());
  const [room, setRoom] = useState<RoomSummary | 'loading' | 'missing' | { status: number }>('loading');

  const check = useCallback(async () => {
    setRoom('loading');
    try {
      const res = await fetch(`${apiBase}/api/rooms/${code}`);
      setRoom(res.status === 404 ? 'missing' : res.ok ? ((await res.json()) as RoomSummary) : { status: res.status });
    } catch { setRoom({ status: 0 }); }
  }, [code]);
  useEffect(() => { if (!inside) void check(); }, [inside, check]);

  if (inside) return <Room code={code} name={name.trim()} />;
  if (room === 'loading') return <Estudio shot="convite"><p role="status">Abrindo o convite…</p></Estudio>;
  if (room === 'missing') return <Notice title="Esta sala não existe mais" text="As salas são apagadas 24 horas depois que a última pessoa sai." />;
  if ('status' in room) return <Notice title="Não consegui abrir a sala" text={serverMessage(room.status)} action="Tentar de novo" onAction={check} />;
  if (room.full) return <Notice title="Esta sala já está completa" text="Ela é para duas pessoas. Se você estava nela em outro aparelho, saia de lá e tente de novo." action="Tentar de novo" onAction={check} />;

  const host = room.people[0], mine: Pose = name.trim() ? 'chegou' : 'vazio'; // quem digita o nome já se senta na poltrona guardada
  function enter(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    write(() => localStorage, 'scenio:nome', name.trim());
    setInside(true);
  }
  return (
    <Estudio shot={host && mine === 'chegou' ? 'chegada' : 'convite'} seats={host ? ['pronto', mine] : [mine, 'vazio']}>
      <h1>{host ? `${host} está esperando você` : 'Entrar na sala'}</h1>
      <form className="grid gap-3" onSubmit={enter}>
        <label className="grid gap-1.5 text-base font-medium">
          Seu nome
          <input className="field font-normal" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} autoComplete="given-name" autoFocus />
        </label>
        <div><button className="btn-main px-10" disabled={!name.trim()}>Entrar</button></div>
      </form>
      <p className="text-sm soft">O nome aparece só para quem está na sala. O vídeo usa o player do YouTube, que pode gravar cookies próprios. <a className="underline" href="/privacidade">Privacidade</a></p>
    </Estudio>
  );
}
