/**
 * One fragment shader paints the four worlds. The picture is built the way
 * the eye reads a landscape: a sky that brightens toward the sun and the
 * horizon, thin cloud lit from the sun's side, then rows of land that lose
 * contrast and take on the colour of the air with distance, mist lying in
 * the hollows between rows, and water that mirrors all of it, more
 * strongly toward the horizon, broken by its own movement.
 *
 * Every moving part is driven by the app's state, set from LivingScene:
 *   uPhase, uSwell   the water (or the heat over sand) follows the pulse:
 *                    its height is the band swing the engine applies, its
 *                    rhythm a quarter of the pulse rate so the eye can follow
 *   uWindPhase,uWind trees, grass and cloud move with the brain signal
 *   uLight           light in the air and on the water rises with the level
 *   uMist            the view clouds over when a headset loses contact
 *   uTop..uBody      the sky follows the clock, the mode and the world
 * Nothing else moves.
 *
 * HQ is defined for the full picture; the low setting drops cloud, uses
 * fewer noise octaves and one reflection sample.
 */
export const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const BODY = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uWorld;
uniform vec3 uTop, uHorizon, uBodyColor, uFar, uMid, uNear, uAccent, uWater, uGlow;
uniform vec2 uBody;
uniform float uDaylight, uWarmth, uSwell, uPhase, uWind, uWindPhase, uLight, uMist, uHorizonY, uPan, uGrowth;

#ifdef HQ
#define OCT 5
#else
#define OCT 3
#endif

float PX;
float ASP;
float XS; // position across the screen, 0..1, which the camera's pan does not move

// 1 below an edge, 0 above it, with a soft step of width w.
float below(float edge, float w, float v) { return 1.0 - smoothstep(edge - w, edge + w, v); }

