// Relógios da sala. Com a aba escondida e sem som, o navegador desacelera os da página para até um disparo por minuto:
// a sala acharia que a pessoa sumiu. Enquanto a aba está escondida, um worker dá a batida e chama o que estiver vencido.
interface Job { due: number; ms: number; repeat: boolean; fn(): void; native?: ReturnType<typeof setTimeout> }
const jobs = new Set<Job>();

function run(job: Job) {
  if (!jobs.has(job)) return;
  if (job.repeat) job.due = Math.max(job.due + job.ms, performance.now()); else { jobs.delete(job); clearTimeout(job.native); }
  job.fn();
}
function add(ms: number, fn: () => void, repeat: boolean) {
  const job: Job = { due: performance.now() + ms, ms, repeat, fn }, fire = () => { if (performance.now() >= job.due - 4) run(job); };
  job.native = repeat ? setInterval(fire, ms) : setTimeout(() => run(job), ms);
  jobs.add(job);
  return () => { jobs.delete(job); clearTimeout(job.native); };
}
/** Repete até chamar a função devolvida. */
export const every = (ms: number, fn: () => void) => add(ms, fn, true);
/** Uma vez só; a função devolvida cancela. */
export const after = (ms: number, fn: () => void) => add(ms, fn, false);
export const wait = (ms: number) => new Promise<void>((r) => { after(ms, r); });
/** Chama tudo o que já venceu. */
export function runDue() { const now = performance.now(); for (const j of [...jobs]) if (j.due <= now) run(j); }

/** No celular, sair da página já pausa a sala: lá a batida só gastaria bateria. */
export function keepBeating() {
  let worker: Worker | null = null;
  const change = () => {
    if (document.hidden && !worker) try {
      worker = new Worker(new URL('./batida.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = runDue; worker.onerror = () => {}; // sem worker, valem os relógios da página
    } catch { worker = null; }
    if (!document.hidden) { worker?.terminate(); worker = null; }
  };
  document.addEventListener('visibilitychange', change); change();
  return () => { document.removeEventListener('visibilitychange', change); worker?.terminate(); worker = null; };
}
