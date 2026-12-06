import { describe, expect, it } from 'vitest';
import { HeadsetLink, SimulatedSerial, type HeadsetStatus } from './headset';
import type { EegFrame } from './metrics';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(fn: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('timed out');
    await wait(5);
  }
}

function setup(opts = {}) {
  const serial = new SimulatedSerial(20);
  const frames: EegFrame[] = [];
  const stages: HeadsetStatus['stage'][] = [];
  const link = new HeadsetLink(serial, (f) => frames.push(f), (s) => { if (stages[stages.length - 1] !== s.stage) stages.push(s.stage); },
    { silenceMs: 200, retryMs: 30, maxRetries: 5, ...opts });
  return { serial, frames, stages, link };
}

describe('HeadsetLink over a simulated serial stream', () => {
  it('opens, parses split packets into frames, and reaches good contact', async () => {
    const { frames, stages, link } = setup();
    await link.choose();
    await until(() => link.current.stage === 'streaming');
    await until(() => frames.length >= 8);
    expect(stages.slice(0, 3)).toEqual(['opening', 'waiting', 'settling']);
    expect(stages).toContain('streaming');
    expect(frames[0]!.poorSignal).toBe(200);
    expect(frames.at(-1)!.poorSignal).toBe(0);
    expect(link.current.rejected).toBe(0);
    for (const f of frames) expect(Object.values(f.bands).every((v) => v > 0)).toBe(true);
    link.stop();
  });

  it('notices a disconnect and reconnects to the same port', async () => {
    const { serial, stages, link } = setup();
    await link.choose();
    await until(() => link.current.stage === 'streaming');
    serial.port.resetContact();
    serial.port.pull();
    await until(() => link.current.stage === 'lost' || link.current.stage === 'reconnecting');
    await until(() => link.current.stage === 'streaming');
    expect(stages).toContain('lost');
    expect(stages).toContain('reconnecting');
    link.stop();
  });

  it('gives up after the retries when the headset stays away', async () => {
    const { serial, link } = setup({ maxRetries: 3 });
    await link.choose();
    await until(() => link.current.stage === 'streaming');
    serial.available = false;
    serial.port.pull();
    await until(() => link.current.stage === 'failed');
    expect(link.current.message).toMatch(/paired/);
    link.stop();
  });

  it('treats silence as a lost link', async () => {
    const { serial, link } = setup();
    await link.choose();
    await until(() => link.current.stage === 'streaming');
    // Stop the packets without a disconnect event.
    (serial.port as unknown as { halt(): void }).halt();
    await until(() => link.current.stage === 'lost' || link.current.stage === 'reconnecting');
    link.stop();
    expect(link.current.stage).toBe('idle');
  });
});
