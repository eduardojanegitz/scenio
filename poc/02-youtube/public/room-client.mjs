import { SyncClient } from '/engine/sync-client.mjs';

/** Motor da PoC 1 + troca de vídeo. Cada aparelho recarrega quando a sala muda de vídeo. */
export class RoomClient extends SyncClient {
  adopt(m) {
    const changed = m.state.video !== this.player.video;
    if (changed) {
      this.failed = null;
      this.player.load(m.state.video);
      this.ready = false; this.started = false; this.plan = null; this.motion = null; this.state = null;
      this.onVideo?.(m.state.video);
    }
    super.adopt(m);
    if (this.player.duration && m.state.duration !== this.player.duration && !this.failed && this.ready) this.send({ t: 'duration', video: m.state.video, duration: this.player.duration });
  }
}
