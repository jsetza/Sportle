/**
 * Richer surfaces for games drawn with the shared renderer: grain, bumps and uneven shine made by
 * maths, a sky with a sun, clouds and far hills, haze that takes the sky's colour, water, puddles,
 * soft shade under moving things and light thrown on the ground by flames. Opt-in: a game sets
 * `renderer.hooks = SurfaceLook.make(renderer)`, and only then is any of this compiled. Without
 * WebGL2 `make` gives null and the game keeps the plain look. Moods for the games are in
 * kartlook.ts and looks.ts.
 *
 * A vertex names its surface in the fourth material number (`pattern`), one of SURF. Three sorts:
 * - standing things take their pattern from where they are in the world;
 * - LAID surfaces (a road) are told where on the road they are instead: the first three material
 *   numbers are metres across, metres along and half the width, and shine comes from the surface;
 * - moving things (BODY and up) name their body too (`bodySurf`), so the pattern rides along.
 *
 * Fine detail comes from one picture made when the page loads. The card keeps smaller copies of
 * it, which is what makes detail fade with distance instead of shimmering.
 */
import { QUAD_VS } from "./renderer.ts";
import type { FrameCtx, Renderer, RenderHooks, ViewDraw } from "./renderer.ts";

type V3 = [number, number, number];
export const SURF = {
  plain: 0,
  // Standing (numbers 1–3 belong to the shared shader).
  grass: 10,
  sand: 11,
  asphalt: 12,
  rock: 13,
  wood: 14,
  leaves: 15,
  wall: 16,
  snow: 17,
  metal: 18,
  water: 19,
  cloth: 20,
  toy: 21,
  acrylic: 22,
  carpet: 23,
  brick: 24,
  turf: 25,
  felt: 26,
  canvas: 27,
  lane: 28,
  clay: 29,
  // Laid along a road.
  court: 30,
  wet: 31,
  planks: 32,
  tar: 33,
  ice: 34,
  dirt: 35,
  boards: 36,
  slabs: 37,
  glass: 38,
} as const;
export const BODY = 40;
/** Surfaces of moving things: `part` 0 paint, 1 tyre, 2 bare metal, 3 anything else (shade only). */
export const bodySurf = (part: number, body: number) => BODY + part + 4 * body;
export const MAX_BODIES = 8;

/** Where a moving thing is, for its own patterns and the shade and light it puts on the ground. */
export type Body = { x: number; y: number; z: number; h: number; tilt: number; glow: V3 };
export type Mood = {
  zenith: V3;
  horizon: V3;
  /** Colour and strength of the glow round the sun, in the sky and in the haze. */
  glow: V3;
  /** 0..1 of the sky covered. */
  clouds: number;
  cloudLit: V3;
  cloudShade: V3;
  stars: number;
  sunDisc: number;
  /** Far skyline: 0 none, 1 hills, 2 sharp peaks with snow, 3 flat-topped mesas, 4 a city. */
  ridge: number;
  ridgeHigh: number;
  ridgeCol: V3;
  /** What is thrown up from the ground on to wheels and lower bodywork. */
  dust: V3;
  dusty: number;
  /** Light from glowing barriers on a wet road: left side, right side. */
  edgeL: V3;
  edgeR: V3;
  /** Indoors: what shiny things see overhead (lamps, a lit ceiling). */
  room?: V3;
  /** Plain glossy things (figures, balls, gear) get a sheen, a bright rim and shade underneath. */
  toys?: boolean;
  /** Half length and half width of the shade under a body, when it isn't a kart. */
  foot?: [number, number];
};
/** A plain room or a flat sky: no sun disc, clouds or hills. */
export const calm = (sky: V3, more: Partial<Mood> = {}): Mood => ({
  zenith: sky, horizon: sky, glow: [0, 0, 0], clouds: 0, cloudLit: sky, cloudShade: sky, stars: 0, sunDisc: 0,
  ridge: 0, ridgeHigh: 0.1, ridgeCol: sky, dust: [0.2, 0.17, 0.12], dusty: 0, edgeL: [0, 0, 0], edgeR: [0, 0, 0], toys: true, foot: [0.02, 0.02], ...more,
});

/** Tiling detail, 512²: R broad patches, G fine grain, BA the slope of its bumps. */
function detail(n = 512) {
  const lattice = (f: number, seed: number) => {
    const a = new Float32Array(f * f);
    for (let i = 0; i < a.length; i++) {
      const s = Math.sin(i * 127.1 + seed * 311.7 + f) * 43758.5453;
      a[i] = s - Math.floor(s);
    }
    return a;
  };
  /** Add smooth noise with `f` patches across, weight `w`. */
  const add = (to: Float32Array, f: number, w: number, seed: number) => {
    const a = lattice(f, seed),
      k = f / n;
    const at = new Int32Array(n),
      next = new Int32Array(n),
      mix = new Float32Array(n);
    for (let x = 0; x < n; x++) {
      const i = Math.floor(x * k),
        g = x * k - i;
      at[x] = i;
      next[x] = (i + 1) % f;
      mix[x] = g * g * (3 - 2 * g);
    }
    for (let y = 0, o = 0; y < n; y++) {
      const r = at[y] * f,
        q = next[y] * f,
        v = mix[y];
      for (let x = 0; x < n; x++, o++) {
        const i = at[x],
          j = next[x],
          u = mix[x],
          top = a[r + i] + (a[r + j] - a[r + i]) * u,
          low = a[q + i] + (a[q + j] - a[q + i]) * u;
        to[o] += (top + (low - top) * v) * w;
      }
    }
  };
  const broad = new Float32Array(n * n),
    fine = new Float32Array(n * n),
    high = new Float32Array(n * n);
  [[4, 0.42], [8, 0.27], [16, 0.17], [32, 0.09], [64, 0.05]].forEach(([f, w], i) => add(broad, f, w, i + 1));
  [[64, 0.35], [128, 0.4], [256, 0.25]].forEach(([f, w], i) => add(fine, f, w, i + 11));
  for (const [i, [f, w]] of [[16, 0.5], [32, 0.3], [64, 0.2], [128, 0.13]].entries()) add(high, f, w, i + 21);
  const out = new Uint8Array(n * n * 4),
    byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0, o = 0; y < n; y++)
    for (let x = 0; x < n; x++, o++) {
      const right = high[y * n + ((x + 1) % n)] - high[y * n + ((x + n - 1) % n)],
        down = high[((y + 1) % n) * n + x] - high[((y + n - 1) % n) * n + x];
      out[o * 4] = byte((broad[o] - 0.5) * 1.7 + 0.5);
      out[o * 4 + 1] = byte((fine[o] - 0.5) * 1.6 + 0.5);
      out[o * 4 + 2] = byte(right * 4 + 0.5);
      out[o * 4 + 3] = byte(down * 4 + 0.5);
    }
  return out;
}

