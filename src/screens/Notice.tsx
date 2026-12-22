import { go } from '../App.tsx';

export function Notice({ title, text, action = 'Criar uma sala', onAction = () => go('/') }: { title: string; text: string; action?: string; onAction?: () => void }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-6">
      <h1 className="text-2xl font-semibold text-balance">{title}</h1>
      <p className="text-neutral-700">{text}</p>
      <div><button className="btn-main" onClick={onAction}>{action}</button></div>
    </main>
  );
}
