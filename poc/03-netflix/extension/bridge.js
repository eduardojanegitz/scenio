// Único trecho que roda junto do código da Netflix. Só sabe avançar para um ponto e informar a posição.
// Não lê conta, perfil, cookies, catálogo nem conteúdo do vídeo.
(() => {
  function player() {
    const api = window.netflix?.appContext?.state?.playerApp?.getAPI?.()?.videoPlayer;
    const ids = api?.getAllPlayerSessionIds?.() ?? [];
    return api?.getVideoPlayerBySessionId?.(ids.find((id) => String(id).startsWith('watch')) ?? ids[0]);
  }
  document.addEventListener('scenio:ask', (e) => {
    let answer;
    try {
      const ask = JSON.parse(e.detail), p = player();
      if (!p) throw new Error('player interno não encontrado');
      if (ask.kind === 'seek') {
        if (!Number.isFinite(ask.ms) || ask.ms < 0) throw new Error('posição inválida');
        p.seek(Math.round(ask.ms));
      }
      answer = { ok: true, kind: ask.kind, ms: p.getCurrentTime?.(), duration: p.getDuration?.() };
    } catch (error) { answer = { ok: false, error: String(error?.message ?? error).slice(0, 150) }; }
    document.dispatchEvent(new CustomEvent('scenio:answer', { detail: JSON.stringify(answer) }));
  });
})();
