/** Scope colours from the app theme (kept apart so the first paint does not load the scopes). */
const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function paletteFor(theme) {
  const [r, g, b] = hexToRgb(theme.colors.accent);
  const [tr, tg, tb] = hexToRgb(theme.colors.text.startsWith('#') ? theme.colors.text : '#e8f5e9');
  return {
    bg: theme.colors.bg1,
    grid: `rgba(${r},${g},${b},0.10)`,
    axis: `rgba(${r},${g},${b},0.25)`,
    label: `rgba(${tr},${tg},${tb},0.75)`,
    trace: theme.colors.accent,
    traceFill: `rgba(${r},${g},${b},0.16)`,
    dim: `rgba(${tr},${tg},${tb},0.35)`,
    marker: '#f0c674',
    alert: '#ff8a70',
  };
}

