import { describe, expect, it, vi } from 'vitest';
import { DIRECT_PROTOCOL, DirectLink } from '../src/net/DirectLink';

function channel(protocol = DIRECT_PROTOCOL) {
  const frames: string[] = [];
  const dc = {
    protocol,
    bufferedAmount: 0,
    readyState: 'open',
    send: (s: string) => frames.push(s),
    close: vi.fn(),
  } as unknown as RTCDataChannel;
  return { dc, frames, receive: (data: string) => dc.onmessage!({ data } as MessageEvent) };
}

describe('Direct Connect delivery', () => {
  it('keeps the original wire format with either older peer', () => {
    for (const host of [false, true]) {
      const { dc, frames, receive } = channel(host ? DIRECT_PROTOCOL : '');
      const deliver = vi.fn();
      const link = new DirectLink(dc, host, deliver, vi.fn());
      link.send('{"t":"ready"}');
      expect(frames).toEqual(['{"t":"ready"}']);
      receive('{"t":"room"}');
      expect(deliver).toHaveBeenCalledWith('{"t":"room"}');
      link.close();
    }
  });
  it('reassembles large Unicode messages once across overlapping deliveries and clears acknowledgements', () => {
    const { dc, frames, receive } = channel();
    const deliver = vi.fn();
    const link = new DirectLink(dc, false, deliver, vi.fn());
    try {
      const text = 'x'.repeat(239) + '🌊'.repeat(15000);
      link.send(text);
      link.send('start');
      expect(frames.shift()).toBe('!');
      for (const frame of frames) {
        const bytes = new TextEncoder().encode(frame);
        expect(bytes.length).toBeLessThan(800);
        receive(new TextDecoder().decode(bytes));
        receive(frame);
      }
      expect(deliver.mock.calls).toEqual([[text], ['start']]);
      receive('=' + frames.length);
      expect(link['pending'].size).toBe(0);
    } finally {
      link.close();
    }
  });
  it('keeps the room alive when the main channel closes and sends Ready on the surviving one', () => {
    const main = channel(),
      backup = channel();
    const end = vi.fn();
    const link = new DirectLink(main.dc, false, vi.fn(), end);
    link['second'] = backup.dc;
    Object.assign(main.dc, { readyState: 'closed' });
    main.dc.onclose!(new Event('close'));
    link.send('ready');
    expect(backup.frames).toEqual(['.1:ready']);
    expect(end).not.toHaveBeenCalled();
    link.close();
    link.close();
    expect(end).toHaveBeenCalledTimes(1);
  });
});
