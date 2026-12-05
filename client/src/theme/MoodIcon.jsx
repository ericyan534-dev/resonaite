/** Line icons for the six moods, drawn per theme. */
export const MoodIcon = ({ themeId, mood, color, size = 36 }) => {
  const sw = 1.8; const lc = "round"; const lj = "round";
  const P = { stroke: color, strokeWidth: sw, strokeLinecap: lc, strokeLinejoin: lj, fill: "none" };
  const F = { fill: color, stroke: "none" };
  const icons = {
    forest: {
      energized: <><line x1="16" y1="28" x2="16" y2="10" {...P}/><path d="M16 18 Q10 13 13 6" {...P}/><path d="M16 18 Q22 13 19 6" {...P}/><circle cx="16" cy="5" r="1.5" {...F} opacity=".4"/></>,
      focused: <><path d="M16 4 Q9 16 16 28 Q23 16 16 4Z" {...P}/><circle cx="18" cy="13" r="2" {...F} opacity=".25"/></>,
      calm: <><path d="M12 28 Q12 20 16 16 Q20 12 22 6" {...P}/><path d="M22 6 Q18 10 16 16" {...P} strokeWidth="1.2" opacity=".5"/></>,
      tired: <><path d="M8 10 Q14 10 18 16 Q22 22 26 24" {...P}/><path d="M24 22 Q26 24 24 26" {...P} strokeWidth="1.4"/></>,
      stressed: <><line x1="8" y1="8" x2="24" y2="24" {...P}/><line x1="24" y1="8" x2="8" y2="24" {...P}/><circle cx="10" cy="12" r="1" {...F} opacity=".4"/><circle cx="22" cy="12" r="1" {...F} opacity=".4"/></>,
      neutral: <><ellipse cx="16" cy="18" rx="6" ry="8" {...P}/><path d="M10 13 Q16 8 22 13" {...P} strokeWidth="1.4"/><line x1="16" y1="8" x2="16" y2="5" {...P} strokeWidth="1.4"/></>,
    },
    ocean: {
      energized: <><path d="M4 20 Q10 10 16 16 Q22 22 28 12" {...P} strokeWidth="2.2"/><path d="M4 26 Q10 18 16 22 Q22 26 28 18" {...P} opacity=".4"/></>,
      focused: <><path d="M4 16 Q10 10 16 16 Q22 22 28 16" {...P} strokeWidth="2"/></>,
      calm: <><circle cx="16" cy="16" r="4" {...P} opacity=".6"/><circle cx="16" cy="16" r="8" {...P} opacity=".35"/><circle cx="16" cy="16" r="12" {...P} opacity=".15"/></>,
      tired: <><path d="M4 18 Q10 15 16 17 Q22 19 28 17" {...P} opacity=".5"/><path d="M4 22 Q10 20 16 21 Q22 22 28 21" {...P} opacity=".3"/></>,
      stressed: <><path d="M4 14 L8 10 L12 16 L16 8 L20 18 L24 10 L28 16" {...P} strokeWidth="2"/></>,
      neutral: <><path d="M16 4 Q10 8 10 16 Q10 24 16 28 Q14 20 14 16 Q14 10 16 4" {...P}/><path d="M16 4 Q22 8 22 16 Q22 24 16 28" {...P} opacity=".5"/></>,
    },
    mountain: {
      energized: <><path d="M6 26 L16 8 L26 26" {...P}/><circle cx="16" cy="6" r="3" {...P} opacity=".5"/><line x1="16" y1="3" x2="16" y2="1" {...P} strokeWidth="1" opacity=".3"/><line x1="13" y1="4" x2="11" y2="2" {...P} strokeWidth="1" opacity=".3"/><line x1="19" y1="4" x2="21" y2="2" {...P} strokeWidth="1" opacity=".3"/></>,
      focused: <><path d="M16 4 L24 16 L20 16 L26 28 L6 28 L12 16 L8 16Z" {...P}/></>,
      calm: <><path d="M6 20 Q10 14 14 16 Q18 18 22 14 Q26 10 28 16" {...P} strokeWidth="2"/><path d="M4 24 Q8 20 12 22 Q16 24 20 20 Q24 16 28 20" {...P} opacity=".3"/></>,
      tired: <><path d="M8 26 L16 12 L24 26" {...P}/><line x1="6" y1="18" x2="26" y2="18" {...P} opacity=".3" strokeWidth="1"/><line x1="4" y1="22" x2="28" y2="22" {...P} opacity=".2" strokeWidth="1"/></>,
      stressed: <><path d="M8 28 L16 8 L24 28" {...P}/><path d="M13 20 L15 14 L19 22 L17 16" {...P} strokeWidth="1.2" opacity=".6"/></>,
      neutral: <><ellipse cx="16" cy="18" rx="8" ry="6" {...P}/></>,
    },
    desert: {
      energized: <><circle cx="16" cy="16" r="5" {...P} strokeWidth="2"/><line x1="16" y1="4" x2="16" y2="8" {...P} strokeWidth="1.5"/><line x1="16" y1="24" x2="16" y2="28" {...P} strokeWidth="1.5"/><line x1="4" y1="16" x2="8" y2="16" {...P} strokeWidth="1.5"/><line x1="24" y1="16" x2="28" y2="16" {...P} strokeWidth="1.5"/><line x1="8" y1="8" x2="10.5" y2="10.5" {...P} strokeWidth="1.2" opacity=".5"/><line x1="21.5" y1="21.5" x2="24" y2="24" {...P} strokeWidth="1.2" opacity=".5"/></>,
      focused: <><line x1="16" y1="28" x2="16" y2="10" {...P} strokeWidth="2.5"/><path d="M16 18 Q12 18 12 14 Q12 10 16 10" {...P} strokeWidth="1.5"/><path d="M16 18 Q20 18 20 14 Q20 10 16 10" {...P} strokeWidth="1.5"/><circle cx="16" cy="6" r="2.5" {...P} strokeWidth="1.5"/><circle cx="16" cy="6" r="1" {...F} opacity=".3"/></>,
      calm: <><path d="M2 22 Q8 16 16 20 Q24 24 30 18" {...P} strokeWidth="2"/></>,
      tired: <><path d="M4 22 L28 22" {...P} strokeWidth="1" opacity=".4"/><path d="M10 22 A6 6 0 0 1 22 22" {...P} strokeWidth="2"/></>,
      stressed: <><path d="M6 10 Q10 14 8 20 Q12 16 14 24" {...P} strokeWidth="1.5" opacity=".6"/><path d="M14 8 Q18 14 16 20 Q20 16 22 26" {...P} strokeWidth="1.5" opacity=".5"/><path d="M22 10 Q26 16 24 22" {...P} strokeWidth="1.5" opacity=".4"/></>,
      neutral: <><ellipse cx="16" cy="24" rx="7" ry="4" {...P}/><ellipse cx="16" cy="18" rx="5" ry="3" {...P} opacity=".7"/><ellipse cx="16" cy="13" rx="3.5" ry="2.5" {...P} opacity=".4"/></>,
    },
  };
  return <svg viewBox="0 0 32 32" width={size} height={size} style={{ display:"block" }}>{icons[themeId]?.[mood]}</svg>;
};
