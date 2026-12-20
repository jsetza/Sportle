/**
 * Sportle River Rowing's own render passes, installed through `renderer.hooks` (only
 * rowscene.ts imports this, so every other game draws exactly as before):
 * - sky: gradient by the sun's height, sun or moon disc with glow, drifting clouds and stars.
 * - river: a mesh that follows the course (each vertex knows its distance down the river and
 *   across it). Two-phase flow-mapped ripples move downstream at the local current; foam lines
 *   on the banks, foam rings and downstream wakes round rocks, whitewater in rapids, a falling
 *   sheet at every drop, boat wakes and stroke ripples; fresnel reflections of the sky and of
 *   the tree line, sun glints, a depth tint toward the banks and caustics in the shallows.
 * - particles: one pool for paddle splashes and droplets, drop spray, waterfall mist, rain,
 *   snow and (additive) fireflies, drawn as soft camera-facing quads.
 */
import { QUAD_VS, type FrameCtx, type Renderer, type RenderHooks, type ViewDraw } from "./renderer.ts";
import { waterY, type Course } from "../shared/rowing.ts";

type V3 = [number, number, number];
const lin = (c: readonly number[]): V3 => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const unit = (x: number, y: number, z: number): V3 => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
/** Light and colour for a time of day and weather. */
export type Mood = {
  zenith: V3;
  horizon: V3;
  haze: V3;
  sunDir: V3;
  sunCol: V3;
  sunGlow: number;
  sunSize: number;
  moon: number;
  stars: number;
  clouds: number;
  cloudLit: V3;
  cloudShade: V3;
  deep: V3;
  shallow: V3;
  skyAmb: V3;
  groundAmb: V3;
  exposure: number;
  bloom: number;
  fogDist: number;
  /** Colour the scene's fog and clear take (gamma space). */
  fog: V3;
};
/** hour: 0 dawn, 1 day, 2 sunset, 3 night. weather: 0 clear, 1 rain, 2 fog, 3 snow. */
export function moodFor(biome: string, hour: number, weather: number): Mood {
  const glacier = biome === "glacier",
    gorge = biome === "gorge";
  const water = glacier
    ? { deep: lin([0.03, 0.22, 0.32]), shallow: lin([0.28, 0.66, 0.72]) }
    : gorge
      ? { deep: lin([0.05, 0.2, 0.24]), shallow: lin([0.3, 0.5, 0.42]) }
      : biome === "lagoon"
        ? { deep: lin([0.03, 0.3, 0.38]), shallow: lin([0.32, 0.72, 0.66]) }
        : { deep: lin([0.04, 0.17, 0.2]), shallow: lin([0.27, 0.46, 0.36]) };
  let m: Mood;
  if (hour === 0)
    m = {
      zenith: lin([0.36, 0.48, 0.76]),
      horizon: lin([1, 0.72, 0.55]),
      haze: lin([0.7, 0.58, 0.58]),
      sunDir: unit(0.55, -0.16, 0.8),
      sunCol: [2.2, 1.45, 0.95],
      sunGlow: 0.9,
      sunSize: 0.045,
      moon: 0,
      stars: 0.1,
      clouds: 0.38,
      cloudLit: lin([1, 0.82, 0.72]),
      cloudShade: lin([0.56, 0.52, 0.64]),
      ...water,
      skyAmb: [0.6, 0.6, 0.7],
      groundAmb: [0.22, 0.19, 0.18],
      exposure: 1,
      bloom: 0.26,
      fogDist: 150,
      fog: [0.82, 0.7, 0.66],
    };
  else if (hour === 1)
    m = {
      zenith: lin([0.22, 0.5, 0.92]),
      horizon: lin([0.7, 0.86, 1]),
      haze: lin([0.74, 0.86, 0.94]),
      sunDir: unit(-0.38, -0.82, 0.42),
      sunCol: [2.3, 2.2, 2.0],
      sunGlow: 0.85,
      sunSize: 0.03,
      moon: 0,
      stars: 0,
      clouds: 0.46,
      cloudLit: lin([1, 1, 1]),
      cloudShade: lin([0.68, 0.75, 0.86]),
      ...water,
      skyAmb: [0.62, 0.7, 0.84],
      groundAmb: [0.22, 0.24, 0.18],
      exposure: 0.95,
      bloom: 0.22,
      fogDist: 170,
      fog: [0.74, 0.85, 0.95],
    };
  else if (hour === 2)
    m = {
      zenith: lin([0.25, 0.28, 0.56]),
      horizon: lin([1, 0.55, 0.3]),
      haze: lin([0.6, 0.36, 0.34]),
      sunDir: unit(-0.5, -0.12, 0.86),
      sunCol: [2.5, 1.2, 0.55],
      sunGlow: 1.1,
      sunSize: 0.05,
      moon: 0,
      stars: 0.05,
      clouds: 0.44,
      cloudLit: lin([1, 0.64, 0.4]),
      cloudShade: lin([0.46, 0.33, 0.46]),
      ...water,
      skyAmb: [0.72, 0.56, 0.56],
      groundAmb: [0.26, 0.17, 0.14],
      exposure: 1,
      bloom: 0.3,
      fogDist: 150,
      fog: [0.75, 0.5, 0.42],
    };
  else
    m = {
      zenith: lin([0.02, 0.035, 0.1]),
      horizon: lin([0.07, 0.11, 0.22]),
      haze: lin([0.05, 0.08, 0.15]),
      sunDir: unit(0.35, -0.42, 0.84),
      sunCol: [0.55, 0.65, 0.95],
      sunGlow: 0.7,
      sunSize: 0.035,
      moon: 1,
      stars: 1,
      clouds: 0.25,
      cloudLit: lin([0.26, 0.3, 0.4]),
      cloudShade: lin([0.05, 0.06, 0.1]),
      deep: lin([0.01, 0.04, 0.08]),
      shallow: lin([0.04, 0.11, 0.15]),
      skyAmb: [0.26, 0.31, 0.48],
      groundAmb: [0.07, 0.08, 0.12],
      exposure: 1.25,
      bloom: 0.38,
      fogDist: 110,
      fog: [0.06, 0.09, 0.16],
    };
  if (glacier && hour !== 3) {
    m.horizon = lin([0.85, 0.9, 0.98]);
    m.haze = lin([0.86, 0.9, 0.96]);
  }
  if (weather === 1) {
    m.clouds = 0.92;
    m.sunGlow *= 0.35;
    m.sunCol = m.sunCol.map((v) => v * 0.5) as V3;
    m.fogDist *= 0.6;
    m.horizon = m.horizon.map((v) => v * 0.7 + 0.06) as V3;
    m.zenith = m.zenith.map((v) => v * 0.6 + 0.05) as V3;
    m.fog = m.fog.map((v) => v * 0.75 + 0.1) as V3;
  } else if (weather === 2) {
    m.fogDist *= 0.32;
    m.clouds = 0.9;
    m.sunGlow *= 0.4;
    m.horizon = m.horizon.map((v) => v * 0.8 + 0.1) as V3;
    m.haze = m.horizon;
    m.fog = m.fog.map((v) => v * 0.6 + 0.3) as V3;
  } else if (weather === 3) {
    m.clouds = 0.85;
    m.sunGlow *= 0.5;
    m.sunCol = m.sunCol.map((v) => v * 0.65) as V3;
    m.fogDist *= 0.6;
    m.fog = m.fog.map((v) => v * 0.7 + 0.25) as V3;
  }
  return m;
}

