/** Asked once after signing in: how the listener feels. It sets the line under the greeting and the session suggestion. */
import { MoodIcon } from '../theme/MoodIcon';
import { MOODS } from '../theme/themes';
import { GhostButton } from '../ui/primitives';
import { SERIF } from '../ui/type';

export const MOOD_LABEL = { energized: 'Energized', focused: 'Focused', calm: 'Calm', tired: 'Tired', stressed: 'Stressed', neutral: 'Neutral' };

export function Mood({ theme, welcomeBack, onSelect, onSkip }) {
  return (
    <main className="r-entry">
      <div className="r-entry-inner" style={{ width: 'min(460px, 100%)' }}>
        <p className="r-eyebrow" style={{ color: theme.colors.accent }}>{welcomeBack ? 'Welcome back' : 'Welcome'}</p>
        <h1 className="r-h1" style={{ fontFamily: SERIF }}>How are you feeling?</h1>
        <div className="r-mood-grid" role="group" aria-label="Mood">
          {MOODS.map((m) => (
            <button key={m} type="button" className="r-mood" onClick={() => onSelect(m)}
              style={{ borderColor: theme.colors.glassBorder, background: theme.colors.glass }}>
              <MoodIcon themeId={theme.id} mood={m} color={theme.colors.accent} size={30} />
              <span>{MOOD_LABEL[m]}</span>
            </button>
          ))}
        </div>
        <GhostButton theme={theme} onClick={onSkip}>Skip</GhostButton>
      </div>
    </main>
  );
}
