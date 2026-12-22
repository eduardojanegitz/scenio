import { Fragment, useState, type CSSProperties, type FormEvent } from 'react';
import { go } from '../App.tsx';
import { apiBase, serverMessage } from '../engine/session.ts';
import { videoIdFrom } from '../engine/youtube-player.ts';
import { Estudio } from './Estudio.tsx';

/** Slogan palavra por palavra. */
const Slogan = ({ text }: { text: string }) => <h1>{text.split(' ').map((w, i) => <Fragment key={i}>{i > 0 && ' '}<span className="palavra" style={{ '--i': i } as CSSProperties}>{w}</span></Fragment>)}</h1>;

export function Home() {
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function create(e: FormEvent) {
    e.preventDefault();
    const video = videoIdFrom(link);
    if (!video) return setError('Não reconheci esse link. Copie o endereço do vídeo no YouTube e cole aqui.');
    setBusy(true); setError('');
    try {
      const res = await fetch(`${apiBase}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ video }) });
      if (!res.ok) { setError(`Não consegui criar a sala. ${serverMessage(res.status)}`); setBusy(false); return; }
      go(`/s/${((await res.json()) as { code: string }).code}`);
    } catch { setError(`Não consegui criar a sala. ${serverMessage(0)}`); setBusy(false); }
  }
  return (
    <Estudio shot="inicio" seats={['pronto', 'pronto']}>
      <header>
        <Slogan text="Guarda meu lugar." />
        <p>Assista ao YouTube junto com alguém que está longe.</p>
      </header>
      <form onSubmit={create} noValidate>
        <p id="erro" role="alert" className="danger rounded-2xl bg-white px-4 py-2 empty:hidden">{error}</p>
        <div className="pilula">
          <input value={link} onChange={(e) => { setLink(e.target.value); setError(''); }} inputMode="url" autoComplete="off"
            aria-label="Link do YouTube" placeholder="Cole um link do YouTube" aria-invalid={!!error} aria-describedby="erro" />
          <button className="btn-main shrink-0" disabled={busy}>{busy ? 'Criando…' : 'Criar sala'}</button>
        </div>
        <p className="text-sm text-balance soft">A sala é para duas pessoas. Ninguém precisa de conta. <a className="underline" href="/privacidade">Privacidade</a></p>
      </form>
    </Estudio>
  );
}
