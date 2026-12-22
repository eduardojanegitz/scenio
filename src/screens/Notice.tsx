import { go } from '../App.tsx';
import { Estudio } from './Estudio.tsx';

export function Notice({ title, text, action = 'Criar uma sala', onAction = () => go('/') }: { title: string; text: string; action?: string; onAction?: () => void }) {
  return (
    <Estudio shot="aviso">
      <h1>{title}</h1>
      <p className="soft">{text}</p>
      <div><button className="btn-main" onClick={onAction}>{action}</button></div>
    </Estudio>
  );
}
