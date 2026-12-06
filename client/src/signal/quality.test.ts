import { describe, expect, it } from 'vitest';
import { qualityFor } from './quality';

describe('qualityFor', () => {
  it('reports no reading while the headset is lost, reconnecting or failed, whatever the last frame said', () => {
    for (const stage of ['lost', 'reconnecting', 'failed'] as const) expect(qualityFor('good', stage)).toBe('none');
  });
  it('passes the frame\'s quality through while streaming or for stand-in sources', () => {
    expect(qualityFor('good', 'streaming')).toBe('good');
    expect(qualityFor('poor', 'streaming')).toBe('poor');
    expect(qualityFor('good', null)).toBe('good');
  });
});