const HEAD = `#version 300 es
precision highp float;
`;
const NOISE = `
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1,0)), f.x), mix(h12(i + vec2(0,1)), h12(i + vec2(1,1)), f.x), f.y); }
float fbm(vec2 p, int oct){ float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { if (i >= oct) break; s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; } return s; }
`;
const SKYFN = `
uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uHaze; uniform vec3 uSunDir; uniform vec3 uSunCol;
uniform float uSunGlow; uniform float uClouds; uniform vec3 uCloudLit; uniform vec3 uCloudShade; uniform float uTime; uniform int uOct;
vec3 skyBase(vec3 d){
  float h = d.y;
  vec3 c = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.5));
  c = mix(c, uHaze, smoothstep(0.03, -0.2, h));
  float s = max(dot(d, -uSunDir), 0.0);
  c += uSunCol * (pow(s, 5.0) * 0.12 + pow(s, 60.0) * 0.3) * uSunGlow;
  return c;
}
vec4 cloudAt(vec3 d){
  if (d.y <= 0.0 || uClouds <= 0.0) return vec4(0.0);
  vec2 p = d.xz / (d.y + 0.08) * 0.9 + vec2(uTime * 0.012, uTime * 0.004);
  float n = fbm(p, uOct);
  float cov = smoothstep(1.0 - uClouds * 0.95, 1.12 - uClouds * 0.6, n + 0.15);
  float n2 = fbm(p + (-uSunDir.xz) * 0.12, uOct);
  float lit = clamp(0.55 + (n - n2) * 3.0, 0.0, 1.0);
  float s = max(dot(d, -uSunDir), 0.0);
  vec3 col = mix(uCloudShade, uCloudLit, lit) + uSunCol * pow(s, 12.0) * 0.35 * (1.0 - cov * 0.6);
  return vec4(col, cov * smoothstep(0.0, 0.16, d.y));
}
vec3 skyCol(vec3 d){ vec3 c = skyBase(d); vec4 cl = cloudAt(d); return mix(c, cl.rgb, cl.a * 0.92); }
`;
const TONE = `
uniform float uDirect; uniform float uExposure;
vec4 outCol(vec3 c, float a){
  if (uDirect > 0.5) {
    vec3 x = c * uExposure;
    x = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    return vec4(pow(x, vec3(1.0 / 2.2)), a);
  }
  return vec4(c, a);
}
`;
const SKY_FS = `${NOISE}${SKYFN}${TONE}
in vec2 vUv; out vec4 o;
uniform mat4 uInvVP; uniform vec3 uEye; uniform float uSunSize; uniform float uMoon; uniform float uStars;
void main(){
  vec4 a = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(a.xyz / a.w - uEye);
  vec3 c = skyBase(d);
  float s = max(dot(d, -uSunDir), 0.0);
  vec3 disc;
  if (uMoon > 0.5) {
    float md = smoothstep(cos(uSunSize), cos(uSunSize * 0.92), s);
    disc = vec3(0.9, 0.93, 1.0) * md * 2.6 * (0.72 + 0.28 * vnoise((d + uSunDir).xy * 160.0 + 3.0));
  } else disc = uSunCol * smoothstep(cos(uSunSize), cos(uSunSize * 0.85), s) * 6.0;
  if (uStars > 0.0 && d.y > 0.0) {
    vec3 q = d * 260.0;
    float st = step(0.9975, h13(floor(q)));
    float tw = 0.55 + 0.45 * sin(uTime * 2.1 + h13(floor(q) + 3.0) * 40.0);
    c += vec3(0.9, 0.95, 1.0) * st * tw * smoothstep(0.02, 0.25, d.y) * 1.8 * uStars;
    float band = exp(-pow(dot(d, normalize(vec3(0.5, 0.45, -0.75))) * 3.2, 2.0));
    c += vec3(0.09, 0.1, 0.16) * band * fbm(d.xz * 8.0, 4) * uStars;
  }
  vec4 cl = cloudAt(d);
  c += disc * (1.0 - cl.a);
  c = mix(c, cl.rgb, cl.a * 0.92);
  o = outCol(c, 1.0);
}`;
const WATER_VS = `
in vec3 aPos; in vec4 aA; in vec4 aB;
uniform mat4 uVP; uniform float uTime;
out vec3 vW; out vec4 vA; out vec4 vB;
void main(){
  vec3 p = aPos;
  float k = aA.w * (1.0 - smoothstep(0.7, 1.0, abs(aA.y) / max(aB.x, 0.1)));
  // Standing waves in rapids (a few centimetres; the boats ride the mean surface).
  p.y += k * 0.09 * sin(aA.x * 1.7 - uTime * 4.0 + aA.y * 2.3) + k * 0.05 * sin(aA.x * 3.1 + uTime * 2.0);
  vW = p; vA = aA; vB = aB;
  gl_Position = uVP * vec4(p, 1.0);
}`;
const WATER_FS = `${NOISE}${SKYFN}${TONE}
in vec3 vW; in vec4 vA; in vec4 vB; out vec4 o;
uniform vec3 uEye; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSkyAmb; uniform float uFogDist; uniform vec3 uFog;
uniform vec4 uBoat[8]; uniform int uBoatN; uniform vec4 uRip[16]; uniform int uRipN; uniform vec4 uRock[16]; uniform int uRockN;
uniform vec3 uTree; uniform float uTreeAng; uniform float uMoon; uniform float uLantern; uniform float uDetail;
uniform float uShadowOn; uniform float uShadowTexel; uniform highp sampler2DShadow uShadow; uniform mat4 uLightVP;
float shadowAt(vec3 W){
  if (uShadowOn < 0.5) return 1.0;
  vec4 l = uLightVP * vec4(W, 1.0);
  vec3 p = l.xyz / l.w * 0.5 + 0.5;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  p.z -= 0.003;
  float s = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
    s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * uShadowTexel * 1.5, p.z));
  return s / 9.0;
}
vec2 ripples(vec2 q, float detail){
  vec2 g = (vec2(vnoise(q * vec2(0.55, 0.9)), vnoise(q.yx * vec2(0.9, 0.55) + 7.0)) - 0.5) * 0.34;
  g += (vec2(vnoise(q * vec2(1.4, 2.2) + 3.0), vnoise(q.yx * vec2(2.2, 1.4) - 5.0)) - 0.5) * 0.2 * detail;
  g += (vec2(vnoise(q * 4.6), vnoise(q.yx * 4.9 + 11.0)) - 0.5) * 0.11 * detail * detail;
  return g;
}
float caustic(vec2 p){
  float c = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 q = p * (1.0 + float(i) * 0.7) + vec2(uTime * 0.31, -uTime * 0.23) * (1.0 + float(i) * 0.3);
    float n = vnoise(q) + vnoise(q * 1.7 + 4.0);
    c += pow(1.0 - abs(n - 1.0), 7.0);
  }
  return c * 0.5;
}
void main(){
  vec3 V = uEye - vW; float dist = length(V); V /= dist;
  float detail = (1.0 - smoothstep(20.0, 120.0, dist)) * uDetail;
  float s = vA.x, off = vA.y, flow = vA.z, rough = vA.w, hw = vB.x, fall = vB.y;
  float edge = abs(off) / hw;
  vec2 fwd = normalize(vB.zw), side = vec2(-fwd.y, fwd.x);
  vec2 gw = vec2(0.0);
  vec2 p = vec2(s, off);
  // Two-phase flow: ripples slide downstream at the local current and blend between two
  // phases so they never stretch out over time.
  float ph0 = fract(uTime * 0.3), ph1 = fract(uTime * 0.3 + 0.5);
  float w0 = 1.0 - abs(2.0 * ph0 - 1.0);
  float run = flow * (1.0 + rough) / 0.3;
  vec2 g = ripples(p - vec2(ph0 * run, 0.0), detail) * w0 + ripples(p - vec2(ph1 * run, 0.0) + vec2(13.7, 5.1), detail) * (1.0 - w0);
  g *= 1.0 + rough * 1.8;
  float foam = 0.0;
  // Whitewater: crests in rapids, streaks on a falling sheet.
  if (rough > 0.02) {
    float crest = sin(s * 2.1 - uTime * 3.2 + off * 0.8) * 0.5 + 0.5;
    float n = fbm(p * vec2(0.7, 1.6) - vec2(uTime * flow * 1.3, 0.0), 4);
    foam = max(foam, smoothstep(0.62 - rough * 0.3, 0.86, n + crest * 0.25 * rough) * rough * 1.2);
  }
  if (fall > 0.01) {
    float streak = vnoise(vec2(off * 2.6, s * 0.7 - uTime * 7.0));
    foam = max(foam, fall * (0.55 + 0.45 * streak));
    g += vec2(0.0, (streak - 0.5) * 0.6) * fall;
  }
  // Foam lines along both banks.
  // (The shore meets the water about 1.3 m past the bank line.)
  float bank = smoothstep(0.96, 1.0 + 1.1 / hw, edge);
  foam = max(foam, bank * smoothstep(0.42, 0.78, fbm(p * vec2(0.45, 1.3) - vec2(uTime * flow, 0.0), 2) * 1.33) * 0.5);
  // Rocks: a foam collar and a V of foam and ripples trailing downstream.
  for (int i = 0; i < 16; i++) {
    if (i >= uRockN) break;
    vec4 r = uRock[i];
    vec2 d = p - r.xy;
    float l = length(d);
    foam = max(foam, (1.0 - smoothstep(r.z, r.z + 0.7, l)) * smoothstep(0.3, 0.7, vnoise(p * 3.0 - uTime * 0.7)) * 0.95);
    if (d.x > 0.0 && d.x < 12.0) {
      float v = abs(d.y) - (r.z * 0.6 + d.x * 0.22);
      float wake = exp(-v * v * 5.0) * (1.0 - d.x / 12.0);
      foam = max(foam, wake * smoothstep(0.35, 0.8, vnoise(p * vec2(1.5, 4.0) - vec2(uTime * 2.0, 0.0))) * 0.8);
      g += vec2(0.0, sign(d.y) * wake * 0.4);
    }
  }
  vec2 xz = vW.xz;
  // Boats: a V wake behind and a curl at the bow.
  for (int i = 0; i < 8; i++) {
    if (i >= uBoatN) break;
    vec4 b = uBoat[i];
    vec2 f = vec2(cos(b.z), sin(b.z)), rt = vec2(-f.y, f.x);
    vec2 d = xz - b.xy;
    float a = dot(d, f), lat = dot(d, rt);
    float sp = clamp(b.w / 6.0, 0.0, 1.0);
    if (a < 1.6 && a > -16.0) {
      float behind = max(0.0, -a + 1.6);
      float v = abs(lat) - (0.3 + behind * 0.34);
      float wake = exp(-v * v * 6.0) * (1.0 - behind / 17.6) * sp;
      gw += rt * sign(lat) * wake * (0.6 + 0.4 * sin(behind * 5.0 - uTime * 9.0));
      foam = max(foam, wake * 0.38 * smoothstep(0.35, 0.8, fbm(vec2(a * 1.2 + uTime * 1.5, lat * 2.2), 2) * 1.33));
      float hull = length(vec2(a / 2.0, lat / 0.45));
      foam = max(foam, (1.0 - smoothstep(0.85, 1.25, hull)) * sp * 0.55 * smoothstep(0.4, 1.8, a + 1.8));
    }
  }
  // Ripples: rings from paddle strokes, bumps and landings.
  for (int i = 0; i < 16; i++) {
    if (i >= uRipN) break;
    vec4 r = uRip[i];
    float age = uTime - r.z;
    if (age < 0.0 || age > 2.4) continue;
    vec2 dv = xz - r.xy; float d = length(dv) + 1e-4;
    float rad = age * 1.7;
    float env = r.w * exp(-age * 1.3) * exp(-pow((d - rad) * 2.4, 2.0));
    gw += (dv / d) * sin((d - rad) * 15.0) * env * 0.55;
    foam = max(foam, env * 0.5 * (1.0 - smoothstep(0.0, 0.7, age)));
  }
  // The ripple coordinates follow the river: turn their slope into world space along it.
  vec2 gx = g.x * fwd + g.y * side + gw;
  vec3 N = normalize(vec3(-gx.x * 0.5, 1.0, -gx.y * 0.5));
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 refl = skyCol(R);
  // The banks' tree line, mirrored: a dark band just above the horizon with a ragged top.
  float ang = atan(R.z, R.x);
  float top = uTreeAng * (0.75 + 0.5 * vnoise(vec2(ang * 18.0, 1.0)) + 0.2 * vnoise(vec2(ang * 60.0, 3.0)));
  refl = mix(refl, uTree * (0.6 + 0.4 * vnoise(vec2(ang * 40.0, R.y * 30.0))), smoothstep(top + 0.02, top - 0.02, R.y) * (0.55 + 0.45 * edge));
  refl += vec3(1.0, 0.62, 0.25) * uLantern * smoothstep(0.75, 1.0, edge) * (0.5 + 0.5 * sin(s * 0.35)) * 0.6;
  float sh = shadowAt(vW);
  vec3 L = uSunCol * max(-uSunDir.y, 0.0) * mix(0.45, 1.0, sh) + uSkyAmb;
  float depth = smoothstep(0.98, 0.35, edge);
  vec3 body = mix(uShallow, uDeep, depth) * L * 0.85;
  // Sunlight dancing on the bed of the shallows.
  body += uShallow * uSunCol * caustic(xz * 0.9) * (1.0 - depth) * 0.5 * sh * max(-uSunDir.y, 0.15) * detail;
  vec3 col = mix(body, refl, fres);
  float gl = max(dot(R, -uSunDir), 0.0);
  float spark = step(0.86, h12(floor(xz * 7.0) + floor(uTime * 6.0))) * detail;
  col += uSunCol * (pow(gl, mix(140.0, 600.0, detail)) * 3.0 + pow(gl, 40.0) * 0.06 + pow(gl, 90.0) * spark * 2.0) * mix(0.2, 1.0, sh) * (uMoon > 0.5 ? 0.7 : 1.0);
  vec3 white = uSkyAmb * 0.95 + uSunCol * max(-uSunDir.y, 0.12) * 0.7 * mix(0.6, 1.0, sh);
  col = mix(col, white, clamp(foam, 0.0, 0.95));
  float fg = 1.0 - exp(-dist / uFogDist);
  col = mix(col, uFog, clamp(fg * fg * 1.15, 0.0, 1.0));
  o = outCol(col, 1.0);
}`;
const PART_VS = `
in vec3 aPos; in vec4 aCol; in vec3 aCorner;
uniform mat4 uVP; uniform vec3 uRight; uniform vec3 uUp;
out vec4 vCol; out vec2 vUv;
void main(){
  vec3 p = aPos + uRight * aCorner.x + uUp * aCorner.y;
  vCol = aCol; vUv = aCorner.xy / max(aCorner.z, 1e-4);
  gl_Position = uVP * vec4(p, 1.0);
}`;
const PART_FS = `${TONE}
in vec4 vCol; in vec2 vUv; out vec4 o;
uniform vec3 uFog; uniform float uFogDist;
void main(){
  float d = length(vUv);
  float a = (1.0 - smoothstep(0.35, 1.0, d)) * vCol.a;
  if (a < 0.004) discard;
  vec4 c = outCol(vCol.rgb, 1.0);
  o = vec4(c.rgb * a, a);
}`;

