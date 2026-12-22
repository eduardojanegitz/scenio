// Leva mensagens entre a aba e o servidor local. A página (https) não pode abrir ws:// por conta própria.
const LOCAL = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d{1,5})?$/;
chrome.runtime.onConnect.addListener((port) => {
  let ws;
  const close = () => { try { port.disconnect(); } catch {} };
  port.onMessage.addListener((m) => {
    if (m.open) {
      if (ws || !LOCAL.test(m.open)) return close();
      ws = new WebSocket(`ws://${m.open}`);
      ws.onopen = () => port.postMessage({ open: true });
      ws.onmessage = (e) => port.postMessage({ data: e.data });
      ws.onclose = close;
    } else if (ws?.readyState === 1) ws.send(m.data);
  });
  port.onDisconnect.addListener(() => ws?.close());
});
