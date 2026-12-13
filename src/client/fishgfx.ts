/**
 * Sportle Fishing's own render passes, installed through `renderer.hooks` (only fishscene.ts
 * imports this, so every other game draws exactly as before):
 * - sky: a gradient from the sun's height, a sun or moon disc with glow, drifting clouds, stars
 *   and (on the ice at night) an aurora. Underwater inset views get a lit surface and light rays.
 * - water: a tessellated plane with layered waves (vertex height only at the pier), ripples
 *   from lures, bites and jumps, fish shadows, foam round posts and rocks, depth tint, fresnel
 *   reflection of the sky and of the scene (the renderer's planar reflection on High), and a sun
 *   or moon glint path. On the Ice Hole it draws frosted ice with cracks and snow instead.
 * - underwater overlay: caustics, drifting motes and a deep-water vignette over inset views.
 */
import { QUAD_VS, type FrameCtx, type Renderer, type RenderHooks, type ViewDraw } from "./renderer.ts";

type V3 = [number, number, number];
const lin = (c: readonly number[]): V3 => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];
const unit = (x: number, y: number, z: number): V3 => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

/** Light and colour for one spot at one time of day. */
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
  aurora: number;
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
};

/** hour: 0 dawn, 1 noon, 2 sunset, 3 night. spot: 0 lake, 1 river, 2 sea, 3 ice. */
export function moodFor(spot: number, hour: number, weather = 0): Mood {
  const sea = spot === 2,
    ice = spot === 3;
  const water = (a: number[], b: number[]) => ({
    deep: lin(sea ? [0.02, 0.2, 0.33] : ice ? [0.05, 0.18, 0.26] : spot === 1 ? [0.06, 0.26, 0.28] : a),
    shallow: lin(sea ? [0.1, 0.55, 0.6] : ice ? [0.3, 0.55, 0.62] : spot === 1 ? [0.3, 0.55, 0.42] : b),
  });
  let m: Mood;
  if (hour === 0)
    m = {
      zenith: lin([0.33, 0.45, 0.72]),
      horizon: lin([1, 0.66, 0.5]),
      haze: lin([0.62, 0.5, 0.55]),
      sunDir: unit(0.45, -0.13, 1),
      sunCol: [2.1, 1.35, 0.85],
      sunGlow: 0.9,
      sunSize: 0.045,
      moon: 0,
      stars: 0.15,
      aurora: 0,
      clouds: 0.42,
      cloudLit: lin([1, 0.78, 0.7]),
      cloudShade: lin([0.55, 0.5, 0.62]),
      ...water([0.06, 0.22, 0.36], [0.28, 0.5, 0.52]),
      skyAmb: [0.62, 0.6, 0.7],
      groundAmb: [0.22, 0.18, 0.2],
      exposure: 0.95,
      bloom: 0.28,
      fogDist: 120,
    };
  else if (hour === 1)
    m = {
      zenith: lin([0.2, 0.48, 0.9]),
      horizon: lin([0.68, 0.86, 1]),
      haze: lin([0.7, 0.84, 0.92]),
      sunDir: unit(-0.35, -0.85, 0.42),
      sunCol: [2.2, 2.1, 1.9],
      sunGlow: 0.9,
      sunSize: 0.03,
      moon: 0,
      stars: 0,
      aurora: 0,
      clouds: 0.5,
      cloudLit: lin([1, 1, 1]),
      cloudShade: lin([0.66, 0.74, 0.84]),
      ...water([0.03, 0.27, 0.45], [0.16, 0.66, 0.66]),
      skyAmb: [0.62, 0.7, 0.82],
      groundAmb: [0.2, 0.22, 0.18],
      exposure: 0.95,
      bloom: 0.25,
      fogDist: 110,
    };
  else if (hour === 2)
    m = {
      zenith: lin([0.24, 0.27, 0.55]),
      horizon: lin([1, 0.52, 0.26]),
      haze: lin([0.55, 0.32, 0.32]),
      sunDir: unit(-0.4, -0.1, 1),
      sunCol: [2.4, 1.15, 0.5],
      sunGlow: 1.1,
      sunSize: 0.05,
      moon: 0,
      stars: 0.05,
      aurora: 0,
      clouds: 0.46,
      cloudLit: lin([1, 0.62, 0.38]),
      cloudShade: lin([0.45, 0.32, 0.45]),
      ...water([0.05, 0.16, 0.3], [0.26, 0.4, 0.45]),
      skyAmb: [0.7, 0.55, 0.58],
      groundAmb: [0.24, 0.16, 0.14],
      exposure: 0.95,
      bloom: 0.3,
      fogDist: 120,
    };
  else
    m = {
      zenith: lin([0.02, 0.035, 0.1]),
      horizon: lin([0.08, 0.12, 0.24]),
      haze: lin([0.05, 0.08, 0.15]),
      sunDir: unit(0.3, -0.3, 1),
      sunCol: [0.5, 0.6, 0.85],
      sunGlow: 0.7,
      sunSize: 0.035,
      moon: 1,
      stars: 1,
      aurora: ice ? 1 : 0,
      clouds: 0.28,
      cloudLit: lin([0.28, 0.32, 0.42]),
      cloudShade: lin([0.05, 0.06, 0.1]),
      ...water([0.01, 0.04, 0.09], [0.04, 0.12, 0.17]),
      skyAmb: [0.22, 0.27, 0.42],
      groundAmb: [0.06, 0.07, 0.1],
      exposure: 1.2,
      bloom: 0.35,
      fogDist: 90,
    };
  if (ice && hour !== 3) {
    m.horizon = lin([0.85, 0.9, 0.98]);
    m.haze = lin([0.86, 0.9, 0.96]);
  }
  if (sea) m.fogDist *= 1.6;
  if (weather === 1) {
    // Fog: thick and pale, the sun hidden.
    m.fogDist *= 0.4;
    m.clouds = 0.9;
    m.sunGlow *= 0.4;
    m.horizon = m.horizon.map((v) => v * 0.85 + 0.08) as V3;
    m.haze = m.horizon;
  } else if (weather === 2) {
    // Rain or snow: overcast and dimmer.
    m.clouds = 0.85;
    m.sunGlow *= 0.5;
    m.sunCol = m.sunCol.map((v) => v * 0.55) as V3;
    m.fogDist *= 0.7;
  }
  return m;
}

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
/** Sky colour in a direction, with clouds (also used for water reflections and fog). */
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
/** Cloud cover (0..1) and its colour in a direction above the horizon. */
vec4 cloudAt(vec3 d){
  if (d.y <= 0.0 || uClouds <= 0.0) return vec4(0.0);
  vec2 p = d.xz / (d.y + 0.08) * 0.9 + vec2(uTime * 0.012, uTime * 0.004);
  float n = fbm(p, uOct);
  float cov = smoothstep(1.0 - uClouds * 0.95, 1.12 - uClouds * 0.6, n + 0.15);
  // Lit toward the sun, darker underneath; a bright rim close to the sun.
  float n2 = fbm(p + (-uSunDir.xz) * 0.12, uOct);
  float lit = clamp(0.55 + (n - n2) * 3.0, 0.0, 1.0);
  float s = max(dot(d, -uSunDir), 0.0);
  vec3 col = mix(uCloudShade, uCloudLit, lit) + uSunCol * pow(s, 12.0) * 0.35 * (1.0 - cov * 0.6);
  return vec4(col, cov * smoothstep(0.0, 0.16, d.y));
}
vec3 skyCol(vec3 d){
  vec3 c = skyBase(d);
  vec4 cl = cloudAt(d);
  return mix(c, cl.rgb, cl.a * 0.92);
}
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
uniform mat4 uInvVP; uniform vec3 uEye;
uniform float uSunSize; uniform float uMoon; uniform float uStars; uniform float uAurora;
uniform float uUnder; uniform vec3 uDeep; uniform vec3 uShallow;
void main(){
  vec4 a = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(a.xyz / a.w - uEye);
  if (uUnder > 0.5) {
    // Under the surface: deep below, bright toward the surface, a rippling window and rays.
    vec3 c = mix(uDeep * 0.5, uShallow * 1.3, smoothstep(-0.8, 0.6, d.y));
    if (d.y > 0.0) {
      vec2 p = d.xz / (d.y + 0.05) * 2.5 + uTime * 0.25;
      float w = vnoise(p) * 0.6 + vnoise(p * 2.3 - uTime * 0.3) * 0.4;
      c += uShallow * 2.4 * smoothstep(0.2, 0.9, d.y) * (0.6 + 0.6 * w);
      c += uSunCol * 0.6 * pow(max(dot(d, -uSunDir * vec3(1.0, -1.0, 1.0)), 0.0), 16.0);
    }
    float ray = pow(vnoise(vec2(d.x * 7.0 + d.z * 3.0 + uTime * 0.12, 1.7)), 4.0);
    c += uShallow * ray * 1.6 * smoothstep(-0.6, 0.5, d.y);
    o = outCol(c, 1.0);
    return;
  }
  vec3 c = skyBase(d);
  float s = max(dot(d, -uSunDir), 0.0);
  vec3 disc = vec3(0.0);
  if (uMoon > 0.5) {
    float md = smoothstep(cos(uSunSize), cos(uSunSize * 0.92), s);
    vec3 q = d + uSunDir;
    float mar = 0.72 + 0.28 * vnoise(q.xy * 160.0 + 3.0);
    disc = vec3(0.9, 0.93, 1.0) * md * 2.6 * mar;
  } else {
    float sd = smoothstep(cos(uSunSize), cos(uSunSize * 0.85), s);
    disc = uSunCol * sd * 6.0;
  }
  if (uStars > 0.0 && d.y > 0.0) {
    vec3 q = d * 260.0;
    float st = step(0.9975, h13(floor(q)));
    float tw = 0.55 + 0.45 * sin(uTime * 2.1 + h13(floor(q) + 3.0) * 40.0);
    c += vec3(0.9, 0.95, 1.0) * st * tw * smoothstep(0.02, 0.25, d.y) * 1.8 * uStars;
    float band = exp(-pow(dot(d, normalize(vec3(0.5, 0.45, -0.75))) * 3.2, 2.0));
    c += vec3(0.09, 0.1, 0.16) * band * fbm(d.xz * 8.0, 4) * uStars;
  }
  if (uAurora > 0.0 && d.y > 0.02) {
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float h = 1.0 + float(i) * 0.12;
      vec2 p = d.xz / (d.y + 0.1) * h;
      float f = vnoise(vec2(p.x * 1.4 + uTime * 0.03, p.y * 0.3)) * 6.283;
      float curtain = pow(max(0.0, sin(p.x * 2.5 + sin(p.y * 1.5 + f) * 1.3 + uTime * 0.08)), 8.0);
      vec3 col = mix(vec3(0.1, 1.0, 0.5), vec3(0.55, 0.25, 1.0), float(i) / 5.0);
      acc += col * curtain * (1.0 - float(i) / 6.0);
    }
    c += acc * 0.3 * smoothstep(0.04, 0.35, d.y) * smoothstep(0.95, 0.5, d.y) * uAurora;
  }
  vec4 cl = cloudAt(d);
  c += disc * (1.0 - cl.a);
  c = mix(c, cl.rgb, cl.a * 0.92);
  o = outCol(c, 1.0);
}`;
const WATER_VS = `
in vec3 aPos;
uniform mat4 uVP; uniform float uTime; uniform float uWave;
out vec3 vW;
float waveH(vec2 p){
  return uWave * (0.55 * sin(p.x * 1.3 + uTime * 2.0 + p.y * 0.4) + 0.45 * sin(p.y * 1.7 - uTime * 1.6 + p.x * 0.3));
}
void main(){
  vec3 w = aPos;
  float fade = 1.0 - smoothstep(30.0, 70.0, length(w.xz));
  w.y = waveH(w.xz) * fade;
  vW = w;
  gl_Position = uVP * vec4(w, 1.0);
}`;
const WATER_FS = `${NOISE}${SKYFN}${TONE}
in vec3 vW; out vec4 o;
uniform vec3 uEye; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSkyAmb;
uniform float uWave; uniform vec2 uFlow; uniform float uIce; uniform float uFogDist; uniform float uMoon;
uniform vec4 uBanks; uniform vec4 uRip[12]; uniform int uRipN; uniform vec4 uSh[8]; uniform int uShN;
uniform vec4 uFoam[10]; uniform int uFoamN;
uniform float uReflOn; uniform vec2 uTarget; uniform sampler2D uRefl;
uniform float uShadowOn; uniform float uShadowTexel; uniform sampler2DShadow uShadow; uniform mat4 uLightVP;
float shadowAt(vec3 W){
  if (uShadowOn < 0.5) return 1.0;
  vec4 l = uLightVP * vec4(W, 1.0);
  vec3 p = l.xyz / l.w * 0.5 + 0.5;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  p.z -= 0.002;
  float s = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++)
    s += texture(uShadow, vec3(p.xy + vec2(float(x), float(y)) * uShadowTexel * 1.5, p.z));
  return s / 9.0;
}
vec2 wv(vec2 p, vec2 d, float k, float a, float sp){ float ph = dot(p, d) * k + uTime * sp; return d * (a * k * cos(ph)); }
void main(){
  vec3 V = uEye - vW; float dist = length(V); V /= dist;
  float detail = 1.0 - smoothstep(25.0, 140.0, dist);
  vec2 p = vW.xz;
  vec2 q = p - uFlow * uTime;
  // Shore distance (m): the dock edge and the banks of this spot.
  float shore = min(max(-vW.z, 0.0) * 0.6 + 0.4, min(vW.z - uBanks.x, min(vW.x - uBanks.y, uBanks.z - vW.x)));
  float depth = smoothstep(0.0, 14.0, shore);
  if (uIce > 0.5) {
    // Frosted ice: snow patches, clear dark ice and white cracks.
    float sn = fbm(p * 0.18, 4);
    vec3 iceC = mix(vec3(0.38, 0.58, 0.68), vec3(0.72, 0.85, 0.92), smoothstep(0.3, 0.7, fbm(p * 0.5 + 9.0, 4)));
    vec3 c = mix(iceC, vec3(0.95, 0.97, 1.0), smoothstep(0.45, 0.62, sn));
    float cr = abs(vnoise(p * 0.7) * 2.0 - 1.0);
    float cr2 = abs(vnoise(p * 1.9 + 4.0) * 2.0 - 1.0);
    c += vec3(0.5) * (1.0 - smoothstep(0.0, 0.05, cr)) * detail * 0.8;
    c += vec3(0.3) * (1.0 - smoothstep(0.0, 0.04, cr2)) * detail * 0.6;
    float sh = shadowAt(vW);
    vec3 L = uSunCol * max(-uSunDir.y, 0.0) * sh * 0.75 + uSkyAmb * 0.85;
    vec3 col = c * L;
    vec3 N = normalize(vec3((vnoise(p * 3.0) - 0.5) * 0.15, 1.0, (vnoise(p.yx * 3.0) - 0.5) * 0.15));
    vec3 R = reflect(-V, N);
    float fres = 0.04 + 0.5 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    col = mix(col, skyCol(vec3(R.x, abs(R.y), R.z)), fres * (1.0 - smoothstep(0.45, 0.62, sn)));
    col += uSunCol * pow(max(dot(R, -uSunDir), 0.0), 200.0) * 2.0 * sh;
    // Glitter in the snow.
    col += vec3(1.2) * step(0.995, h12(floor(p * 40.0))) * smoothstep(0.45, 0.62, sn) * detail * (0.5 + 0.5 * sin(uTime * 3.0 + h12(floor(p * 40.0)) * 30.0));
    float f = 1.0 - exp(-dist / uFogDist);
    col = mix(col, skyBase(-V), clamp(f * f, 0.0, 1.0));
    o = outCol(col, 1.0);
    return;
  }
  // Waves: three directional trains, flowing detail and fine chop.
  float big = mix(0.35, 1.0, clamp(uWave / 0.12, 0.0, 1.0));
  vec2 g = wv(q, vec2(0.8, 0.6), 0.9, 0.05 * big, 1.5) + wv(q, vec2(-0.6, 0.8), 1.7, 0.028 * big, 2.1) + wv(q, vec2(0.95, -0.3), 3.1, 0.012, 2.9);
  g += (vec2(vnoise(q * 1.3 + uTime * 0.35), vnoise(q.yx * 1.4 - uTime * 0.3)) - 0.5) * 0.22 * detail;
  g += (vec2(vnoise(q * 4.2 + uTime * 0.9), vnoise(q.yx * 4.6 - uTime * 0.8)) - 0.5) * 0.12 * detail * detail;
  if (uWave > 0.05) {
    // Pier swell (matches the vertex heights): its slope.
    float a = uWave * (1.0 - smoothstep(30.0, 70.0, length(p)));
    g += vec2(0.55 * a * 1.3 * cos(p.x * 1.3 + uTime * 2.0 + p.y * 0.4) + 0.45 * a * 0.3 * cos(p.y * 1.7 - uTime * 1.6 + p.x * 0.3),
              0.55 * a * 0.4 * cos(p.x * 1.3 + uTime * 2.0 + p.y * 0.4) + 0.45 * a * 1.7 * cos(p.y * 1.7 - uTime * 1.6 + p.x * 0.3));
  }
  // Ripples: rings spreading from lures, bites and splashes.
  float foam = 0.0;
  for (int i = 0; i < 12; i++) {
    if (i >= uRipN) break;
    vec4 r = uRip[i];
    float age = uTime - r.z;
    if (age < 0.0) continue;
    vec2 dv = p - r.xy; float d = length(dv) + 1e-4;
    float rad = age * 1.6;
    float env = r.w * exp(-age * 1.1) * exp(-pow((d - rad) * 2.2, 2.0));
    float env2 = r.w * exp(-age * 1.4) * exp(-pow((d - rad * 0.6) * 3.0, 2.0)) * 0.5;
    g += (dv / d) * (sin((d - rad) * 16.0) * env + sin((d - rad * 0.6) * 20.0) * env2) * 0.5;
    foam += env * 0.35 * step(age, 0.8) * (1.0 - smoothstep(0.0, 0.8, age));
  }
  // Foam round posts and rocks (with river flow streaking it downstream).
  for (int i = 0; i < 10; i++) {
    if (i >= uFoamN) break;
    vec4 f = uFoam[i];
    vec2 dv = p - f.xy;
    float along = length(uFlow) > 0.0 ? dot(dv, normalize(uFlow)) : 0.0;
    float d = length(dv - normalize(uFlow + 1e-5) * clamp(along, 0.0, f.z * 2.5) * 0.45);
    float n = vnoise(q * 3.0 + uTime * 0.6);
    foam = max(foam, (1.0 - smoothstep(f.z * 0.85, f.z * 1.35 + 0.15, d)) * smoothstep(0.25, 0.75, n) * f.w * 0.8);
  }
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 refl = skyCol(R);
  if (uReflOn > 0.5) {
    vec2 uv = gl_FragCoord.xy / uTarget + N.xz * vec2(0.03, 0.05) * detail;
    vec3 rc = texture(uRefl, uv).rgb;
    float m = smoothstep(0.0, 0.03, max(rc.r, max(rc.g, rc.b)));
    refl = mix(refl, rc, m * 0.92);
  }
  float sh = shadowAt(vW);
  vec3 L = uSunCol * max(-uSunDir.y, 0.0) * mix(0.55, 1.0, sh) + uSkyAmb;
  vec3 body = mix(uShallow, uDeep, depth);
  // Fish shadows and the dark shapes of hooked fish.
  float shade = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uShN) break;
    vec4 s = uSh[i];
    vec2 f = vec2(cos(s.w), sin(s.w));
    vec2 rel = p - s.xy;
    float al = dot(rel, f), si = dot(rel, vec2(-f.y, f.x));
    si += sin(al * 3.0 - uTime * 8.0) * 0.05;
    float e = length(vec2(al / s.z, si / (s.z * 0.32)));
    shade = max(shade, (1.0 - smoothstep(0.55, 1.0, e)) * 0.55);
  }
  body *= 1.0 - shade;
  body *= L * 0.9;
  // Light through the backs of waves facing the sun.
  body += uShallow * uSunCol * pow(max(dot(V, uSunDir), 0.0), 3.0) * 0.12 * max(g.x + g.y + 0.05, 0.0) * 4.0;
  vec3 col = mix(body, refl, fres * (1.0 - shade * 0.4));
  // The glint path (sun or moon) with sparkles.
  float gl = max(dot(R, -uSunDir), 0.0);
  float spark = step(0.86, h12(floor(p * 8.0) + floor(uTime * 6.0))) * detail;
  col += uSunCol * (pow(gl, mix(160.0, 700.0, detail)) * 3.0 + pow(gl, 40.0) * 0.08 + pow(gl, 90.0) * spark * 2.0) * mix(0.25, 1.0, sh) * (uMoon > 0.5 ? 0.8 : 1.0);
  col = mix(col, uSkyAmb * 0.9 + uSunCol * max(-uSunDir.y, 0.1) * 0.6, clamp(foam, 0.0, 0.9));
  float fg = 1.0 - exp(-dist / uFogDist);
  col = mix(col, skyBase(-V), clamp(fg * fg * 1.1, 0.0, 1.0));
  o = outCol(col, 1.0);
}`;
const UNDER_FS = `${NOISE}${TONE}
in vec2 vUv; out vec4 o;
uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec2 uAspect;
float caustic(vec2 p){
  float c = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 q = p * (1.0 + float(i) * 0.7) + vec2(uTime * 0.3, -uTime * 0.22) * (1.0 + float(i) * 0.3);
    float n = vnoise(q) + vnoise(q * 1.7 + 4.0);
    c += pow(1.0 - abs(n - 1.0), 8.0);
  }
  return c / 3.0;
}
void main(){
  vec2 p = vUv * uAspect * 6.0;
  float top = smoothstep(0.2, 1.0, vUv.y);
  vec3 add = uShallow * caustic(p) * (0.35 + 0.65 * top) * 0.9;
  // Drifting motes.
  vec2 g = vUv * uAspect * 22.0 + vec2(0.0, uTime * 0.4);
  vec2 id = floor(g);
  float mote = step(0.93, h12(id)) * (1.0 - smoothstep(0.05, 0.16, length(fract(g) - 0.5 - (vec2(h12(id + 2.0), h12(id + 5.0)) - 0.5) * 0.6)));
  add += vec3(0.8, 0.95, 1.0) * mote * 0.35;
  vec2 v = vUv - 0.5;
  float vig = smoothstep(0.35, 0.85, length(v * vec2(1.0, 1.25))) * 0.65 + (1.0 - vUv.y) * 0.18;
  o = outCol(add, 0.0);
  o.rgb += uDeep * 0.3 * vig;
  o.a = vig;
}`;

/** A ripple: where, when it started (scene time, s) and how strong (0..1). */
export type Ripple = { x: number; z: number; t: number; s: number };
/** A fish shadow under the surface: position, length (m) and heading (rad). */
export type Shade = { x: number; z: number; len: number; heading: number };
/** Foam round a post or rock: position, radius, strength. */
export type Foam = { x: number; z: number; r: number; s: number };
export type WaterSetup = {
  spot: number;
  wave: number;
  flow: [number, number];
  banks: [number, number, number];
  foam: Foam[];
};

export class FishGfx {
  r: Renderer;
  gl: WebGL2RenderingContext;
  ok = false;
  sky!: WebGLProgram;
  water!: WebGLProgram;
  under!: WebGLProgram;
  grid: { buf: WebGLBuffer; idx: WebGLBuffer; n: number } | null = null;
  mood: Mood = moodFor(0, 2);
  setup: WaterSetup = { spot: 0, wave: 0.028, flow: [0, 0], banks: [-40, -60, 60], foam: [] };
  ripples: Ripple[] = [];
  shades: Shade[] = [];
  /** Inset views drawn as underwater cutaways. */
  underViews = new WeakSet<ViewDraw>();
  constructor(r: Renderer) {
    this.r = r;
    this.gl = r.gl as WebGL2RenderingContext;
    if (!r.webgl2) return;
    try {
      this.sky = this.program(QUAD_VS, SKY_FS);
      this.water = this.program(WATER_VS, WATER_FS);
      this.under = this.program(QUAD_VS, UNDER_FS);
      this.buildGrid();
      this.ok = true;
    } catch (e) {
      console.warn("Fishing shaders", e);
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
    gl.bindAttribLocation(p, 0, "aQuad");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || "Link error");
    this.r.locs.set(p, new Map());
    return p;
  }
  u(p: WebGLProgram, n: string) {
    return this.r.u(p, n);
  }
  /** Water grid: dense near the dock, coarser toward the horizon (x ±230 m, z +30 … −230 m). */
  buildGrid() {
    const gl = this.gl,
      NX = 140,
      NZ = 110;
    const pos: number[] = [];
    for (let j = 0; j <= NZ; j++) {
      const v = j / NZ,
        z = 30 - 260 * v ** 2.2;
      for (let i = 0; i <= NX; i++) {
        const u = (i / NX) * 2 - 1,
          x = Math.sign(u) * 230 * Math.abs(u) ** 2.2;
        pos.push(x, 0, z);
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) {
        const a = j * (NX + 1) + i,
          b = a + 1,
          c = a + NX + 1,
          d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    this.grid = { buf, idx: ib, n: idx.length };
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
    gl.uniform3fv(u("uDeep"), m.deep);
    gl.uniform3fv(u("uShallow"), m.shallow);
  }
  quad() {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    this.r.quadDraw();
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }
  hooks(): RenderHooks {
    return {
      shadowBox: { r: 22, back: 60, far: 140, snap: true },
      sky: (v, ctx) => {
        const gl = this.gl,
          p = this.sky,
          m = this.mood,
          under = this.underViews.has(v);
        if (under) {
          // An inset over the main view: start it with its own depth.
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(v.rect[0], v.rect[1], v.rect[2], v.rect[3]);
          gl.clear(gl.DEPTH_BUFFER_BIT);
          gl.disable(gl.SCISSOR_TEST);
        }
        this.common(p, v, ctx);
        const u = (n: string) => this.u(p, n);
        gl.uniformMatrix4fv(u("uInvVP"), false, invert(v.vp));
        gl.uniform1f(u("uSunSize"), m.sunSize);
        gl.uniform1f(u("uMoon"), m.moon);
        gl.uniform1f(u("uStars"), m.stars);
        gl.uniform1f(u("uAurora"), this.r.quality === "low" ? 0 : m.aurora);
        gl.uniform1f(u("uUnder"), under ? 1 : 0);
        this.quad();
      },
      opaque: (v, ctx) => {
        if (this.underViews.has(v) || !this.grid) return;
        const gl = this.gl,
          p = this.water,
          s = this.setup;
        this.common(p, v, ctx);
        const u = (n: string) => this.u(p, n);
        gl.uniformMatrix4fv(u("uVP"), false, v.vp);
        gl.uniform3fv(u("uSkyAmb"), ctx.light.skyAmb);
        gl.uniform1f(u("uWave"), s.wave);
        gl.uniform2fv(u("uFlow"), s.flow);
        gl.uniform1f(u("uIce"), s.spot === 3 ? 1 : 0);
        gl.uniform1f(u("uFogDist"), this.mood.fogDist);
        gl.uniform1f(u("uMoon"), this.mood.moon);
        gl.uniform4f(u("uBanks"), s.banks[0], s.banks[1], s.banks[2], 0);
        const rip = this.ripples.slice(-12);
        gl.uniform4fv(u("uRip"), pad(rip.flatMap((r) => [r.x, r.z, r.t, r.s]), 48));
        gl.uniform1i(u("uRipN"), rip.length);
        const sh = this.shades.slice(0, 8);
        gl.uniform4fv(u("uSh"), pad(sh.flatMap((f) => [f.x, f.z, f.len, f.heading]), 32));
        gl.uniform1i(u("uShN"), sh.length);
        const fo = s.foam.slice(0, 10);
        gl.uniform4fv(u("uFoam"), pad(fo.flatMap((f) => [f.x, f.z, f.r, f.s]), 40));
        gl.uniform1i(u("uFoamN"), fo.length);
        const refl = this.r.reflT;
        gl.uniform1f(u("uReflOn"), refl && !ctx.direct ? 1 : 0);
        gl.uniform2f(u("uTarget"), ctx.w, ctx.h);
        gl.uniform1i(u("uRefl"), 1);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, refl && !ctx.direct ? refl.tex : null);
        gl.uniform1i(u("uShadow"), 2);
        gl.uniform1f(u("uShadowOn"), ctx.shadow ? 1 : 0);
        gl.uniform1f(u("uShadowTexel"), ctx.shadowTexel);
        gl.uniformMatrix4fv(u("uLightVP"), false, ctx.lightVP);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, ctx.shadow);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.grid.buf);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
        for (const i of [1, 2, 3]) gl.disableVertexAttribArray(i);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.grid.idx);
        gl.drawElements(gl.TRIANGLES, this.grid.n, gl.UNSIGNED_SHORT, 0);
      },
      transparent: (v, ctx) => {
        if (!this.underViews.has(v)) return;
        const gl = this.gl,
          p = this.under;
        this.common(p, v, ctx);
        gl.uniform2f(this.u(p, "uAspect"), v.rect[2] / v.rect[3], 1);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        this.quad();
        gl.disable(gl.BLEND);
      },
    };
  }
}

function pad(a: number[], n: number) {
  const out = new Float32Array(n);
  out.set(a.slice(0, n));
  return out;
}

/** The same swell the water's vertex shader uses (pier only), so bobbers ride the waves. */
export function waveHeight(wave: number, x: number, z: number, t: number) {
  const fade = 1 - smooth(30, 70, Math.hypot(x, z));
  return wave * (0.55 * Math.sin(x * 1.3 + t * 2 + z * 0.4) + 0.45 * Math.sin(z * 1.7 - t * 1.6 + x * 0.3)) * fade;
}
function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 4×4 inverse (column-major). */
function invert(m: number[]) {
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
  return inv.map((v: number) => v * det);
}
