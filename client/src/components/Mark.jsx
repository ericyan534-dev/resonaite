/** The Resonaite leaf mark (from the original brand files), drawn flat. */
export function Mark({ size = 32, leaf = '#2D6A4F', wave = '#B7E4C7' }) {
  return (
    <svg width={size} height={size} viewBox="16 12 112 112" aria-hidden="true">
      <g transform="translate(0 20)">
        <path d="M60 70Q20 40 40 15Q55-5 75 10Q95 25 85 50Q100 30 110 45Q125 65 100 85Q85 100 65 95Q45 100 35 85Z" fill={leaf} />
        <path d="M50 55Q60 45 70 55Q80 65 90 55" stroke={wave} strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M45 70Q58 56 70 70Q82 84 95 70" stroke={wave} strokeWidth="3.5" fill="none" strokeLinecap="round" />
        <path d="M50 85Q60 75 70 85Q80 95 90 85" stroke={wave} strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
      <circle cx="70" cy="90" r="4" fill={wave} />
    </svg>
  );
}
