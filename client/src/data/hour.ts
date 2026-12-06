/**
 * The hour decides what Resonaite offers first: Focus in the day, Relax in
 * the evening, Sleep at night. Home suggests it, and the first Play (with
 * nothing chosen yet) plays exactly what Home suggests.
 */
/**
 * The listener's hour (with minutes as a fraction), or ?hour= in the address
 * to check each light. A missing parameter must not read as 0: Number(null)
 * is 0, which made the whole app think it was always midnight.
 */
export function hourFrom(search: string, now: Date): number {
  const raw = new URLSearchParams(search).get('hour');
  if (raw !== null && raw.trim() !== '') {
    const q = Number(raw);
    if (Number.isFinite(q) && q >= 0 && q < 24) return q;
  }
  return now.getHours() + now.getMinutes() / 60;
}

export function hourNow(): number {
  return hourFrom(typeof location !== 'undefined' ? location.search : '', new Date());
}

export type ModeId = 'focus' | 'relax' | 'sleep';

export function suggestedMode(hour: number): ModeId {
  return hour >= 21 || hour < 5 ? 'sleep' : hour >= 17 ? 'relax' : 'focus';
}

interface Track { id: string; albumId?: string | null; source?: string; moodCategory?: string }
interface Album { id: string; moodCategory?: string }

/** The album for the hour and its pieces, or every library piece if that album is missing. */
export function hourPlaylist<T extends Track>(hour: number, tracks: T[], albums: Album[]): { mode: ModeId; tracks: T[] } {
  const mode = suggestedMode(hour);
  const name = mode[0]!.toUpperCase() + mode.slice(1);
  const album = albums.find((a) => a.moodCategory === name);
  const list = tracks.filter((t) => (album ? t.albumId === album.id : t.source === 'library'));
  return { mode, tracks: list.length ? list : tracks };
}
