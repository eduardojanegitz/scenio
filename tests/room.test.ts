import { beforeEach, describe, expect, it } from 'vitest';
import type { ClientMessage, ServerMessage } from '../shared/protocol.ts';
import { ClientMessage as Schema } from '../shared/protocol.ts';
import { LEAVE_GRACE, newState, Room, SILENCE, TALK_BURST } from '../shared/room.ts';
import { positionAt } from '../shared/sync.ts';

const VIDEO = 'YE7VzlLtp-4', OTHER = 'aqz-KE-bpKQ';
let now = 0, room: Room, inbox: { pid: string; m: ServerMessage }[], wakes: { at: number }[], n = 0;
const advance = (ms: number) => {
  const end = now + ms;
  for (const w of wakes.sort((a, b) => a.at - b.at)) if (w.at <= end) { now = Math.max(now, w.at); room.evaluate(); }
  wakes = wakes.filter((w) => w.at > end); now = end;
};
const cmd = (kind: 'play' | 'pause' | 'seek', pos = 0, id = `comando-${n++}`): ClientMessage => ({ t: 'cmd', id, kind, pos });
const ready = (pid: string, value = true, video = room.state.video) => room.receive(pid, { t: 'ready', ready: value, video, duration: 600 });
const situation = (pid: string, kind: 'ok' | 'stalled' | 'away', pos = 0) => room.receive(pid, { t: 'situation', kind, pos });
const pos = () => positionAt(room.state, now);

beforeEach(() => {
  now = 1_000_000; inbox = []; wakes = [];
  room = new Room({ state: newState(VIDEO), members: [], nextPid: 1 }, {
    now: () => now, send: (pid, m) => inbox.push({ pid, m }), drop: () => {}, save: () => {}, wake: (ms) => wakes.push({ at: now + ms }),
  });
});
const both = () => { const a = room.join('chave-a', 'Ana')!, b = room.join('chave-b', 'Beto')!; ready(a); ready(b); advance(1000); return [a, b] as const; };

describe('entrada', () => {
  it('aceita duas pessoas e recusa a terceira', () => {
    both();
    expect(room.join('chave-c', 'Caio')).toBeNull();
    expect(room.summary()).toEqual({ people: ['Ana', 'Beto'], full: true });
  });
  it('mantém o lugar de quem recarrega e nunca revela a chave do aparelho', () => {
    const [a] = both(); room.leave(a);
    expect(room.join('chave-a', 'Ana')).toBe(a);
    expect(JSON.stringify(inbox)).not.toContain('chave-');
  });
  it('cede o lugar de quem saiu', () => {
    const [a] = both(); room.leave(a); advance(LEAVE_GRACE + 100);
    const c = room.join('chave-c', 'Caio')!;
    expect(c).not.toBe(a);
    expect(room.saved.members.map((m) => m.name)).toEqual(['Beto', 'Caio']);
  });
});

describe('reprodução', () => {
  it('só começa sozinha quando as duas pessoas ficam prontas, com tempo para o aparelho lento', () => {
    const a = room.join('chave-a', 'Ana')!, b = room.join('chave-b', 'Beto')!;
    room.receive(b, { t: 'ping', c: 1, lead: 800 });
    ready(a); expect(room.state.playing).toBe(false);
    ready(b); expect(room.state.playing).toBe(true);
    expect(room.state.at - now).toBe(950);
  });
  it('vale a ordem de chegada e um comando repetido não conta duas vezes', () => {
    const [a, b] = both();
    room.receive(a, cmd('pause', pos(), 'comando-igual')); const v = room.state.version;
    room.receive(b, cmd('play')); room.receive(a, cmd('pause', pos(), 'comando-igual'));
    expect(room.state.playing).toBe(true); expect(room.state.version).toBe(v + 1);
  });
  it('ignora comando de quem ainda não está pronto', () => {
    const a = room.join('chave-a', 'Ana')!; const v = room.state.version;
    room.receive(a, cmd('play')); expect(room.state.version).toBe(v);
  });
  it('trocar o vídeo zera a sala e ignora o "pronto" do vídeo antigo', () => {
    const [a, b] = both(); advance(5000);
    room.receive(a, { t: 'video', id: OTHER });
    expect(room.state).toMatchObject({ video: OTHER, playing: false, pos: 0, started: false });
    ready(b, true, VIDEO); ready(a); expect(room.state.playing).toBe(false);
    ready(b); expect(room.state.playing).toBe(true);
  });
  it('tocar depois do fim recomeça do zero', () => {
    const [a] = both(); advance(700_000);
    room.receive(a, cmd('play')); expect(room.state).toMatchObject({ playing: true, pos: 0 });
  });
});

