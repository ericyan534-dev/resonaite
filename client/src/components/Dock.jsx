/** Navigation between the five areas of the app. */
import { BookOpen, Clock, Home, Settings, Sparkles } from 'lucide-react';

const ITEMS = [
  { id: 'home', icon: Home, label: 'Home' },
  { id: 'session', icon: Clock, label: 'Session' },
  { id: 'generate', icon: Sparkles, label: 'Create' },
  { id: 'library', icon: BookOpen, label: 'Library' },
  { id: 'settings', icon: Settings, label: 'Settings' },
];

export function Dock({ theme, active, onChange, badges = {} }) {
  return (
    <nav className="r-dock" aria-label="Main" style={{ background: `${theme.colors.bg1}e6`, borderColor: theme.colors.glassBorder }}>
      {ITEMS.map(({ id, icon: Icon, label }) => {
        const on = active === id || (id === 'library' && ['album', 'playlist'].includes(active)) || (id === 'home' && active === 'category');
        return (
          <button key={id} type="button" className="r-dock-item" aria-current={on ? 'page' : undefined} onClick={() => onChange(id)}
            style={{ background: on ? theme.colors.accent : 'transparent', color: on ? theme.colors.bg1 : theme.colors.text }}>
            <Icon size={19} aria-hidden="true" />
            <span>{label}</span>
            {badges[id] && <span className="r-badge" style={{ background: on ? theme.colors.bg1 : theme.colors.accent }} aria-label={badges[id]} />}
          </button>
        );
      })}
    </nav>
  );
}