float hash(float n) { return fract(sin(n) * 43758.5453123); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(float x) { float i = floor(x); float f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
float noise2(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(float x) { float v = 0.0; float a = 0.5; for (int i = 0; i < OCT; i++) { v += a * noise(x); x *= 2.03; a *= 0.5; } return v; }
float fbm2(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < OCT; i++) { v += a * noise2(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
float ridged(float x) { float v = 0.0; float a = 0.55; for (int i = 0; i < OCT; i++) { float n = 1.0 - abs(2.0 * noise(x) - 1.0); v += a * n * n; x *= 2.07; a *= 0.48; } return v; }

// A stand of firs: tiered, every tree a different height and width, the tiers ragged,
// the tips bent by the wind. Returns coverage; y is height above the stand's ground.
float firs(float x, float y, float density, float hmin, float hvar, float sway, float seed, float aspect, float sides) {
  float cx = x * density;
  float id0 = floor(cx);
  float cover = 0.0;
  float aa = density * PX * 1.2;
  for (int j = -1; j <= 1; j++) {
    float id = id0 + float(j);
    float r1 = hash(id * 1.13 + seed);
    float r2 = hash(id * 2.71 + seed);
    float r3 = hash(id * 3.97 + seed);
    float H = hmin + hvar * r1 * r1;
    float cxw = ((id + 0.5) / density - uPan) / aspect;
    // On the near bank, trees stand only toward the edges, thinning toward the open water.
    // The near bank: trees toward the edges, and more of them, reaching inward, as listening time grows.
    if (sides > 0.5) H *= clamp(max(1.0 - smoothstep(0.08 + 0.14 * uGrowth, 0.3 + 0.16 * uGrowth, cxw), smoothstep(0.72 - 0.16 * uGrowth, 0.94 - 0.12 * uGrowth, cxw)) * 1.2 - 0.2 * r3, 0.0, 1.0);
    float t = y / max(H, 0.0001);
    if (H > 0.01 && t > -0.02 && t < 1.0) {
      float center = id + 0.5 + (r2 - 0.5) * 0.9 + sway * t * t * density;
      float W = (0.24 + 0.42 * r3) * (sides > 0.5 ? 1.7 : 1.0);
      // Whorls of branches that droop at their tips, ragged and different on each side,
      // thinning to a narrow leader at the top.
      float side = sign(cx - center);
      float tiers = 7.0 + 6.0 * r2;
      float ph = t * tiers + r1 * 3.0 + 0.6 * noise(t * 9.0 + id * 5.0 + side * 11.0);
      float droop = pow(fract(ph), 0.55);
      float body = pow(1.0 - t, 0.7 + 0.6 * r2);
      float ragged = sides > 0.5 ? 0.9 + 0.16 * noise(t * 13.0 + id * 13.0 + side * 29.0) : 0.86 + 0.26 * noise(t * 32.0 + id * 13.0 + side * 29.0);
      float hw = W * body * (0.55 + 0.45 * droop) * ragged;
      hw = max(hw, t < 0.08 ? 0.035 : 0.0);
      cover = max(cover, below(hw, aa, abs(cx - center)));
    }
  }
  return cover;
}

// Broad-leaved crowns for the near bank: rounded, lumpy, overlapping.
float crowns(float x, float y, float density, float hmin, float hvar, float sway, float seed) {
  float cx = x * density;
  float id0 = floor(cx);
  float cover = 0.0;
  float aa = density * PX * 1.5;
  for (int j = -1; j <= 1; j++) {
    float id = id0 + float(j);
    float r1 = hash(id * 1.7 + seed);
    float r2 = hash(id * 2.3 + seed);
    float H = hmin + hvar * r1;
    float center = id + 0.5 + (r2 - 0.5) * 0.6 + sway * density * 0.6;
    float yy = (y - H * 0.55) / (H * 0.5);
    float xx = (cx - center) / (0.75 + 0.3 * r2);
    float lump = 0.12 * noise2(vec2(cx * 3.0, y / H * 6.0) + id);
    float d = length(vec2(xx, yy * 1.1)) - 1.0 + lump;
    float c = below(0.0, aa, d);
    float trunk = step(abs(cx - center), 0.05) * step(0.0, y) * step(y, H * 0.3);
    cover = max(cover, max(c, trunk));
  }
  return cover;
}

// Height of a row of land above its ground, for the open worlds.
float landHeight(float x, float k) {
  float s = 11.0 + k * 29.0;
  if (uWorld < 1.5) {
    // Coast: a low island far out, a headland on the left, cliffs on the right close by.
    float xn = XS;
    // Far capes receding on the right, a rounded headland on the left,
    // a high cliff close by on the right, and a sea stack off its foot.
    if (k < 0.5) return 0.055 * smoothstep(0.42, 0.72, xn) * (0.75 + 0.25 * fbm(x * 3.0 + s)) - 0.002;
    if (k < 1.5) return 0.15 * pow(1.0 - smoothstep(0.0, 0.42, xn), 1.3) * (0.85 + 0.15 * fbm(x * 5.0 + s)) - 0.002;
    if (k < 2.5) return 0.27 * smoothstep(0.76, 0.86, xn) * (0.88 + 0.12 * fbm(x * 4.0 + s)) - 0.002;
    return 0.09 * exp(-pow((xn - 0.69) / 0.022, 4.0)) * (0.9 + 0.1 * noise(x * 60.0)) - 0.002;
  } else if (uWorld < 2.5) {
    // Mountains: high ridged peaks far away, a darker wooded ridge, then foothills.
    // A pale far range, the main snow massif, a dark wooded ridge, and low foothills.
    if (k < 0.5) return 0.05 + 0.18 * ridged(x * 1.9 + s);
    if (k < 1.5) return 0.06 + 0.32 * ridged(x * 1.15 + s) * smoothstep(0.0, 0.45, fbm(x * 0.5 + s));
    if (k < 2.5) return 0.03 + 0.1 * ridged(x * 2.6 + s);
    return 0.012 + 0.03 * fbm(x * 3.0 + s);
  }
  // Desert: flat-topped mesas far away, then long dunes with sharp crests.
  if (k < 0.5) return 0.008 + 0.055 * smoothstep(0.53, 0.58, fbm(x * 2.2 + s)) * (0.92 + 0.08 * noise(x * 40.0));
  float f = 0.45 + k * 0.32;
  float xs = x * f + s + 0.35 * fbm(x * 0.7 + s);
  float u = fract(xs);
  float profile = u < 0.8 ? pow(smoothstep(0.0, 0.8, u), 1.3) : 1.0 - smoothstep(0.8, 1.0, u) * 0.85;
  return (0.018 + 0.028 * k) * profile * (0.45 + 0.55 * noise(floor(xs) * 3.1)) + 0.006 * fbm(x * 4.0 + s);
}

// Which side of a dune or peak faces the sun: +1 lit, -1 in shadow.
float facing(float x, float k, vec2 bp) {
  // Wide enough that only the big faces count: fine crests would stripe the slope.
  float e = 0.04;
  float dh = (landHeight(x + e, k) - landHeight(x - e, k)) * 0.6 + (landHeight(x + e * 0.5, k) - landHeight(x - e * 0.5, k)) * 0.8;
  float side = (bp.x - x) / (abs(bp.x - x) + 0.25);
  return clamp(-dh / e * side * 0.8, -1.0, 1.0);
}

vec3 airColor(float x, float y, vec2 bp) {
  // The colour of the air at the horizon, brighter and warmer toward the sun.
  float toward = exp(-abs(x - bp.x) * 1.4);
  return uHorizon + uGlow * toward * (0.35 + 0.65 * uWarmth);
}

// Everything above the water line.
vec3 above(float xIn, float y, float aspect, float hy, vec2 bp, bool reflected) {
  float x = xIn;
  float sky = clamp((y - hy) / (1.0 - hy), 0.0, 1.0);
  vec3 air = airColor(x, y, bp);
  vec3 col = mix(air, uTop, pow(sky, 0.65));

  // Scattering: a tight halo, a broad glow, and a warm band along the horizon under the sun.
  float d = length(vec2(x, y) - bp);
  // The sun is larger and warmer than the moon; the moon is small and cool with a tight halo.
  float sunUp = step(0.001, uDaylight + uWarmth);
  float R = mix(0.016, 0.023, sunUp);
  col += uGlow * (exp(-d * 14.0) * 0.45 + exp(-d * 3.2) * 0.22) * (0.6 + 0.4 * uLight);
  col += uBodyColor * exp(-max(0.0, d - R) * mix(60.0, 34.0, sunUp)) * mix(0.35, 0.5, sunUp);
  col += uGlow * exp(-max(0.0, y - hy) * 9.0) * exp(-abs(x - bp.x) * 1.1) * uWarmth * 0.45;

  // Stars, only in the dark and fading into the horizon's glow; they mark the hour, not the music.
  float night = 1.0 - smoothstep(0.0, 0.3, uDaylight);
  if (night > 0.01 && !reflected) {
    vec2 g = vec2(x - uPan, y) * 180.0;
    vec2 cell = floor(g);
    float h = hash2(cell);
    float sd = length(fract(g) - 0.5 - (vec2(hash2(cell + 3.1), hash2(cell + 7.7)) - 0.5) * 0.6);
    float star = step(0.985, h) * (1.0 - smoothstep(0.0, 0.12 + 0.1 * hash2(cell + 1.3), sd));
    col += vec3(0.95, 0.97, 1.0) * star * night * smoothstep(hy + 0.08, hy + 0.5, y) * (0.5 + 0.5 * h);
  }

  // The sun or the moon.
  // A luminous body: a bright core that falls off toward the limb, never a flat disc.
  float disc = below(R, 0.0022, d);
  float limb = 1.0 - 0.3 * pow(clamp(d / R, 0.0, 1.0), 2.0);
  vec3 core = min(vec3(1.0), uBodyColor * 1.35 + 0.2) * limb;
  if (!reflected) col = mix(col, max(col, core), disc);

#ifdef HQ
  // Thin cloud, a few streaks high up, lit on the side toward the sun; it drifts with the signal's wind.
  float band = smoothstep(hy + 0.12, hy + 0.35, y) * (1.0 - smoothstep(0.82, 1.0, y));
  if (band > 0.0) {
    vec2 cp = vec2((x - uPan * 0.85) * 1.1 + uWindPhase * 0.01, y * 7.0);
    float c = fbm2(cp) * 0.75 + fbm2(cp * 2.3 + 4.0) * 0.25;
    float cov = smoothstep(0.55, 0.78, c) * band * 0.55;
    float lit = exp(-abs(x - bp.x) * 0.9) * (0.4 + 0.6 * uWarmth) + 0.25 * uDaylight;
    vec3 cc = mix(uTop * 0.85 + 0.05, uGlow + uBodyColor * 0.3, clamp(lit, 0.0, 1.0));
    cc = mix(cc, uTop * 0.6, night * 0.6);
    col = mix(col, cc, cov);
  }
#endif

  // Rows of land, far to near. Each row is lit by the day, rimmed toward the sun,
  // and veiled by the air in proportion to its distance.
  float lightLevel = 0.46 + 0.54 * uDaylight;
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    // Far rows move less than near ones as the view travels: parallax.
    float x = xIn - uPan * (i == 0 ? 0.75 : i == 1 ? 0.5 : i == 2 ? 0.25 : 0.0);
    float haze = i == 0 ? 0.68 : i == 1 ? 0.46 : i == 2 ? 0.24 : 0.06;
    if (uWorld > 1.5 && uWorld < 2.5) haze = i == 0 ? 0.74 : i == 1 ? 0.34 : i == 2 ? 0.2 : 0.06;
    if (uWorld > 0.5 && uWorld < 1.5) haze = i == 0 ? 0.62 : i == 1 ? 0.36 : i == 2 ? 0.12 : 0.1;
    float base = hy + (i == 0 ? 0.045 : i == 1 ? 0.028 : i == 2 ? 0.012 : 0.0);
    float sway = (0.0015 + 0.007 * uWind) * sin(uWindPhase * (1.0 + 0.25 * k) + x * (3.0 + k)) * (0.4 + k * 0.4);
    float cover = 0.0;
    float rim = 0.0;
    float shade = 0.0;
    vec3 lc = i == 0 ? uFar : i == 1 ? mix(uFar, uMid, 0.6) : i == 2 ? uMid : uNear;

    if (uWorld < 0.5) {
      lc += vec3(0.045, 0.069, 0.083) * night * (1.0 - k / 3.0);
      // Forest: a far wooded ridge, two stands of fir, and broad-leaved trees framing the near bank.
      float ground = base + 0.018 * fbm(x * 2.2 + k * 5.0) - 0.008;
      float bank = below(ground, PX, y);
      float trees;
      if (i == 0) trees = below(0.0, PX, y - ground - 0.03 - 0.05 * fbm(x * 3.0) - 0.012 * noise(x * 90.0));
      else if (i == 1) trees = firs(x, y - ground, 34.0, 0.035, 0.05, sway, 3.0, aspect, 0.0);
      else if (i == 2) trees = firs(x, y - ground, 16.0, 0.06, 0.11, sway, 9.0, aspect, 0.0);
      else trees = firs(x, y - ground, 7.0, 0.2, 0.3, sway, 17.0, aspect, 1.0);
      cover = max(bank, trees);
      // The edge of each tree catches light from the sun's side.
      float off = sign(bp.x - x) * 0.004;
      float behind = i == 1 ? firs(x - off, y - ground, 34.0, 0.035, 0.05, sway, 3.0, aspect, 0.0) : i == 2 ? firs(x - off, y - ground, 16.0, 0.06, 0.11, sway, 9.0, aspect, 0.0) : cover;
      rim = cover * (1.0 - behind);
    } else {
      if (uWorld > 0.5 && uWorld < 1.5) base = hy;
      float h = landHeight(x + sway * 2.0, k);
      if (h < 0.0) continue;
      float top = base + h;
      cover = below(top, PX, y) * step(hy - 0.001, y) * smoothstep(0.0, 0.004, h);
      rim = cover * smoothstep(top - 0.006, top, y);
      if (uWorld > 0.5 && uWorld < 1.5 && i == 2) {
        // Cliff face: strata and cracks, a green cap of turf along the top.
        lc *= 0.9 + 0.14 * (noise2(vec2(x * 40.0, y * 30.0)) - 0.5) + 0.08 * (noise2(vec2(x * 7.0, y * 5.0)) - 0.5);
        lc = mix(lc, uAccent * 0.45, smoothstep(top - 0.012, top - 0.004, y) * 0.8);
      }
      if (uWorld > 1.5 && uWorld < 2.5) {
        // Light falls on the faces turned to the sun near the crests; lower down,
        // gullies run down the rock.
        float gully = noise2(vec2(x * 38.0, y * 26.0)) * 0.6 + noise2(vec2(x * 9.0 - y * 6.0, y * 14.0)) * 0.4;
        lc = mix(lc, vec3(0.3, 0.34, 0.42), 0.55);
        shade = (i == 1 ? 0.5 * smoothstep(base, top, y) - 0.15 : 0.0) + 0.22 * (gully - 0.5);
        if (i <= 1) {
          // Snow above a ragged line, blue in shadow and warm where the sun reaches it.
          // Snow lies only high up, its lower edge ragged and pulled down along the gullies.
          float snowLine = base + (i == 1 ? 0.2 : 0.15) + 0.03 * noise(x * 25.0) - 0.035 * gully;
          float snow = smoothstep(snowLine - 0.004, snowLine + 0.004, y);
          vec3 snowCol = mix(uTop * 0.75 + 0.1, vec3(0.93, 0.94, 0.96) * (0.55 + 0.4 * uDaylight) + uGlow * 0.3, clamp(0.5 + 0.6 * shade, 0.0, 1.0));
          lc = mix(lc, snowCol, snow * (i == 1 ? 0.95 : 0.5));
        }
        if (i == 2) cover = max(cover, firs(x, y - top + 0.004, 30.0, 0.012, 0.022, sway, 5.0, aspect, 0.0) * step(hy, y));
      }
      if (uWorld > 2.5) {
        // Sand takes the warm light; the slip faces turned away fall into shadow.
        lc = mix(lc, vec3(0.78, 0.55, 0.36), 0.45);
        if (i > 0) shade = facing(x, k, bp);
      }
    }
    lc *= lightLevel * (1.0 + (uWorld > 2.5 ? 0.5 : 0.3) * shade);
    // Darker toward the foot of each row, where less sky reaches.
    lc *= 0.82 + 0.18 * smoothstep(base, base + 0.05, y);
    lc += uGlow * rim * (0.12 + 0.3 * uWarmth + 0.3 * (1.0 - uDaylight)) * (1.0 - haze);
    vec3 veiled = mix(lc, airColor(x, y, bp), haze);
    // Mist lies in the hollow at the foot of each row.
    float hollow = exp(-max(0.0, y - base) * 38.0) * (0.25 + 0.5 * fbm2(vec2(x * 3.0 + uWindPhase * 0.02, k)));
    veiled = mix(veiled, airColor(x, y, bp) * 1.04, clamp(hollow * (0.5 + uMist), 0.0, 0.8));
    col = mix(col, veiled, cover);
  }

  // Heat shimmer over sand, following the pulse.
  if (uWorld > 2.5) {
    col = mix(col, air, 0.1 * uSwell * (0.5 + 0.5 * sin(y * 260.0 + uPhase)) * (1.0 - smoothstep(hy, hy + 0.12, y)));
  }
  return col;
}

void main() {
  PX = 1.0 / uRes.y;
  ASP = uRes.x / uRes.y;
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  XS = uv.x;
  float x = uv.x * aspect + uPan;
  float y = uv.y;
  float hy = uHorizonY;
  vec2 bp = vec2(uBody.x * aspect + uPan, hy + uBody.y * (1.0 - hy));
  vec3 col;

  if (y >= hy) {
    col = above(x, y, aspect, hy, bp, false);
  } else {
    float depth = (hy - y) / hy;
    if (uWorld > 2.5) {
      // Sand: wind ripples that drift with the pulse, lit on one side, darker near the viewer.
      // Open sand, then a near dune across the foreground with its crest catching the light.
      vec3 sand = mix(mix(uMid, uFar, 0.35), vec3(0.78, 0.55, 0.36), 0.45) * (0.36 + 0.55 * uDaylight) + uGlow * 0.18 * uWarmth;
      float drift = noise2(vec2(x * 2.0, y * 5.0));
      float rip = sin(y * 140.0 / (0.3 + depth) + x * 4.0 + 4.0 * noise2(vec2(x * 2.5, y * 6.0)) + uPhase * 0.5);
      col = sand * (0.9 + 0.05 * rip * smoothstep(0.2, 0.8, depth) * (0.5 + uSwell) + 0.1 * drift) * (1.0 - depth * 0.35);
      col = mix(col, airColor(x, hy, bp), 0.4 * (1.0 - smoothstep(0.0, 0.25, depth)));
      float crest = hy * (0.52 + 0.16 * sin(XS * 4.2 + 0.8) + 0.08 * fbm(x * 1.6 + 7.0));
      if (y < crest) {
        float under = (crest - y) / crest;
        float toward = (uBody.x - XS) / (abs(uBody.x - XS) + 0.25);
        float lit = 0.5 + 0.5 * cos(XS * 4.2 + 0.8) * toward;
        vec3 dune = sand * (0.72 + 0.4 * lit * (1.0 - under)) * (1.0 - under * 0.45);
        dune *= 0.94 + 0.08 * sin((y - crest) * 260.0 + x * 9.0 + 3.0 * noise2(vec2(x * 4.0, y * 9.0)));
        col = mix(dune, uGlow + sand, exp(-(crest - y) * 900.0) * (0.25 + 0.45 * uWarmth));
      }
    } else {
      float wave;
      if (uWorld > 0.5 && uWorld < 1.5) {
        // Swell rolling in toward the viewer.
        wave = sin(y * 70.0 / (0.18 + depth) - uPhase + 2.0 * fbm(x * 1.5)) * uSwell;
      } else {
        // Rings spreading across the lake at the pulse.
        vec2 c = vec2(0.5 * aspect, hy * 0.42);
        float r = length((vec2(x, y) - c) * vec2(1.0, 3.2));
        wave = sin(r * 46.0 - uPhase) * exp(-r * 1.1) * uSwell;
      }
      float lines = sin(y * 420.0 / (0.25 + depth) - uPhase * 2.0);
      float ripple = (0.0015 + 0.002 * uWind) * sin(y * 380.0 / (0.3 + depth) + x * 3.0 + 3.0 * noise(y * 60.0)) + 0.006 * uSwell * lines * (0.3 + depth);
      float ry = hy + (hy - y) * 1.05 + wave * 0.012;
      // The surface's own texture: long, flat streaks that break the mirror a little.
      float tex = noise2(vec2(x * 6.0, y * 110.0 / (0.3 + depth)));
      ripple += (tex - 0.5) * 0.006 * (0.4 + depth);
      vec3 refl = above(x + wave * 0.02 + ripple, ry, aspect, hy, bp, true) * (0.94 + 0.12 * tex);
#ifdef HQ
      // A second sample a little further down softens the mirror, as moving water does.
      refl = mix(refl, above(x - ripple * 0.7, ry + 0.006 + 0.01 * depth, aspect, hy, bp, true), 0.4);
#endif
      // Water reflects more of the sky toward the horizon and shows its own colour close by.
      float fres = 0.35 + 0.6 * pow(1.0 - depth, 3.0);
      vec3 body = uWater * (0.35 + 0.45 * uDaylight);
      col = mix(body, refl * 0.92, fres);
      // A dark line where water meets the bank.
      col *= 1.0 - 0.25 * exp(-(hy - y) * 160.0);
      // Glitter on the path under the sun or moon, brighter with the music.
      float path = exp(-abs(x - bp.x) * (6.0 + 10.0 * depth));
      float spark = smoothstep(0.82, 1.0, noise2(vec2(x * 160.0, y * 520.0 / (0.3 + depth)) + vec2(0.0, uPhase * 0.6)));
      col += uBodyColor * path * spark * (0.25 + 0.6 * uLight) * (0.6 + 0.4 * uDaylight) * (1.0 - depth * 0.6);
      // A soft path of light on the water beneath the sun or moon.
      col += uBodyColor * path * 0.1 * (1.0 - depth * 0.7);
      // Light catches the crest of each ring or swell.
      col += mix(uGlow, uAccent, 0.4) * smoothstep(0.75, 1.0, wave / max(uSwell, 0.001)) * min(uSwell, 1.2) * 0.14 * (1.0 - depth * 0.5);
      if (uWorld > 0.5 && uWorld < 1.5) {
        // Streaks on open sea, and surf breaking white at the foot of the cliff and the stack.
        col *= 0.96 + 0.08 * noise2(vec2(x * 3.0, y * 90.0 / (0.2 + depth)));
        float xn = XS;
        float rocks = smoothstep(0.75, 0.8, xn) + exp(-pow((xn - 0.69) / 0.03, 2.0));
        float surf = exp(-(hy - y) * 90.0) * rocks * (0.4 + 0.6 * noise2(vec2(x * 70.0, y * 300.0 + uPhase * 0.3)));
        col = mix(col, vec3(0.92, 0.95, 0.96) * (0.4 + 0.6 * uDaylight), clamp(surf * (0.5 + uSwell), 0.0, 0.85));
        // A shelf of wet rock in the near left, and the tide line along its edge, which the swell washes.
        float shelf = hy * (0.42 - 0.5 * smoothstep(0.0, 0.42, XS)) + 0.02 * fbm(x * 9.0);
        if (y < shelf) {
          vec3 rock = mix(uNear, uMid, 0.3) * (0.4 + 0.45 * uDaylight);
          rock *= 0.85 + 0.25 * noise2(vec2(x * 30.0, y * 22.0));
          rock += uGlow * 0.25 * exp(-(shelf - y) * 140.0);
          col = rock;
        }
        float tide = exp(-abs(y - shelf - 0.006 - 0.006 * sin(uPhase)) * 260.0) * step(XS, 0.5);
        col = mix(col, vec3(0.95, 0.97, 0.98) * (0.45 + 0.55 * uDaylight), clamp(tide * (0.35 + 0.5 * uSwell) * noise2(vec2(x * 50.0, uPhase * 0.2)), 0.0, 0.8));
      }
      col *= 1.0 - depth * 0.3;
      if (uWorld < 0.5) col += vec3(0.018, 0.035, 0.045) * (1.0 - uDaylight) * exp(-depth * 4.0);
    }
  }

  // A veil of mist over the whole view when contact is lost.
  col = mix(col, uHorizon * 1.05, clamp(0.42 * uMist * (0.6 + 0.4 * exp(-abs(y - hy) * 6.0)), 0.0, 0.6));
  // Fine grain so gradients do not band.
  col += (hash2(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

export const FRAGMENT = `#define HQ 1\n${BODY}`;
export const FRAGMENT_LOW = BODY;
