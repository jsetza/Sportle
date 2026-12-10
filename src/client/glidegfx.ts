/**
 * Sky Glide's own GPU passes, plugged into the shared renderer through its opt-in hooks (no other
 * game sets them, so they render exactly as before):
 *
 * - sky: a gradient from the horizon to the top, a sun (or moon) disc with a glow, soft
 *   procedural clouds and, at night, stars;
 * - world: the voxel chunks, each block type with its own procedural surface worked out in world
 *   space (grass blades, rock strata, sand and soil speckles, cave veins, crystal facets, brick,
 *   timber, shingles, frost sparkle, ember rock…), fine detail faded out with distance;
 *   lit by a hemisphere sky light, the sun (only where the sky is open, so caves are never lit
 *   through rock), a warm ground bounce, a soft rim light and coloured light from glowing blocks,
 *   all shaded by per-vertex ambient occlusion; distance and height fog take the sky's colour;
 * - water: waves, a fresnel sky reflection, sun glints, shore foam, depth tint; the sea and the
 *   ground continue past the map to the horizon on a plane;
 * - falls: falling water with scrolling streaks and foam at the foot;
 * - composite: the renderer's tone mapping plus colour grading per course and a radial speed blur.
 *
 * Everything is procedural (no texture files) and original.
 */
import { COMPOSITE_FS, QUAD_VS } from "./renderer.ts";
import type { FrameCtx, Renderer, RenderHooks, ViewDraw } from "./renderer.ts";
import { AIR, B, BLOCKS, CRYSTAL, CRYSTAL2, NX, NZ, OX, OZ, SAND, GRASS, type LightId } from "../shared/glide.ts";
import { SKY, VERTEX_BYTES, outerFrame } from "./glidemesh.ts";
export { outerFor } from "./glidemesh.ts";
import type { ChunkMesh } from "./glidemesh.ts";

type V3 = [number, number, number];
const lin = (c: number[]): V3 => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
/** Look of a course: sky, clouds, fog, cave tint, light colours and colour grade. */
export type Mood = {
  zenith: V3;
  horizon: V3;
  haze: V3;
  sunGlow: number;
  sunDisc: number;
  sunSize: number;
  clouds: number;
  cloudLit: V3;
  cloudShade: V3;
  stars: number;
  fogDensity: number;
  heightFog: number;
  fogBase: number;
  caveFog: V3;
  caveAmb: V3;
  bounce: V3;
  rim: V3;
  blockGain: number;
  waterDeep: V3;
  waterShallow: V3;
  lift: V3;
  gamma: V3;
  gain: V3;
  sat: number;
  contrast: number;
};
export function moodFor(id: LightId): Mood {
  const base: Mood = {
    zenith: lin([0.24, 0.48, 0.92]),
    horizon: lin([0.72, 0.86, 1.0]),
    haze: lin([0.62, 0.74, 0.86]),
    sunGlow: 1,
    sunDisc: 14,
    sunSize: 0.03,
    clouds: 0.52,
    cloudLit: [1.25, 1.22, 1.18],
    cloudShade: lin([0.62, 0.68, 0.8]),
    stars: 0,
    fogDensity: 1,
    heightFog: 0.35,
    fogBase: 18,
    caveFog: lin([0.1, 0.11, 0.16]),
    caveAmb: [0.05, 0.055, 0.08],
    bounce: [0.16, 0.12, 0.07],
    rim: [0.25, 0.3, 0.4],
    blockGain: 0.95,
    waterDeep: lin([0.03, 0.2, 0.36]),
    waterShallow: lin([0.12, 0.62, 0.68]),
    lift: [0.0, 0.0, 0.01],
    gamma: [1, 1, 1],
    gain: [1.02, 1.0, 0.98],
    sat: 1.12,
    contrast: 1.06,
  };
  if (id === "night")
    return {
      ...base,
      zenith: lin([0.02, 0.03, 0.1]),
      horizon: lin([0.1, 0.12, 0.26]),
      haze: lin([0.06, 0.07, 0.15]),
      sunGlow: 0.5,
      sunDisc: 3,
      sunSize: 0.022,
      clouds: 0.6,
      cloudLit: lin([0.3, 0.33, 0.48]),
      cloudShade: lin([0.08, 0.09, 0.16]),
      stars: 1,
      heightFog: 0.5,
      fogBase: 16,
      caveFog: lin([0.04, 0.04, 0.08]),
      caveAmb: [0.03, 0.03, 0.05],
      bounce: [0.05, 0.035, 0.02],
      rim: [0.12, 0.16, 0.3],
      blockGain: 1.5,
      waterDeep: lin([0.01, 0.04, 0.1]),
      waterShallow: lin([0.03, 0.12, 0.2]),
      lift: [0.0, 0.0, 0.02],
      gain: [0.98, 1.0, 1.06],
      sat: 1.08,
      contrast: 1.08,
    };
  if (id === "dusk")
    return {
      ...base,
      zenith: lin([0.27, 0.22, 0.52]),
      horizon: lin([0.98, 0.62, 0.52]),
      haze: lin([0.6, 0.46, 0.6]),
      sunGlow: 1.6,
      sunDisc: 10,
      sunSize: 0.04,
      clouds: 0.5,
      cloudLit: [1.4, 0.85, 0.7],
      cloudShade: lin([0.42, 0.34, 0.52]),
      heightFog: 0.45,
      caveFog: lin([0.1, 0.07, 0.16]),
      caveAmb: [0.05, 0.04, 0.08],
      bounce: [0.18, 0.1, 0.08],
      rim: [0.4, 0.25, 0.35],
      blockGain: 1.15,
      waterDeep: lin([0.06, 0.1, 0.3]),
      waterShallow: lin([0.32, 0.38, 0.6]),
      lift: [0.01, 0.0, 0.02],
      gain: [1.04, 0.98, 1.0],
      sat: 1.14,
    };
  if (id === "golden")
    return {
      ...base,
      zenith: lin([0.32, 0.5, 0.86]),
      horizon: lin([1.0, 0.82, 0.6]),
      haze: lin([0.84, 0.74, 0.66]),
      sunGlow: 1.5,
      sunDisc: 12,
      sunSize: 0.036,
      clouds: 0.56,
      cloudLit: [1.45, 1.12, 0.82],
      cloudShade: lin([0.6, 0.56, 0.64]),
      bounce: [0.2, 0.13, 0.07],
      rim: [0.45, 0.32, 0.22],
      waterDeep: lin([0.04, 0.18, 0.34]),
      waterShallow: lin([0.2, 0.6, 0.62]),
      gain: [1.05, 1.0, 0.94],
      sat: 1.1,
    };
  if (id === "desert")
    return {
      ...base,
      zenith: lin([0.3, 0.5, 0.82]),
      horizon: lin([1.0, 0.86, 0.68]),
      haze: lin([0.9, 0.76, 0.6]),
      sunGlow: 1.2,
      clouds: 0.66,
      cloudLit: [1.3, 1.2, 1.05],
      cloudShade: lin([0.76, 0.66, 0.6]),
      heightFog: 0.25,
      caveFog: lin([0.14, 0.08, 0.06]),
      caveAmb: [0.07, 0.045, 0.035],
      bounce: [0.26, 0.14, 0.06],
      rim: [0.4, 0.3, 0.2],
      waterDeep: lin([0.06, 0.24, 0.3]),
      waterShallow: lin([0.2, 0.6, 0.54]),
      gain: [1.04, 1.0, 0.95],
      sat: 1.08,
    };
  return base;
}

