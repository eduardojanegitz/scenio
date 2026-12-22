import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

declare const __LAN_ORIGIN__: string | null;
const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';

export function Invite({ code }: { code: string }) {
  const url = `${(local && __LAN_ORIGIN__) || location.origin}/s/${code}`;
  const [qr, setQr] = useState(''), [note, setNote] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { QRCode.toDataURL(url, { margin: 2, width: 352, errorCorrectionLevel: 'M' }).then(setQr, () => {}); }, [url]);
  async function copy() {
    try { await navigator.clipboard.writeText(url); setNote('Convite copiado.'); } catch { // sem https, o navegador não libera a cópia automática
      field.current?.select();
      setNote(document.execCommand('copy') ? 'Convite copiado.' : 'Link selecionado: copie com o menu do aparelho.');
    }
  }
  return (
    <section className="grid gap-3">
      <h2 className="font-semibold">Convide alguém</h2>
      <input ref={field} className="field text-sm" readOnly value={url} aria-label="Link do convite" onFocus={(e) => e.target.select()} />
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={copy}>Copiar convite</button>
        {'share' in navigator && <button className="btn" onClick={() => void navigator.share({ title: 'Assista comigo no scen.io', url }).catch(() => {})}>Compartilhar</button>}
      </div>
      <p role="status" className="text-sm empty:hidden">{note}</p>
      {qr && <img src={qr} width={176} height={176} alt="QR Code do convite" />}
      <p className="text-sm text-neutral-600">Quem tiver este link pode entrar enquanto houver lugar.</p>
    </section>
  );
}
