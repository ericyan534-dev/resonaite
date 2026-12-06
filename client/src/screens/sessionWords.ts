/**
 * The words at the end of a session: the time and the place first, and the
 * rounds as what happened, never as a score ("0 of 4"). A round counts as
 * finished only when its clock ran out.
 */
export const PLACE: Record<string, string> = { forest: 'under the trees', ocean: 'by the sea', mountain: 'by the lake', desert: 'among the dunes' };

export function restLine(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} seconds`;
  const m = Math.round(seconds / 60);
  return m === 1 ? 'One minute' : `${m} minutes`;
}

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const ordinal = (n: number): string => ORDINAL[n - 1] ?? `${n}th`;

export interface Summary { early: boolean; rounds: number; seconds: number; stoppedIn?: 'round' | 'break'; round?: number }

export function roundsLine(summary: Summary, planned: number): string {
  if (!summary.early) return planned === 1 ? 'The round ran its full length.' : `All ${planned} rounds ran their full length.`;
  const at = restLine(summary.seconds).toLowerCase();
  const round = summary.round ?? 1;
  if (summary.stoppedIn === 'break') return `You stopped in the ${ordinal(round)} break, ${at} in.`;
  if (summary.rounds > 0) return `${summary.rounds} of ${planned} rounds ran their full length; you stopped in the ${ordinal(round)}, ${at} in.`;
  return `You stopped in the ${ordinal(round)} round, ${at} in.`;
}
