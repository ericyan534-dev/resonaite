/**
 * One fragment shader draws the four worlds. Every moving part is driven by
 * the app's state, set from LivingScene each frame:
 *   uPhase, uSwell   the water (or sand) follows the pulse: its height is the
 *                    band swing the engine applies, its rhythm a quarter of
 *                    the pulse rate so the eye can follow it
 *   uWindPhase,uWind the canopy, grass and mist move with the brain signal
 *   uLight           light in the air rises with the music's level
 *   uMist            the view clouds over when a headset loses contact
 *   uTop..uBody      the sky follows the clock and the session mode
 * Nothing else moves.
 */
export const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAGMENT = `
precision mediump float;
uniform vec2 uRes;
uniform float uWorld;
uniform vec3 uTop, uHorizon, uBodyColor, uFar, uMid, uNear, uAccent, uWater;
uniform vec2 uBody;
uniform float uDaylight, uSwell, uPhase, uWind, uWindPhase, uLight, uMist, uHorizonY;

float hash(float n) { return fract(sin(n) * 43758.5453123); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(float x) { float i = floor(x); float f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
float fbm(float x) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(x); x *= 2.03; a *= 0.5; } return v; }

// Height of a land layer at x for the open worlds (ocean, mountain, desert); k is 0 far, 1 mid, 2 near.
float ridge(float x, float k) {
  float s = 13.0 + k * 31.0;
  if (uWorld < 1.5) {
    // Ocean: low headlands far away, open water near.
    if (k < 0.5) return 0.09 * pow(fbm(x * 1.2 + s), 2.2);
    // A near headland on the left, falling to the sea.
    return k < 1.5 && x < 0.5 ? 0.16 * smoothstep(0.5, 0.0, x) * (0.7 + 0.3 * fbm(x * 6.0 + s)) - 0.03 : -1.0;
  } else if (uWorld < 2.5) {
    // Mountain: ridged peaks, sharper and taller far away.
    float r = 1.0 - abs(2.0 * fbm(x * (1.6 + k * 1.2) + s) - 1.0);
    return (0.06 + 0.26 * (1.0 - k * 0.45)) * pow(r, 2.0);
  }
  // Desert: long dunes.
  return 0.02 + 0.05 * (0.5 + 0.5 * sin(x * (3.0 + k * 2.0) + s)) + 0.02 * fbm(x * 3.0 + s);
}

// Forest: a stand of firs on a rolling bank. Each tree is tiered, its tip bending with the wind.
float firs(float x, float y, float k, float sway) {
  float s = 7.0 + k * 19.0;
  float density = 26.0 - k * 7.0;
  float cx = x * density;
  float id0 = floor(cx);
  float cover = 0.0;
  for (int j = -1; j <= 1; j++) {
    float id = id0 + float(j);
    float H = (0.035 + 0.055 * hash(id * 1.3 + s)) * (1.0 + k * 0.6);
    float t = y / H;
    if (t > 0.0 && t < 1.0) {
      float center = id + 0.5 + (hash(id + s) - 0.5) * 0.7 + sway * t * t * density;
      float W = 0.38 + 0.3 * hash(id * 2.1 + s);
      float hw = W * (1.0 - t) * (0.7 + 0.3 * fract(t * (5.0 + 2.0 * hash(id * 3.7)) + hash(id)));
      float aa = 0.015 + 0.02 * k;
      cover = max(cover, smoothstep(hw + aa, hw - aa, abs(cx - center)));
    }
  }
  return cover;
}

// Everything above the water line: sky, stars, sun or moon, land, light shafts.
vec3 above(float x, float y, float aspect, float hy, vec2 bp) {
  float sky = clamp((y - hy) / (1.0 - hy), 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(sky, 0.8));

  // Stars when it is dark (still: they mark the hour, not the music).
  float night = 1.0 - smoothstep(0.0, 0.35, uDaylight);
  vec2 sp = floor(vec2(x, y) * 260.0);
  col += vec3(step(0.997, hash2(sp)) * night * smoothstep(hy + 0.1, 1.0, y) * 0.8);

  // Sun or moon: a bright disc in a soft halo that widens with the music's level.
  float d = length(vec2(x, y) - bp);
  col = mix(col, uBodyColor, smoothstep(0.024, 0.02, d));
  col += uBodyColor * exp(-d * (10.0 - 3.0 * uLight)) * (0.22 + 0.25 * uLight);

  // Land, far to near; far layers take on the haze of the horizon.
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float base = hy + 0.035 - k * 0.018;
    float sway = (0.0015 + 0.006 * uWind) * sin(uWindPhase * (1.0 + 0.25 * k) + x * (3.0 + k));
    float cover;
    float rim;
    if (uWorld < 0.5) {
      float bank = base + 0.025 * fbm(x * 2.5 + k * 5.0) - 0.012;
      cover = max(smoothstep(bank + 0.002, bank - 0.002, y), firs(x, y - bank, k, sway));
      rim = firs(x, y - bank - 0.006, k, sway);
      rim = cover * (1.0 - rim);
    } else {
      float h = base + ridge(x + sway * 3.0, k) * (1.0 - k * 0.25);
      if (h < base - 0.5) continue;
      cover = smoothstep(h + 0.002, h - 0.002, y);
      rim = cover * smoothstep(h - 0.01, h, y);
    }
    vec3 lc = i == 0 ? mix(uFar, uHorizon, 0.5) : i == 1 ? mix(uMid, uHorizon, 0.18) : uNear;
    lc *= 0.55 + 0.55 * uDaylight;
    lc += uBodyColor * rim * (0.08 + 0.12 * uDaylight);
    col = mix(col, lc, cover);
    // Haze settles between the rows.
    float haze = exp(-max(0.0, y - hy) * 30.0) * (0.35 - k * 0.12);
    col = mix(col, uHorizon, haze * cover);
  }

  // Shafts of light through the air, brighter with the music (forest and mountain).
  if (uWorld < 0.5 || (uWorld > 1.5 && uWorld < 2.5)) {
    float ray = pow(max(0.0, sin((x - bp.x) * 7.0 / (0.4 + bp.y - y) + 1.0)), 16.0) * smoothstep(hy, bp.y, y) * smoothstep(bp.y, hy + 0.1, y);
    col += uBodyColor * ray * 0.1 * uLight * (0.2 + uDaylight);
  }

  // Heat shimmer over the desert follows the pulse.
  if (uWorld > 2.5) {
    col = mix(col, uHorizon, 0.1 * uSwell * (0.5 + 0.5 * sin(y * 240.0 + uPhase)) * (1.0 - smoothstep(hy, hy + 0.15, y)));
  }
  return col;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  float x = uv.x * aspect;
  float y = uv.y;
  float hy = uHorizonY;
  vec2 bp = vec2(uBody.x * aspect, hy + uBody.y * (1.0 - hy));
  vec3 col;

  if (y >= hy) {
    col = above(x, y, aspect, hy, bp);
  } else {
    float depth = (hy - y) / hy;
    if (uWorld > 2.5) {
      // Sand ripples that drift with the pulse.
      float rip = sin(y * 160.0 / (0.3 + depth) + x * 6.0 + uPhase * 0.5);
      vec3 sand = mix(uMid, uFar, 0.4) * (0.5 + 0.4 * uDaylight);
      col = sand * (0.9 + 0.08 * rip * (0.3 + uSwell)) * (1.0 - depth * 0.45);
    } else {
      // The water mirrors the world above, broken by its movement.
      float wave;
      if (uWorld > 0.5 && uWorld < 1.5) {
        // Ocean swell: long lines rolling toward the viewer.
        wave = sin(y * 70.0 / (0.2 + depth) - uPhase + 2.0 * fbm(x * 2.0)) * uSwell;
      } else {
        // Pond or lake: rings spreading from the middle at the pulse.
        vec2 c = vec2(0.5 * aspect, hy * 0.45);
        float r = length((vec2(x, y) - c) * vec2(1.0, 3.2));
        wave = sin(r * 48.0 - uPhase) * exp(-r * 1.2) * uSwell;
      }
      // Wavelets travel toward the viewer at the pulse and shake the reflection by the swing.
      float lines = sin(y * 420.0 / (0.25 + depth) - uPhase * 2.0);
      float ripple = (0.002 + 0.002 * uWind) * sin(y * 400.0 / (0.3 + depth) + x * 3.0) + 0.006 * uSwell * lines * (0.3 + depth);
      vec3 refl = above(x + wave * 0.02 + ripple, hy + (hy - y) * 1.1 + wave * 0.012, aspect, hy, bp);
      col = mix(refl * 0.78, uWater * (0.5 + 0.5 * uDaylight), 0.25 + depth * 0.45);
      // Light catches the crest of each ring.
      col += mix(uBodyColor, uAccent, 0.5) * smoothstep(0.75, 1.0, wave / max(uSwell, 0.001)) * min(uSwell, 1.2) * 0.3 * (1.0 - depth * 0.5);
      col *= 1.0 - depth * 0.35;
    }
  }

  // Mist over the land: some by nature, more when the headset loses contact.
  float baseMist = uWorld > 1.5 && uWorld < 2.5 ? 0.3 : 0.12;
  float mistBand = exp(-abs(y - hy) * 12.0);
  col = mix(col, uHorizon * 1.05, clamp((baseMist + 0.6 * uMist) * mistBand + 0.4 * uMist, 0.0, 0.85));

  col *= 0.86 + 0.14 * smoothstep(0.0, 0.25, y);
  gl_FragColor = vec4(col, 1.0);
}
`;