/** A ripple ring on the water: where, when (scene time, s) and how strong. */
export type Ripple = { x: number; z: number; t: number; s: number };
const CAP = { high: 1400, medium: 900, low: 450 };
/**
 * Particle pool (struct of arrays). kind 0: alpha-blended (spray, mist, rain, snow);
 * kind 1: additive glow (fireflies).
 */
class Pool {
  n = 0;
  cap: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  life: Float32Array;
  max: Float32Array;
  size: Float32Array;
  grow: Float32Array;
  col: Float32Array;
  drag: Float32Array;
  grav: Float32Array;
  kind: Uint8Array;
  stretch: Float32Array;
  constructor(cap: number) {
    this.cap = cap;
    const f = () => new Float32Array(cap);
    this.x = f();
    this.y = f();
    this.z = f();
    this.vx = f();
    this.vy = f();
    this.vz = f();
    this.life = f();
    this.max = f();
    this.size = f();
    this.grow = f();
    this.col = new Float32Array(cap * 4);
    this.drag = f();
    this.grav = f();
    this.kind = new Uint8Array(cap);
    this.stretch = f();
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, col: number[], o: { grow?: number; drag?: number; grav?: number; kind?: number; stretch?: number } = {}) {
    // Full: replace the oldest-looking slot (cheap: overwrite a random one).
    const i = this.n < this.cap ? this.n++ : Math.floor(Math.random() * this.cap);
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = life;
    this.max[i] = life;
    this.size[i] = size;
    this.grow[i] = o.grow ?? 0;
    this.drag[i] = o.drag ?? 0.4;
    this.grav[i] = o.grav ?? 9.8;
    this.kind[i] = o.kind ?? 0;
    this.stretch[i] = o.stretch ?? 0;
    this.col.set(col, i * 4);
  }
  step(dt: number, floor: (x: number, z: number) => number) {
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt;
      let dead = this.life[i] <= 0;
      if (!dead) {
        const k = Math.exp(-this.drag[i] * dt);
        this.vx[i] *= k;
        this.vz[i] *= k;
        this.vy[i] = this.vy[i] * k - this.grav[i] * dt;
        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
        this.z[i] += this.vz[i] * dt;
        this.size[i] += this.grow[i] * dt;
        // Droplets and rain die on the water.
        if (this.grav[i] > 1 && this.y[i] < floor(this.x[i], this.z[i]) - 0.05) dead = true;
      }
      if (dead) {
        const j = --this.n;
        if (i !== j) {
          this.x[i] = this.x[j];
          this.y[i] = this.y[j];
          this.z[i] = this.z[j];
          this.vx[i] = this.vx[j];
          this.vy[i] = this.vy[j];
          this.vz[i] = this.vz[j];
          this.life[i] = this.life[j];
          this.max[i] = this.max[j];
          this.size[i] = this.size[j];
          this.grow[i] = this.grow[j];
          this.drag[i] = this.drag[j];
          this.grav[i] = this.grav[j];
          this.kind[i] = this.kind[j];
          this.stretch[i] = this.stretch[j];
          this.col.copyWithin(i * 4, j * 4, j * 4 + 4);
        }
        i--;
      }
    }
  }
}

