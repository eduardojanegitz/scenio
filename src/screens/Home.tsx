import { useState, type FormEvent } from 'react';
import { go } from '../App.tsx';
import { apiBase, serverMessage } from '../engine/session.ts';
import { videoIdFrom } from '../engine/youtube-player.ts';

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
    <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-6 p-6">
      <header className="grid gap-2">
        <p className="font-semibold">scen.io</p>
        <h1 className="text-3xl font-semibold text-balance">Assista ao YouTube junto com alguém que está longe</h1>
      </header>
      <form className="grid gap-3" onSubmit={create} noValidate>
        <label className="grid gap-1.5 font-medium">
          Link do YouTube
          <input className="field font-normal" value={link} onChange={(e) => { setLink(e.target.value); setError(''); }} inputMode="url" autoComplete="off"
            placeholder="https://www.youtube.com/watch?v=…" aria-invalid={!!error} aria-describedby="erro" />
        </label>
        <p id="erro" role="alert" className="text-red-700 empty:hidden">{error}</p>
        <button className="btn-main" disabled={busy || !link.trim()}>{busy ? 'Criando…' : 'Criar sala'}</button>
      </form>
      <p className="text-sm text-neutral-600">A sala é para duas pessoas. Ninguém precisa de conta. <a className="underline" href="/privacidade">Privacidade</a></p>
    </main>
  );
}