const SKY = `
uniform vec3 uZenith, uHorizon, uGlow;
// Colour of the open sky in a direction. The haze uses it too, so far things melt into what is behind them.
vec3 skyCol(vec3 d){
  float h = max(d.y, 0.0), s = max(dot(d, -uSunDir), 0.0);
  return mix(uHorizon, uZenith, 1.0 - exp(-h * 3.0)) + uGlow * (0.10 * pow(s, 3.0) + 0.30 * pow(s, 16.0)) * exp(-h * 1.1);
}
`;
const TONE = `
vec3 toned(vec3 c){ vec3 x = c * uExposure; x = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); return pow(x, vec3(1.0 / 2.2)); }
`;
const VS = `
in vec3 aPos; in vec3 aNormal; in vec3 aColor; in vec4 aMat;
uniform mat4 uVP; uniform float uMirror; uniform vec4 uBodyAt[${MAX_BODIES}]; uniform vec4 uBodyGlow[${MAX_BODIES}];
out vec3 vWorld; out vec3 vNormal; out vec3 vColor; out vec4 vMat; out vec3 vOwn; out float vDepth;
void main(){
  vWorld = aPos; vNormal = aNormal; vMat = aMat; vOwn = vec3(0.0);
  vColor = pow(max(aColor, vec3(0.0)), vec3(2.2));
  if (aMat.w > ${BODY - 0.5}) {
    int i = int(aMat.w - ${BODY - 0.5}) / 4; vec4 b = uBodyAt[i]; vec3 r = aPos - b.xyz; float c = cos(b.w), s = sin(b.w);
    vOwn = vec3(r.x * c + r.z * s, r.y, r.z * c - r.x * s);
  }
  vec3 p = aPos;
  if (uMirror > 0.5) p.y = -p.y;
  gl_Position = uVP * vec4(p, 1.0);
  vDepth = gl_Position.w;
}`;
const FS = (direct: boolean) => `
in vec3 vWorld; in vec3 vNormal; in vec3 vColor; in vec4 vMat; in vec3 vOwn; in float vDepth; out vec4 fragColor;
uniform vec3 uEye, uSunDir, uSunColor, uSkyAmb, uGroundAmb, uDust, uEdgeL, uEdgeR;
uniform vec4 uSpotPos[4]; uniform vec4 uSpotDir[4]; uniform vec4 uSpotCol[4]; uniform int uSpotCount;
uniform vec2 uFog, uFoot; uniform float uTime, uMode, uMirror, uExposure, uFine, uDusty, uToys; uniform vec3 uRoom;
uniform mat4 uLightVP; uniform float uShadowOn, uShadowTexel, uShadowSoft, uShadowBias;
uniform float uReflOn; uniform vec2 uTargetSize;
uniform sampler2DShadow uShadow; uniform sampler2D uRefl; uniform sampler2D uDetail;
uniform vec4 uBodyAt[${MAX_BODIES}]; uniform vec4 uBodyGlow[${MAX_BODIES}]; uniform int uBodies;
${SKY}${TONE}
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec4 det(vec2 p){ return texture(uDetail, p); }
/** A thin line at every whole number of x, \`w\` wide (in x), that widens instead of flickering. */
float line(float x, float w){ float f = fwidth(x), d = abs(fract(x + 0.5) - 0.5); return (1.0 - smoothstep(w * 0.5, w * 0.5 + f * 1.3, d)) * (1.0 - smoothstep(0.25, 0.8, f)); }
float shadowAt(vec3 at, vec3 n, float ndl){
  if (uShadowOn < 0.5) return 1.0;
  vec4 l = uLightVP * vec4(at + n * 0.05, 1.0);
  vec3 p = l.xyz * 0.5 + 0.5;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  vec2 e = min(p.xy, 1.0 - p.xy);
  p.z -= uShadowBias * (1.0 + 3.0 * (1.0 - ndl));
  if (uMirror > 0.5) return texture(uShadow, p);
  float s = 0.0, r = uShadowTexel * uShadowSoft;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * r, p.z));
  return mix(1.0, s / 9.0, smoothstep(0.0, 0.1, min(e.x, e.y)));
}
// The detail laid on from the three sides and blended, so no slope of a round thing stretches it
// (on Low just from the side the face looks to most).
vec4 around(float k, vec3 an){
  vec3 p = vWorld * k;
  ${
    direct
      ? "return det(an.y > max(an.x, an.z) ? p.xz : an.x > an.z ? p.zy : p.xy);"
      : "vec3 w = an * an * an; w /= w.x + w.y + w.z; return det(p.zy) * w.x + det(p.xz + 0.37) * w.y + det(p.xy + 0.71) * w.z;"
  }
}
void main(){
  if (uMirror > 0.5 && vWorld.y < -0.02) discard;
  vec3 away = vWorld - uEye; float dist = length(away); vec3 V = -away / dist;
  vec3 look = uMirror > 0.5 ? vec3(-V.x, V.y, -V.z) : -V;
  float toSun = max(dot(look, -uSunDir), 0.0), fog = smoothstep(uFog.x, uFog.y, vDepth); fog = max(fog, fog * (1.0 + 0.5 * pow(toSun, 6.0))); fog = min(fog, 1.0);
  vec3 col;
  if (uMode > 0.5) {
    col = vColor * vMat.y * (1.0 - fog);
    if (vMat.z > 0.5) { float f = abs(dot(normalize(vNormal), V)); col *= f * f; }
    ${direct ? "fragColor = vec4(toned(col), 1.0);" : "fragColor = vec4(col, 1.0);"}
    return;
  }
  // Lost in the haze: nothing of the surface shows.
  if (fog >= 1.0) { col = skyCol(normalize(vec3(look.x, max(look.y, 0.0), look.z))); ${direct ? "fragColor = vec4(toned(col), 1.0);" : "fragColor = vec4(col, 1.0);"} return; }
  vec3 N0 = normalize(vNormal), N = N0, base = vColor;
  int kind = int(vMat.w + 0.5);
  float spec = vMat.x, emit = vMat.y, refl = vMat.z, ao = 1.0, sheer = 0.0, env = spec * 0.15, cap = 0.32;
  vec2 b = vec2(0.0); // bumps, as a slope across the two directions of the face
  bool up = abs(N0.y) > 0.6;
  // Flat faces take their pattern straight on; round ones a slanted one that has no seams.
  vec3 an = abs(N0);
  vec2 q = up ? vWorld.xz : an.x > an.z ? vWorld.zy : vWorld.xy;
  vec2 slant = vec2(vWorld.x * 0.8 + vWorld.z * 0.6, vWorld.y * 0.9 + vWorld.z * 0.55 - vWorld.x * 0.45);
  vec3 light = vec3(0.0);
  if (uToys > 0.5) { if (kind == 1) kind = ${SURF.carpet}; else if (kind == 2) kind = ${SURF.acrylic}; else if (kind == 0 && spec > 0.25 && emit < 0.3) kind = ${SURF.toy}; }
  if (kind >= 30 && kind < ${BODY}) {
    float d = vMat.x, s = vMat.y, hw = vMat.z, edge = hw - abs(d);
    spec = 0.2; emit = 0.0; refl = 0.0;
    vec4 a = det(vWorld.xz * 0.31), w = det(vWorld.xz * 0.027);
    // Rubber: two dark streaky bands where everyone drives.
    float lane = exp(-pow((abs(d + 1.6 * sin(s * 0.021)) - 1.1) * 0.95, 2.0)) * smoothstep(0.25, 0.75, det(vec2(d * 0.23, s * 0.004)).r);
    if (kind == ${SURF.court}) {
      base *= (0.88 + 0.20 * a.g) * (0.84 + 0.30 * w.r) * (1.0 - 0.34 * lane); b = (det(vWorld.xz * 0.83).ba - 0.5) * 0.15; // finer and flatter than the rest, or sun makes it look like water
      spec = 0.16 + 0.22 * smoothstep(0.45, 0.7, w.r); refl = 0.10 * smoothstep(0.4, 0.7, w.r);
    } else if (kind == ${SURF.wet}) {
      // After rain: dry road is dull, puddles are flat and mirror what stands round them.
      float pud = smoothstep(0.43, 0.52, w.r * 0.7 + det(vWorld.xz * 0.09 + 3.1).r * 0.3 + 0.05 * smoothstep(2.0, 0.0, edge)), damp = smoothstep(0.30, 0.46, w.r);
      base *= (0.75 + 0.7 * a.g) * (1.0 - 0.45 * damp); b = (a.ba - 0.5) * (1.0 - pud) * (1.1 - 0.7 * damp) + pud * (det(vWorld.xz * 0.4 + uTime * vec2(0.021, 0.013)).ba - 0.5) * 0.10;
      spec = mix(0.25 + 0.25 * damp, 0.95, pud); refl = mix(0.16 + 0.22 * damp, 1.35, pud); env = mix(0.05, 0.5, pud); cap = mix(0.32, 1.4, pud);
      light += (uEdgeL * exp(-(hw + d) * 0.42) + uEdgeR * exp(-(hw - d) * 0.42)) * (0.10 + 0.25 * a.g);
    } else if (kind == ${SURF.planks}) {
      float x = s / 0.42, id = floor(x), run = floor((d + h21(vec2(id, 3.0)) * 5.0) / 3.7), tone = h21(vec2(id, run));
      vec4 g = det(vec2(d * 0.06 + tone * 7.0, s * 0.9));
      float gap = line(x, 0.07), butt = line((d + h21(vec2(id, 3.0)) * 5.0) / 3.7, 0.012), peg = 1.0 - smoothstep(0.02, 0.045, length(vec2(abs(fract((d + h21(vec2(id, 3.0)) * 5.0) / 3.7) - 0.5) * 3.7 - 1.72, (fract(x) - 0.5) * 0.42)));
      base *= (0.62 + 0.55 * tone) * (0.72 + 0.55 * g.g) * (0.85 + 0.3 * w.r) * (1.0 - 0.25 * lane); base *= 1.0 - 0.78 * max(gap, butt); base *= 1.0 - 0.5 * peg * smoothstep(30.0, 12.0, dist);
      b = vec2(0.0, (g.a - 0.5) * 0.5 + (fract(x) - 0.5) * 0.10); spec = 0.10 + 0.25 * g.r * tone;
      // Sand blown across from the beach.
      float drift = smoothstep(0.50, 0.74, w.r * 0.55 + a.r * 0.25 + 0.42 * smoothstep(3.2, 0.0, edge)); base = mix(base, vec3(0.62, 0.45, 0.25) * (0.8 + 0.4 * a.g), drift * 0.85); spec *= 1.0 - drift;
    } else if (kind == ${SURF.tar}) {
      vec2 slab = vec2(d, s) / vec2(5.2, 7.5); float patchy = step(0.80, h21(floor(slab + 0.35))), crack = smoothstep(0.022, 0.0, abs(det(vWorld.xz * 0.045 + 0.3).r - 0.5) + 0.010 * a.g) * smoothstep(0.42, 0.62, w.r);
      base *= (0.62 + 0.75 * a.g) * (0.80 + 0.36 * w.r) * (1.0 - 0.38 * lane) * (1.0 - 0.32 * patchy) * (1.0 - 0.6 * crack); b = (a.ba - 0.5) * 0.9; spec = 0.12 + 0.25 * lane + 0.12 * patchy;
    } else if (kind == ${SURF.ice}) {
      float frost = smoothstep(0.42, 0.66, w.r * 0.62 + a.r * 0.38), skate = line(det(vec2(d * 0.05, s * 0.012)).r * 26.0, 0.05), crack = smoothstep(0.014, 0.0, abs(det(vWorld.xz * 0.038).r - 0.5)) + 0.6 * smoothstep(0.010, 0.0, abs(det(vWorld.xz * 0.083 + 0.4).r - 0.47));
      vec3 clear = vec3(0.10, 0.30, 0.42) * (0.65 + 0.7 * det(vWorld.xz * 0.06 - V.xz / max(V.y, 0.25) * 0.012).r);
      base = mix(clear, vec3(0.60, 0.72, 0.80) * (0.85 + 0.25 * a.g), frost * 0.8 + 0.25 * smoothstep(1.4, 0.0, edge)); base = mix(base, vec3(0.80, 0.90, 0.96), min(1.0, crack * 0.75 + skate * 0.22));
      b = (a.ba - 0.5) * mix(0.10, 0.7, frost); spec = mix(0.95, 0.3, frost); refl = mix(0.8, 0.12, frost); env = mix(0.75, 0.12, frost); cap = 1.2;
    } else if (kind == ${SURF.dirt}) {
      float rut = exp(-pow((abs(d + 0.35 * sin(s * 0.09)) - 2.2) * 1.5, 2.0)), tread = rut * smoothstep(0.03, 0.012, fwidth(s)) * step(0.5, fract(s * 3.1 + abs(d) * 1.5));
      vec4 c = det(vWorld.xz * 0.11); float stone = smoothstep(0.80, 0.90, c.g) * (1.0 - rut), damp = smoothstep(0.50, 0.68, w.r);
      base *= (0.60 + 0.75 * a.g) * (0.72 + 0.5 * c.r) * (1.0 - 0.42 * rut) * (1.0 - 0.22 * tread) * (1.0 - 0.34 * damp); base = mix(base, vec3(0.26, 0.24, 0.20) * (0.6 + a.g), stone * 0.75);
      float tuft = smoothstep(0.52, 0.66, c.r * 0.6 + 0.55 * smoothstep(1.8, 0.0, edge)); base = mix(base, vec3(0.055, 0.14, 0.03) * (0.5 + 1.1 * a.g), tuft * 0.8);
      b = (a.ba - 0.5) * 1.5 + (c.ba - 0.5) * 0.8; spec = 0.04 + 0.34 * damp * rut; env = 0.16 * damp * rut; ao = 1.0 - 0.25 * rut;
    } else if (kind == ${SURF.boards}) {
      float x = d / 0.26, id = floor(x), at = s / 2.7 + h21(vec2(id, 1.0)), tone = h21(vec2(id, floor(at))); vec4 g = det(vec2(d * 0.75, s * 0.045 + tone * 5.0));
      base *= (0.78 + 0.34 * tone) * (0.84 + 0.32 * g.g) * (1.0 - 0.18 * lane); base *= 1.0 - 0.5 * max(line(x, 0.05), line(at, 0.006));
      b = (det(vWorld.xz * 0.05).ba - 0.5) * 0.06; spec = 0.62 - 0.35 * lane; refl = 0.34 - 0.2 * lane; env = 0.22; cap = 0.5;
    } else if (kind == ${SURF.slabs}) {
      vec4 c = det(vWorld.xz * 0.058); float crack = smoothstep(0.020, 0.0, abs(c.r - 0.5) - 0.004), fine = smoothstep(0.012, 0.0, abs(det(vWorld.xz * 0.12 + 0.6).r - 0.52)), bed = det(vec2(w.r * 1.3, 0.2)).r;
      base *= (0.70 + 0.52 * a.g) * (0.72 + 0.55 * bed) * (1.0 - 0.6 * crack) * (1.0 - 0.35 * fine) * (1.0 - 0.28 * lane); b = (a.ba - 0.5) * 1.0 + (c.ba - 0.5) * 1.0; ao = 1.0 - 0.4 * crack; spec = 0.06;
      float drift = smoothstep(0.50, 0.70, w.r * 0.45 + a.r * 0.2 + 0.5 * smoothstep(2.6, 0.0, edge)); base = mix(base, uDust * (0.85 + 0.35 * a.g), drift * 0.8);
    } else { // glass, with a frame under it
      float frame = max(line(s / 3.0, 0.05), line((d + hw) / (hw * 0.5), 0.05)); base = mix(vec3(0.03, 0.10, 0.15) * (0.8 + 0.4 * w.r), vec3(0.42, 0.50, 0.56), frame);
      light += vec3(0.04, 0.35, 0.5) * exp(-edge * 1.6); spec = 0.95; refl = 0.55 * (1.0 - frame); env = 0.85 * (1.0 - frame); cap = 1.0; b = (w.ba - 0.5) * 0.05;
    }
    // Dirt gathers at the sides.
    base *= mix(0.72, 1.0, smoothstep(0.0, 0.9, edge + 0.35 * a.r));
  } else if (kind >= 10 && kind < 30) {
    vec4 a = det(q * 0.29), w = det(q * 0.021 + 0.17);
    if (kind == ${SURF.grass}) {
      vec4 c = det(q * 0.083); base *= mix(vec3(0.78, 0.62, 0.66), vec3(1.62, 1.02, 0.92), w.r) * (0.52 + 0.95 * a.g) * (0.72 + 0.55 * c.r); b = (a.ba - 0.5) * 1.5; spec = 0.04; sheer = 0.35;
    } else if (kind == ${SURF.sand}) {
      vec4 c = det(q * 0.061); float rip = sin((q.x * 0.8 + q.y * 0.45) * 5.2 + c.r * 13.0) * smoothstep(0.10, 0.03, fwidth(q.x) + fwidth(q.y)) * smoothstep(0.35, 0.65, w.r);
      base *= (0.76 + 0.44 * a.g) * (0.74 + 0.44 * w.r) * (0.90 + 0.2 * c.r) * (1.0 + 0.08 * rip); b = (a.ba - 0.5) * 0.9 + vec2(0.8, 0.45) * rip * 0.13; spec = 0.05 + 0.3 * smoothstep(0.86, 0.97, a.g) * smoothstep(25.0, 6.0, dist);
    } else if (kind == ${SURF.asphalt}) {
      base *= (0.60 + 0.80 * a.g) * (0.72 + 0.55 * w.r); base *= 1.0 - 0.35 * max(line(q.x / 6.0, 0.012), line(q.y / 6.0, 0.012)); b = (a.ba - 0.5) * 0.7; spec = 0.10 + 0.35 * smoothstep(0.5, 0.65, w.r);
    } else if (kind == ${SURF.rock}) {
      vec2 r = slant; vec4 c = around(0.13, an), g = around(0.47, an);
      float bed = det(vec2(vWorld.y * 0.075 + c.r * 0.06, 0.37)).r, crack = smoothstep(0.035, 0.0, abs(det(r * 0.06 + 0.2).r - 0.5));
      base *= (0.50 + 0.85 * bed) * (0.62 + 0.75 * g.g) * (0.76 + 0.46 * c.r) * (1.0 - 0.5 * crack); b = (c.ba - 0.5) * 2.2 + (g.ba - 0.5) * 1.2; ao = mix(0.55, 1.0, smoothstep(-0.7, 0.5, N0.y)) * (1.0 - 0.3 * crack); spec = 0.05;
      base = mix(base, uDust * (0.8 + 0.4 * g.g), uDusty * smoothstep(0.55, 0.9, N0.y + 0.4 * (c.r - 0.5)) * 0.65);
    } else if (kind == ${SURF.wood}) {
      vec4 c = up ? det(vec2(q.x * 0.045, q.y * 0.8)) : det(vec2(q.y * 0.9, q.x * 0.07)); base *= (0.60 + 0.72 * c.g) * (0.72 + 0.5 * a.r) * (0.8 + 0.4 * w.r); b = vec2(0.0, (c.a - 0.5) * 0.9); spec = 0.06 + 0.08 * c.r;
    } else if (kind == ${SURF.leaves}) {
      vec4 c = around(0.30, an), g = around(0.95, an); float clump = c.r * 0.55 + g.r * 0.45;
      base *= (0.10 + 1.55 * clump) * (0.62 + 0.8 * g.g) * mix(vec3(0.82, 0.95, 1.05), vec3(1.25, 1.08, 0.72), w.r); b = (c.ba - 0.5) * 3.0 + (g.ba - 0.5) * 2.4; ao = mix(0.30, 1.0, smoothstep(-0.8, 0.7, N0.y)) * (0.55 + 0.6 * clump); sheer = 1.0; spec = 0.07;
    } else if (kind == ${SURF.wall}) {
      // Cast panels, streaks where rain runs, darker towards the street.
      float seam = up ? max(line(q.x / 3.0, 0.02), line(q.y / 3.0, 0.02)) : max(line(q.x / 4.4, 0.012), line(q.y / 2.6 + 0.35, 0.03)), streak = up ? 0.0 : det(vec2(q.x * 0.35, q.y * 0.012)).r;
      base *= (0.82 + 0.30 * a.g) * (0.80 + 0.36 * w.r) * (1.0 - 0.42 * seam) * (1.0 - 0.45 * smoothstep(0.45, 0.85, streak)); b = (a.ba - 0.5) * 0.45; spec = 0.12; if (!up) ao = mix(0.72, 1.0, smoothstep(0.0, 9.0, vWorld.y));
    } else if (kind == ${SURF.snow}) {
      vec4 c = det(slant * 0.07); base *= mix(vec3(0.74, 0.83, 0.96), vec3(1.0), 0.35 + 0.65 * c.r) * (0.90 + 0.14 * a.g); b = (c.ba - 0.5) * 1.3 + (a.ba - 0.5) * 0.35; ao = mix(0.6, 1.0, smoothstep(-0.6, 0.4, N0.y)); sheer = 0.25;
      spec = 0.08; light += uSunColor * 1.6 * smoothstep(0.93, 0.99, a.g) * step(0.75, h21(floor(q * 23.0) + floor(V.xz * 24.0))) * smoothstep(22.0, 5.0, dist);
    } else if (kind == ${SURF.metal}) {
      vec4 c = det(vec2(q.x * 0.05, q.y * 1.7)); float rust = smoothstep(0.56, 0.74, w.r * 0.45 + a.r * 0.45 + 0.1 * c.g); base *= 0.74 + 0.42 * c.g; b = vec2(0.0, (c.a - 0.5) * 0.35);
      base = mix(base, vec3(0.17, 0.065, 0.025) * (0.6 + 0.9 * a.g), rust * 0.85); spec = mix(0.8, 0.05, rust); env = mix(0.42, 0.02, rust); refl = 0.0; cap = mix(1.1, 0.2, rust);
    } else if (kind == ${SURF.water}) {
      float t = uTime; vec4 c = det(q * 0.035 + t * vec2(0.006, 0.004)), g = det(q * 0.11 - t * vec2(0.013, 0.009)); b = ((c.ba - 0.5) * 0.9 + (g.ba - 0.5) * 0.7) * smoothstep(170.0, 20.0, dist);
      base *= 0.65 + 0.7 * w.r; float foam = smoothstep(0.80, 0.92, c.r * 0.5 + g.r * 0.5 + 0.12 * g.g); base = mix(base, vec3(0.75, 0.85, 0.88), foam * 0.7); spec = 0.95; env = 0.95; refl = 0.35; cap = 3.0;
    } else if (kind == ${SURF.toy}) {
      // Moulded plastic: darker underneath, a sheen from what is overhead, a thin bright rim.
      ao = mix(0.50, 1.0, smoothstep(-0.95, 0.35, N0.y)); env = 0.10 + 0.40 * spec; cap = 1.3; base *= 0.95 + 0.07 * w.r;
      float rim = pow(1.0 - max(dot(N0, V), 0.0), 3.0); light += (uSkyAmb * 0.35 + uRoom * 0.30 + uSunColor * 0.12 * toSun) * rim * (0.35 + base) * ao;
    } else if (kind == ${SURF.acrylic}) {
      // Painted sport court: gritty, worn paler where feet go, with the odd dark scuff.
      vec4 c = det(q * 0.13), g = det(q * 1.7); float scuff = smoothstep(0.80, 0.95, det(vec2(q.x * 1.1 + q.y * 0.35, q.y * 0.14)).g) * smoothstep(0.52, 0.72, c.r);
      base *= (0.86 + 0.24 * g.g) * (0.86 + 0.26 * c.r) * (0.92 + 0.16 * w.r) * (1.0 - 0.30 * scuff); b = (g.ba - 0.5) * 0.16; spec *= 0.75 + 0.5 * c.r; refl *= 0.65 + 0.7 * c.r; env = spec * 0.12;
    } else if (kind == ${SURF.carpet}) {
      vec4 g = det(q * 2.3), c = det(q * 0.4); base *= (0.62 + 0.70 * g.g) * (0.86 + 0.28 * c.r) * (0.92 + 0.16 * w.r); b = (g.ba - 0.5) * 0.7; spec = 0.04; sheer = 0.0; env = 0.0;
      light += base * uSkyAmb * 0.6 * pow(1.0 - max(dot(N0, V), 0.0), 3.0);
    } else if (kind == ${SURF.brick}) {
      if (up) { base *= (0.75 + 0.45 * a.g) * (0.8 + 0.35 * w.r); b = (a.ba - 0.5) * 0.6; spec = 0.06; }
      else {
        float row = floor(q.y / 0.24); vec2 u = vec2(q.x / 0.62 + 0.5 * mod(row, 2.0), q.y / 0.24); float gone = smoothstep(0.7, 0.25, fwidth(u.y)), tone = mix(0.5, h21(vec2(floor(u.x), row)), gone), joint = max(line(u.x, 0.045), line(u.y, 0.11));
        base *= (0.72 + 0.52 * tone) * (0.80 + 0.36 * a.g) * (0.80 + 0.36 * w.r) * mix(0.82, 1.0, smoothstep(0.0, 2.2, vWorld.y)); base = mix(base, vec3(0.34, 0.31, 0.27) * (0.7 + 0.5 * a.g), joint * 0.6 * gone); b = (a.ba - 0.5) * 0.7; spec = 0.05;
      }
    } else if (kind == ${SURF.turf}) {
      vec4 g = det(q * 0.9), c = det(q * 0.16); base *= (0.66 + 0.66 * g.g) * (0.86 + 0.28 * c.r) * mix(vec3(0.92, 0.95, 0.9), vec3(1.14, 1.05, 0.96), w.r); b = (g.ba - 0.5) * 0.9; spec = 0.05; sheer = 0.3;
    } else if (kind == ${SURF.felt}) {
      vec4 g = det(q * 3.1), c = det(q * 0.7); base *= (0.78 + 0.42 * g.g) * (0.90 + 0.20 * c.r); b = (g.ba - 0.5) * 0.35; spec = 0.03;
      light += base * (uSkyAmb + uRoom * 0.5) * pow(1.0 - max(dot(N0, V), 0.0), 2.5) * 1.2;
    } else if (kind == ${SURF.canvas}) {
      vec4 c = det(q * 0.23), g = det(q * 1.3); float weave = 1.0 - 0.10 * smoothstep(0.02, 0.006, fwidth(q.x)) * (0.5 + 0.5 * sin(q.x * 210.0) * sin(q.y * 210.0));
      float scuff = smoothstep(0.76, 0.92, det(vec2(q.x * 0.6 + q.y * 0.5, q.y * 0.17 - q.x * 0.1)).g) * smoothstep(0.45, 0.65, c.r);
      base *= weave * (0.86 + 0.24 * g.g) * (0.82 + 0.32 * c.r) * (1.0 - 0.30 * scuff); b = (c.ba - 0.5) * 0.35 + (g.ba - 0.5) * 0.15; spec = 0.05; env = 0.0;
    } else if (kind == ${SURF.lane}) {
      // Narrow maple boards under oil.
      float x = q.x / 0.0535, id = floor(x), at = q.y / 1.9 + h21(vec2(id, 1.0)), gone = smoothstep(0.8, 0.3, fwidth(x)), tone = mix(0.5, h21(vec2(id, floor(at))), gone); vec4 g = det(vec2(q.x * 2.4, q.y * 0.11 + tone * 5.0));
      base *= (0.80 + 0.36 * tone) * (0.82 + 0.34 * g.g); base *= 1.0 - 0.42 * gone * max(line(x, 0.07), line(at, 0.005)); b = (w.ba - 0.5) * 0.03; spec = max(spec, 0.7); env = 0.20; cap = 0.55;
    } else if (kind == ${SURF.clay}) {
      vec4 c = det(q * 0.12), g = det(q * 1.2); float rake = sin(q.x * 38.0 + c.r * 5.0) * smoothstep(0.05, 0.015, fwidth(q.x)) * smoothstep(0.4, 0.6, c.r);
      base *= (0.70 + 0.55 * g.g) * (0.78 + 0.42 * c.r) * (0.88 + 0.22 * w.r) * (1.0 + 0.05 * rake); b = (g.ba - 0.5) * 1.0 + vec2(0.10 * rake, 0.0); spec = 0.03;
    } else { // cloth
      float weave = 0.92 + 0.08 * sin(q.x * 160.0) * sin(q.y * 160.0) * smoothstep(0.01, 0.003, fwidth(q.x)); base *= weave * (0.85 + 0.25 * a.r); b = (a.ba - 0.5) * 0.3; spec = 0.04; sheer = 1.2;
    }
  } else if (kind >= ${BODY}) {
    int part = (kind - ${BODY}) % 4; vec3 o = vOwn; vec4 a = det((o.xz + o.y * vec2(0.3, 0.7)) * 0.8 + float(kind) * 0.13), g = det(vec2(o.x + o.z * 0.4, o.y) * 2.1);
    ao = mix(0.34, 1.0, smoothstep(0.05, 0.62, o.y + 0.25 * N0.y)); if (N0.y < 0.0) ao *= mix(1.0, 0.45, -N0.y * smoothstep(1.0, 0.3, o.y));
    float muck = uDusty * smoothstep(0.62, 0.12, o.y + 0.30 * (a.r - 0.5)) * smoothstep(0.2, 0.75, a.r + 0.3 * g.g);
    if (part == 0) { // lacquer over flakes, dull where it is dirty
      base *= 0.90 + 0.16 * g.g * smoothstep(9.0, 3.0, dist); spec = 0.82; env = 0.55; refl = 0.0; cap = 1.5; b = (a.ba - 0.5) * 0.05;
      base = mix(base, uDust * 0.7, muck * 0.75); spec *= 1.0 - 0.9 * muck; env *= 1.0 - 0.9 * muck;
    } else if (part == 1) {
      float groove = smoothstep(0.30, 0.42, abs(fract(o.z * 11.0) - 0.5) * 2.0 * 0.5 + 0.1); base = mix(vec3(0.010), vec3(0.030), groove) * (0.7 + 0.6 * g.g); spec = 0.12; env = 0.03; base = mix(base, uDust * 0.55, uDusty * 0.55 * smoothstep(0.35, 0.8, a.r + 0.2)); b = (g.ba - 0.5) * 0.4;
    } else if (part == 2) { base *= 0.30 + 0.2 * g.g; spec = 0.95; env = 1.0; cap = 2.0; base = mix(base, uDust * 0.6, muck * 0.5); }
    else env = spec * 0.25;
  }
  if (uFine > 0.5 && uMirror < 0.5) {
    b *= smoothstep(90.0, 25.0, dist);
    N = up ? vec3(b.x, 0.0, b.y) : an.x > an.z ? vec3(0.0, b.y, b.x) : vec3(b.x, b.y, 0.0);
    N = normalize(N0 - N + N0 * dot(N, N0));
  }
  vec3 L = -uSunDir;
  float flat_ = max(dot(N0, L), 0.0), ndl = max(dot(N, L), 0.0), under = 1.0;
  // Things that move: shade on the ground they stand on, and the light of their flames.
  if (N0.y > 0.5 && kind < ${BODY} && dist < 70.0 && uMirror < 0.5)
    for (int i = 0; i < ${MAX_BODIES}; i++) {
      if (i >= uBodies) break;
      vec3 r = vWorld - uBodyAt[i].xyz;
      if (dot(r.xz, r.xz) > 20.0 || r.y > 0.4 || r.y < -2.5) continue;
      float c = cos(uBodyAt[i].w), s = sin(uBodyAt[i].w); vec2 o = vec2(r.x * c + r.z * s, r.z * c - r.x * s);
      vec2 e = abs(o + vec2(0.05, 0.0)) - uFoot; float d = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.15, lift = max(-r.y, 0.0);
      under *= 1.0 - 0.80 * smoothstep(0.42 + lift, -0.35, d) / (1.0 + lift * 2.5);
      vec2 f = o + vec2(1.7, 0.0); light += uBodyGlow[i].rgb * exp(-dot(f, f) * 0.75 - lift) * (0.25 + base * 2.0);
    }
  float sh = flat_ > 0.0 ? shadowAt(vWorld, N0, flat_) : 0.0;
  // With real shadows most of the sun is already gone under there: only finish the job.
  float sun = ndl * sh * mix(1.0, under, uShadowOn > 0.5 ? 0.6 : 1.0) * mix(1.0, ao, 0.45); ao *= under;
  float gloss = mix(12.0, 220.0, clamp(spec, 0.0, 1.0)), norm = (gloss + 8.0) / 40.0;
  vec3 diffuse = mix(uGroundAmb, uSkyAmb, N.y * 0.5 + 0.5) * ao + uSunColor * sun;
  vec3 H = normalize(L + V), shine = uSunColor * pow(max(dot(N, H), 0.0), gloss) * spec * norm * sun;
  for (int i = 0; i < 4; i++) {
    if (i >= uSpotCount) break;
    vec3 d = uSpotPos[i].xyz - vWorld; float far = length(d); vec3 Ls = d / far;
    float att = smoothstep(uSpotDir[i].w, uSpotCol[i].w, dot(-Ls, uSpotDir[i].xyz)) / (1.0 + pow(far / uSpotPos[i].w, 2.0)) * max(dot(N, Ls), 0.0) * ao;
    diffuse += uSpotCol[i].rgb * att; shine += uSpotCol[i].rgb * pow(max(dot(N, normalize(Ls + V)), 0.0), gloss) * spec * norm * att;
  }
  // Light through thin things with the sun behind them.
  if (sheer > 0.0) diffuse += uSunColor * vec3(1.05, 1.0, 0.55) * sheer * (0.16 * max(-dot(N, L), 0.0) + 0.30 * pow(toSun, 5.0)) * mix(0.4, 1.0, sh) * ao;
  col = base * diffuse + min(shine, vec3(cap)) + base * emit * 2.6 + light;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
  if (env > 0.0) { vec3 R = reflect(-V, N); col += (skyCol(vec3(R.x, abs(R.y), R.z)) + uRoom * smoothstep(0.15, 0.95, R.y)) * env * (0.07 + 0.93 * fres) * mix(0.35, 1.0, ao) * (R.y < 0.0 ? 0.35 : 1.0); }
  // The mirror picture is of the level ground only: a road up in the air has just the sky.
  refl *= smoothstep(0.30, 0.05, abs(vWorld.y));
  if (uReflOn > 0.5 && refl > 0.0 && uMirror < 0.5) {
    vec2 uv = gl_FragCoord.xy / uTargetSize + (N.xz - N0.xz) * 0.10, t = 1.6 / uTargetSize;
    vec3 r = (texture(uRefl, uv).rgb * 2.0 + texture(uRefl, uv + t).rgb + texture(uRefl, uv + vec2(-t.x, t.y)).rgb + texture(uRefl, uv + vec2(t.x, -t.y)).rgb + texture(uRefl, uv - t).rgb) / 6.0;
    col += min(r, vec3(1.5)) * refl * (0.3 + 0.4 * fres);
  }
  col = mix(col, skyCol(normalize(vec3(look.x, max(look.y, 0.0), look.z))), fog);
  ${direct ? "fragColor = vec4(toned(col), 1.0);" : "fragColor = vec4(col, 1.0);"}
}`;
const SKY_FS = `
in vec2 vUv; out vec4 fragColor;
uniform mat4 uInv; uniform vec3 uEye, uSunDir, uSunColor, uCloudLit, uCloudShade, uRidgeCol; uniform float uExposure, uTime, uClouds, uStars, uDisc, uRidge, uRidgeHigh, uDirect;
uniform sampler2D uDetail;
${SKY}${TONE}
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** Height of the far skyline round the compass (0..1), one whole turn = u 0..1. */
float crest(float u, float n){
  vec4 a = textureLod(uDetail, vec2(u * 2.0, 0.13 + n * 0.31), 0.0), b = textureLod(uDetail, vec2(u * 6.0, 0.57 + n * 0.23), 0.0);
  float h = a.r * 0.75 + b.r * 0.35 - 0.15;
  if (uRidge > 3.5) { float x = u * (110.0 + 50.0 * n), i = floor(x); return (0.25 + 0.75 * h21(vec2(i, n)) * h21(vec2(floor(x * 0.21), n + 4.0))) * step(0.04, fract(x)); }
  if (uRidge > 2.5) return smoothstep(0.42, 0.50, a.r) * (0.55 + 0.12 * step(0.5, b.r)) + smoothstep(0.55, 0.60, a.r) * 0.33;
  if (uRidge > 1.5) return clamp(h * 1.15 + 0.30 * abs(b.r - 0.5), 0.0, 1.2);
  return clamp(h, 0.0, 1.0);
}
void main(){
  vec4 f = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(f.xyz / f.w - uEye);
  vec3 c = skyCol(d); float s = max(dot(d, -uSunDir), 0.0), wash = 0.0;
  if (uStars > 0.0 && d.y > 0.0) { vec3 g = floor(d * 190.0); float v = h21(g.xy + g.z * 17.0); c += vec3(0.8, 0.9, 1.0) * uStars * step(0.9972, v) * smoothstep(0.05, 0.35, d.y) * (0.6 + 0.4 * sin(uTime * 2.0 + v * 900.0)); }
  if (d.y > 0.0) {
    if (uClouds > 0.0) {
      vec2 p = d.xz / (d.y + 0.16) * 0.055 + uTime * vec2(0.0006, 0.0003); vec4 a = texture(uDetail, p), b = texture(uDetail, p * 3.7 + 0.3);
      float n = a.r * 0.72 + b.r * 0.28, m = smoothstep(0.86 - uClouds * 0.55, 1.10 - uClouds * 0.55, n) * smoothstep(0.0, 0.14, d.y), thick = smoothstep(0.0, 0.35, n - 0.86 + uClouds * 0.55);
      vec3 lit = mix(uCloudLit, uCloudShade, thick * 0.75) + uGlow * pow(s, 8.0) * (1.0 - thick) * 0.8; c = mix(c, lit, m * 0.88); wash = m;
    }
  }
  c += uSunColor * uDisc * smoothstep(0.99935, 0.99965, s) * (1.0 - 0.9 * wash);
  if (uRidge > 0.5 && abs(d.y) < 0.6) {
    float u = atan(d.z, d.x) / 6.28319, y = d.y / max(length(d.xz), 0.001);
    for (int i = 0; i < 2; i++) {
      float n = float(i), high = crest(u, n) * uRidgeHigh * (1.0 - 0.45 * n), px = fwidth(y) + 0.0006, in_ = smoothstep(px, -px, y - high);
      vec3 r = uRidgeCol * (1.0 - 0.25 * n) * (0.85 + 0.3 * textureLod(uDetail, vec2(u * 9.0, y * 2.0 + n), 0.0).r);
      if (uRidge > 1.5 && uRidge < 2.5) { float t = textureLod(uDetail, vec2(u * 24.0 + y * 1.5, y * 3.0), 0.0).r; r = mix(r, vec3(0.75, 0.82, 0.92) * (0.7 + 0.6 * smoothstep(0.35, 0.65, textureLod(uDetail, vec2(u * 10.0 - y * 0.8, y), 0.0).r)), smoothstep(0.45, 0.62, y / max(high, 0.001) * 0.8 + 0.4 * (t - 0.4))); }
      if (uRidge > 3.5) { vec2 g = vec2(u * 900.0, y * 260.0); r += vec3(1.0, 0.75, 0.42) * step(0.80, h21(floor(g) + n * 9.0)) * step(0.3, fract(g.x)) * step(0.4, fract(g.y)) * 0.55; }
      // The foot of every hill is lost in the haze.
      c = mix(c, mix(r, skyCol(normalize(vec3(d.x, 0.0, d.z))), 0.30 + 0.62 * exp(-max(y, 0.0) / (uRidgeHigh * 0.30)) * (1.0 - 0.35 * n)), in_);
    }
  }
  fragColor = vec4(uDirect > 0.5 ? toned(c) : c, 1.0);
}`;

