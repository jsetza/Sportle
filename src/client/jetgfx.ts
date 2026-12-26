/**
 * Sky Aces' own GPU passes ("grown-up" look), plugged into the shared renderer through its opt-in
 * hooks. Only the Sky Aces scene installs them, so every other game renders exactly as before.
 *
 * - sky: scattering-style gradient from the sun's height, a sun disc and glow, the moon, stars and
 *   (Frozen Fjords at night) an aurora, and a thin high cirrus layer;
 * - terrain: the map heightfield in 16×16 chunks with three levels of detail (shared index
 *   buffers, skirts hide the seams), frustum culled; sand, grass, rock strata, snow by height and
 *   slope; sun shadows near the action; aerial-perspective fog;
 * - ocean: a wide disc around the camera with layered waves, fresnel sky reflection, sun glint,
 *   shallow-water colour and shore foam from a depth map, and ship wakes;
 * - bodies: jets, ships, missiles, crates and props with a PBR-lite material (GGX specular, Schlick
 *   fresnel, a sky reflection blurred by roughness, metal and paint slots), see-through canopies;
 * - particles: soft camera-facing sprites and ribbons (clouds, smoke, fire, contrails, tracers,
 *   flares, afterburners), one blended and one additive batch per view;
 * - storm: the closing zone wall; composite: filmic grade, cloud white-out, a red damage edge,
 *   storm tint and a light speed blur.
 *
 * Everything is procedural (no texture files) and original.
 */
import { COMPOSITE_FS, QUAD_VS } from "./renderer.ts";
import type { FrameCtx, Lighting, Renderer, RenderHooks, ViewDraw } from "./renderer.ts";
import { AIR_STRIDE, crateMesh, jetMesh, missileMesh, shipMesh, MeshBuilder, AIR_MATERIALS } from "./aircraftmesh.ts";
import type { Lod } from "./aircraftmesh.ts";
import { CELL, DECK, HALF, N, mapDef, rng, terrain } from "../shared/jets.ts";
import type { MapId, TimeId } from "../shared/jets.ts";
import type { JetType } from "../shared/aircraft.ts";

type V3 = [number, number, number];
const lin = (c: readonly number[]): V3 => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const unit = (x: number, y: number, z: number): V3 => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

// ——————————————————————————— Looks per map and time of day ———————————————————————————
export type Mood = {
  zenith: V3;
  horizon: V3;
  haze: V3;
  sunGlow: number;
  sunDisc: number;
  sunSize: number;
  moon: number;
  stars: number;
  aurora: number;
  cirrus: number;
  fogDist: number;
  heightFog: number;
  waterDeep: V3;
  waterShallow: V3;
  cloudLit: V3;
  cloudShade: V3;
  lift: V3;
  gamma: V3;
  gain: V3;
  sat: number;
  contrast: number;
};
export function moodFor(map: MapId, time: TimeId): Mood {
  let m: Mood = {
    zenith: lin([0.2, 0.42, 0.85]),
    horizon: lin([0.7, 0.82, 0.96]),
    haze: lin([0.62, 0.7, 0.8]),
    sunGlow: 1,
    sunDisc: 40,
    sunSize: 0.012,
    moon: 0,
    stars: 0,
    aurora: 0,
    cirrus: 0.5,
    fogDist: 9000,
    heightFog: 0.3,
    waterDeep: lin([0.02, 0.12, 0.24]),
    waterShallow: lin([0.1, 0.55, 0.6]),
    cloudLit: [1.5, 1.48, 1.44],
    cloudShade: lin([0.58, 0.63, 0.74]),
    lift: [0, 0, 0.01],
    gamma: [1, 1, 1],
    gain: [1.02, 1, 0.98],
    sat: 1.1,
    contrast: 1.05,
  };
  if (time === "dawn")
    m = { ...m, zenith: lin([0.22, 0.3, 0.6]), horizon: lin([1.0, 0.7, 0.58]), haze: lin([0.78, 0.6, 0.62]), sunGlow: 1.8, sunDisc: 26, sunSize: 0.016, cirrus: 0.6, fogDist: 7000, heightFog: 0.5, cloudLit: [1.6, 1.12, 0.95], cloudShade: lin([0.5, 0.42, 0.55]), gain: [1.04, 0.99, 0.98], waterDeep: lin([0.04, 0.1, 0.22]), waterShallow: lin([0.25, 0.45, 0.55]) };
  else if (time === "sunset")
    m = { ...m, zenith: lin([0.24, 0.26, 0.52]), horizon: lin([1.0, 0.56, 0.32]), haze: lin([0.72, 0.48, 0.42]), sunGlow: 2.2, sunDisc: 22, sunSize: 0.018, cirrus: 0.7, fogDist: 7500, heightFog: 0.45, cloudLit: [1.75, 0.95, 0.62], cloudShade: lin([0.45, 0.34, 0.46]), gain: [1.06, 0.98, 0.94], sat: 1.15, waterDeep: lin([0.05, 0.08, 0.18]), waterShallow: lin([0.32, 0.38, 0.45]) };
  else if (time === "night")
    m = { ...m, zenith: lin([0.01, 0.02, 0.06]), horizon: lin([0.06, 0.08, 0.16]), haze: lin([0.04, 0.05, 0.1]), sunGlow: 0.35, sunDisc: 6, sunSize: 0.02, moon: 1, stars: 1, cirrus: 0.25, fogDist: 6500, heightFog: 0.4, cloudLit: lin([0.32, 0.36, 0.5]), cloudShade: lin([0.06, 0.07, 0.12]), gain: [0.96, 1, 1.08], lift: [0, 0.005, 0.02], waterDeep: lin([0.005, 0.02, 0.05]), waterShallow: lin([0.02, 0.07, 0.12]) };
  if (map === "canyon") m = { ...m, horizon: m.horizon.map((v, i) => v * [1.06, 0.98, 0.88][i]) as V3, haze: m.haze.map((v, i) => v * [1.12, 0.96, 0.82][i]) as V3, fogDist: m.fogDist * 1.15, heightFog: m.heightFog * 0.6, gain: [m.gain[0] * 1.03, m.gain[1], m.gain[2] * 0.96] };
  if (map === "fjords") m = { ...m, horizon: m.horizon.map((v, i) => v * [0.92, 0.98, 1.08][i]) as V3, haze: m.haze.map((v, i) => v * [0.9, 0.98, 1.1][i]) as V3, fogDist: m.fogDist * 0.8, aurora: time === "night" ? 1 : 0, sat: m.sat * 0.95 };
  return m;
}
/** Sun (or moon) light, ambient and fog distances for a map and time. */
export function jetLighting(map: MapId, time: TimeId): Lighting {
  const m = moodFor(map, time);
  const base = { sky: m.horizon.map((v) => v ** (1 / 2.2)) as V3, spots: [], fogNear: 300, fogFar: m.fogDist };
  if (time === "dawn") return { ...base, sunDir: unit(-0.85, -0.16, 0.5), sunColor: [2.1, 1.35, 1.0], skyAmb: [0.32, 0.3, 0.42], groundAmb: [0.12, 0.08, 0.07], exposure: 1.05, bloom: 0.12 };
  if (time === "sunset") return { ...base, sunDir: unit(0.82, -0.12, -0.55), sunColor: [2.3, 1.2, 0.68], skyAmb: [0.3, 0.24, 0.36], groundAmb: [0.12, 0.07, 0.06], exposure: 1.05, bloom: 0.14 };
  if (time === "night") return { ...base, sunDir: unit(0.3, -0.55, 0.6), sunColor: [0.36, 0.42, 0.62], skyAmb: [0.05, 0.06, 0.11], groundAmb: [0.02, 0.02, 0.03], exposure: 1.55, bloom: 0.22 };
  return { ...base, sunDir: unit(-0.35, -0.86, -0.36), sunColor: [2.4, 2.3, 2.1], skyAmb: [0.4, 0.5, 0.7], groundAmb: [0.14, 0.12, 0.09], exposure: 0.95, bloom: 0.08 };
}

