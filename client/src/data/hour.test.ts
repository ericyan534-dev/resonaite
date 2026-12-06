import { describe, expect, it } from 'vitest';
import { hourFrom, hourPlaylist, suggestedMode } from './hour';

const albums = [{ id: 'a1', moodCategory: 'Focus' }, { id: 'a2', moodCategory: 'Relax' }, { id: 'a3', moodCategory: 'Sleep' }];
const tracks = [
  { id: 'f1', albumId: 'a1', source: 'library', moodCategory: 'Focus' },
  { id: 'r1', albumId: 'a2', source: 'library', moodCategory: 'Relax' },
  { id: 's1', albumId: 'a3', source: 'library', moodCategory: 'Sleep' },
];

describe('the hour decides the first Play', () => {
  it('suggests Focus by day, Relax in the evening, Sleep at night', () => {
    expect(suggestedMode(9)).toBe('focus');
    expect(suggestedMode(18)).toBe('relax');
    expect(suggestedMode(23)).toBe('sleep');
    expect(suggestedMode(2)).toBe('sleep');
  });
  it('plays the album Home offers, not the first piece in the library', () => {
    expect(hourPlaylist(23, tracks, albums)).toEqual({ mode: 'sleep', tracks: [tracks[2]] });
    expect(hourPlaylist(9, tracks, albums).tracks[0]?.id).toBe('f1');
  });
});

describe('hourFrom', () => {
  const at = new Date(2026, 11, 6, 15, 30);
  it('reads the clock when the address has no hour', () => {
    expect(hourFrom('', at)).toBe(15.5);
    expect(hourFrom('?short', at)).toBe(15.5);
  });
  it('takes ?hour= when it is a real hour', () => {
    expect(hourFrom('?hour=0', at)).toBe(0);
    expect(hourFrom('?hour=17.6', at)).toBe(17.6);
    expect(hourFrom('?hour=', at)).toBe(15.5);
    expect(hourFrom('?hour=25', at)).toBe(15.5);
  });
});