export class RowGfx implements RenderHooks {
  r: Renderer;
  gl: WebGL2RenderingContext;
  ok = false;
  noReflection = true;
  shadowBox = { r: 26, back: 60, far: 130, snap: true };
  skyProg!: WebGLProgram;
  water!: WebGLProgram;
  part!: WebGLProgram;
  river: { buf: WebGLBuffer; idx: WebGLBuffer; n: number } | null = null;
  partBuf!: WebGLBuffer;
  partData = new Float32Array(0);
  mood: Mood = moodFor("meadow", 1, 0);
  course: Course | null = null;
  ripples: Ripple[] = [];
  boats: number[] = [];
  rocks: number[] = [];
  tree: V3 = [0.05, 0.1, 0.05];
  treeAng = 0.14;
  lantern = 0;
  /** Camera basis per view (for camera-facing particles). */
  basis = new WeakMap<ViewDraw, { right: V3; up: V3 }>();
  pool = new Pool(CAP.high);
  /** Counts of alpha and additive particles in partData (vertices). */
  alphaVerts = 0;
  addVerts = 0;
  constructor(r: Renderer) {
    this.r = r;
    this.gl = r.gl as WebGL2RenderingContext;
    if (!r.webgl2) return;
    try {
      this.skyProg = this.program(QUAD_VS, SKY_FS, ["aQuad"]);
      this.water = this.program(WATER_VS, WATER_FS, ["aPos", "aA", "aB"]);
      this.part = this.program(PART_VS, PART_FS, ["aPos", "aCol", "aCorner"]);
      this.partBuf = this.gl.createBuffer()!;
      this.ok = true;
    } catch (e) {
      console.warn("River Rowing shaders", e);
    }
  }
  program(vs: string, fs: string, attrs: string[]) {
    const gl = this.gl;
    const make = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, HEAD + src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s) || "Shader error");
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, make(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
    attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || "Link error");
    this.r.locs.set(p, new Map());
    return p;
  }
  u(p: WebGLProgram, n: string) {
    return this.r.u(p, n);
  }
  /** The river mesh: rows every metre down the course, columns across past both banks. */
  setCourse(c: Course) {
    this.course = c;
    this.pool.n = 0;
    this.ripples = [];
    if (!this.ok) return;
    const gl = this.gl,
      COLS = 15,
      rows = c.n;
    const pos: number[] = [];
    // Drop factor per sample: the steep part of each step.
    const fall = (i: number) => {
      let f = 0;
      for (const [ds] of c.drops) f = Math.max(f, 1 - Math.min(1, Math.abs(i - ds - 0.6) / 1.6));
      return f;
    };
    for (let i = 0; i < rows; i++) {
      const half = c.w[i] / 2,
        y = waterY(c, i),
        fx = Math.cos(c.h[i]),
        fz = Math.sin(c.h[i]);
      for (let j = 0; j < COLS; j++) {
        const k = (j / (COLS - 1)) * 2 - 1,
          off = Math.sign(k) * Math.abs(k) ** 1.4 * (half + 2.5);
        pos.push(c.x[i] - fz * off, y, c.z[i] + fx * off, i, off, c.flow[i], c.rough[i], half, fall(i), fx, fz);
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < COLS - 1; j++) {
        const a = i * COLS + j,
          b = a + 1,
          d = a + COLS,
          e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    if (this.river) {
      gl.deleteBuffer(this.river.buf);
      gl.deleteBuffer(this.river.idx);
    }
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    this.river = { buf, idx: ib, n: idx.length };
  }
  // ——— particles ———
  splash(x: number, y: number, z: number, dx: number, dz: number, power: number, now: number) {
    const n = Math.round(8 + power * 22);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2,
        sp = (0.6 + Math.random() * 1.6) * (0.5 + power);
      this.pool.add(x, y + 0.05, z, dx * 1.2 + Math.cos(a) * sp, 1.2 + Math.random() * 2.4 * (0.5 + power), dz * 1.2 + Math.sin(a) * sp, 0.6 + Math.random() * 0.5, 0.035 + Math.random() * 0.05, [0.85, 0.93, 1, 0.9]);
    }
    for (let i = 0; i < 3; i++)
      this.pool.add(x, y + 0.3 + power * 0.2, z, dx * 0.5, 0.4, dz * 0.5, 0.6, 0.16 + power * 0.16, [0.9, 0.95, 1, 0.22], { grow: 0.6, grav: 0.4, drag: 2 });
    this.ripples.push({ x, z, t: now, s: 0.4 + power * 0.6 });
    if (this.ripples.length > 16) this.ripples.shift();
  }
  spray(x: number, y: number, z: number, power: number, now: number) {
    for (let i = 0; i < 40 * power + 10; i++) {
      const a = Math.random() * Math.PI * 2,
        sp = 1 + Math.random() * 3.5 * power;
      this.pool.add(x, y + 0.1, z, Math.cos(a) * sp, 1.5 + Math.random() * 4 * power, Math.sin(a) * sp, 0.7 + Math.random() * 0.6, 0.05 + Math.random() * 0.07, [0.9, 0.96, 1, 0.85]);
    }
    for (let i = 0; i < 2 + Math.round(power * 3); i++) this.pool.add(x + Math.random() - 0.5, y + 0.6 + power * 0.3, z + Math.random() - 0.5, 0, 0.6, 0, 1.2, 0.3 + power * 0.3, [0.95, 0.97, 1, 0.16], { grow: 0.9, grav: 0.2, drag: 1.5 });
    this.ripples.push({ x, z, t: now, s: Math.min(1, power + 0.3) });
    if (this.ripples.length > 16) this.ripples.shift();
  }
  drip(x: number, y: number, z: number) {
    this.pool.add(x, y, z, (Math.random() - 0.5) * 0.3, -0.2, (Math.random() - 0.5) * 0.3, 0.8, 0.022, [0.85, 0.93, 1, 0.8]);
  }
  /** Weather and ambient particles around a camera (rain, snow, mist, fireflies). */
  ambient(eye: number[], dt: number, weather: number, night: boolean, glowBugs: boolean, mist: { x: number; y: number; z: number; w: number }[]) {
    const q = this.r.quality,
      scale = q === "high" ? 1 : q === "medium" ? 0.6 : 0.3;
    this.pool.cap = Math.min(this.pool.x.length, CAP[q]);
    if (weather === 1) {
      const n = Math.floor(290 * dt * scale + Math.random());
      for (let i = 0; i < n; i++)
        this.pool.add(eye[0] + (Math.random() - 0.5) * 30, eye[1] + 8 + Math.random() * 6, eye[2] + (Math.random() - 0.5) * 30, -0.6, -14, 0.3, 1.4, 0.016, [0.7, 0.78, 0.9, 0.45], { grav: 0, drag: 0, stretch: 0.38 });
    } else if (weather === 3) {
      const n = Math.floor(55 * dt * scale + Math.random());
      for (let i = 0; i < n; i++)
        this.pool.add(eye[0] + (Math.random() - 0.5) * 34, eye[1] + 6 + Math.random() * 8, eye[2] + (Math.random() - 0.5) * 34, 0.4 + Math.random() * 0.3, -1.4, (Math.random() - 0.5) * 0.4, 7, 0.05, [0.95, 0.97, 1, 0.9], { grav: 0, drag: 0.1 });
    }
    if (glowBugs && Math.random() < dt * 14 * scale)
      this.pool.add(eye[0] + (Math.random() - 0.5) * 40, eye[1] - 0.5 + Math.random() * 2.5, eye[2] + (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 0.5, 0.05, (Math.random() - 0.5) * 0.5, 4 + Math.random() * 3, 0.07, night ? [1.4, 1.6, 0.4, 1] : [0.9, 1, 0.5, 0.6], { grav: -0.02, drag: 0.2, kind: 1 });
    for (const m of mist)
      if (Math.hypot(m.x - eye[0], m.z - eye[2]) < 70 && Math.random() < dt * 22 * scale)
        this.pool.add(m.x + (Math.random() - 0.5) * m.w, m.y + 0.2, m.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4, 2.5, 0.8 + Math.random() * 0.6, [0.92, 0.95, 1, 0.22], { grav: 0, drag: 0.6, grow: 0.9 });
  }
  /** Advance particles and pack them for drawing (alpha first, then additive). */
  update(dt: number, floor: (x: number, z: number) => number) {
    const P = this.pool;
    P.step(dt, floor);
    const need = P.n * 6 * 10;
    if (this.partData.length < need) this.partData = new Float32Array(Math.max(need, 6000));
    const out = this.partData;
    let o = 0;
    for (const pass of [0, 1]) {
      const start = o;
      for (let i = 0; i < P.n; i++) {
        if (P.kind[i] !== pass) continue;
        const f = P.life[i] / P.max[i];
        const fade = Math.min(1, f * 3) * Math.min(1, (1 - f) * 12 + 0.2);
        const s = P.size[i],
          sy = s + P.stretch[i];
        const r = P.col[i * 4],
          g = P.col[i * 4 + 1],
          b = P.col[i * 4 + 2],
          a = P.col[i * 4 + 3] * fade * (pass ? 0.6 + 0.4 * Math.sin(P.life[i] * 6 + i) : 1);
        const corners = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
        for (let k = 0; k < 6; k++) {
          out[o++] = P.x[i];
          out[o++] = P.y[i];
          out[o++] = P.z[i];
          out[o++] = r;
          out[o++] = g;
          out[o++] = b;
          out[o++] = a;
          out[o++] = corners[k * 2] * s;
          out[o++] = corners[k * 2 + 1] * sy;
          out[o++] = s;
        }
      }
      if (pass === 0) this.alphaVerts = (o - start) / 10;
      else this.addVerts = (o - start) / 10;
    }
    if (this.ok) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
      gl.bufferData(gl.ARRAY_BUFFER, out.subarray(0, o), gl.DYNAMIC_DRAW);
    }
  }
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
    gl.uniform3fv(u("uSunCol"), m.sunCol);
    gl.uniform1f(u("uSunGlow"), m.sunGlow);
    gl.uniform1f(u("uClouds"), m.clouds);
    gl.uniform3fv(u("uCloudLit"), m.cloudLit);
    gl.uniform3fv(u("uCloudShade"), m.cloudShade);
    gl.uniform1i(u("uOct"), this.r.quality === "low" ? 3 : 5);
    gl.uniform1f(u("uTime"), ctx.time);
    gl.uniform1f(u("uDirect"), ctx.direct ? 1 : 0);
    gl.uniform1f(u("uExposure"), l.exposure);
    gl.uniform3fv(u("uEye"), v.eye);
  }
  sky(v: ViewDraw, ctx: FrameCtx) {
    if (!this.ok) return;
    const gl = this.gl,
      p = this.skyProg,
      m = this.mood;
    this.common(p, v, ctx);
    gl.uniformMatrix4fv(this.u(p, "uInvVP"), false, invert(v.vp));
    gl.uniform1f(this.u(p, "uSunSize"), m.sunSize);
    gl.uniform1f(this.u(p, "uMoon"), m.moon);
    gl.uniform1f(this.u(p, "uStars"), m.stars);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    this.r.quadDraw();
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }
  opaque(v: ViewDraw, ctx: FrameCtx) {
    if (!this.ok || !this.river) return;
    const gl = this.gl,
      p = this.water,
      m = this.mood;
    this.common(p, v, ctx);
    const u = (n: string) => this.u(p, n);
    gl.uniformMatrix4fv(u("uVP"), false, v.vp);
    gl.uniform3fv(u("uDeep"), m.deep);
    gl.uniform3fv(u("uShallow"), m.shallow);
    gl.uniform3fv(u("uSkyAmb"), ctx.light.skyAmb);
    gl.uniform1f(u("uFogDist"), m.fogDist);
    gl.uniform3fv(u("uFog"), lin(m.fog));
    gl.uniform1f(u("uMoon"), m.moon);
    gl.uniform3fv(u("uTree"), this.tree);
    gl.uniform1f(u("uTreeAng"), this.treeAng);
    gl.uniform1f(u("uLantern"), this.lantern);
    gl.uniform1f(u("uDetail"), this.r.quality === "low" ? 0.55 : 1);
    gl.uniform4fv(u("uBoat"), pad(this.boats, 32));
    gl.uniform1i(u("uBoatN"), Math.min(8, this.boats.length / 4));
    const rip = this.ripples.slice(-16);
    gl.uniform4fv(u("uRip"), pad(rip.flatMap((r) => [r.x, r.z, r.t, r.s]), 64));
    gl.uniform1i(u("uRipN"), rip.length);
    gl.uniform4fv(u("uRock"), pad(this.rocks, 64));
    gl.uniform1i(u("uRockN"), Math.min(16, this.rocks.length / 4));
    gl.uniform1i(u("uShadow"), 2);
    gl.uniform1f(u("uShadowOn"), ctx.shadow ? 1 : 0);
    gl.uniform1f(u("uShadowTexel"), ctx.shadowTexel);
    gl.uniformMatrix4fv(u("uLightVP"), false, ctx.lightVP);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, ctx.shadow);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.river.buf);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.enableVertexAttribArray(2);
    gl.disableVertexAttribArray(3);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 44, 12);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 44, 28);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.river.idx);
    gl.drawElements(gl.TRIANGLES, this.river.n, gl.UNSIGNED_INT, 0);
  }
  transparent(v: ViewDraw, ctx: FrameCtx) {
    if (!this.ok || !(this.alphaVerts + this.addVerts)) return;
    const gl = this.gl,
      p = this.part,
      b = this.basis.get(v);
    if (!b) return;
    gl.useProgram(p);
    const u = (n: string) => this.u(p, n);
    gl.uniformMatrix4fv(u("uVP"), false, v.vp);
    gl.uniform3fv(u("uRight"), b.right);
    gl.uniform3fv(u("uUp"), b.up);
    gl.uniform1f(u("uDirect"), ctx.direct ? 1 : 0);
    gl.uniform1f(u("uExposure"), ctx.light.exposure);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.enableVertexAttribArray(2);
    gl.disableVertexAttribArray(3);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 40, 12);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 28);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    if (this.alphaVerts) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, this.alphaVerts);
    }
    if (this.addVerts) {
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.TRIANGLES, this.alphaVerts, this.addVerts);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }
}
function pad(a: number[], n: number) {
  const out = new Float32Array(n);
  out.set(a.slice(0, n));
  return out;
}
/** 4×4 inverse (column-major). */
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
  inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] + m[4] * m[2] * m[11] - m[4] * m[3] * m[10] - m[8] * m[2] * m[7] + m[8] * m[3] * m[6];
  inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
  inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
  let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
  det = det ? 1 / det : 0;
  return inv.map((v: number) => v * det);
}