// ——————————————————————————— GLSL ———————————————————————————
const GLSL_HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
`;
/** Block colours (linear) and materials (spec, emit), generated from the shared block list. */
function blockTables() {
  const col: string[] = [],
    mat: string[] = [];
  for (let i = 0; i < 32; i++) {
    const b = BLOCKS[i] ?? BLOCKS[AIR];
    const c = lin(b.color);
    col.push(`vec3(${c.map((v) => v.toFixed(4)).join(",")})`);
    mat.push(`vec2(${b.spec.toFixed(3)},${b.emit.toFixed(3)})`);
  }
  return `const vec3 BCOL[32] = vec3[32](${col.join(",")});\nconst vec2 BMAT[32] = vec2[32](${mat.join(",")});\n`;
}
const NOISE = `
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1,0)), f.x), mix(h12(i + vec2(0,1)), h12(i + vec2(1,1)), f.x), f.y); }
float vnoise3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y);
  float b = mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y);
  return mix(a, b, f.z); }
float fbm(vec2 p, int oct){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { if (i >= oct) break; s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; } return s; }
`;
/** Sky colour in a direction (also the fog colour), shared by sky, world, water and falls. */
const SKYFN = `
uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uHaze; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uSunGlow;
uniform float uCave; uniform vec3 uCaveFog;
vec3 skyCol(vec3 d){
  float h = d.y;
  vec3 c = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.5));
  c = mix(c, uHaze, smoothstep(0.02, -0.3, h));
  float s = max(dot(d, -uSunDir), 0.0);
  c += uSunCol * (pow(s, 5.0) * 0.07 + pow(s, 48.0) * 0.18) * uSunGlow;
  return c;
}
vec3 fogCol(vec3 d){ return mix(skyCol(d), uCaveFog, uCave); }
`;
/** Tone mapping for the direct (Low quality) path, plus the course's grade. */
const GRADE = `
uniform float uDirect; uniform float uExposure;
uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain; uniform float uSat; uniform float uContrast;
vec3 gradeCol(vec3 c){
  c = c * uGain + uLift * (1.0 - c);
  c = pow(max(c, vec3(0.0)), 1.0 / uGamma);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSat);
  c = (c - 0.5) * uContrast + 0.5;
  return clamp(c, 0.0, 1.0);
}
vec4 outCol(vec3 c, float a){
  if (uDirect > 0.5) {
    vec3 x = c * uExposure;
    x = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    x = gradeCol(x);
    return vec4(pow(x, vec3(1.0 / 2.2)), a);
  }
  return vec4(c, a);
}
`;
const FOG = `
uniform vec3 uEye; uniform vec2 uFog; uniform float uHeightFog; uniform float uFogBase;
float fogAmount(vec3 p){
  float d = length(p - uEye);
  float f = clamp((d - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
  f = f * f * (3.0 - 2.0 * f);
  // Low haze over the sea and valleys, thicker with distance.
  float hgt = exp(-max(p.y - uFogBase, 0.0) / 22.0) * uHeightFog * (1.0 - exp(-d / 160.0));
  return clamp(max(f, hgt * (1.0 - uCave)), 0.0, 1.0);
}
`;
const SKY_FS = `${NOISE}${SKYFN}${GRADE}
in vec2 vUv; out vec4 o;
uniform mat4 uInvVP; uniform vec3 uEye; uniform float uTime;
uniform float uSunDisc; uniform float uSunSize; uniform float uClouds; uniform vec3 uCloudLit; uniform vec3 uCloudShade;
uniform float uStars; uniform int uOct;
void main(){
  vec4 a = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(a.xyz / a.w - uEye);
  vec3 c = skyCol(d);
  float s = max(dot(d, -uSunDir), 0.0);
  float cs = cos(uSunSize);
  float disc = smoothstep(cs, mix(cs, 1.0, 0.25), s);
  vec3 sun = uSunCol * disc * uSunDisc;
  if (uStars > 0.0 && d.y > 0.0) {
    vec3 q = d * 240.0;
    float st = step(0.9975, h13(floor(q)));
    float tw = 0.6 + 0.4 * sin(uTime * 2.0 + h13(floor(q) + 3.0) * 40.0);
    c += vec3(0.9, 0.95, 1.0) * st * tw * smoothstep(0.0, 0.25, d.y) * 1.4 * uStars;
  }
  if (d.y > 0.0) {
    // A cloud layer high above: soft coverage, lit on the sun side, fading toward the horizon.
    float t = (900.0 - uEye.y) / max(d.y, 0.02);
    vec2 q = (uEye.xz + d.xz * t) * 0.0009 + vec2(uTime * 0.003, uTime * 0.0012);
    float n = fbm(q, uOct);
    float cov = smoothstep(1.0 - uClouds, 1.0 - uClouds + 0.32, n);
    float n2 = fbm(q - uSunDir.xz * 0.06, uOct);
    float lit = clamp(0.55 + (n - n2) * 4.0, 0.0, 1.0);
    vec3 cc = mix(uCloudShade, uCloudLit, lit);
    cc += uSunCol * pow(s, 10.0) * 0.5 * (1.0 - cov);
    float fade = smoothstep(0.0, 0.18, d.y);
    c = mix(c, cc, cov * fade * 0.92);
    sun *= 1.0 - cov * fade;
  }
  c += sun;
  c = mix(c, uCaveFog, uCave);
  o = outCol(c, 1.0);
}`;
const WORLD_VS = `
in vec3 aPos; in vec4 aNormal; in vec4 aColor;
uniform mat4 uVP; uniform mat4 uLightVP;
out vec3 vWorld; out vec3 vN; flat out int vBlock; out float vAo; out float vSky; out vec3 vBl; out float vExtra; out vec4 vLight;
vec3 nrm(int i){ return i == 0 ? vec3(1,0,0) : i == 1 ? vec3(-1,0,0) : i == 2 ? vec3(0,1,0) : i == 3 ? vec3(0,-1,0) : i == 4 ? vec3(0,0,1) : vec3(0,0,-1); }
void main(){
  vWorld = aPos;
  vN = nrm(int(aNormal.x + 0.5));
  vBlock = int(aNormal.y + 0.5);
  vAo = aNormal.z / 3.0;
  vSky = aNormal.w / ${SKY.toFixed(1)};
  vBl = aColor.rgb / 15.0;
  vExtra = aColor.a * ${B.toFixed(1)};
  vLight = uLightVP * vec4(aPos, 1.0);
  gl_Position = uVP * vec4(aPos, 1.0);
}`;
const LIGHTING = `
uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform vec3 uCaveAmb; uniform vec3 uBounce; uniform vec3 uRim; uniform float uBlockGain; uniform float uTime;
uniform float uShadowOn; uniform float uShadowTexel; uniform sampler2DShadow uShadow; uniform int uPcf;
in vec4 vLight;
float shadowAt(vec3 N){
  if (uShadowOn < 0.5) return 1.0;
  vec3 p = vLight.xyz / vLight.w * 0.5 + 0.5;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  vec2 e = min(p.xy, 1.0 - p.xy);
  float edge = smoothstep(0.0, 0.1, min(e.x, e.y));
  float ndl = max(dot(N, -uSunDir), 0.0);
  p.z -= 0.0006 + 0.0016 * (1.0 - ndl);
  float s = 0.0, n = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    if (uPcf == 0 && (x != 0 || y != 0)) continue;
    s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * uShadowTexel * 1.4, p.z)); n += 1.0;
  }
  return mix(1.0, s / n, edge);
}
/** Light reaching a surface: sky, sun (where the sky is open), bounce, rim, glowing blocks. */
vec3 lightAt(vec3 P, vec3 N, vec3 V, float ao, float sky, vec3 bl, out vec3 sunPart){
  float skyK = sky * sky;
  vec3 hemi = mix(uGroundAmb, uSkyAmb, N.y * 0.5 + 0.5);
  vec3 amb = mix(uCaveAmb, hemi, skyK) * ao;
  float sunVis = smoothstep(0.55, 0.92, sky) * shadowAt(N);
  float ndl = max(dot(N, -uSunDir), 0.0);
  sunPart = uSunCol * ndl * sunVis * mix(0.55, 1.0, ao);
  vec3 bounce = uBounce * (0.55 - 0.45 * N.y) * skyK * ao * (0.6 + 0.8 * exp(-max(P.y - 10.0, 0.0) / 40.0));
  vec3 rim = uRim * pow(1.0 - max(dot(N, V), 0.0), 3.0) * skyK * ao;
  // Steep falloff: lanterns and crystals light the walls near them, not the whole cave.
  vec3 bl2 = bl * bl;
  vec3 glow = bl2 * bl2 * uBlockGain * 1.7 * (0.85 + 0.15 * ao);
  return amb + sunPart + bounce + rim + glow;
}
`;
/** Procedural block surfaces (world space; fine detail fades with distance). */
const SURFACE = `
vec3 surface(int id, vec3 P, vec3 N, float detail, inout float emit, inout float gloss){
  vec3 an = abs(N);
  vec3 cell = floor(P * 0.5 - N * 0.25);
  vec3 f = fract(P * 0.5);
  vec2 uv = an.y > 0.5 ? f.xz : (an.x > 0.5 ? vec2(f.z, f.y) : f.xy);
  bool top = N.y > 0.5, side = an.y < 0.5;
  vec3 c = BCOL[id];
  float cellTint = 0.93 + 0.12 * h13(cell);
  float e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float bevel = mix(0.86, 1.0, smoothstep(0.0, 0.05, e));
  // Small speckle grid (8 per block) and a softer mottle, both faded by distance.
  vec2 fine = an.y > 0.5 ? P.xz : (an.x > 0.5 ? P.zy : P.xy);
  float sp = h12(floor(fine * 4.0) + cell.xz * 7.0);
  float mot = vnoise(fine * 1.3 + cell.y * 3.1);
  if (id == ${GRASS}) {
    if (top) c *= 0.88 + 0.22 * mot * detail + 0.08 * (sp - 0.5) * detail;
    else if (side) {
      float edgeY = 0.7 - 0.16 * h12(vec2(floor(uv.x * 8.0), cell.x + cell.z));
      vec3 dirt = BCOL[2] * (0.85 + 0.3 * sp * detail);
      c = uv.y > edgeY ? c * (0.82 + 0.18 * uv.y) : dirt;
    } else c = BCOL[2];
  } else if (id == 2) { c *= 0.84 + 0.3 * sp * detail; if (sp > 0.93) c *= mix(1.0, 0.7, detail); }
  else if (id == ${SAND}) { c *= 0.92 + 0.14 * sp * detail + 0.05 * sin(fine.x * 3.0 + mot * 4.0) * detail; }
  else if (id == 3 || id == 10 || id == 11 || id == 22) {
    // Layered strata (slate, red and sun rock), with thin cracks.
    float band = vnoise(vec2(P.y * 1.6 + vnoise(P.xz * 0.15) * 3.0, cell.x * 0.1));
    c *= 0.82 + 0.28 * band;
    float crack = smoothstep(0.035, 0.0, abs(vnoise(fine * 0.9) - 0.5));
    c *= 1.0 - 0.3 * crack * detail;
    if (id == 22) { vec2 g = fract(uv * 3.0) - 0.5; c *= mix(0.55, 1.05, smoothstep(0.5, 0.3, max(abs(g.x), abs(g.y)))); }
  } else if (id == 20) {
    // Cave rock: dark with bright veins.
    c *= 0.8 + 0.35 * mot;
    float v = abs(vnoise3(P * 0.55) - 0.5);
    float vein = smoothstep(0.03, 0.0, v);
    c = mix(c, vec3(0.32, 0.5, 0.75), vein * 0.35 * detail);
    emit += vein * 0.05 * detail;
  } else if (id == ${CRYSTAL} || id == ${CRYSTAL2}) {
    // Facets and an inner glow that pulses gently.
    vec2 q = uv * 2.0; vec2 g = fract(q) - 0.5;
    float facet = abs(g.x) + abs(g.y);
    float k = 0.75 + 0.35 * step(0.5, facet) + 0.2 * h12(floor(q) + cell.xy);
    float core = 1.0 - smoothstep(0.0, 0.7, length(uv - 0.5));
    emit *= 0.5 * (0.55 + 0.45 * k + 0.6 * core) * (0.85 + 0.15 * sin(uTime * 1.7 + h13(cell) * 6.28));
    c *= k;
    gloss = 0.9;
  } else if (id == 12) {
    // Frost: slight blue in the hollows, sparkles that catch the light.
    c *= 0.96 + 0.06 * mot;
    if (side) c = mix(BCOL[3], c, smoothstep(0.55, 0.75, uv.y + 0.1 * h12(vec2(floor(uv.x * 8.0), cell.z))));
  } else if (id == 25) {
    // Glacier ice: streaks and cracks, very glossy.
    c *= 0.88 + 0.2 * vnoise(vec2(fine.x * 0.6 + fine.y * 2.0, cell.z));
    c = mix(c, vec3(0.85, 0.95, 1.0), smoothstep(0.02, 0.0, abs(vnoise(fine * 1.1) - 0.5)) * 0.6);
  } else if (id == 7 || id == 26) {
    // Leaves and pine needles: clumps with darker gaps.
    float n = vnoise(fine * 2.2 + cell.xz);
    c *= 0.66 + 0.5 * n;
    c *= 0.9 + 0.2 * sp * detail;
  } else if (id == 6) {
    // Trunk: bark lines on the sides, rings on top.
    if (side) c *= 0.8 + 0.3 * vnoise(vec2((an.x > 0.5 ? P.z : P.x) * 6.0, P.y * 0.5));
    else c *= 0.85 + 0.25 * sin(length(fract(P.xz * 0.5) - 0.5) * 40.0);
  } else if (id == 13) {
    // Timber: planks with seams and grain.
    float row = floor(uv.y * 4.0);
    float seam = smoothstep(0.0, 0.05, min(fract(uv.y * 4.0), 1.0 - fract(uv.y * 4.0)));
    c *= (0.86 + 0.2 * h12(vec2(row, cell.x + cell.z))) * mix(0.68, 1.0, seam);
    c *= 0.92 + 0.1 * sin(uv.x * 30.0 + row * 7.0 + vnoise(uv * 8.0) * 3.0) * detail;
  } else if (id == 24) {
    // Brick: offset rows and mortar.
    float row = floor(uv.y * 4.0);
    float x = fract(uv.x * 2.0 + (mod(row, 2.0) * 0.5));
    float y = fract(uv.y * 4.0);
    float m = smoothstep(0.0, 0.06, min(min(x, 1.0 - x) * 0.5, min(y, 1.0 - y)));
    c = mix(c * 1.6 + 0.05, c * (0.85 + 0.3 * h12(vec2(floor(uv.x * 2.0 + mod(row, 2.0) * 0.5), row) + cell.xz)), m);
  } else if (id == 14 || id == 15) {
    // Shingles: rows with scalloped edges.
    float row = floor(uv.y * 4.0);
    float y = fract(uv.y * 4.0);
    float sc = abs(fract(uv.x * 4.0 + row * 0.5) - 0.5);
    c *= mix(0.7, 1.05, smoothstep(0.0, 0.25, y - sc * 0.3));
  } else if (id == 16 || id == 21) {
    // Lantern and lit window: glowing panes in a dark frame.
    vec2 g = abs(uv - 0.5);
    float pane = step(max(g.x, g.y), 0.36) * step(0.04, min(g.x, g.y));
    emit *= pane * (0.9 + 0.1 * sin(uTime * 3.0 + h13(cell) * 9.0));
    c = mix(c * 0.25, c, pane);
  } else if (id == 27) {
    // Ember rock: glowing cracks that drift.
    float n = vnoise(fine * 0.8 + vec2(uTime * 0.15, -uTime * 0.1)) * 0.7 + vnoise(fine * 2.4) * 0.3;
    float hot = smoothstep(0.42, 0.62, n);
    c = mix(vec3(0.08, 0.03, 0.02), c, hot);
    emit *= hot * (0.8 + 0.2 * sin(uTime * 2.0 + n * 6.0));
  } else if (id == 28) {
    // Glow caps: bright spots on a dark stem.
    vec2 g = fract(uv * 3.0) - 0.5;
    float spot = smoothstep(0.3, 0.18, length(g + 0.08 * vec2(h12(cell.xz), h12(cell.zy))));
    c = mix(c * 0.3, c, spot);
    emit *= spot * (0.8 + 0.2 * sin(uTime * 1.3 + h13(cell) * 6.0));
  } else if (id == 23) {
    float sl = step(0.5, fract(uv.x * 4.0));
    emit *= 0.5 + 0.5 * sl;
    c *= 0.6 + 0.4 * sl;
  }
  return c * cellTint * mix(1.0, bevel, 0.6 + 0.4 * detail);
}
`;
const WORLD_FS = `${NOISE}${SKYFN}${GRADE}${FOG}${blockTables()}${LIGHTING}${SURFACE}
in vec3 vWorld; in vec3 vN; flat in int vBlock; in float vAo; in float vSky; in vec3 vBl; in float vExtra;
uniform float uDetailFar;
out vec4 o;
void main(){
  vec3 N = normalize(vN);
  vec3 V = uEye - vWorld; float dist = length(V); V /= dist;
  float detail = 1.0 - smoothstep(uDetailFar * 0.4, uDetailFar, dist);
  int id = vBlock;
  float spec = BMAT[id].x, emit = BMAT[id].y, gloss = spec;
  vec3 base = surface(id, vWorld, N, detail, emit, gloss);
  float ao = pow(vAo * 0.75 + 0.25, 1.2);
  vec3 sunPart;
  vec3 L = lightAt(vWorld, N, V, ao, vSky, vBl, sunPart);
  vec3 col = base * L + base * emit * 2.6;
  // Sheen on glossy blocks (ice, crystals, snow) and frost sparkles.
  vec3 H = normalize(-uSunDir + V);
  float sh = pow(max(dot(N, H), 0.0), mix(16.0, 240.0, gloss));
  col += sunPart * sh * gloss * 0.6;
  if (id == 12) {
    vec2 fine = abs(N.y) > 0.5 ? vWorld.xz : vWorld.xy + vWorld.zy;
    float s = h12(floor(fine * 5.0));
    float tw = step(0.975, s) * pow(max(dot(reflect(-V, N), -uSunDir), 0.0), 3.0);
    col += uSunCol * tw * 1.6 * detail * smoothstep(0.6, 0.95, vSky);
  }
  col = mix(col, fogCol(-V), fogAmount(vWorld));
  o = outCol(col, 1.0);
}`;
const WATER_FS = `${NOISE}${SKYFN}${GRADE}${FOG}${LIGHTING}
in vec3 vWorld; in vec3 vN; flat in int vBlock; in float vAo; in float vSky; in vec3 vBl; in float vExtra;
uniform sampler2D uWaterMap; uniform vec3 uDeep; uniform vec3 uShallow; uniform float uDetailFar; uniform float uSeaDepth;
out vec4 o;
vec2 wave(vec2 p, vec2 d, float k, float a, float sp){ float ph = dot(p, d) * k + uTime * sp; return d * (a * k * cos(ph)); }
void main(){
  vec3 V = uEye - vWorld; float dist = length(V); V /= dist;
  float detail = 1.0 - smoothstep(uDetailFar * 0.5, uDetailFar * 1.6, dist);
  vec3 N = normalize(vN);
  vec2 p = vWorld.xz;
  if (N.y > 0.5) {
    vec2 g = wave(p, vec2(0.8, 0.6), 0.32, 0.12, 1.1) + wave(p, vec2(-0.5, 0.86), 0.55, 0.06, 1.6) + wave(p, vec2(0.96, -0.28), 1.1, 0.025, 2.3);
    g += (vec2(vnoise(p * 1.7 + uTime * 0.6), vnoise(p.yx * 1.9 - uTime * 0.5)) - 0.5) * 0.22 * detail;
    N = normalize(vec3(-g.x, 1.0, -g.y));
  }
  // Water map: foam at the shore, depth for the tint (the sea past the map is deep).
  vec2 m = (p - vec2(${OX.toFixed(1)}, ${OZ.toFixed(1)})) / vec2(${(NX * B).toFixed(1)}, ${(NZ * B).toFixed(1)});
  float foam = 0.0, depth = uSeaDepth;
  if (m.x > 0.0 && m.y > 0.0 && m.x < 1.0 && m.y < 1.0) { vec4 w = texture(uWaterMap, m); foam = w.r; depth = w.b > 0.5 ? max(w.g * 32.0, 0.5) : uSeaDepth; }
  float deep = 1.0 - exp(-depth * 0.22);
  vec3 sunPart;
  vec3 L = lightAt(vWorld, vec3(0, 1, 0), V, 1.0, vSky, vBl, sunPart);
  vec3 body = mix(uShallow, uDeep, deep) * L;
  vec3 R = reflect(-V, N);
  float fres = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 refl = mix(uCaveAmb * 2.0, skyCol(R), vSky * vSky) + vBl * vBl * uBlockGain * 1.4;
  vec3 col = mix(body, refl, fres);
  float glint = pow(max(dot(R, -uSunDir), 0.0), 380.0) * smoothstep(0.6, 0.95, vSky);
  col += uSunCol * glint * 5.0;
  float fn = vnoise(p * 1.4 + vec2(uTime * 0.25, -uTime * 0.18));
  float fo = foam * smoothstep(0.55, 0.85, fn * 0.6 + foam * 0.7);
  col = mix(col, L * 0.95 + 0.04, fo);
  float a = clamp(mix(0.55, 0.97, deep) + fres * 0.3 + fo, 0.0, 1.0);
  col = mix(col, fogCol(-V), fogAmount(vWorld));
  o = outCol(col, a);
}`;
const FALLS_FS = `${NOISE}${SKYFN}${GRADE}${FOG}${LIGHTING}
in vec3 vWorld; in vec3 vN; flat in int vBlock; in float vAo; in float vSky; in vec3 vBl; in float vExtra;
out vec4 o;
void main(){
  vec3 V = uEye - vWorld; float dist = length(V); V /= dist;
  vec3 N = normalize(vN);
  float hc = abs(N.x) > 0.5 ? vWorld.z : vWorld.x;
  // Streaks scroll down; their speed grows a little with the drop.
  float y = vWorld.y;
  float s1 = vnoise(vec2(hc * 3.1, (y + uTime * 14.0) * 0.11));
  float s2 = vnoise(vec2(hc * 7.3 + 4.0, (y + uTime * 19.0) * 0.23));
  float streak = smoothstep(0.35, 0.85, s1 * 0.6 + s2 * 0.4);
  float foam = 1.0 - smoothstep(0.0, 5.0, y - vExtra);
  vec3 sunPart;
  vec3 L = lightAt(vWorld, N, V, 1.0, vSky, vBl, sunPart);
  vec3 c = mix(vec3(0.36, 0.6, 0.78), vec3(0.95, 0.98, 1.0), clamp(0.3 + 0.6 * streak + foam, 0.0, 1.0)) * (L * 0.85 + 0.06);
  float a = clamp(0.5 + 0.4 * streak + foam * 0.5, 0.0, 0.95);
  c = mix(c, fogCol(-V), fogAmount(vWorld));
  o = outCol(c, a);
}`;
/** The renderer's composite, plus colour grading and a radial speed blur. */
const GLIDE_COMPOSITE = COMPOSITE_FS.replace(
  "out vec4 o;",
  "out vec4 o;\nuniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain; uniform float uSat; uniform float uContrast; uniform float uBlur;",
)
  .replace(
    "} else c = sampleHdr(uv);",
    `} else if (uBlur > 0.0) {
    vec2 dir = (uv - uFocus) * uBlur * 0.05;
    c = vec3(0.0);
    for (int i = 0; i < 6; i++) c += sampleHdr(uv - dir * float(i) / 6.0);
    c /= 6.0;
  } else c = sampleHdr(uv);`,
  )
  .replace(
    "c = aces(c);",
    `c = aces(c);
  c = c * uGain + uLift * (1.0 - c);
  c = pow(max(c, vec3(0.0)), 1.0 / uGamma);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp((mix(vec3(lum), c, uSat) - 0.5) * uContrast + 0.5, 0.0, 1.0);`,
  );

// ——————————————————————————— GPU side ———————————————————————————
type GChunk = { min: number[]; max: number[]; solid: WebGLBuffer | null; ns: number; water: WebGLBuffer | null; nw: number; falls: WebGLBuffer | null; nf: number };
export type GfxQuality = "high" | "medium" | "low";
/** Per-frame values the scene sets (cave darkness, exposure, speed blur…). */
export type GfxFrame = { cave: number; blur: number; exposure: number; bloom: number };
export class GlideGfx {
  r: Renderer;
  gl: WebGL2RenderingContext;
  ok = false;
  sky!: WebGLProgram;
  world!: WebGLProgram;
  water!: WebGLProgram;
  falls!: WebGLProgram;
  composite!: WebGLProgram;
  chunks: GChunk[] = [];
  outer: { buf: WebGLBuffer; n: number; water: boolean } | null = null;
  waterTex: WebGLTexture | null = null;
  mood: Mood = moodFor("day");
  frame: GfxFrame = { cave: 0, blur: 0, exposure: 1, bloom: 0 };
  quality: GfxQuality = "high";
  seaDepth = 10;
  /** Draw calls in the last frame (all views). */
  draws = 0;
  vertsDrawn = 0;
  error = "";
  constructor(r: Renderer) {
    this.r = r;
    this.gl = r.gl as WebGL2RenderingContext;
    if (!r.webgl2) {
      this.error = "Sky Glide's new look needs WebGL2";
      return;
    }
    try {
      const mk = (vs: string, fs: string) => this.program(vs, fs);
      this.sky = mk(QUAD_VS, SKY_FS);
      this.world = mk(WORLD_VS, WORLD_FS);
      this.water = mk(WORLD_VS, WATER_FS);
      this.falls = mk(WORLD_VS, FALLS_FS);
      this.composite = r.program(QUAD_VS, GLIDE_COMPOSITE);
      this.ok = true;
    } catch (e) {
      this.error = (e as Error).message;
      console.warn("Sky Glide shaders", e);
    }
  }
  program(vs: string, fs: string) {
    const gl = this.gl;
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, GLSL_HEAD + src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s) || "Shader error");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, make(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, "aPos");
    gl.bindAttribLocation(p, 1, "aNormal");
    gl.bindAttribLocation(p, 2, "aColor");
    gl.bindAttribLocation(p, 0, "aQuad");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || "Link error");
    this.r.locs.set(p, new Map());
    return p;
  }
  u(p: WebGLProgram, n: string) {
    return this.r.u(p, n);
  }
  clear() {
    const gl = this.gl;
    for (const c of this.chunks) for (const b of [c.solid, c.water, c.falls]) if (b) gl.deleteBuffer(b);
    this.chunks = [];
    if (this.outer) gl.deleteBuffer(this.outer.buf);
    this.outer = null;
  }
  buffer(data: ArrayBuffer) {
    if (!data.byteLength) return null;
    const gl = this.gl;
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  }
  addChunk(m: ChunkMesh) {
    this.chunks.push({
      min: m.min,
      max: m.max,
      solid: this.buffer(m.solid),
      ns: m.solid.byteLength / VERTEX_BYTES,
      water: this.buffer(m.water),
      nw: m.water.byteLength / VERTEX_BYTES,
      falls: this.buffer(m.falls),
      nf: m.falls.byteLength / VERTEX_BYTES,
    });
  }
  setWaterMap(data: Uint8Array) {
    const gl = this.gl;
    if (!this.waterTex) this.waterTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.waterTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, NX, NZ, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  /**
   * The ground or sea past the map edge, out to the horizon: four strips around the map. Their
   * inner edges have a vertex at every block, like the chunk borders, so they meet without cracks.
   */
  setOuter(y: number, water: boolean, block: number) {
    const gl = this.gl;
    if (this.outer) gl.deleteBuffer(this.outer.buf);
    const { buf, n } = outerFrame(y, water, block);
    this.outer = { buf: this.buffer(buf)!, n, water };
  }
  bind(buf: WebGLBuffer, positionsOnly = false) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VERTEX_BYTES, 0);
    if (positionsOnly) {
      gl.disableVertexAttribArray(1);
      gl.disableVertexAttribArray(2);
    } else {
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, false, VERTEX_BYTES, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, VERTEX_BYTES, 16);
    }
    gl.disableVertexAttribArray(3);
  }
  draw(buf: WebGLBuffer | null, n: number, positionsOnly = false) {
    if (!buf || !n) return;
    this.bind(buf, positionsOnly);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, n);
    this.draws++;
    this.vertsDrawn += n;
  }
  /** Common uniforms: sky, fog, lights, grade, shadows. */
  common(p: WebGLProgram, v: ViewDraw, ctx: FrameCtx) {
    const gl = this.gl,
      m = this.mood,
      l = ctx.light;
    gl.useProgram(p);
    const u = (n: string) => this.u(p, n);
    gl.uniform3fv(u("uZenith"), m.zenith);
    gl.uniform3fv(u("uHorizon"), m.horizon);
    gl.uniform3fv(u("uHaze"), m.haze);
    gl.uniform3fv(u("uSunDir"), l.sunDir);
    gl.uniform3fv(u("uSunCol"), l.sunColor);
    gl.uniform1f(u("uSunGlow"), m.sunGlow);
    gl.uniform1f(u("uCave"), this.frame.cave);
    gl.uniform3fv(u("uCaveFog"), m.caveFog);
    gl.uniform1f(u("uDirect"), ctx.direct ? 1 : 0);
    gl.uniform1f(u("uExposure"), l.exposure);
    gl.uniform3fv(u("uLift"), m.lift);
    gl.uniform3fv(u("uGamma"), m.gamma);
    gl.uniform3fv(u("uGain"), m.gain);
    gl.uniform1f(u("uSat"), m.sat);
    gl.uniform1f(u("uContrast"), m.contrast);
    gl.uniform3fv(u("uEye"), v.eye);
    gl.uniform1f(u("uTime"), ctx.time);
    gl.uniformMatrix4fv(u("uVP"), false, v.vp);
    // Fog: the cave pulls it in and tints it.
    const near = l.fogNear * (1 - this.frame.cave * 0.6),
      far = l.fogFar * (1 - this.frame.cave * 0.55);
    gl.uniform2f(u("uFog"), near, far);
    gl.uniform1f(u("uHeightFog"), m.heightFog);
    gl.uniform1f(u("uFogBase"), m.fogBase);
    gl.uniform3fv(u("uSkyAmb"), l.skyAmb);
    gl.uniform3fv(u("uGroundAmb"), l.groundAmb);
    gl.uniform3fv(u("uCaveAmb"), m.caveAmb);
    gl.uniform3fv(u("uBounce"), m.bounce);
    gl.uniform3fv(u("uRim"), m.rim);
    gl.uniform1f(u("uBlockGain"), m.blockGain);
    gl.uniform1f(u("uDetailFar"), this.quality === "low" ? 45 : this.quality === "medium" ? 70 : 95);
    gl.uniformMatrix4fv(u("uLightVP"), false, ctx.lightVP);
    gl.uniform1f(u("uShadowOn"), ctx.shadow ? 1 : 0);
    gl.uniform1f(u("uShadowTexel"), ctx.shadowTexel);
    gl.uniform1i(u("uPcf"), this.quality === "high" ? 1 : 0);
    gl.uniform1i(u("uShadow"), 2);
    gl.uniform1i(u("uWaterMap"), 3);
    if (ctx.shadow) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, ctx.shadow);
    }
  }
  visible(c: GChunk, v: ViewDraw) {
    return this.r.chunkVisible(c as unknown as { min: V3; max: V3 }, v.vp, v.eye);
  }
  hooks(): RenderHooks {
    return {
      noReflection: true,
      shadowBox: { r: 46, back: 150, far: 300, snap: true },
      shadow: () => {
        const gl = this.gl;
        const lv = this.r.lightVP,
          fo = this.r.lightFocus;
        for (const c of this.chunks) if (c.solid && this.r.chunkVisible(c as unknown as { min: V3; max: V3 }, lv, fo)) this.draw(c.solid, c.ns, true);
        void gl;
      },
      sky: (v, ctx) => {
        const gl = this.gl,
          p = this.sky,
          m = this.mood;
        // No reflection texture in Sky Glide: unit 1 (the shared shader's uRefl) may still hold
        // last frame's bloom or HDR target, which would form a feedback loop. Empty it.
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0);
        this.common(p, v, ctx);
        const u = (n: string) => this.u(p, n);
        gl.uniformMatrix4fv(u("uInvVP"), false, invert(v.vp));
        gl.uniform1f(u("uSunDisc"), m.sunDisc);
        gl.uniform1f(u("uSunSize"), m.sunSize);
        gl.uniform1f(u("uClouds"), m.clouds);
        gl.uniform3fv(u("uCloudLit"), m.cloudLit);
        gl.uniform3fv(u("uCloudShade"), m.cloudShade);
        gl.uniform1f(u("uStars"), m.stars);
        gl.uniform1i(u("uOct"), this.quality === "high" ? 5 : this.quality === "medium" ? 4 : 3);
        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        this.r.quadDraw();
        this.draws++;
        gl.depthMask(true);
        gl.enable(gl.DEPTH_TEST);
      },
      opaque: (v, ctx) => {
        const gl = this.gl;
        this.common(this.world, v, ctx);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        for (const c of this.chunks) if (c.solid && this.visible(c, v)) this.draw(c.solid, c.ns);
        if (this.outer && !this.outer.water) this.draw(this.outer.buf, this.outer.n);
        gl.disable(gl.CULL_FACE);
      },
      transparent: (v, ctx) => {
        const gl = this.gl;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        const p = this.water;
        this.common(p, v, ctx);
        gl.uniform3fv(this.u(p, "uDeep"), this.mood.waterDeep);
        gl.uniform3fv(this.u(p, "uShallow"), this.mood.waterShallow);
        gl.uniform1f(this.u(p, "uSeaDepth"), this.seaDepth);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, this.waterTex);
        if (this.outer?.water) this.draw(this.outer.buf, this.outer.n);
        for (const c of this.chunks) if (c.water && this.visible(c, v)) this.draw(c.water, c.nw);
        this.common(this.falls, v, ctx);
        for (const c of this.chunks) if (c.falls && this.visible(c, v)) this.draw(c.falls, c.nf);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.activeTexture(gl.TEXTURE0);
      },
      composite: this.composite,
      compositeUniforms: (p) => {
        const gl = this.gl,
          m = this.mood;
        gl.uniform3fv(this.u(p, "uLift"), m.lift);
        gl.uniform3fv(this.u(p, "uGamma"), m.gamma);
        gl.uniform3fv(this.u(p, "uGain"), m.gain);
        gl.uniform1f(this.u(p, "uSat"), m.sat);
        gl.uniform1f(this.u(p, "uContrast"), m.contrast);
        gl.uniform1f(this.u(p, "uBlur"), this.frame.blur);
      },
    };
  }
}
/** Inverse of a 4×4 matrix (column-major). */
export function invert(m: number[]) {
  const inv = new Array(16);
  inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
  inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
  inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
  inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
  inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
  inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
  inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
  inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
  inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
  inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
  inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
  inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
  inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
  inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
  inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
  inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
  let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
  det = det ? 1 / det : 0;
  return inv.map((x: number) => x * det);
}
