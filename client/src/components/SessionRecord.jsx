/**
 * The listening record: each finished session as its growth rings, newest
 * first, with when it was, the mode, the time played and the mood before and
 * after if given. Sessions from before rings were kept show the heartwood only.
 */
import { useData } from '../data/DataContext';
import { GrowthRings } from '../scene/GrowthRings';
import { PRESETS } from '../engine/presets';
import { MOOD_LABEL } from '../screens/Mood';
import { SERIF } from '../ui/type';
import { useState } from 'react';
import { apiJson } from '../api';
import { rowsFromCompact } from '../scene/trace';
import { SessionTrace } from './SessionTrace';

/** A past session's chart, fetched when the listener opens it. */
function PastTrace({ id, mode, theme }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = (e) => {
    if (!e.currentTarget.open || rows) return;
    apiJson(`/api/sessions/${id}/trace`).then((d) => setRows(rowsFromCompact(d.trace || []))).catch(() => setFailed(true));
  };
  const spec = (PRESETS[mode] || PRESETS.focus).control;
  return (
    <details className="r-record-trace" onToggle={load}>
      <summary>How it went</summary>
      {failed && <p className="r-note">The chart could not be loaded.</p>}
      {rows && rows.length > 1 && <SessionTrace rows={rows} spec={spec} theme={theme} height={120} />}
      {rows && rows.length <= 1 && <p className="r-note">No chart was kept for this session.</p>}
    </details>
  );
}

const when = (iso) => {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(today); y.setDate(today.getDate() - 1);
  const same = (a, b) => a.toDateString() === b.toDateString();
  const day = same(d, today) ? 'Today' : same(d, y) ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
};
const minutes = (s) => (s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`);

export function SessionRecord({ theme, limit, empty, size = 132 }) {
  const { stats } = useData();
  if (!stats) return <p className="r-note">Loading your sessions…</p>;
  const list = (stats.recentSessions || []).slice(0, limit ?? 24);
  if (!list.length) return <p className="r-empty-note">{empty}</p>;
  return (
    <ul className="r-record" aria-label="Your sessions">
      {list.map((s) => {
        const mode = PRESETS[s.presetName];
        return (
          <li key={s.id} className="r-record-item">
            <GrowthRings theme={theme} rings={s.rings || []} current={null} progress={1} size={size} />
            <div className="r-record-text">
              <span className="r-record-title" style={{ fontFamily: SERIF }}>{mode ? mode.name : 'Session'} · {minutes(s.durationSeconds)}</span>
              <span>{when(s.startedAt)}</span>
              {(s.moodBefore || s.moodAfter) && (
                <span>{s.moodBefore ? MOOD_LABEL[s.moodBefore] : '–'} → {s.moodAfter ? MOOD_LABEL[s.moodAfter] : '–'}</span>
              )}
              <PastTrace id={s.id} mode={s.presetName} theme={theme} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