/** 4×4 inverse (column-major). */
function invert(m: number[]) {
  const [a, b, c, d, e, f, g, h, i, j, k, l, n, o, p, q] = m;
  const A = a * f - b * e, B = a * g - c * e, C = a * h - d * e, D = b * g - c * f, E = b * h - d * f, F = c * h - d * g;
  const G = i * o - j * n, H = i * p - k * n, I = i * q - l * n, J = j * p - k * o, K = j * q - l * o, L = k * q - l * p;
  const t = 1 / (A * L - B * K + C * J + D * I - E * H + F * G);
  return [
    (f * L - g * K + h * J) * t, (c * K - b * L - d * J) * t, (o * F - p * E + q * D) * t, (k * E - j * F - l * D) * t,
    (g * I - e * L - h * H) * t, (a * L - c * I + d * H) * t, (p * C - n * F - q * B) * t, (i * F - k * C + l * B) * t,
    (e * K - f * I + h * G) * t, (b * I - a * K - d * G) * t, (n * E - o * C + q * A) * t, (j * C - i * E - l * A) * t,
    (f * H - e * J - g * G) * t, (a * J - b * H + c * G) * t, (o * B - n * D - p * A) * t, (i * D - j * B + k * A) * t,
  ];
}

export class SurfaceLook implements RenderHooks {
  private made: { scene?: WebGLProgram; direct?: WebGLProgram } = {};
  /** Each is prepared when first drawn with: most players only ever need one of them. */
  get scene() {
    return (this.made.scene ??= this.r.program(VS, FS(false)));
  }
  get direct(): WebGLProgram | undefined {
    if (this.tired && this.mood.toys) return undefined;
    return (this.made.direct ??= this.r.program(VS, FS(true)));
  }
  /** On Low and still slow: standing surfaces go back to the shared plain shader (roads can't). */
  struggling() {
    this.tired = true;
  }
  private tired = false;
  skyProg: WebGLProgram;
  noise: WebGLTexture;
  shadowBox = { r: 34, back: 90, far: 190, snap: true, aim: true };
  mood!: Mood;
  bodies: Body[] = [];
  private stoodAt = -1;
  private drawn = true;
  /** Someone stands here this frame: soft shade is drawn on the ground under them. */
  stand(x: number, y: number, z: number) {
    if (this.drawn) (this.bodies = []), (this.drawn = false);
    this.stoodAt = performance.now();
    if (this.bodies.length < MAX_BODIES && !this.bodies.some((b) => b.x === x && b.z === z)) this.bodies.push({ x, y, z, h: 0, tilt: 0, glow: [0, 0, 0] });
  }
  private r: Renderer;
  private at = new Float32Array(MAX_BODIES * 4);
  private glow = new Float32Array(MAX_BODIES * 4);
  /**
   * The richer look for this renderer, or null where the machine can't draw it, or would draw it
   * on the processor because it has no working graphics card: there it is far too slow to play.
   * (localStorage "pov-look" = "rich" asks for it anyway; scripts/kart-smoke.mjs does.)
   */
  static make(r: Renderer, mood: Mood): SurfaceLook | null {
    if (!r.webgl2) return null;
    try {
      const e = r.gl.getExtension("WEBGL_debug_renderer_info"),
        card = String(r.gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : r.gl.RENDERER));
      if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(card) && localStorage.getItem("pov-look") !== "rich") return null;
      const l = new SurfaceLook(r);
      l.mood = mood;
      return l;
    } catch (e) {
      console.warn("Plain surfaces: " + (e as Error).message);
      return null;
    }
  }
  /**
   * Lend these surfaces to a game with its own sky, water and particles: its hooks stay as they
   * are, and only the shared meshes (banks, trees, figures) are drawn with this shader.
   */
  lend(own: RenderHooks) {
    if (own.shadowBox) this.shadowBox = own.shadowBox as SurfaceLook["shadowBox"];
    Object.defineProperties(own, { scene: { get: () => this.scene }, direct: { get: () => this.direct } });
    own.struggling = () => this.struggling();
    own.sceneUniforms = (p, v, mirror, ctx) => this.sceneUniforms(p, v, mirror, ctx);
    return own;
  }
  private constructor(r: Renderer) {
    this.r = r;
    // Made now, so a machine that can't is found out here and not in the middle of a race.
    if (r.quality === "low") this.direct;
    else this.scene;
    this.skyProg = r.program(QUAD_VS, SKY_FS);
    const gl = r.gl as WebGL2RenderingContext;
    this.noise = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, detail());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // Roads are seen almost edge-on, where plain filtering turns them to mush.
    const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }
  private bindNoise(p: WebGLProgram) {
    const gl = this.r.gl;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.uniform1i(this.r.u(p, "uDetail"), 3);
    const m = this.mood;
    gl.uniform3fv(this.r.u(p, "uZenith"), m.zenith);
    gl.uniform3fv(this.r.u(p, "uHorizon"), m.horizon);
    gl.uniform3fv(this.r.u(p, "uGlow"), m.glow);
  }
  sceneUniforms(p: WebGLProgram, _v: ViewDraw, _mirror: boolean, _ctx: FrameCtx) {
    const gl = this.r.gl,
      u = (n: string) => this.r.u(p, n),
      m = this.mood,
      n = this.stoodAt >= 0 && performance.now() - this.stoodAt > 250 ? 0 : Math.min(MAX_BODIES, this.bodies.length);
    this.drawn = true;
    this.bindNoise(p);
    for (let i = 0; i < n; i++) {
      const b = this.bodies[i];
      this.at.set([b.x, b.y, b.z, b.h], i * 4);
      this.glow.set([...b.glow, b.tilt], i * 4);
    }
    gl.uniform4fv(u("uBodyAt"), this.at);
    gl.uniform4fv(u("uBodyGlow"), this.glow);
    gl.uniform1i(u("uBodies"), n);
    gl.uniform1f(u("uFine"), this.r.quality === "low" ? 0 : 1);
    gl.uniform1f(u("uShadowBias"), 0.05 / this.shadowBox.far);
    gl.uniform3fv(u("uDust"), m.dust);
    gl.uniform1f(u("uDusty"), m.dusty);
    gl.uniform3fv(u("uRoom"), m.room ?? [0, 0, 0]);
    gl.uniform1f(u("uToys"), m.toys ? 1 : 0);
    gl.uniform2fv(u("uFoot"), m.foot ?? [0.8, 0.55]);
    gl.uniform3fv(u("uEdgeL"), m.edgeL);
    gl.uniform3fv(u("uEdgeR"), m.edgeR);
  }
  sky(v: ViewDraw, ctx: FrameCtx) {
    const gl = this.r.gl,
      p = this.skyProg,
      u = (n: string) => this.r.u(p, n),
      m = this.mood;
    gl.useProgram(p);
    this.bindNoise(p);
    gl.uniformMatrix4fv(u("uInv"), false, invert(v.vp));
    gl.uniform3fv(u("uEye"), v.eye);
    gl.uniform3fv(u("uSunDir"), ctx.light.sunDir);
    gl.uniform3fv(u("uSunColor"), ctx.light.sunColor);
    gl.uniform3fv(u("uCloudLit"), m.cloudLit);
    gl.uniform3fv(u("uCloudShade"), m.cloudShade);
    gl.uniform3fv(u("uRidgeCol"), m.ridgeCol);
    gl.uniform1f(u("uRidge"), m.ridge);
    gl.uniform1f(u("uRidgeHigh"), m.ridgeHigh);
    gl.uniform1f(u("uClouds"), m.clouds);
    gl.uniform1f(u("uStars"), m.stars);
    gl.uniform1f(u("uDisc"), m.sunDisc);
    gl.uniform1f(u("uTime"), ctx.time);
    gl.uniform1f(u("uExposure"), ctx.light.exposure);
    gl.uniform1f(u("uDirect"), ctx.direct ? 1 : 0);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    this.r.quadDraw();
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }
}
