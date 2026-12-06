/** The four colour worlds of the app. Forest is the default and matches the Resonaite mark. */
const PARTICLE_ALT = 'rgba(255,255,255,0.6)';

export const THEMES = {
  forest: {
    id: "forest", name: "Fir Lake",
    description: "A still lake ringed with firs.",
    short: "Forest",
    colors: {
      bg1: "#060f08", bg2: "#0f2318", bg3: "#1B4332", bg4: "#2D6A4F",
      accent: "#95D5B2", accentSoft: "#52B788", glow: "#52B788",
      text: "#e8f5e9", textDim: "rgba(232,245,233,0.74)", textMuted: "rgba(232,245,233,0.6)",
      glass: "rgba(27,67,50,0.36)", glassBorder: "rgba(149,213,178,0.12)", glassHover: "rgba(27,67,50,0.35)",
      particleAlt: PARTICLE_ALT, cardBg: "rgba(45,106,79,0.18)",
    },
    gradientAngle: 140, cardRadius: 20,
    bgArt: "M0,380 Q80,340 160,360 Q280,390 400,350 Q520,310 600,340 Q700,370 800,330 Q900,290 1000,320 L1000,400 L0,400Z",
  },
  ocean: {
    id: "ocean", name: "Headland",
    description: "Cliffs, a sea stack and open water.",
    short: "Ocean",
    colors: {
      bg1: "#060a14", bg2: "#0d1b2a", bg3: "#1b3050", bg4: "#264773",
      accent: "#a8dadc", accentSoft: "#457b9d", glow: "#457b9d",
      text: "#e0f0ff", textDim: "rgba(224,240,255,0.74)", textMuted: "rgba(224,240,255,0.6)",
      glass: "rgba(13,27,42,0.39)", glassBorder: "rgba(168,218,220,0.1)", glassHover: "rgba(13,27,42,0.38)",
      particleAlt: PARTICLE_ALT, cardBg: "rgba(38,71,115,0.2)",
    },
    gradientAngle: 175, cardRadius: 24,
    bgArt: "M0,360 Q100,330 200,355 Q350,385 450,345 Q550,305 650,350 Q750,395 850,340 Q950,285 1000,350 L1000,400 L0,400Z",
  },
  mountain: {
    id: "mountain", name: "Snow Lake",
    description: "Snow peaks above a mountain lake.",
    short: "Mountain",
    colors: {
      bg1: "#0a0c14", bg2: "#151825", bg3: "#232840", bg4: "#353b5c",
      accent: "#b8c4d8", accentSoft: "#7886a0", glow: "#7886a0",
      text: "#e8eaf0", textDim: "rgba(232,234,240,0.74)", textMuted: "rgba(232,234,240,0.6)",
      glass: "rgba(26,29,46,0.42)", glassBorder: "rgba(184,196,216,0.08)", glassHover: "rgba(26,29,46,0.42)",
      particleAlt: PARTICLE_ALT, cardBg: "rgba(53,59,92,0.22)",
    },
    gradientAngle: 160, cardRadius: 14,
    bgArt: "M0,370 L100,320 L200,350 L350,280 L450,310 L550,260 L650,300 L750,250 L850,290 L950,270 L1000,310 L1000,400 L0,400Z",
  },
  desert: {
    id: "desert", name: "Dunes",
    description: "Long dunes and flat-topped mesas.",
    short: "Desert",
    colors: {
      bg1: "#120a05", bg2: "#241408", bg3: "#402010", bg4: "#5c3a28",
      accent: "#f4c474", accentSoft: "#d4956a", glow: "#d4956a",
      text: "#fef0e0", textDim: "rgba(254,240,224,0.74)", textMuted: "rgba(254,240,224,0.6)",
      glass: "rgba(45,24,16,0.39)", glassBorder: "rgba(244,196,116,0.1)", glassHover: "rgba(45,24,16,0.38)",
      particleAlt: PARTICLE_ALT, cardBg: "rgba(92,58,40,0.22)",
    },
    gradientAngle: 195, cardRadius: 18,
    bgArt: "M0,365 Q120,345 250,370 Q400,395 500,355 Q600,315 700,355 Q800,395 900,340 Q1000,300 1000,360 L1000,400 L0,400Z",
  },
};

export const MOODS = ["energized","focused","calm","tired","stressed","neutral"];
