import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { after, every, runDue } from '../src/engine/timers.ts';

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'performance'] }); });
afterEach(() => { vi.useRealTimers(); });

it('a batida do worker não duplica o que o relógio da página já fez', () => {
  let n = 0, once = 0; const stop = every(100, () => n++); after(150, () => once++);
  for (let i = 0; i < 20; i++) { vi.advanceTimersByTime(50); runDue(); runDue(); }
  expect(n).toBeGreaterThanOrEqual(9); expect(n).toBeLessThanOrEqual(10); expect(once).toBe(1);
  stop(); vi.advanceTimersByTime(500); runDue(); expect(n).toBeLessThanOrEqual(10);
});
it('com o relógio da página parado, a batida mantém tudo funcionando', () => {
  let n = 0, once = 0; const stop = every(100, () => n++), cancel = after(200, () => { throw new Error('cancelado'); }); after(300, () => once++); cancel();
  const start = performance.now();
  for (let i = 1; i <= 20; i++) { vi.setSystemTime(Date.now() + 50); vi.spyOn(performance, 'now').mockReturnValue(start + i * 50); runDue(); }
  expect(n).toBeGreaterThanOrEqual(9); expect(once).toBe(1); stop();
});
