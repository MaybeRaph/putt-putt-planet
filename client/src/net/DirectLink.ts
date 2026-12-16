import { NET } from '@ppp/shared';
import { ICE_SERVERS, gatherComplete, splitCandidates, keepKnocking } from './p2p';
import { packCompact, unpackCompact } from './compactCode';

export const DIRECT_PROTOCOL = 'ppp-dual-1';
const LIMIT = 4 * 1024 * 1024;

// Both paths are reliable and ordered. Replay unacknowledged frames when the
// second path opens, then accept each frame once, whichever path wins.
export class DirectLink {
  private dual = false;
  private stopped = false;
  private sent = 0;
  private received = 0;
  private acked = 0;
  private retained = 0;
  private pending = new Map<number, string>();
  private partial = '';
  private backup?: RTCPeerConnection;
  private second?: RTCDataChannel;
  private pulse?: ReturnType<typeof setInterval>;
  private signalled = false;
  private lastAck = Date.now();
  private stalled = false;

  constructor(
    private main: RTCDataChannel,
    private host: boolean,
    private deliver: (s: string) => void,
    private ended: () => void,
  ) {
    main.onmessage = (e) => this.read(main, e.data);
    main.onclose = () => this.lost(main, true);
    // Only a new host advertises the protocol. Old guests send plain JSON.
    if (!host && main.protocol === DIRECT_PROTOCOL) {
      main.send('!');
      this.enable();
    }
  }

  private enable() {
    this.dual = true;
    this.pulse = setInterval(() => {
      for (const path of [this.main, this.second]) {
        if (path?.readyState === 'open' && path.bufferedAmount < 65536) this.write(path, '=' + this.received);
      }
      if (!this.stalled && this.pending.size && Date.now() - this.lastAck > 4000) {
        this.stalled = true;
        console.warn(
          '[direct] delivery stalled, outstanding frames',
          this.pending.size,
          'backup',
          this.second?.readyState,
        );
      }
    }, 400);
    if (this.host) void this.signal().catch(() => this.backupFailed());
  }

  private write(path: RTCDataChannel, frame: string) {
    if (path.readyState !== 'open' || this.stopped) return;
    try {
      if (path.bufferedAmount > LIMIT) return this.lost(path);
      path.send(frame);
    } catch {
      this.lost(path);
    }
  }

  send(data: string) {
    if (!this.dual) return this.write(this.main, data);
    if (this.stopped) return;
    // Avoid large SCTP messages blocking Ready behind a profile or course.
    const step = /^[\x20-\x7e]*$/.test(data) ? 760 : 240;
    for (let i = 0; i < data.length;) {
      let end = Math.min(data.length, i + step);
      if (end < data.length && /[\uD800-\uDBFF]/.test(data[end - 1])) end--;
      const frame = (end === data.length ? '.' : '+') + ++this.sent + ':' + data.slice(i, end);
      i = end;
      if (!this.pending.size) this.lastAck = Date.now();
      this.retained += frame.length;
      if (this.retained > LIMIT || this.pending.size >= 16384) return this.close();
      this.pending.set(this.sent, frame);
      this.write(this.main, frame);
      if (this.second) this.write(this.second, frame);
    }
  }

  private read(path: RTCDataChannel, frame: string) {
    if (this.stopped) return;
    if (typeof frame !== 'string') return this.close();
    if (!this.dual) {
      if (this.host && frame === '!' && this.main.protocol === DIRECT_PROTOCOL) return this.enable();
      return this.deliver(frame);
    }
    if (frame.startsWith('=')) {
      const ack = Number(frame.slice(1));
      if (!Number.isSafeInteger(ack) || ack > this.sent || ack <= this.acked) return;
      while (this.acked < ack) {
        this.retained -= this.pending.get(++this.acked)!.length;
        this.pending.delete(this.acked);
      }
      if (this.stalled) console.info('[direct] delivery acknowledged again');
      this.stalled = false;
      this.lastAck = Date.now();
      return;
    }
    if (frame.startsWith('?')) {
      if (path !== this.main || this.signalled || frame.length > 2048) return;
      this.signalled = true;
      void this.signal(frame.slice(1)).catch(() => this.backupFailed());
      return;
    }
    const sep = frame.indexOf(':');
    const seq = Number(frame.slice(1, sep));
    if (sep < 2 || !Number.isSafeInteger(seq) || (frame[0] !== '.' && frame[0] !== '+')) return this.close();
    if (seq <= this.received) return;
    if (seq !== this.received + 1) return this.lost(path);
    this.received = seq;
    this.partial += frame.slice(sep + 1);
    if (this.partial.length > (this.host ? NET.maxMessageBytes : LIMIT)) return this.close();
    if (frame[0] === '.') {
      const data = this.partial;
      this.partial = '';
      this.deliver(data);
    }
  }

  // Exchange compact signalling inside the established game link, so the
  // second ICE socket needs neither another pasted code nor a relay server.
  private async signal(code?: string) {
    const pc = (this.backup ??= new RTCPeerConnection({ iceServers: ICE_SERVERS }));
    const attach = (dc: RTCDataChannel) => {
      if (this.stopped || this.second) {
        dc.close();
        return;
      }
      this.second = dc;
      dc.onmessage = (e) => this.read(dc, e.data);
      dc.onclose = () => this.lost(dc, true);
      const ready = () => {
        console.info('[direct] second path open');
        for (const frame of this.pending.values()) this.write(dc, frame);
      };
      if (dc.readyState === 'open') ready();
      else dc.onopen = ready;
    };
    if (!code) attach(pc.createDataChannel('backup', { ordered: true }));
    else if (!this.host) pc.ondatachannel = (e) => attach(e.channel);
    const remote = code ? splitCandidates(unpackCompact(code).sdp) : null;
    if (remote) await pc.setRemoteDescription({ type: this.host ? 'answer' : 'offer', sdp: remote.sdp });
    if (!code || !this.host) {
      await pc.setLocalDescription(code ? await pc.createAnswer() : await pc.createOffer());
      await gatherComplete(pc);
      if (this.stopped) return;
      const local = packCompact({ sdp: pc.localDescription!.sdp });
      if (!local) return this.backupFailed();
      this.write(this.main, '?' + local);
    }
    if (remote && !this.stopped && !(await keepKnocking(pc, remote.candidates, remote.mid, 30000)))
      this.backupFailed();
  }

  private backupFailed() {
    if (this.stopped) return;
    console.warn('[direct] second path unavailable');
    this.backup?.close();
    if (this.main.readyState === 'closed') this.close();
  }

  private lost(path: RTCDataChannel, closed = false) {
    if (this.stopped) return;
    const other = path === this.main ? this.second : this.main;
    if (other?.readyState !== 'open') return this.close(closed && path === this.main);
    if (!closed) path.close();
    console.warn('[direct] continuing on remaining path');
  }

  close(mainClosed = false) {
    if (this.stopped) return;
    this.stopped = true;
    clearInterval(this.pulse);
    this.pending.clear();
    if (!mainClosed) this.main.close();
    this.backup?.close();
    this.ended();
  }
}
