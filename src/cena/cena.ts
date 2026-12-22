// Pedido de cena feito pelas telas. O 3D fica num arquivo à parte, baixado depois que a página já apareceu.
import { useLayoutEffect } from 'react';
import type { Peer } from '../../shared/protocol.ts';

/** vazio: ninguém; chegou: entrou, mas ainda não está pronto; pronto; abaixado: travou, está em anúncio ou saiu da página. */
export type Pose = 'vazio' | 'chegou' | 'pronto' | 'abaixado';
export type Shot = 'inicio' | 'convite' | 'chegada' | 'aviso' | 'sala';
export interface Direction { shot: Shot; seats: [Pose, Pose]; /** cena congelada: o vídeo está se preparando ou tocando */ quiet?: boolean }
export interface Stage { direct(d: Direction | null): void; nudge(seat: number): void }

export function poseOf(p: Peer | undefined): Pose {
  if (!p?.connected) return 'vazio';
  return p.situation !== 'ok' ? 'abaixado' : p.ready ? 'pronto' : 'chegou';
}

let current: Direction | null = null, stage: Stage | null = null, asked = false;
const root = document.documentElement;
/** Sem 3D no aparelho: fica a imagem parada, e a sala informa tudo em texto. */
const off = (why: unknown) => { root.dataset.cena = 'parada'; if (import.meta.env.DEV) console.info('Cena 3D desligada:', why); };
export function direct(d: Direction | null) {
  current = d; if (d) root.dataset.plano = d.shot; else delete root.dataset.plano;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', d?.shot === 'sala' ? '#000000' : '#f3f4f6');
  if (stage) return stage.direct(d);
  if (asked || !d) return;
  asked = true;
  import('./palco.ts').then((m) => m.makeStage(document.querySelector<HTMLCanvasElement>('.cena canvas')!, off)).then((s) => { stage = s; s.direct(current); }, off);
}
/** Quem reagiu: a poltrona balança por um instante. */
export const nudge = (seat: number) => stage?.nudge(seat);
export function useScene(d: Direction | null) {
  const key = JSON.stringify(d);
  // Antes de aparecer na tela: as cores claras ou escuras dependem do plano.
  useLayoutEffect(() => { const next = JSON.parse(key) as Direction | null; if (next) direct(next); }, [key]);
}
