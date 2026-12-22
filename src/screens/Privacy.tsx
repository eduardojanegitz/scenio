import { useEffect } from 'react';
import { direct } from '../cena/cena.ts';
import { Logo } from './Estudio.tsx';
import { NAME_MAX, TEXT_MAX } from '../../shared/protocol.ts';

export function Privacy() {
  useEffect(() => direct(null), []); // só texto, sem cena
  return (
    <main className="mx-auto grid max-w-2xl gap-4 p-6 leading-relaxed">
      <p><a href="/" className="inline-block"><Logo /></a></p>
      <h1 className="mt-6 text-4xl">Privacidade</h1>
      <p>O scen.io não tem contas, não mostra anúncios próprios e não usa ferramentas de rastreamento.</p>
      <h2 className="text-2xl">O que fica guardado na sala</h2>
      <p>O nome que você digita (até {NAME_MAX} letras), o vídeo escolhido e o ponto em que ele está. O nome aparece para quem tem o convite. Tudo é apagado 24 horas depois que a última pessoa sai.</p>
      <h2 className="text-2xl">Conversa e reações</h2>
      <p>As mensagens (até {TEXT_MAX} letras) e as reações passam pelo servidor da sala só para chegar à outra pessoa e não são gravadas. Elas trafegam com a conexão segura do site, mas não têm criptografia de ponta a ponta. Ficam visíveis na página de cada pessoa até ela ser recarregada ou fechada.</p>
      <h2 className="text-2xl">O que fica no seu aparelho</h2>
      <p>Seu nome, para não digitar de novo, e um código que guarda seu lugar na sala enquanto a aba estiver aberta.</p>
      <h2 className="text-2xl">Quem mais participa</h2>
      <p>O vídeo vem do player do YouTube, que segue a <a className="underline" href="https://policies.google.com/privacy">política de privacidade do Google</a> e pode gravar cookies. O site fica na Vercel e as salas na Cloudflare, que recebem seu endereço de internet para entregar o serviço. Usamos esse endereço por cerca de um minuto para impedir abusos, sem guardá-lo na sala.</p>
      <p><a className="underline" href="/">Voltar ao início</a></p>
    </main>
  );
}
