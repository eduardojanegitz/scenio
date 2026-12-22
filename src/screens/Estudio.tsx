import type { ReactNode } from 'react';
import { useScene, type Pose, type Shot } from '../cena/cena.ts';

export const Logo = () => <span className="logo">scen.io</span>;

/** Páginas fora da sala: o texto por cima do estúdio. */
export function Estudio({ shot, seats = ['vazio', 'vazio'], children }: { shot: Shot; seats?: [Pose, Pose]; children: ReactNode }) {
  useScene({ shot, seats });
  return (
    <main className={shot === 'inicio' ? 'abertura' : 'lado'}>
      <p className="topo"><Logo /></p>
      {children}
    </main>
  );
}