describe('esperar quem ficou para trás', () => {
  it('pausa no ponto em que a pessoa travou e volta sozinha', () => {
    const [, b] = both(); advance(10_000);
    const stuck = pos() - 3; situation(b, 'stalled', stuck);
    expect(room.state).toMatchObject({ playing: false, hold: [b], pos: stuck });
    advance(8000); situation(b, 'ok');
    expect(room.state).toMatchObject({ playing: true, hold: null, pos: stuck });
  });
  it('"Continuar sem esperar" segue em frente até a pessoa voltar', () => {
    const [a, b] = both(); advance(10_000);
    situation(b, 'stalled', pos()); room.receive(a, cmd('play'));
    expect(room.state).toMatchObject({ playing: true, hold: null });
    advance(5000); expect(room.state.playing).toBe(true);
    situation(b, 'ok'); expect(room.state.playing).toBe(true);
    situation(b, 'stalled', pos()); expect(room.state.hold).toEqual([b]);
  });
  it('pausar durante a espera cancela a volta automática', () => {
    const [a, b] = both(); advance(10_000);
    situation(b, 'away', pos()); room.receive(a, cmd('pause')); situation(b, 'ok');
    expect(room.state).toMatchObject({ playing: false, hold: null });
  });
  it('queda curta não pausa; queda longa pausa e retoma quando a pessoa volta pronta', () => {
    const [, b] = both(); advance(10_000);
    room.leave(b); advance(3000); expect(room.state.playing).toBe(true);
    const v = room.state.version; room.join('chave-b', 'Beto'); ready(b); advance(5000);
    expect(room.state.playing).toBe(true); expect(room.state.version).toBe(v);
    const left = pos(); room.leave(b); advance(LEAVE_GRACE + 100);
    expect(room.state.hold).toEqual([b]); expect(room.state.pos).toBeCloseTo(left);
    room.join('chave-b', 'Beto'); expect(room.state.hold).toEqual([b]);
    ready(b); expect(room.state).toMatchObject({ playing: true, hold: null });
  });
  it('quem recarrega a página faz a sala esperar pelo novo "Estou pronto"', () => {
    const [, b] = both(); advance(10_000);
    room.leave(b); advance(500); room.join('chave-b', 'Beto'); advance(3000);
    expect(room.state.hold).toEqual([b]);
  });
  it('quem estava travado e cai continua sendo esperado', () => {
    const [, b] = both(); advance(10_000); situation(b, 'stalled', pos());
    room.leave(b); expect(room.state.hold).toEqual([b]);
    room.join('chave-b', 'Beto'); expect(room.state.hold).toEqual([b]);
  });
  it('percebe o aparelho que sumiu sem avisar', () => {
    const [a, b] = both(); advance(1000); room.receive(b, { t: 'ping', c: 1, lead: 100 });
    advance(SILENCE + 1000); room.receive(a, { t: 'ping', c: 1, lead: 100 });
    expect(room.state.hold).toEqual([b]);
  });
  it('quem assiste só não é interrompido pela própria travada; quem chega depois não para a sala', () => {
    const a = room.join('chave-a', 'Ana')!; ready(a); room.receive(a, cmd('play')); advance(10_000);
    situation(a, 'stalled', pos()); expect(room.state.playing).toBe(true); situation(a, 'ok');
    room.join('chave-b', 'Beto'); expect(room.state.playing).toBe(true);
  });
  it('quando todos saem, a sala para e espera', () => {
    const [a, b] = both(); advance(10_000); room.leave(a); room.leave(b); advance(LEAVE_GRACE + 200);
    expect(room.state.playing).toBe(false); expect(room.state.hold).toHaveLength(2);
  });
});

describe('conversa', () => {
  const say = (pid: string, text = 'oi', id = `mensagem-${n++}`) => room.receive(pid, { t: 'say', id, text });
  const got = (t: string, pid: string) => inbox.filter((x) => x.m.t === t && x.pid === pid).length;
  it('entrega às duas pessoas, não repete reenvio e não guarda nada na sala', () => {
    const [a, b] = both(), before = JSON.stringify(room.saved.state);
    say(a, 'segredo', 'mensagem-igual'); say(a, 'segredo', 'mensagem-igual');
    expect(got('said', b)).toBe(1); expect(got('said', a)).toBe(2); // a segunda é só a confirmação
    expect(JSON.stringify(room.saved)).not.toContain('segredo');
    expect(JSON.stringify(room.saved.state)).toBe(before);
  });
  it('reação vai só para a outra pessoa', () => {
    const [a, b] = both(); room.receive(a, { t: 'react', kind: 'riso' });
    expect([got('reacted', a), got('reacted', b)]).toEqual([0, 1]);
  });
  it('segura quem envia demais, sem atrapalhar a outra pessoa nem os comandos', () => {
    const [a, b] = both(); for (let i = 0; i < 40; i++) say(a);
    expect(got('said', b)).toBe(TALK_BURST);
    say(b); expect(got('said', a)).toBe(TALK_BURST + 1);
    room.receive(a, cmd('pause', pos())); expect(room.state.playing).toBe(false);
    advance(1000); say(a); expect(got('said', b)).toBe(TALK_BURST + 2);
  });
});

it('recusa mensagens malformadas', () => {
  for (const bad of [{ t: 'video', id: '<script>' }, { t: 'cmd', id: 'x', kind: 'play', pos: 0 }, { t: 'cmd', id: 'comando-1', kind: 'seek', pos: -1 },
    { t: 'cmd', id: 'comando-1', kind: 'seek', pos: null }, { t: 'hello', key: 'curta', name: 'Ana' }, { t: 'hello', key: 'k'.repeat(32), name: '   ' }, null, 'x',
    { t: 'say', id: 'mensagem-1', text: '   ' }, { t: 'say', id: 'mensagem-1', text: 'a'.repeat(301) }, { t: 'react', kind: 'outro' }])
    expect(Schema.safeParse(bad).success).toBe(false);
});
