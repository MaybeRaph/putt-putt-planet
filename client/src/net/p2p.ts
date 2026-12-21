/**
 * Serverless WebRTC signalling: the host's offer and the guest's answer are exchanged by hand
 * as short text codes (copy/paste or share sheet). Public STUN servers only help peers discover
 * their public addresses through home routers; no game data goes through them.
 */

import { COMPACT_PREFIX, cleanCompact, packCompact, unpackCompact } from './compactCode';

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const PREFIX = 'PPP1.';

export interface InvitePayload {
  sdp: string;
  /** Room code to join once connected (host invites only). */
  room?: string;
  /** Host's display name, shown to the guest. */
  host?: string;
}

function toB64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64Url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function pipeThrough(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Drop SDP lines the peer does not need, to keep codes short. */
function slimSdp(sdp: string): string {
  return sdp
    .split('\r\n')
    .filter((l) => l && !l.startsWith('a=extmap') && !l.startsWith('a=msid-semantic'))
    .join('\r\n') + '\r\n';
}

/** Older, longer format; still produced when an SDP doesn't fit the compact shape. */
export async function encodeLegacyCode(p: InvitePayload): Promise<string> {
  const json = JSON.stringify({ ...p, sdp: slimSdp(p.sdp) });
  const packed = await pipeThrough(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  return PREFIX + toB64Url(packed);
}

export async function encodeCode(p: InvitePayload): Promise<string> {
  return packCompact(p) ?? encodeLegacyCode(p);
}

export async function decodeCode(code: string): Promise<InvitePayload> {
  // People paste whole chat messages ("Join my game! … paste: PPP2…"), so look for the code
  // inside the text rather than insisting it starts there.
  const cleaned = cleanCompact(code);
  const at = cleaned.indexOf(COMPACT_PREFIX);
  if (at >= 0 && !cleaned.startsWith('PPP1')) {
    try {
      return unpackCompact(cleaned.slice(at));
    } catch {
      throw new Error('That code is incomplete or damaged — copy the whole thing');
    }
  }
  const c = code.trim().replace(/\s+/g, '');
  if (!c.startsWith(PREFIX)) throw new Error("That doesn't look like a Putt-Putt Planet code");
  try {
    const raw = await pipeThrough(fromB64Url(c.slice(PREFIX.length)), new DecompressionStream('deflate-raw'));
    const p = JSON.parse(new TextDecoder().decode(raw)) as InvitePayload;
    if (typeof p.sdp !== 'string') throw new Error('bad');
    return p;
  } catch {
    throw new Error('That code is incomplete or damaged — copy the whole thing');
  }
}

/**
 * Wait until ICE gathering finishes (codes are not trickled). Gathering often never "completes"
 * (an unanswered IPv6 STUN probe holds it open), so stop shortly after the first public
 * (server-reflexive) or relay address arrives, or after `ms` at most.
 */
export function gatherComplete(pc: RTCPeerConnection, ms = 5000): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let early = 0;
    const done = () => {
      pc.removeEventListener('icegatheringstatechange', check);
      pc.removeEventListener('icecandidate', onCand);
      clearTimeout(t);
      clearTimeout(early);
      resolve();
    };
    const check = () => pc.iceGatheringState === 'complete' && done();
    const onCand = (e: RTCPeerConnectionIceEvent) => {
      if (!early && / typ (srflx|relay)/.test(e.candidate?.candidate ?? '')) early = window.setTimeout(done, 1200);
    };
    pc.addEventListener('icegatheringstatechange', check);
    pc.addEventListener('icecandidate', onCand);
    const t = setTimeout(done, ms);
  });
}

/** Separate an SDP's candidate lines from the rest, so we control when connection checks start. */
export function splitCandidates(sdp: string): { sdp: string; candidates: string[]; mid: string } {
  const lines = sdp.split(/\r?\n/).filter(Boolean);
  const candidates = lines
    .filter((l) => l.startsWith('a=candidate:'))
    .map((l) => l.slice(2))
    // "tcptype active" candidates (port 9) can never be connected to.
    .filter((c) => !/ tcp .* tcptype active/.test(c));
  const mid = lines.find((l) => l.startsWith('a=mid:'))?.slice(6) ?? '0';
  const rest = lines.filter((l) => !l.startsWith('a=candidate:') && !l.startsWith('a=end-of-candidates'));
  return { sdp: rest.join('\r\n') + '\r\n', candidates, mid };
}

