const dez = <text x="12" y="15.6" textAnchor="middle" fontSize="7.6" fontWeight="700" fill="currentColor" stroke="none">10</text>;
const volta = 'M12 4.2a8.6 8.6 0 1 1-7.6 4.6M12 1.4 9 4.2l3 2.8';
const ICONS = {
  tocar: <path d="M8 4.8v14.4a.8.8 0 0 0 1.2.7l11.6-7.2a.8.8 0 0 0 0-1.4L9.2 4.1a.8.8 0 0 0-1.2.7z" fill="currentColor" stroke="none" />,
  pausar: <path d="M7.4 4.5h2.4a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H7.4a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zm6.8 0h2.4a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-2.4a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1z" fill="currentColor" stroke="none" />,
  voltar: <><path d={volta} />{dez}</>,
  avancar: <><path d={volta} transform="matrix(-1 0 0 1 24 0)" />{dez}</>,
  ampliar: <path d="M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5" />,
  reduzir: <path d="M20 10h-6V4M14 10l6.5-6.5M4 14h6v6M10 14l-6.5 6.5" />,
  fechar: <path d="m6 6 12 12M18 6 6 18" />,
};
/** Botão só com ícone. O nome aparece ao parar o mouse e é lido por leitores de tela. */
export function IconButton({ icon, label, main, ...rest }: { icon: keyof typeof ICONS; label: string; main?: boolean; disabled?: boolean; onClick(): void }) {
  return (
    <button type="button" className={main ? 'icone icone-main' : 'icone'} aria-label={label} title={label} {...rest}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[icon]}</svg>
    </button>
  );
}
