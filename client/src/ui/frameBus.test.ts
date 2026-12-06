import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let queue: ((t: number) => void)[] = [];
let requested = 0;
beforeEach(() => {
  queue = []; requested = 0;
  (globalThis as unknown as { requestAnimationFrame: (cb: (t: number) => void) => number }).requestAnimationFrame = (cb) => { requested++; queue.push(cb); return queue.length; };
  (globalThis as unknown as { cancelAnimationFrame: (id: number) => void }).cancelAnimationFrame = () => {};
});
afterEach(() => { queue = []; });
const flush = (t: number) => { const q = queue; queue = []; for (const cb of q) cb(t); };

describe('the one frame loop', () => {
  it('asks for one frame per refresh however many pictures are moving, and none once all are still', async () => {
    const { subscribe } = await import('./frameBus');
    let a = 3; let b = 5;
    const ha = subscribe(() => --a > 0);
    const hb = subscribe(() => --b > 0);
    ha.wake(); hb.wake();
    expect(requested).toBe(1);
    for (let t = 1; t <= 10; t++) flush(t);
    // b ran 5 frames, a 3: one request per frame while either wanted more, then none.
    expect(requested).toBe(5);
    expect(queue.length).toBe(0);
    ha.stop(); hb.stop();
  });
});
