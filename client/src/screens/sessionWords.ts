/**
 * The words at the end of a session: the time and the place first, and the
 * rounds as what was finished, never as a score ("0 of 4").
 */
export const PLACE: Record<string, string> = { forest: 'under the trees', ocean: 'by the sea', mountain: 'by the lake', desert: 'among the dunes' };

export function restLine(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} seconds`;
  const m = Math.round(seconds / 60);
  return m === 1 ? 'One minute' : `${m} minutes`;
}

export function roundsLine(summary: { early: boolean; rounds: number }, planned: number): string {
  if (!summary.early) return planned === 1 ? 'The round is finished.' : `All ${planned} rounds finished.`;
  if (summary.rounds === 0) return planned === 1 ? 'Stopped before the end of the round.' : `Stopped during the first of ${planned} rounds.`;
  return `${summary.rounds} of ${planned} rounds finished before you stopped.`;
}