/**
 * Re-issue a candidate as a "new" one (fresh foundation, marginally lower priority). Browsers
 * ignore exact duplicates, but a variant restarts connection checks on a peer connection that
 * gave up.
 */
export function candidateVariant(candidate: string, round: number): string {
  if (round === 0) return candidate;
  const f = candidate.split(' ');
  // candidate:<foundation> <component> <transport> <priority> <address> <port> typ <type> ...
  if (f.length < 8) return candidate;
  f[0] = `${f[0]}${round}`.slice(0, 42);
  f[3] = String(Math.max(1, Number(f[3]) - round));
  return f.join(' ');
}

/**
 * Hole punching without a signalling server. Each side's router only lets the other side's
 * packets in after it has itself sent packets out to them, and a browser abandons a connection
 * attempt after ~15 s of silence. With hand-copied codes the two sides start minutes apart, so
 * keep re-offering the peer's addresses (restarting checks) until connected or `forMs` runs out.
 * Resolves true once connected.
 */
export function keepKnocking(
  pc: RTCPeerConnection,
  candidates: string[],
  mid: string,
  forMs: number,
  /** First variant round to offer: a later knock must not repeat variants the browser already has. */
  firstRound = 0,
): Promise<boolean> {
  return new Promise((resolve) => {
    let round = firstRound;
    const end = Date.now() + forMs;
    const knock = () => {
      for (const c of candidates)
        pc.addIceCandidate({ candidate: candidateVariant(c, round), sdpMid: mid }).catch(() => undefined);
      round++;
    };
    const finish = (ok: boolean) => {
      clearInterval(timer);
      pc.removeEventListener('connectionstatechange', onState);
      resolve(ok);
    };
    const onState = () => {
      if (pc.connectionState === 'connected') finish(true);
      else if (pc.connectionState === 'closed') finish(false);
    };
    pc.addEventListener('connectionstatechange', onState);
    const timer = setInterval(() => {
      if (pc.connectionState === 'connected') return finish(true);
      if (pc.connectionState === 'closed') return finish(false);
      if (Date.now() > end) return finish(false);
      // 'failed' = checks gave up; 'disconnected' before ever connecting = about to.
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') knock();
    }, 2000);
    knock();
  });
}

/** With a room code both games are at it at the same moment, so a link that can work does so soon. */
export const CODE_KNOCK_MS = 45_000;
/** How long each side keeps trying while the other is still copying/pasting codes. */
export const GUEST_KNOCK_MS = 15 * 60_000;
export const HOST_KNOCK_MS = 3 * 60_000;
/** How long a link that dropped mid-game keeps trying to come back. */
export const RELINK_MS = 60_000;

/**
 * After a link is up, keep it up. Over the internet the route between two players can die after
 * connecting (a router or VPN dropping the port mapping, a network switch, a VPN reconnecting):
 * the browser then marks the link `disconnected`/`failed` but keeps the data channel open, so
 * nothing gets through in either direction and nothing says so. When that happens, re-offer the
 * peer's addresses (fresh variants, which restarts the connection checks), exactly as while
 * connecting. Both sides do it, so whichever side's router needs the first packet gets it.
 * Returns a function that stops watching.
 */
export function relinkOnDrop(
  pc: RTCPeerConnection,
  candidates: string[],
  mid: string,
  label: string,
  forMs = RELINK_MS,
): () => void {
  let knocking = false;
  let round = 1000; // well past the variants offered while connecting
  const onState = () => {
    const s = pc.connectionState;
    console.info(`[direct] ${label}: link ${s} (ice ${pc.iceConnectionState})`);
    if (s === 'connected') {
      // Back (the knock below ends itself on this same event). Ready for the next drop at once:
      // a link can fall over again seconds after recovering.
      knocking = false;
      void logRoute(pc, label);
      return;
    }
    if ((s !== 'disconnected' && s !== 'failed') || knocking) return;
    knocking = true;
    const from = round;
    round += 100; // the next knock offers variants the browser hasn't seen
    console.warn(`[direct] ${label}: link ${s}, re-offering the other side's addresses`);
    void keepKnocking(pc, candidates, mid, forMs, from).then((ok) => {
      if (!ok) knocking = false; // gave up (or closed): a later drop may try again
      console.info(`[direct] ${label}: ${ok ? 'link recovered' : 'link could not be recovered'}`);
    });
  };
  pc.addEventListener('connectionstatechange', onState);
  return () => pc.removeEventListener('connectionstatechange', onState);
}