// ——————————————————————————— GLSL ———————————————————————————
const GLSL_HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
`;
const NOISE = `
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1,0)), f.x), mix(h12(i + vec2(0,1)), h12(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p, int oct){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { if (i >= oct) break; s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; } return s; }
`;
/** Sky colour in a direction (also the fog colour): gradient, haze below the horizon, sun glow. */
const SKYFN = `
uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uHaze; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uSunGlow;
vec3 skyCol(vec3 d){
  float h = d.y;
  vec3 c = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.45));
  c = mix(c, uHaze, smoothstep(0.02, -0.25, h));
  float s = max(dot(d, -uSunDir), 0.0);
  c += uSunCol * (pow(s, 4.0) * 0.08 + pow(s, 40.0) * 0.22) * uSunGlow;
  return c;
}
`;
const GRADE = `
uniform float uDirect; uniform float uExposure;
uniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain; uniform float uSat; uniform float uContrast;
vec4 outCol(vec3 c, float a){
  if (uDirect > 0.5) {
    vec3 x = c * uExposure;
    x = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    x = x * uGain + uLift * (1.0 - x);
    float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
    x = clamp((mix(vec3(l), x, uSat) - 0.5) * uContrast + 0.5, 0.0, 1.0);
    return vec4(pow(x, vec3(1.0 / 2.2)), a);
  }
  return vec4(c, a);
}
`;
const FOG = `
uniform vec3 uEye; uniform float uFogDist; uniform float uHeightFog;
float fogAmount(vec3 p){
  float d = length(p - uEye);
  float f = 1.0 - exp(-d / uFogDist);
  // Thicker low down (sea haze, valley mist), thinner high up.
  float hgt = exp(-max(min(p.y, uEye.y), 0.0) / 600.0) * uHeightFog * (1.0 - exp(-d / 2500.0));
  return clamp(max(f * f * 0.9 + f * 0.1, hgt), 0.0, 1.0);
}
`;
const SHADOW = `
uniform float uShadowOn; uniform float uShadowTexel; uniform sampler2DShadow uShadow; uniform int uPcf;
uniform mat4 uLightVP;
float shadowAt(vec3 W, vec3 N){
  if (uShadowOn < 0.5) return 1.0;
  vec4 l = uLightVP * vec4(W, 1.0);
  vec3 p = l.xyz / l.w * 0.5 + 0.5;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  vec2 e = min(p.xy, 1.0 - p.xy);
  float edge = smoothstep(0.0, 0.08, min(e.x, e.y));
  float ndl = max(dot(N, -uSunDir), 0.0);
  p.z -= 0.0008 + 0.002 * (1.0 - ndl);
  float s = 0.0, n = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    if (uPcf == 0 && (x != 0 || y != 0)) continue;
    s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * uShadowTexel * 1.3, p.z)); n += 1.0;
  }
  return mix(1.0, s / n, edge);
}
`;
const SKY_FS = `${NOISE}${SKYFN}${GRADE}
in vec2 vUv; out vec4 o;
uniform mat4 uInvVP; uniform vec3 uEye; uniform float uTime;
uniform float uSunDisc; uniform float uSunSize; uniform float uMoon; uniform float uStars; uniform float uAurora; uniform float uCirrus;
uniform vec3 uCloudLit; uniform vec3 uCloudShade;
void main(){
  vec4 a = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(a.xyz / a.w - uEye);
  vec3 c = skyCol(d);
  float s = max(dot(d, -uSunDir), 0.0);
  float cs = cos(uSunSize);
  float disc = smoothstep(cs, mix(cs, 1.0, 0.2), s);
  vec3 sun = uSunCol * disc * uSunDisc * (uMoon > 0.5 ? 0.0 : 1.0);
  if (uMoon > 0.5) {
    // The moon: a pale disc with soft maria, in the light's direction.
    float md = smoothstep(cos(0.03), cos(0.027), s);
    vec3 q = d - (-uSunDir);
    float mar = 0.75 + 0.25 * vnoise(q.xz * 220.0 + 3.0);
    sun += vec3(0.85, 0.88, 0.95) * md * 3.0 * mar;
  }
  if (uStars > 0.0 && d.y > 0.0) {
    vec3 q = d * 300.0;
    float st = step(0.9982, h13(floor(q)));
    float tw = 0.6 + 0.4 * sin(uTime * 2.3 + h13(floor(q) + 3.0) * 40.0);
    c += vec3(0.9, 0.95, 1.0) * st * tw * smoothstep(0.0, 0.2, d.y) * 1.6 * uStars;
    // The milky band.
    float band = exp(-pow(dot(d, normalize(vec3(0.3, 0.5, -0.8))) * 3.0, 2.0));
    c += vec3(0.1, 0.11, 0.16) * band * fbm(d.xz * 9.0, 4) * uStars;
  }
  if (uAurora > 0.0 && d.y > 0.02) {
    // Green-to-violet curtains drifting high in the north.
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      float h = 2200.0 + float(i) * 260.0;
      float t = (h - uEye.y) / max(d.y, 0.03);
      vec2 p = (uEye.xz + d.xz * t) * 0.00022;
      float f = vnoise(vec2(p.x * 2.0 + uTime * 0.02, p.y * 0.4)) * 6.283;
      float curtain = pow(max(0.0, sin(p.y * 7.0 + sin(p.x * 3.0 + f) * 1.6 + uTime * 0.05)), 10.0);
      vec3 col = mix(vec3(0.15, 1.0, 0.45), vec3(0.55, 0.2, 0.9), float(i) / 6.0);
      acc += col * curtain * (1.0 - float(i) / 7.0);
    }
    c += acc * 0.22 * smoothstep(0.02, 0.25, d.y) * uAurora;
  }
  if (d.y > 0.0 && uCirrus > 0.0) {
    // Thin, streaky cirrus very high up.
    float t = (7500.0 - uEye.y) / max(d.y, 0.02);
    vec2 q = (uEye.xz + d.xz * t) * 0.00012 + vec2(uTime * 0.0015, 0.0);
    float n = fbm(vec2(q.x * 3.0, q.y * 0.8), 5);
    float cov = smoothstep(0.52, 0.85, n) * uCirrus;
    vec3 cc = mix(uCloudShade, uCloudLit, 0.6 + 0.4 * pow(s, 3.0));
    float fade = smoothstep(0.0, 0.15, d.y);
    c = mix(c, cc, cov * fade * 0.65);
    sun *= 1.0 - cov * fade * 0.7;
  }
  c += sun;
  o = outCol(c, 1.0);
}`;
const TERRAIN_VS = `
in vec3 aPos; in vec3 aNormal;
uniform mat4 uVP;
out vec3 vW; out vec3 vN;
void main(){ vW = aPos; vN = aNormal; gl_Position = uVP * vec4(aPos, 1.0); }`;
const TERRAIN_FS = `${NOISE}${SKYFN}${GRADE}${FOG}${SHADOW}
in vec3 vW; in vec3 vN; out vec4 o;
uniform vec3 uLow; uniform vec3 uMid; uniform vec3 uHigh; uniform vec3 uRock; uniform float uSnow; uniform int uKind; uniform float uSea;
uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform float uTime;
float fieldId(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  if (uSea > 0.5 && vW.y < -0.5) discard; // under the sea: the ocean pass draws it
  vec3 N = normalize(vN);
  vec3 V = uEye - vW; float dist = length(V); V /= dist;
  float detail = 1.0 - smoothstep(900.0, 3500.0, dist);
  vec2 p = vW.xz;
  float n1 = fbm(p * 0.0035, 4);
  float n2 = vnoise(p * 0.045) * 0.6 + vnoise(p * 0.19) * 0.4;
  // Detail bumps (fade with distance).
  vec2 g = vec2(vnoise(p * 0.08 + 1.3) - 0.5, vnoise(p.yx * 0.08 - 2.1) - 0.5) * 0.5 * detail;
  N = normalize(N + vec3(g.x, 0.0, g.y));
  float slope = 1.0 - N.y;
  float h = vW.y + (n1 - 0.5) * 50.0;
  vec3 c = mix(uLow, uMid, smoothstep(6.0, 40.0, h));
  c = mix(c, uHigh, smoothstep(140.0, 340.0, h));
  vec3 rock = uRock * (0.75 + 0.45 * n2);
  if (uKind == 1) {
    // Red Canyon: layered strata in the walls and on the mesas.
    float band = vnoise(vec2(vW.y * 0.09 + n1 * 2.5, n1 * 4.0));
    rock *= 0.7 + 0.55 * band;
    c *= 0.85 + 0.3 * vnoise(vec2(vW.y * 0.04, n1 * 3.0));
  }
  if (uKind == 0) {
    // Flat country seen from the air: a patchwork of fields with hedges, crop rows and woods.
    float flat_ = smoothstep(0.05, 0.012, 1.0 - normalize(vN).y);
    vec2 t = vec2(p.x * 0.94 + p.y * 0.34, p.y * 0.94 - p.x * 0.34) + (vec2(vnoise(p * 0.004), vnoise(p.yx * 0.004 + 7.0)) - 0.5) * 60.0;
    vec2 size = vec2(230.0, 150.0); t.x += 115.0 * step(0.5, fract(floor(t.y / size.y) * 0.5)); vec2 q = t / size, id = floor(q), e = (0.5 - abs(fract(q) - 0.5)) * size;
    float pick = fieldId(id), near = min(e.x, e.y), px = max(fwidth(t.x), fwidth(t.y));
    vec3 crop = pick < 0.35 ? vec3(0.72, 0.92, 0.62) : pick < 0.6 ? vec3(1.35, 1.12, 0.62) : pick < 0.8 ? vec3(0.95, 1.18, 0.75) : vec3(1.12, 0.82, 0.62);
    float rows = sin((pick < 0.5 ? t.x : t.y) * 1.1) * smoothstep(1.6, 0.5, px);
    float wood = smoothstep(0.56, 0.62, vnoise(p * 0.0031 + 11.0) * 0.8 + n2 * 0.2);
    float hedge = smoothstep(3.5 + px, 2.0, near) * (0.55 + 0.45 * vnoise(p * 0.12));
    vec3 land = c * mix(vec3(1.0), crop * (1.0 + 0.10 * rows), 0.8); land = mix(land, c * vec3(0.38, 0.46, 0.36), hedge);
    land = mix(land, c * vec3(0.32, 0.44, 0.32) * (0.6 + 0.9 * vnoise(p * 0.16)), wood);
    c = mix(c, land, flat_);
  }
  float rockK = smoothstep(0.26, 0.48, slope + (n2 - 0.5) * 0.18);
  c = mix(c, rock, rockK);
  if (uSea > 0.5) {
    // Beaches just above the water, wet sand right at the edge.
    float beach = (1.0 - smoothstep(2.0, 9.0 + n2 * 6.0, vW.y)) * (1.0 - rockK);
    c = mix(c, vec3(0.78, 0.7, 0.52), beach);
    c *= mix(0.62, 1.0, smoothstep(-0.5, 1.5, vW.y));
  }
  float snowK = smoothstep(uSnow - 50.0, uSnow + 30.0, h) * smoothstep(0.55, 0.25, slope);
  if (uKind == 2) snowK = max(snowK, smoothstep(0.32, 0.12, slope) * smoothstep(40.0, 160.0, h));
  c = mix(c, vec3(0.9, 0.93, 0.98), snowK);
  c *= 0.88 + 0.24 * n2 * detail;
  // Grit and turf up close.
  float close_ = 1.0 - smoothstep(150.0, 700.0, dist);
  if (close_ > 0.0) c *= 1.0 + (vnoise(p * 0.7 + vW.y * 0.5) * 0.6 + vnoise(p * 2.3 - vW.y) * 0.4 - 0.5) * 0.5 * close_;
  float ndl = max(dot(N, -uSunDir), 0.0);
  // The shade of clouds drifting over.
  float sh = shadowAt(vW, N) * (1.0 - 0.42 * smoothstep(0.52, 0.72, vnoise(p * 0.0014 + uTime * vec2(0.006, 0.003)) * 0.75 + vnoise(p * 0.005 + uTime * 0.008) * 0.25));
  vec3 hemi = mix(uGroundAmb, uSkyAmb, N.y * 0.5 + 0.5);
  vec3 col = c * (uSunCol * ndl * sh + hemi);
  // A little sheen on snow.
  vec3 H = normalize(-uSunDir + V);
  col += uSunCol * pow(max(dot(N, H), 0.0), 60.0) * 0.25 * snowK * sh;
  col = mix(col, skyCol(-V), fogAmount(vW));
  o = outCol(col, 1.0);
}`;
const OCEAN_VS = `
in vec3 aPos;
uniform mat4 uVP; uniform vec3 uEye; uniform float uR;
out vec3 vW;
void main(){ vec3 w = vec3(uEye.x + aPos.x * uR, 0.0, uEye.z + aPos.z * uR); vW = w; gl_Position = uVP * vec4(w, 1.0); }`;
const OCEAN_FS = `${NOISE}${SKYFN}${GRADE}${FOG}${SHADOW}
in vec3 vW; out vec4 o;
uniform float uTime; uniform sampler2D uDepth; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSkyAmb; uniform vec3 uGroundAmb;
uniform vec4 uShips[4]; uniform int uShipN; uniform float uHalf;
vec2 wave(vec2 p, vec2 d, float k, float a, float sp){ float ph = dot(p, d) * k + uTime * sp; return d * (a * k * cos(ph)); }
void main(){
  vec3 V = uEye - vW; float dist = length(V); V /= dist;
  float detail = 1.0 - smoothstep(600.0, 4000.0, dist);
  vec2 p = vW.xz;
  vec2 g = wave(p, vec2(0.8, 0.6), 0.035, 0.9, 0.9) + wave(p, vec2(-0.6, 0.8), 0.06, 0.5, 1.3) + wave(p, vec2(0.95, -0.3), 0.13, 0.22, 2.0);
  g += (vec2(vnoise(p * 0.21 + uTime * 0.25), vnoise(p.yx * 0.23 - uTime * 0.21)) - 0.5) * 0.55 * detail;
  g += (vec2(vnoise(p * 0.9 + uTime * 0.6), vnoise(p.yx * 1.1 - uTime * 0.5)) - 0.5) * 0.3 * detail * detail;
  g *= mix(0.35, 1.0, detail);
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  // Depth (0 = at the shore, 1 = 60 m or more) from the map.
  vec2 m = (p + uHalf) / (2.0 * uHalf);
  float depth = 1.0;
  if (m.x > 0.0 && m.y > 0.0 && m.x < 1.0 && m.y < 1.0) depth = texture(uDepth, m).r;
  float deep = smoothstep(0.0, 0.5, depth);
  // Shore foam in bands that move in toward the beach.
  float band = sin(depth * 160.0 - uTime * 1.6 + vnoise(p * 0.05) * 6.0) * 0.5 + 0.5;
  float foam = (1.0 - smoothstep(0.0, 0.05, depth)) * (0.55 + 0.45 * band) * smoothstep(0.4, 0.7, vnoise(p * 0.12 + uTime * 0.1) + 0.3);
  // Ship wakes: a widening white trail behind each hull and a bow wave.
  for (int i = 0; i < 4; i++) {
    if (i >= uShipN) break;
    vec4 s = uShips[i];
    vec2 f = vec2(cos(s.z), sin(s.z));
    vec2 rel = p - s.xy;
    float along = dot(rel, f), side = dot(rel, vec2(-f.y, f.x));
    float back = -along - s.w;
    if (back > -s.w * 2.0 && back < 1400.0) {
      float w = 10.0 + max(back, 0.0) * 0.12;
      float core = 1.0 - smoothstep(w * 0.4, w, abs(side));
      float edge = exp(-pow((abs(side) - w * 0.9) / (2.0 + back * 0.02), 2.0)) * step(0.0, back);
      float fade = 1.0 - smoothstep(200.0, 1400.0, back);
      float hull = 1.0 - smoothstep(s.w * 0.12 + 2.0, s.w * 0.16 + 8.0, abs(side));
      float bow = smoothstep(s.w * 1.05, s.w * 0.9, along) * smoothstep(s.w * 0.6, s.w * 0.95, along) * (1.0 - smoothstep(s.w * 0.14, s.w * 0.3, abs(side)));
      float n = vnoise(vec2(along * 0.15, side * 0.4) + uTime * 0.3);
      foam = max(foam, (core * 0.75 + edge * 0.6) * fade * (0.5 + 0.5 * n) * step(0.0, back + s.w * 0.1));
      foam = max(foam, bow * 0.8 * n);
      N = normalize(mix(N, vec3(0.0, 1.0, 0.0), hull * 0.5));
    }
  }
  float ndl = max(N.y * -uSunDir.y, 0.0);
  float sh = shadowAt(vW, vec3(0.0, 1.0, 0.0));
  vec3 L = uSunCol * max(-uSunDir.y, 0.0) * sh + uSkyAmb;
  vec3 body = mix(vec3(0.55, 0.62, 0.5) * 0.6, uShallow, smoothstep(0.0, 0.08, depth));
  body = mix(body, uDeep, deep) * L;
  // Light scattering through wave crests facing the sun.
  body += uShallow * uSunCol * pow(max(dot(V, uSunDir), 0.0), 4.0) * 0.08 * max(g.x + g.y, 0.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 col = mix(body, skyCol(R) * 0.95, fres);
  float glint = pow(max(dot(R, -uSunDir), 0.0), mix(180.0, 900.0, detail));
  col += uSunCol * glint * mix(2.0, 9.0, detail) * sh;
  col = mix(col, (uSunCol * max(-uSunDir.y, 0.05) + uSkyAmb) * 0.9, clamp(foam, 0.0, 1.0));
  col = mix(col, skyCol(-V), fogAmount(vW));
  o = outCol(col, 1.0);
}`;
const BODY_VS = `
in vec3 aPos; in vec3 aNormal; in vec3 aColor; in vec4 aMat;
uniform mat4 uVP; uniform mat4 uModel;
out vec3 vW; out vec3 vN; out vec3 vCol; out vec4 vMat; out vec3 vLocal;
void main(){
  vec4 w = uModel * vec4(aPos, 1.0);
  vW = w.xyz; vN = mat3(uModel) * aNormal; vCol = aColor; vMat = aMat; vLocal = aPos;
  gl_Position = uVP * w;
}`;
const BODY_FS = `${NOISE}${SKYFN}${GRADE}${FOG}${SHADOW}
in vec3 vW; in vec3 vN; in vec3 vCol; in vec4 vMat; in vec3 vLocal; out vec4 o;
uniform vec3 uBody; uniform vec3 uDark; uniform vec3 uAccent; uniform vec3 uPilot; uniform float uHit; uniform float uScorch; uniform float uAlpha; uniform float uGlow;
uniform vec3 uSkyAmb; uniform vec3 uGroundAmb; uniform float uPanel;
const float PI = 3.14159265;
void main(){
  vec3 N = normalize(vN);
  vec3 V = uEye - vW; float dist = length(V); V /= dist;
  if (dot(N, V) < 0.0) N = -N; // thin parts seen from behind
  int slot = int(vMat.z + 0.5);
  vec3 base = slot == 1 ? uBody : slot == 2 ? uDark : slot == 3 ? uAccent : slot == 7 ? uPilot : vCol;
  float rough = vMat.x, metal = vMat.y, emit = vMat.w;
  if (slot == 3) emit += uGlow;
  // Panel lines and a faint wear pattern on painted parts (local space: they stay on the jet).
  if ((slot == 1 || slot == 2) && uPanel > 0.0) {
    float l1 = smoothstep(0.03, 0.0, abs(fract(vLocal.x / 1.7) - 0.5) - 0.47);
    float l2 = smoothstep(0.03, 0.0, abs(fract(vLocal.z / 1.3 + 0.25) - 0.5) - 0.47);
    base *= 1.0 - 0.18 * max(l1, l2) * uPanel;
    rough = clamp(rough + (vnoise(vLocal.xz * 3.0) - 0.5) * 0.15, 0.05, 1.0);
  }
  if (uScorch > 0.0) {
    float n = vnoise(vLocal.xz * 1.7 + vLocal.y);
    base *= mix(1.0, 0.25, uScorch * smoothstep(0.35, 0.8, n));
  }
  vec3 L = -uSunDir;
  vec3 H = normalize(L + V);
  float ndl = max(dot(N, L), 0.0), ndv = max(dot(N, V), 0.001), ndh = max(dot(N, H), 0.0), vdh = max(dot(V, H), 0.0);
  float a = max(rough * rough, 0.002), a2 = a * a;
  float dd = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * dd * dd);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  float G = (ndl / (ndl * (1.0 - k) + k)) * (ndv / (ndv * (1.0 - k) + k));
  vec3 F0 = mix(vec3(0.04), base, metal);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
  float sh = shadowAt(vW, N);
  vec3 spec = D * F * G / max(4.0 * ndl * ndv, 0.001);
  vec3 kd = (1.0 - F) * (1.0 - metal);
  vec3 direct = (kd * base + spec * PI * 0.25) * uSunCol * ndl * sh;
  // Ambient: sky above, ground below, and a reflection of the sky blurred by roughness.
  vec3 hemi = mix(uGroundAmb, uSkyAmb, N.y * 0.5 + 0.5);
  vec3 R = reflect(-V, N);
  vec3 env = R.y > 0.0 ? skyCol(R) : mix(uGroundAmb * 1.5, skyCol(vec3(R.x, 0.02, R.z)), exp(R.y * 6.0));
  env = mix(env, hemi * 1.6, rough);
  vec3 Fa = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - ndv, 5.0);
  vec3 col = direct + kd * base * hemi + env * Fa * mix(0.55, 1.0, sh);
  col += base * emit;
  col += vec3(1.0, 0.65, 0.35) * uHit;
  float alpha = 1.0;
  if (slot == 4) {
    alpha = clamp(uAlpha + (1.0 - uAlpha) * pow(1.0 - ndv, 3.0), 0.0, 1.0);
    col = env * Fa * 1.4 + spec * uSunCol * ndl * sh * 0.5 + base * hemi * 0.3;
  }
  col = mix(col, skyCol(-V), fogAmount(vW));
  o = outCol(col, alpha);
}`;
const SHADOW_VS = `
in vec3 aPos;
uniform mat4 uLightVP; uniform mat4 uModel;
void main(){ gl_Position = uLightVP * uModel * vec4(aPos, 1.0); }`;
const SHADOW_FS = `out vec4 o; void main(){ o = vec4(1.0); }`;
const PART_VS = `
in vec3 aPos; in vec2 aUv; in vec4 aColor; in float aKind;
uniform mat4 uVP;
out vec3 vW; out vec2 vUv; out vec4 vCol; out float vKind;
void main(){ vW = aPos; vUv = aUv; vCol = aColor; vKind = aKind; gl_Position = uVP * vec4(aPos, 1.0); }`;
const PART_FS = `${NOISE}${SKYFN}${GRADE}${FOG}
in vec3 vW; in vec2 vUv; in vec4 vCol; in float vKind; out vec4 o;
uniform float uAdd; uniform float uTime;
void main(){
  vec2 q = vUv * 2.0 - 1.0;
  float d = length(q);
  float a;
  int kind = int(vKind + 0.5);
  if (kind == 0) {
    // Soft puff with a wispy edge (smoke, cloud, dust).
    float n = vnoise(vUv * 3.2 + vCol.a * 7.0 + vec2(uTime * 0.05, 0.0));
    a = smoothstep(1.0, 0.25, d + (n - 0.5) * 0.5);
  } else if (kind == 1) {
    // Ribbon: soft across its width.
    a = 1.0 - smoothstep(0.2, 1.0, abs(q.y));
  } else if (kind == 2) {
    // Hot glow dot.
    a = exp(-d * d * 3.5);
  } else {
    // Hard round (canopy of a parachute seen far, beacons).
    a = smoothstep(1.0, 0.85, d);
  }
  float fog = fogAmount(vW);
  if (uAdd > 0.5) {
    o = vec4(vCol.rgb * a * vCol.a * (1.0 - fog), 1.0);
    if (uDirect > 0.5) o = outCol(o.rgb, 1.0);
  } else {
    vec3 c = mix(vCol.rgb, skyCol(normalize(vW - uEye)), fog);
    o = outCol(c, a * vCol.a);
  }
}`;
const STORM_VS = `
in vec3 aPos;
uniform mat4 uVP; uniform vec3 uZone; uniform float uTop;
out vec3 vW; out float vY;
void main(){ vec3 w = vec3(uZone.x + aPos.x * uZone.z, aPos.y * uTop, uZone.y + aPos.z * uZone.z); vW = w; vY = aPos.y; gl_Position = uVP * vec4(w, 1.0); }`;
const STORM_FS = `${NOISE}${GRADE}
in vec3 vW; in float vY; out vec4 o;
uniform float uTime; uniform vec3 uEye; uniform float uWarn;
void main(){
  float ang = atan(vW.z, vW.x);
  float n = fbm(vec2(ang * 40.0 + uTime * 0.25, vW.y * 0.004 - uTime * 0.12), 4);
  float streak = smoothstep(0.45, 0.85, n);
  float d = length(vW - uEye);
  float near = 1.0 - smoothstep(30.0, 220.0, d);
  // Strong close by; a faint haze far across the zone (so it doesn't fill the whole sky).
  float far = mix(1.0, 0.18, smoothstep(900.0, 4500.0, d));
  float a = (0.12 + 0.3 * streak) * far * (1.0 - smoothstep(0.75, 1.0, vY)) * (1.0 - near * 0.7);
  vec3 c = mix(vec3(0.42, 0.18, 0.75), vec3(0.95, 0.4, 0.85), streak) * (1.2 + uWarn * 0.6);
  o = outCol(c * 1.4, a);
}`;
/** The renderer's composite plus a filmic grade, cloud white-out, red damage edge, storm tint and speed blur. */
const JET_COMPOSITE = COMPOSITE_FS.replace(
  "out vec4 o;",
  "out vec4 o;\nuniform vec3 uLift; uniform vec3 uGamma; uniform vec3 uGain; uniform float uSat; uniform float uContrast; uniform float uBlur; uniform float uWhite; uniform float uHurt; uniform float uStorm; uniform float uSepia; uniform float uGrain;",
)
  .replace(
    "} else c = sampleHdr(uv);",
    `} else if (uBlur > 0.0) {
    vec2 dir = (uv - uFocus) * uBlur * 0.04;
    c = vec3(0.0);
    for (int i = 0; i < 6; i++) c += sampleHdr(uv - dir * float(i) / 6.0);
    c /= 6.0;
  } else c = sampleHdr(uv);`,
  )
  .replace(
    "c *= uExposure;",
    `c *= uExposure;
  c = mix(c, vec3(1.25, 1.27, 1.3), uWhite);
  c = mix(c, c * vec3(0.9, 0.62, 1.15) + vec3(0.05, 0.0, 0.08), uStorm);`,
  )
  .replace(
    "c = aces(c);",
    `c = aces(c);
  c = c * uGain + uLift * (1.0 - c);
  c = pow(max(c, vec3(0.0)), 1.0 / uGamma);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp((mix(vec3(lum), c, uSat) - 0.5) * uContrast + 0.5, 0.0, 1.0);`,
  )
  .replace(
    "c *= mix(1.0, smoothstep(0.85, 0.2, length(v)), uVignette);",
    `c *= mix(1.0, smoothstep(0.85, 0.2, length(v)), uVignette);
  c = mix(c, vec3(0.7, 0.04, 0.03), uHurt * smoothstep(0.3, 0.9, length(v)));
  if (uSepia > 0.0) {
    // Old-film look (Bomber Missions' era grading): warm sepia, a soft vignette and grain.
    float l2 = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(c, vec3(l2 * 1.07, l2 * 0.93, l2 * 0.74), uSepia);
    c *= mix(1.0, smoothstep(0.95, 0.35, length(v)), uSepia * 0.5);
  }
  if (uGrain > 0.0) c += (hash(dot(floor(uv * vec2(640.0, 360.0)), vec2(1.0, 157.0)) + fract(uTime * 7.31) * 311.0) - 0.5) * uGrain;`,
  );

// ——————————————————————————— GPU side ———————————————————————————
/** Terrain chunks: 16×16 chunks of 32×32 cells. */
const CH = 32;
const CHUNKS = (N - 1) / CH;
const SKIRT = 45;
type TChunk = { buf: WebGLBuffer; min: V3; max: V3; cx: number; cz: number };
type Mesh = { buf: WebGLBuffer; n: number };
/** One body to draw this frame: a mesh, its model matrix and paint. */
export type BodyDraw = {
  mesh: string;
  model: number[];
  body?: V3;
  dark?: V3;
  accent?: V3;
  pilot?: V3;
  hit?: number;
  scorch?: number;
  glow?: number;
  /** Draw its see-through part (canopy) too (mesh + ":glass"). */
  glass?: boolean;
  /** Casts a shadow (jets near the focus). */
  shadow?: boolean;
};
/** Particles for one view: blended (sorted far → near) and additive, PART_STRIDE floats per vertex. */
export const PART_STRIDE = 10;
export type GfxFrame = { white: number; hurt: number; storm: number; blur: number; sepia?: number; grain?: number };
/** A world that isn't a Sky Aces map (Bomber Missions): a heightfield on the same grid, its palette and solids. */
export type CustomWorld = {
  key: string;
  h: Float32Array;
  palette: { low: readonly number[]; mid: readonly number[]; high: readonly number[]; rock: readonly number[]; snow: number };
  sea: boolean;
  kind: 0 | 1 | 2;
  solids: { kind: string; x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number }[];
};
export type GfxQuality = "high" | "medium" | "low";
export class JetGfx {
  r: Renderer;
  gl: WebGL2RenderingContext;
  ok = false;
  error = "";
  sky!: WebGLProgram;
  ter!: WebGLProgram;
  ocean!: WebGLProgram;
  body!: WebGLProgram;
  shadowP!: WebGLProgram;
  part!: WebGLProgram;
  storm!: WebGLProgram;
  composite!: WebGLProgram;
  map: MapId | null = null;
  /** Set by setWorld (Bomber Missions); null on Sky Aces maps. */
  custom: CustomWorld | null = null;
  time: TimeId = "sunset";
  mood: Mood = moodFor("archipelago", "sunset");
  chunks: TChunk[] = [];
  /** Shared index buffers per level of detail: step 1, 2 and 4 cells. */
  idx: { buf: WebGLBuffer; n: number }[] = [];
  apron: Mesh | null = null;
  oceanMesh: Mesh | null = null;
  depthTex: WebGLTexture | null = null;
  cyl: Mesh | null = null;
  partBuf: WebGLBuffer | null = null;
  meshes = new Map<string, Mesh>();
  /** Static bodies (ships, props) for the current map. */
  statics: BodyDraw[] = [];
  /** Bodies and particles for this frame (particles per view, keyed by the view's eye array). */
  bodies: BodyDraw[] = [];
  parts = new WeakMap<object, { alpha: Float32Array; add: Float32Array }>();
  zone: { x: number; z: number; r: number; warn: number } | null = null;
  frame: GfxFrame = { white: 0, hurt: 0, storm: 0, blur: 0 };
  quality: GfxQuality = "high";
  ships: number[] = [];
  draws = 0;
  tris = 0;
  chunksDrawn = 0;
  constructor(r: Renderer) {
    this.r = r;
    this.gl = r.gl as WebGL2RenderingContext;
    if (!r.webgl2) {
      this.error = "Sky Aces needs WebGL2";
      return;
    }
    try {
      this.sky = this.program(QUAD_VS, SKY_FS);
      this.ter = this.program(TERRAIN_VS, TERRAIN_FS);
      this.ocean = this.program(OCEAN_VS, OCEAN_FS);
      this.body = this.program(BODY_VS, BODY_FS);
      this.shadowP = this.program(SHADOW_VS, SHADOW_FS);
      this.part = this.program(PART_VS, PART_FS);
      this.storm = this.program(STORM_VS, STORM_FS);
      this.composite = r.program(QUAD_VS, JET_COMPOSITE);
      this.buildShared();
      this.ok = true;
    } catch (e) {
      this.error = (e as Error).message;
      console.warn("Sky Aces shaders", e);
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
    for (const [i, n] of [
      [0, "aPos"],
      [0, "aQuad"],
      [1, "aNormal"],
      [1, "aUv"],
      [2, "aColor"],
      [3, "aMat"],
      [3, "aKind"],
    ] as const)
      gl.bindAttribLocation(p, i, n);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || "Link error");
    this.r.locs.set(p, new Map());
    return p;
  }
  u(p: WebGLProgram, n: string) {
    return this.r.u(p, n);
  }
  buffer(data: ArrayBufferView, target: number = this.gl.ARRAY_BUFFER) {
    const gl = this.gl;
    const b = gl.createBuffer()!;
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return b;
  }
  /** Meshes that don't depend on the map: jets (3 types × 3 levels), missiles, crate, storm cylinder, ocean disc. */
  buildShared() {
    for (const t of ["swift", "talon", "bulwark"] as JetType[])
      for (const l of [0, 1, 2] as Lod[]) {
        const m = jetMesh(t, l);
        this.addMesh(`jet:${t}:${l}`, m.opaque);
        this.addMesh(`jet:${t}:${l}:glass`, m.glass);
      }
    for (const k of ["heat", "radar", "rocket"] as const) this.addMesh("missile:" + k, missileMesh(k));
    this.addMesh("crate", crateMesh());
    // Storm wall: an open cylinder of radius 1 and height 1.
    const cyl: number[] = [];
    const S = 96;
    for (let i = 0; i < S; i++) {
      const a0 = (i / S) * Math.PI * 2,
        a1 = ((i + 1) / S) * Math.PI * 2;
      const p = (a: number, y: number) => [Math.cos(a), y, Math.sin(a)];
      cyl.push(...p(a0, 0), ...p(a1, 0), ...p(a1, 1), ...p(a0, 0), ...p(a1, 1), ...p(a0, 1));
    }
    this.cyl = { buf: this.buffer(new Float32Array(cyl)), n: cyl.length / 3 };
    // Ocean: a polar disc, dense near the middle (the camera), radius 1 (scaled in the shader).
    const oc: number[] = [];
    const rings = 40,
      seg = 72;
    const rad = (k: number) => (k === 0 ? 0 : Math.pow(k / rings, 2.2));
    for (let k = 0; k < rings; k++)
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2,
          a1 = ((i + 1) / seg) * Math.PI * 2;
        const P = (r: number, a: number) => [Math.cos(a) * r, 0, Math.sin(a) * r];
        const r0 = rad(k),
          r1 = rad(k + 1);
        oc.push(...P(r0, a0), ...P(r1, a1), ...P(r1, a0), ...P(r0, a0), ...P(r0, a1), ...P(r1, a1));
      }
    this.oceanMesh = { buf: this.buffer(new Float32Array(oc)), n: oc.length / 3 };
    this.partBuf = this.gl.createBuffer();
    // Terrain index buffers: (CH+1)² grid vertices, then the skirt (4 × (CH+1)).
    const V = CH + 1;
    const grid = (i: number, j: number) => j * V + i;
    const skirt = (side: number, k: number) => V * V + side * V + k;
    for (const step of [1, 2, 4]) {
      const ix: number[] = [];
      for (let j = 0; j < CH; j += step)
        for (let i = 0; i < CH; i += step) {
          const a = grid(i, j),
            b = grid(i + step, j),
            c = grid(i, j + step),
            d = grid(i + step, j + step);
          ix.push(a, c, b, b, c, d);
        }
      // Skirts: edges j=0 (side 0), j=CH (1), i=0 (2), i=CH (3).
      for (let k = 0; k < CH; k += step) {
        const e = [
          [grid(k, 0), grid(k + step, 0), skirt(0, k), skirt(0, k + step)],
          [grid(k, CH), grid(k + step, CH), skirt(1, k), skirt(1, k + step)],
          [grid(0, k), grid(0, k + step), skirt(2, k), skirt(2, k + step)],
          [grid(CH, k), grid(CH, k + step), skirt(3, k), skirt(3, k + step)],
        ];
        for (const [a, b, c, d] of e) ix.push(a, b, c, b, d, c);
      }
      this.idx.push({ buf: this.buffer(new Uint16Array(ix), this.gl.ELEMENT_ARRAY_BUFFER), n: ix.length });
    }
  }
  addMesh(key: string, data: Float32Array) {
    const old = this.meshes.get(key);
    if (old) this.gl.deleteBuffer(old.buf);
    if (!data.length) return;
    this.meshes.set(key, { buf: this.buffer(data), n: data.length / AIR_STRIDE });
  }
  /** Build the terrain, ocean depth map, props and ships of a map (once per map). */
  setMap(map: MapId, time: TimeId) {
    this.time = time;
    this.mood = moodFor(map, time);
    if (map === this.map && !this.custom) return;
    this.map = map;
    this.custom = null;
    const gl = this.gl;
    for (const c of this.chunks) gl.deleteBuffer(c.buf);
    this.chunks = [];
    if (this.apron) gl.deleteBuffer(this.apron.buf);
    this.apron = null;
    const t = terrain(map);
    const def = mapDef(map);
    this.buildTerrain(t.h, def.sea);
    const H = (i: number, j: number) => t.h[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
    // Ships and props.
    this.statics = [];
    this.ships = [];
    for (const s of def.ships) {
      const key = "ship:" + s.kind;
      if (!this.meshes.has(key)) this.addMesh(key, shipMesh(s.kind, s.kind === "carrier" ? DECK.y : 9));
      this.statics.push({ mesh: key, model: modelMatrix(s.x, 0, s.z, s.h, 0, 0), shadow: true });
      this.ships.push(s.x, s.z, s.h, s.kind === "carrier" ? 135 : 70);
    }
    const props = new MeshBuilder();
    const concrete = { col: [0.62, 0.6, 0.56] as V3, rough: 0.8, metal: 0.05, slot: 0 };
    const steel = { col: [0.5, 0.18, 0.14] as V3, rough: 0.55, metal: 0.6, slot: 0 };
    for (const o of t.obstacles) {
      if (o.kind === "dam") {
        props.box(o.x, o.y, o.z, o.hx, o.hy, o.hz, concrete, o.yaw);
        // Buttress ribs on the downstream face and a road on top.
        for (let k = -4; k <= 4; k++) {
          const c = Math.cos(o.yaw),
            s = Math.sin(o.yaw);
          const lz = (k / 4.5) * o.hz;
          props.box(o.x - s * lz - c * (o.hx + 4), o.y - o.hy * 0.15, o.z + c * lz - s * (o.hx + 4), 4, o.hy * 0.85, 3, concrete, o.yaw);
        }
        props.box(o.x, o.y + o.hy + 1, o.z, o.hx + 2, 1, o.hz, AIR_MATERIALS.grey, o.yaw);
      } else if (o.kind === "bridge") {
        props.box(o.x, o.y, o.z, o.hx, o.hy, o.hz, steel, o.yaw);
        const c = Math.cos(o.yaw),
          s = Math.sin(o.yaw);
        // Two pillars down to the canyon floor and a truss rail along each side.
        for (const f of [-0.45, 0.45]) {
          const px = o.x - s * f * o.hz,
            pz = o.z + c * f * o.hz;
          const floor = groundUnder(map, px, pz);
          const top = o.y - o.hy;
          if (top > floor) props.box(px, (top + floor) / 2, pz, 5, (top - floor) / 2, 5, concrete, o.yaw);
        }
        for (const side of [-1, 1]) props.box(o.x + c * side * (o.hx - 1), o.y + o.hy + 3, o.z + s * side * (o.hx - 1), 0.6, 3, o.hz, steel, o.yaw);
      }
    }
    // Sea stacks: rock columns (their collision is already in the heightfield).
    const rock = { col: lin(def.palette.rock), rough: 0.9, metal: 0, slot: 0 };
    const R = rng(def.seed + 77);
    for (const s of t.stacks) {
      const sides = 9;
      const ring = (y: number, r: number) =>
        Array.from({ length: sides }, (_, i): V3 => {
          const a = (i / sides) * Math.PI * 2;
          const w = r * (0.85 + 0.3 * R());
          return [s.x + Math.cos(a) * w, y, s.z + Math.sin(a) * w];
        });
      const rows = [ring(-10, s.r * 0.95), ring(s.top * 0.35, s.r * 0.9), ring(s.top * 0.75, s.r * 0.78), ring(s.top - 4, s.r * 0.55)];
      props.grid(rows, rock, true);
      props.fan(rows[3], [s.x, s.top, s.z], rock, [s.x, s.top * 0.5, s.z]);
    }
    const pd = props.data();
    if (pd.length) {
      this.addMesh("props", pd);
      this.statics.push({ mesh: "props", model: modelMatrix(0, 0, 0, 0, 0, 0), shadow: false });
    }
  }
  /** Terrain chunks, the apron past the edge and the ocean depth map from a heightfield on the shared grid. */
  buildTerrain(hs: Float32Array, sea: boolean) {
    const gl = this.gl;
    const H = (i: number, j: number) => hs[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
    const V = CH + 1;
    for (let cz = 0; cz < CHUNKS; cz++)
      for (let cx = 0; cx < CHUNKS; cx++) {
        const f = new Float32Array((V * V + 4 * V) * 6);
        let lo = Infinity,
          hi = -Infinity;
        const put = (k: number, i: number, j: number, dy: number) => {
          const y = H(i, j);
          const nx = (H(i - 1, j) - H(i + 1, j)) / (2 * CELL),
            nz = (H(i, j - 1) - H(i, j + 1)) / (2 * CELL);
          const l = Math.hypot(nx, 1, nz);
          f.set([-HALF + i * CELL, y + dy, -HALF + j * CELL, nx / l, 1 / l, nz / l], k * 6);
          lo = Math.min(lo, y + dy);
          hi = Math.max(hi, y);
        };
        for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) put(j * V + i, cx * CH + i, cz * CH + j, 0);
        for (let k = 0; k < V; k++) {
          put(V * V + k, cx * CH + k, cz * CH, -SKIRT);
          put(V * V + V + k, cx * CH + k, cz * CH + CH, -SKIRT);
          put(V * V + 2 * V + k, cx * CH, cz * CH + k, -SKIRT);
          put(V * V + 3 * V + k, cx * CH + CH, cz * CH + k, -SKIRT);
        }
        if (sea && hi < -2) continue; // all under water
        const x0 = -HALF + cx * CH * CELL,
          z0 = -HALF + cz * CH * CELL;
        this.chunks.push({ buf: this.buffer(f), min: [x0, lo, z0], max: [x0 + CH * CELL, hi, z0 + CH * CELL], cx: x0 + (CH * CELL) / 2, cz: z0 + (CH * CELL) / 2 });
      }
    // Apron past the map edge out to the horizon (land maps, and wherever the edge is above water).
    {
      const ap: number[] = [];
      const FAR = 40000;
      const step = 8;
      const edge = (k: number, side: number): [number, number, number] => {
        const i = side === 0 ? k : side === 1 ? k : side === 2 ? 0 : N - 1;
        const j = side === 0 ? 0 : side === 1 ? N - 1 : k;
        return [-HALF + i * CELL, Math.max(sea ? -20 : -1e9, H(i, j)), -HALF + j * CELL];
      };
      for (let side = 0; side < 4; side++)
        for (let k = 0; k < N - 1; k += step) {
          const a = edge(k, side),
            b = edge(Math.min(N - 1, k + step), side);
          const out = (p: [number, number, number]): [number, number, number] => {
            const s = FAR / Math.max(Math.abs(p[0]), Math.abs(p[2]));
            return [p[0] * s, sea ? -20 : p[1] * 0.85, p[2] * s];
          };
          const a2 = out(a),
            b2 = out(b);
          for (const p of [a, a2, b, b, a2, b2]) ap.push(p[0], p[1], p[2], 0, 1, 0);
        }
      if (!sea) this.apron = { buf: this.buffer(new Float32Array(ap)), n: ap.length / 6 };
    }
    // Ocean depth map (R8: 0 = at the shore, 1 = 60 m or deeper).
    if (sea) {
      const d = new Uint8Array(N * N);
      for (let k = 0; k < N * N; k++) d[k] = Math.round(Math.min(1, Math.max(0, -hs[k] / 60)) * 255);
      if (!this.depthTex) this.depthTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, d);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
  }
  /**
   * A custom world (Bomber Missions): its own heightfield, palette and solid boxes (dams, bridges,
   * walls), drawn by the same terrain, ocean and body passes. `look` picks the sky mood and grade.
   */
  setWorld(w: CustomWorld, look: MapId, time: TimeId) {
    this.time = time;
    this.mood = moodFor(look, time);
    if (this.custom?.key === w.key && this.map === look) return;
    const gl = this.gl;
    this.map = look;
    this.custom = w;
    for (const c of this.chunks) gl.deleteBuffer(c.buf);
    this.chunks = [];
    if (this.apron) gl.deleteBuffer(this.apron.buf);
    this.apron = null;
    this.buildTerrain(w.h, w.sea);
    this.statics = [];
    this.ships = [];
    const props = new MeshBuilder();
    const concrete = { col: [0.62, 0.6, 0.56] as V3, rough: 0.8, metal: 0.05, slot: 0 };
    const steel = { col: [0.42, 0.2, 0.16] as V3, rough: 0.55, metal: 0.6, slot: 0 };
    const stone = { col: [0.36, 0.35, 0.37] as V3, rough: 0.85, metal: 0.05, slot: 0 };
    const ground = (x: number, z: number) => {
      const fx = Math.min(N - 1.001, Math.max(0, (x + HALF) / CELL)),
        fz = Math.min(N - 1.001, Math.max(0, (z + HALF) / CELL));
      return w.h[Math.floor(fz) * N + Math.floor(fx)];
    };
    for (const o of w.solids) {
      const c = Math.cos(o.yaw),
        sn = Math.sin(o.yaw);
      if (o.kind === "dam") {
        props.box(o.x, o.y, o.z, o.hx, o.hy, o.hz, concrete, o.yaw);
        for (let k = -4; k <= 4; k++) {
          const lz = (k / 4.5) * o.hz;
          props.box(o.x - sn * lz + c * (o.hx + 4), o.y - o.hy * 0.15, o.z + c * lz + sn * (o.hx + 4), 4, o.hy * 0.85, 3, concrete, o.yaw);
        }
        props.box(o.x, o.y + o.hy + 1, o.z, o.hx + 2, 1, o.hz, AIR_MATERIALS.grey, o.yaw);
      } else if (o.kind === "bridge") {
        props.box(o.x, o.y, o.z, o.hx, o.hy, o.hz, steel, o.yaw);
        for (const fr of [-0.6, -0.2, 0.2, 0.6]) {
          const px = o.x - sn * fr * o.hz,
            pz = o.z + c * fr * o.hz;
          const floor = Math.min(0, ground(px, pz)) - 6;
          const top = o.y - o.hy;
          if (top > floor) props.box(px, (top + floor) / 2, pz, 5, (top - floor) / 2, 5, concrete, o.yaw);
        }
        for (const side of [-1, 1]) props.box(o.x + c * side * (o.hx - 1), o.y + o.hy + 3, o.z + sn * side * (o.hx - 1), 0.6, 3, o.hz, steel, o.yaw);
      } else props.box(o.x, o.y, o.z, o.hx, o.hy, o.hz, stone, o.yaw);
    }
    const pd = props.data();
    if (pd.length) {
      this.addMesh("props", pd);
      this.statics.push({ mesh: "props", model: modelMatrix(0, 0, 0, 0, 0, 0), shadow: false });
    }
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
    gl.uniform1f(u("uFogDist"), m.fogDist * (this.quality === "low" ? 0.8 : 1));
    gl.uniform1f(u("uHeightFog"), m.heightFog);
    gl.uniform3fv(u("uSkyAmb"), l.skyAmb);
    gl.uniform3fv(u("uGroundAmb"), l.groundAmb);
    gl.uniformMatrix4fv(u("uLightVP"), false, ctx.lightVP);
    gl.uniform1f(u("uShadowOn"), ctx.shadow ? 1 : 0);
    gl.uniform1f(u("uShadowTexel"), ctx.shadowTexel);
    gl.uniform1i(u("uPcf"), this.quality === "high" ? 1 : 0);
    gl.uniform1i(u("uShadow"), 2);
    gl.uniform1i(u("uDepth"), 3);
    if (ctx.shadow) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, ctx.shadow);
      gl.activeTexture(gl.TEXTURE0);
    }
  }
  /** Bind an AIR-format buffer (or position-only). */
  bindAir(buf: WebGLBuffer, positionsOnly = false) {
    const gl = this.gl;
    const S = AIR_STRIDE * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
    if (positionsOnly) {
      for (const i of [1, 2, 3]) gl.disableVertexAttribArray(i);
      return;
    }
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, S, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, S, 36);
  }
  drawBodies(list: BodyDraw[], v: ViewDraw, glass: boolean) {
    const gl = this.gl,
      p = this.body;
    const u = (n: string) => this.u(p, n);
    const white: V3 = [1, 1, 1];
    for (const b of list) {
      const mesh = this.meshes.get(glass ? b.mesh + ":glass" : b.mesh);
      if (!mesh || (glass && !b.glass)) continue;
      // Rough culling: behind the camera and far away.
      const mx = b.model[12],
        my = b.model[13],
        mz = b.model[14];
      if (!this.inView(v, mx, my, mz, b.mesh.startsWith("ship") ? 160 : b.mesh === "props" ? 1e9 : 25)) continue;
      gl.uniformMatrix4fv(u("uModel"), false, b.model);
      gl.uniform3fv(u("uBody"), b.body ?? white);
      gl.uniform3fv(u("uDark"), b.dark ?? white);
      gl.uniform3fv(u("uAccent"), b.accent ?? [0.92, 0.96, 0.22]);
      gl.uniform3fv(u("uPilot"), b.pilot ?? white);
      gl.uniform1f(u("uHit"), b.hit ?? 0);
      gl.uniform1f(u("uScorch"), b.scorch ?? 0);
      gl.uniform1f(u("uGlow"), b.glow ?? 0);
      gl.uniform1f(u("uPanel"), b.mesh.startsWith("jet") ? 1 : 0);
      gl.uniform1f(u("uAlpha"), 0.22);
      this.bindAir(mesh.buf);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
      this.draws++;
      this.tris += mesh.n / 3;
    }
  }
  /** Is a sphere at (x, y, z) of radius r in front of the view (clip-space test)? */
  inView(v: ViewDraw, x: number, y: number, z: number, r: number) {
    const m = v.vp;
    for (let p = 0; p < 6; p++) {
      const i = p >> 1,
        sg = p & 1 ? -1 : 1;
      const a = m[3] + sg * m[i],
        b = m[7] + sg * m[4 + i],
        c = m[11] + sg * m[8 + i],
        d = m[15] + sg * m[12 + i];
      const l = Math.hypot(a, b, c);
      if ((a * x + b * y + c * z + d) / l < -r) return false;
    }
    return true;
  }
  drawParts(data: Float32Array, add: boolean, v: ViewDraw, ctx: FrameCtx) {
    if (!data.length) return;
    const gl = this.gl,
      p = this.part;
    this.common(p, v, ctx);
    gl.uniform1f(this.u(p, "uAdd"), add ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
    const S = PART_STRIDE * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, S, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, S, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, S, 36);
    gl.enable(gl.BLEND);
    if (add) gl.blendFunc(gl.ONE, gl.ONE);
    else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / PART_STRIDE);
    this.draws++;
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  hooks(): RenderHooks {
    return {
      noReflection: true,
      shadowBox: { r: 160, back: 1200, far: 2600, snap: true },
      shadow: (lightVP) => {
        const gl = this.gl;
        const prev = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram;
        gl.useProgram(this.shadowP);
        gl.uniformMatrix4fv(this.u(this.shadowP, "uLightVP"), false, lightVP);
        for (const b of [...this.statics, ...this.bodies]) {
          if (!b.shadow) continue;
          const mesh = this.meshes.get(b.mesh);
          if (!mesh) continue;
          gl.uniformMatrix4fv(this.u(this.shadowP, "uModel"), false, b.model);
          this.bindAir(mesh.buf, true);
          gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
        }
        // The renderer draws its own geometry next with the program it had bound.
        gl.useProgram(prev);
      },
      sky: (v, ctx) => {
        const gl = this.gl,
          p = this.sky,
          m = this.mood;
        // Unit 1 may still hold last frame's bloom target (no reflection here): empty it.
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0);
        this.common(p, v, ctx);
        const u = (n: string) => this.u(p, n);
        gl.uniformMatrix4fv(u("uInvVP"), false, invert(v.vp));
        gl.uniform1f(u("uSunDisc"), m.sunDisc);
        gl.uniform1f(u("uSunSize"), m.sunSize);
        gl.uniform1f(u("uMoon"), m.moon);
        gl.uniform1f(u("uStars"), m.stars);
        gl.uniform1f(u("uAurora"), m.aurora);
        gl.uniform1f(u("uCirrus"), this.quality === "low" ? 0 : m.cirrus);
        gl.uniform3fv(u("uCloudLit"), m.cloudLit);
        gl.uniform3fv(u("uCloudShade"), m.cloudShade);
        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        this.r.quadDraw();
        this.draws++;
        gl.depthMask(true);
        gl.enable(gl.DEPTH_TEST);
      },
      opaque: (v, ctx) => {
        const gl = this.gl;
        if (!this.map) return;
        const def = this.custom ? { palette: this.custom.palette, sea: this.custom.sea } : mapDef(this.map);
        // Terrain.
        const p = this.ter;
        this.common(p, v, ctx);
        const u = (n: string) => this.u(p, n);
        gl.uniform3fv(u("uLow"), lin(def.palette.low));
        gl.uniform3fv(u("uMid"), lin(def.palette.mid));
        gl.uniform3fv(u("uHigh"), lin(def.palette.high));
        gl.uniform3fv(u("uRock"), lin(def.palette.rock));
        gl.uniform1f(u("uSnow"), def.palette.snow);
        gl.uniform1i(u("uKind"), this.custom ? this.custom.kind : this.map === "canyon" ? 1 : this.map === "fjords" ? 2 : 0);
        gl.uniform1f(u("uSea"), def.sea ? 1 : 0);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        const S = 24;
        const near = this.quality === "low" ? 1100 : 1800,
          mid = this.quality === "low" ? 3000 : 4500;
        for (const c of this.chunks) {
          if (!this.r.chunkVisible(c, v.vp, v.eye)) continue;
          const d = Math.hypot(c.cx - v.eye[0], c.cz - v.eye[2]);
          const ix = this.idx[d < near ? 0 : d < mid ? 1 : 2];
          gl.bindBuffer(gl.ARRAY_BUFFER, c.buf);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12);
          gl.disableVertexAttribArray(2);
          gl.disableVertexAttribArray(3);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ix.buf);
          gl.drawElements(gl.TRIANGLES, ix.n, gl.UNSIGNED_SHORT, 0);
          this.draws++;
          this.chunksDrawn++;
          this.tris += ix.n / 3;
        }
        gl.disable(gl.CULL_FACE);
        if (this.apron) {
          gl.bindBuffer(gl.ARRAY_BUFFER, this.apron.buf);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12);
          gl.drawArrays(gl.TRIANGLES, 0, this.apron.n);
          this.draws++;
        }
        // Ocean: pushed back a hair so the shore wins any tie.
        if (def.sea && this.oceanMesh) {
          const o = this.ocean;
          this.common(o, v, ctx);
          gl.uniform1f(this.u(o, "uR"), 42000);
          gl.uniform3fv(this.u(o, "uDeep"), this.mood.waterDeep);
          gl.uniform3fv(this.u(o, "uShallow"), this.mood.waterShallow);
          gl.uniform1f(this.u(o, "uHalf"), HALF);
          const ships = this.ships.slice(0, 16);
          while (ships.length < 16) ships.push(0);
          gl.uniform4fv(this.u(o, "uShips"), ships);
          gl.uniform1i(this.u(o, "uShipN"), Math.min(4, this.ships.length / 4));
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.oceanMesh.buf);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
          for (const i of [1, 2, 3]) gl.disableVertexAttribArray(i);
          gl.enable(gl.POLYGON_OFFSET_FILL);
          gl.polygonOffset(2, 4);
          gl.drawArrays(gl.TRIANGLES, 0, this.oceanMesh.n);
          gl.disable(gl.POLYGON_OFFSET_FILL);
          this.draws++;
        }
        // Jets, ships, missiles, crates and props.
        this.common(this.body, v, ctx);
        this.drawBodies(this.statics, v, false);
        this.drawBodies(this.bodies, v, false);
      },
      transparent: (v, ctx) => {
        const gl = this.gl;
        // Canopies.
        this.common(this.body, v, ctx);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        this.drawBodies(this.bodies, v, true);
        gl.disable(gl.BLEND);
        // The storm wall.
        if (this.zone && this.cyl) {
          const p = this.storm;
          this.common(p, v, ctx);
          gl.uniform3f(this.u(p, "uZone"), this.zone.x, this.zone.z, this.zone.r);
          gl.uniform1f(this.u(p, "uTop"), 3600);
          gl.uniform1f(this.u(p, "uWarn"), this.zone.warn);
          gl.enable(gl.BLEND);
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.cyl.buf);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
          for (const i of [1, 2, 3]) gl.disableVertexAttribArray(i);
          gl.drawArrays(gl.TRIANGLES, 0, this.cyl.n);
          this.draws++;
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
        // Smoke, clouds and fire.
        const parts = this.parts.get(v.eye);
        if (parts) {
          this.drawParts(parts.alpha, false, v, ctx);
          this.drawParts(parts.add, true, v, ctx);
        }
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
        gl.uniform1f(this.u(p, "uWhite"), this.frame.white);
        gl.uniform1f(this.u(p, "uHurt"), this.frame.hurt);
        gl.uniform1f(this.u(p, "uStorm"), this.frame.storm);
        gl.uniform1f(this.u(p, "uSepia"), this.frame.sepia ?? 0);
        gl.uniform1f(this.u(p, "uGrain"), this.frame.grain ?? 0);
      },
    };
  }
}
/** Terrain height for props (bridge pillars). */
function groundUnder(map: MapId, x: number, z: number) {
  const t = terrain(map);
  const fx = Math.min(N - 1.001, Math.max(0, (x + HALF) / CELL)),
    fz = Math.min(N - 1.001, Math.max(0, (z + HALF) / CELL));
  return t.h[Math.floor(fz) * N + Math.floor(fx)];
}
/**
 * Model matrix (column-major) for a body at (x, y, z) with heading h, pitch p and bank b, matching
 * the game's frame: local +x forward, +y up, +z right; roll about x, then pitch, then yaw.
 */
export function modelMatrix(x: number, y: number, z: number, h: number, p: number, b: number, s = 1): number[] {
  const cy = Math.cos(h),
    sy = Math.sin(h),
    cp = Math.cos(p),
    sp = Math.sin(p),
    cr = Math.cos(b),
    sr = Math.sin(b);
  const rot = (a: number, bb: number, c: number): V3 => {
    const ry = bb * cr - c * sr,
      rz = bb * sr + c * cr;
    const rx = a * cp - ry * sp,
      ry2 = a * sp + ry * cp;
    return [rx * cy - rz * sy, ry2, rx * sy + rz * cy];
  };
  const X = rot(s, 0, 0),
    Y = rot(0, s, 0),
    Z = rot(0, 0, s);
  return [X[0], X[1], X[2], 0, Y[0], Y[1], Y[2], 0, Z[0], Z[1], Z[2], 0, x, y, z, 1];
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
