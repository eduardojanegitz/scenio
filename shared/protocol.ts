// Contrato entre site e sala. Tudo que chega ao servidor passa por ClientMessage.
import { z } from 'zod';
import type { Timeline } from './sync.ts';

export const VIDEO_ID = /^[\w-]{11}$/;
export const ROOM_CODE = /^[A-Za-z0-9]{20}$/;
export const NAME_MAX = 30;
export const TEXT_MAX = 300;
export const REACTIONS = ['amor', 'riso', 'susto', 'choro', 'palmas', 'fogo'] as const;
export type Reaction = (typeof REACTIONS)[number];
/** Recusas definitivas: o site não tenta reconectar. Vão como mensagem porque o código de fechamento pode se perder. */
export type Refusal = 'replaced' | 'full' | 'missing';

const video = z.string().regex(VIDEO_ID);
const seconds = z.number().min(0).max(43_200);
export const Situation = z.enum(['ok', 'stalled', 'away', 'failed']);
export type Situation = z.infer<typeof Situation>;

export const ClientMessage = z.discriminatedUnion('t', [
  z.object({ t: z.literal('hello'), key: z.string().min(20).max(64), name: z.string().trim().min(1).max(NAME_MAX) }),
  z.object({ t: z.literal('ping'), c: z.number(), lead: z.number().min(0).max(5000) }),
  z.object({ t: z.literal('cmd'), id: z.string().min(8).max(64), kind: z.enum(['play', 'pause', 'seek']), pos: seconds }),
  z.object({ t: z.literal('video'), id: video }),
  z.object({ t: z.literal('ready'), ready: z.boolean(), video, duration: seconds }),
  z.object({ t: z.literal('situation'), kind: Situation, pos: seconds }),
  z.object({ t: z.literal('say'), id: z.string().min(8).max(64), text: z.string().trim().min(1).max(TEXT_MAX) }),
  z.object({ t: z.literal('react'), kind: z.enum(REACTIONS) }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;
export const CreateRoom = z.object({ video });

export interface RoomState extends Timeline {
  video: string;
  /** Já tocou neste vídeo? Antes disso, a sala começa sozinha quando as duas pessoas ficam prontas. */
  started: boolean;
  /** Quem a sala está esperando. Quando esvazia, a reprodução volta sozinha. */
  hold: string[] | null;
}
export interface Peer { pid: string; name: string; connected: boolean; ready: boolean; situation: Situation }
export type ServerMessage =
  | { t: 'welcome'; pid: string }
  | { t: 'refused'; why: Refusal }
  | { t: 'pong'; c: number; s: number; state: RoomState }
  | { t: 'ack'; id: string }
  | { t: 'state'; state: RoomState }
  /** Conversa: só passa pela sala, nunca é gravada. Quem falou também recebe, como confirmação. */
  | { t: 'said'; id: string; pid: string; text: string }
  | { t: 'reacted'; pid: string; kind: Reaction }
  | { t: 'peers'; peers: Peer[] };
export interface RoomSummary { people: string[]; full: boolean }