/**
 * Log which route a link uses (direct on the LAN, through each side's router, or one found while
 * connecting), without the addresses. This is what to look at when a link misbehaves.
 */
export async function logRoute(pc: RTCPeerConnection, label: string): Promise<void> {
  try {
    const stats = await pc.getStats();
    let pairId: string | undefined;
    stats.forEach((s: { type?: string; selectedCandidatePairId?: string }) => {
      if (s.type === 'transport' && s.selectedCandidatePairId) pairId = s.selectedCandidatePairId;
    });
    if (!pairId) return;
    const pair = stats.get(pairId) as { localCandidateId?: string; remoteCandidateId?: string; currentRoundTripTime?: number };
    const local = stats.get(pair.localCandidateId ?? '') as
      | { candidateType?: string; networkType?: string; protocol?: string }
      | undefined;
    const remote = stats.get(pair.remoteCandidateId ?? '') as { candidateType?: string } | undefined;
    const rtt = pair.currentRoundTripTime !== undefined ? `${Math.round(pair.currentRoundTripTime * 1000)} ms` : '?';
    console.info(
      `[direct] ${label}: route ${local?.candidateType}/${local?.networkType ?? '?'} -> ${remote?.candidateType} (${local?.protocol}, rtt ${rtt})`,
    );
  } catch {
    /* stats are best-effort */
  }
}

/**
 * Guest side: answer a host's offer. `channel` resolves once the host has our answer and the data
 * channel is open; it rejects when that doesn't happen within `knockMs`.
 */
export async function answerOffer(
  offerSdp: string,
  iceServers: RTCIceServer[],
  knockMs: number,
): Promise<{
  /** Our answer, for the host. */
  sdp: string;
  channel: Promise<RTCDataChannel>;
  pc: RTCPeerConnection;
  /** Give up on this attempt (the player tried something else): closes the link quietly. */
  cancel: () => void;
}> {
  const offer = splitCandidates(offerSdp);
  const pc = new RTCPeerConnection({ iceServers });
  const opened = new Promise<RTCDataChannel>((resolve) => {
    pc.ondatachannel = (e) => {
      const dc = e.channel;
      if (dc.readyState === 'open') resolve(dc);
      else dc.onopen = () => resolve(dc);
    };
  });
  await pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
  await pc.setLocalDescription(await pc.createAnswer());
  await gatherComplete(pc);
  let cancelled = false;
  let stopRelink = () => {};
  const cancel = () => {
    cancelled = true;
    stopRelink();
    pc.close();
  };
  // Once the link is up, bring it back if its route dies mid-game (see relinkOnDrop).
  void opened.then(() => {
    if (!cancelled) stopRelink = relinkOnDrop(pc, offer.candidates, offer.mid, 'link to host');
  });
  const channel = Promise.race([
    opened.then((dc) => (cancelled ? new Promise<RTCDataChannel>(() => undefined) : dc)),
    keepKnocking(pc, offer.candidates, offer.mid, knockMs).then(async (ok) => {
      // A cancelled attempt never settles: no error toast for a link the player abandoned.
      if (cancelled) return new Promise<RTCDataChannel>(() => undefined);
      if (ok) return opened;
      pc.close();
      throw new Error(
        "Couldn't connect to the host. A VPN or a strict network (mobile hotspots, school/office Wi-Fi) can block direct links: turn the VPN off or try another network. The same Wi-Fi always works.",
      );
    }),
  ]);
  return { sdp: pc.localDescription!.sdp, channel, pc, cancel };
}

/**
 * Guest side without the room service: turn a host's invite code into a reply code. Resolves
 * `channel` once the host has accepted the reply and the data channel is open.
 */
export async function answerInvite(inviteCode: string): Promise<{
  reply: string;
  invite: InvitePayload;
  channel: Promise<RTCDataChannel>;
  pc: RTCPeerConnection;
  cancel: () => void;
}> {
  const invite = await decodeCode(inviteCode);
  if (!invite.room) throw new Error("That's a reply code — paste the invite code your host sent you");
  const { sdp, channel, pc, cancel } = await answerOffer(invite.sdp, ICE_SERVERS, GUEST_KNOCK_MS);
  return { reply: await encodeCode({ sdp }), invite, channel, pc, cancel };
}
