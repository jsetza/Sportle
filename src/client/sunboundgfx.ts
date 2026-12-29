/**
 * SUNBOUND's own render passes, through the shared renderer's hooks (renderer.ts is unchanged).
 * Only sunboundscene.ts imports this.
 *
 * Everything is drawn relative to the camera, so a world many kilometres wide keeps its precision.
 * - Dunes: nested square rings of grid around the camera (each twice as coarse as the last). Each
 *   ring's heights and normals are baked by the graphics card from the shared height function
 *   when the ring moves, and neighbouring rings blend so there are no cracks.
 * - Two suns, each with its own shadow maps, so shadows really overlap.
 * - Solids: metal, stone, cloth and shell patterns, sky reflections, sand settling on top.
 * - The Sahrakai: one long mesh bent along its spine on the graphics card, with a hide of its own.
 */
import { HEIGHT_GLSL, height } from "../shared/sunboundworld.ts";
import { PART } from "./sunboundparts.ts";
import { FXAA_FS, QUAD_VS, type FrameCtx, type RenderHooks, type Renderer, type Target, type ViewDraw } from "./renderer.ts";
import type { V3 } from "../shared/sunbound.ts";
import { GpuTimer } from "./sunboundperf.ts";
import { PRESETS, type Gfx } from "./sunboundquality.ts";

export const SOLID_STRIDE = 14;
/** `r`: how far its vertices reach from their own bone. */
import { PLANET_FS, type Planet } from "./sunboundwarsky.ts";
import { OPEN, Resolve, type Carry } from "./sunboundresolve.ts";
import { BREATH_FS, BREATH_VS, CLOUD_FS, ORBIT_FS, POOL_FS, POOL_VS, mirrored, type Breath, type Clouds, type Orbit, type Pool } from "./sunboundskies.ts";

/** Corners (three to a face). */
const SMALL = 1500;
export type Mesh = { vao: WebGLVertexArrayObject; buf: WebGLBuffer; count: number; r: number; /** Its places, when it is wide and heavy: see sunboundparts.ts. */ parts?: Float32Array };
export type Item = {
  mesh: Mesh;
  /** One or more column-major matrices, camera-relative (each vertex names its own). */
  bones: Float32Array;
  /** Sand settling on upward faces (0..1). */
  sand?: number;
  /** Multiplies colour; alpha > 0 adds a flash of that colour. */
  flash?: [number, number, number, number];
  glow?: number;
  /** 0 = whole, 1 = gone (falls apart into sand). */
  gone?: number;
  shadow?: boolean;
  /** The same thing simpler, for its shadow and its reflection. */
  low?: Mesh;
  view?: boolean;
  /** Seen only by the suns: the player's own shadow. */
  ghost?: boolean;
  spine?: Float32Array;
  /** The Sahrakai's mouth: 0 drawn shut, 1 wide open. */
  gape?: number;
  /** Metres its lip is lifted, for those who see it from outside. */
  rear?: number;
  far?: boolean;
};
export type Look = {
  sunA: V3;
  colA: V3;
  sunB: V3;
  colB: V3;
  zenith: V3;
  horizon: V3;
  ambSky: V3;
  ambGround: V3;
  haze: number;
  stars: number;
  exposure: number;
};
/**
 * Many of the same thing in one go: a rank of soldiers, a flight of ships. Twelve numbers each:
 * where it is from the eye and its size; how it is turned; which picture of the shared movements it
 * is in (below 0: a stiff thing), how bright its lights are, how light its colours, and nothing yet.
 */
export type Host = { /** What throws its shadow, when something simpler of the same build will do. */ cast?: Mesh; mesh: Mesh; n: number; data: Float32Array; shadow?: boolean; far?: boolean; /** False: not worth showing in the water. */ still?: boolean };
export const HOST_STRIDE = 12;
const CLIP_UNIT = 9;
export type Frame = {
  hosts?: Host[];
  /** Camera position in the world (full precision). */
  eye: V3;
  /** Projection × view rotation (no translation), and the closer one for the hands. */
  vp: number[];
  handVP: number[];
  invVP: number[];
  look: Look;
  items: Item[];
  puffs: Float32Array;
  puffCount: number;
  trail: Float32Array;
  marks: Float32Array;
  wind: number;
  storm: [number, number, number, number];
  /** Bumps moving under the sand: x, z (camera-relative), height, radius. */
  bumps: Float32Array;
  /** Up to six lamps: camera-relative place and strength. */
  lamps?: Float32Array;
  /** How thick the lit dust is indoors: 0 (or left out) for none. */
  shafts?: number;
  /** Height of open water above the eye, if there is any. */
  sea?: number;
  /** What is carried along with the eye: a cabin, a sled. */
  carry?: Carry | null;
  /** Reenacted's own: sheets of cloud, water that reflects, and the planet from outside. */
  clouds?: Clouds;
  pool?: Pool;
  breath?: Breath;
  /** Cloud shadow on the ground, from the same weather as the sheets: height above the eye, cover, strength, which cloud; how far it has gone; and a gap in it. */
  veil?: { at: [number, number, number, number]; go: [number, number]; gap: [number, number, number, number] };
  /** The floor nearest the player, from the eye (m): soft things thin out where they meet it. */
  floor?: number;
  orbit?: Orbit;
  /** Orris from outside, all round, instead of the sky. */
  planet?: Planet;
  /** What is going off just now, up to four, the same way: far stronger, and wet things shine with it. */
  bursts?: Float32Array;
  /** How wet everything is that lies open to the sky, 0..1. */
  wet?: number;
  /** The colour of this place's lamps, when it isn't a warm one. */
  lampTint?: V3;
  /** x, z (camera-relative), radius, depth of a pit. */
  terrain: boolean;
  /** What the ground is made of instead of red sand: a colour, and how much of it. */
  soil: [number, number, number, number];
  grade: { sight: number; hurt: number; fade: number; bars: number; heat: number; horizon: number; grain: number; sat: number; /** Colder or warmer, -1 to 1, and how far the picture slid since the last one. */ warm: number; /** Night colours: teal in the dark, fire left alone, 0..1. */ cool?: number; move: [number, number]; blade: [number, number, number, number]; flash: [number, number, number, number] };
};

const BURST = `uniform highp vec4 uBurst[4]; uniform highp int uBursts;
// Something going off: how much of its light gets to a place at rel. As wide as it is strong.
float burstAt(int i, vec3 rel, out vec3 l){ l = uBurst[i].xyz-rel; float d2 = dot(l,l), w = uBurst[i].w; l /= sqrt(d2)+1e-3; return 1.5*w/(d2+0.12*w+1.0); }
`;
const SKY = `
uniform vec3 uSunA, uColA, uSunB, uColB, uZenith, uHorizon, uAmbSky, uAmbGround;
uniform float uHaze, uStars, uClock, uWind; uniform vec4 uStorm;
uniform vec4 uLamp[6]; uniform int uLamps; uniform vec3 uLampC;
// Lamps: small warm lights with no shadows, for night yards.
vec3 lamps(vec3 rel, vec3 n){ vec3 c = vec3(0.0);
  for(int i=0;i<uLamps;i++){ vec3 l = uLamp[i].xyz-rel; float d = length(l);
    c += uLampC*uLamp[i].w*(max(dot(n,l/d),0.0)*0.85+0.15)*smoothstep(15.0,2.0,d)/(1.0+d*d*0.06); }
  return c; }
${BURST}vec3 bursts(vec3 rel, vec3 n){ float c = 0.0; vec3 l;
  for(int i=0;i<uBursts;i++){ float k = burstAt(i,rel,l); c += k*(max(dot(n,l),0.0)*0.9+0.1); }
  return vec3(1.0,0.43,0.13)*c; }
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
// Smooth noise from a small table of random numbers: the card blends the four corners itself.
uniform highp sampler2D uNoise; uniform vec3 uFine; // surface pattern, reflections, moving air
float vn(vec2 p){ vec2 i=floor(p), g=p-i; g=g*g*(3.0-2.0*g); return textureLod(uNoise,(mod(i,256.0)+g+0.5)/256.0,0.0).r; }
// The same, worked out: for the few patterns that say where on the map something is.
float vh(vec2 p){ vec2 i=floor(p), g=p-i; g=g*g*(3.0-2.0*g);
  return mix(mix(h21(i),h21(i+vec2(1,0)),g.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),g.x),g.y); }
float fbm(vec2 p){ float a=0.5,s=0.0; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+17.1; a*=0.5; } return s; }
// The air itself: no discs, so distance haze and the sky always agree.
vec3 air(vec3 d){
  float up = max(d.y,0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0-exp(-up*3.4));
  float a = max(dot(d,uSunA),0.0), b = max(dot(d,uSunB),0.0);
  float low = exp(-up*4.0);
  c += uColA*(0.055*a*a*a*low + 0.10*pow(a,6.0)*(0.4+low) + 0.16*pow(a,48.0));
  c += uColB*(0.10*pow(b,8.0)*(0.4+low) + 0.14*pow(b,64.0));
  // The storm: a wall standing on the horizon.
  vec2 flat2 = normalize(d.xz+vec2(1e-5));
  float toward = smoothstep(0.35,0.95,dot(flat2,uStorm.xy));
  // Most of the sky is not storm: nothing to work out there.
  if(toward*uStorm.w<0.002 || d.y>uStorm.z*1.3+0.07) return c;
  float edge = uStorm.z*(0.7+0.6*fbm(vec2(atan(flat2.y,flat2.x)*9.0,uClock*0.02)));
  float wall = toward*uStorm.w*smoothstep(edge+0.06,edge-0.07,d.y);
  vec3 dust = mix(uHorizon*0.42, uHorizon*vec3(0.72,0.55,0.42), smoothstep(-0.02,edge+0.02,d.y)+0.35*fbm(vec2(atan(flat2.y,flat2.x)*26.0+uClock*0.05,d.y*22.0-uClock*0.03))-0.2);
  return mix(c, dust, clamp(wall,0.0,1.0));
}
vec3 fogged(vec3 c, vec3 rel, float worldY){
  float d = length(rel);
  float dens = uHaze*(0.35+0.65*exp(-max(worldY-10.0,0.0)/90.0));
  float toward = max(dot(rel,uSunA)/max(d,0.001),0.0); toward *= toward;
  float k = 1.0-exp(-d*dens*(1.0+0.9*toward*toward));
  if(k<0.004) return c;
  vec3 dir = rel/max(d,0.001); dir.y = max(dir.y,0.01);
  return mix(c, air(normalize(dir)), k);
}
`;
const TONE = `
vec3 tone(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
uniform float uDirect, uExpo;
vec4 finish(vec3 c){ if(uDirect>0.5) c = pow(tone(c*uExpo),vec3(1.0/2.2)); return vec4(c,1.0); }
`;
const SHADOW = `
uniform highp sampler2DShadow uS0, uS1, uS2, uS3;
uniform mat4 uL0, uL1, uL2, uL3; uniform float uShadows; uniform vec4 uTexel, uOn; uniform int uTaps;
float tap(highp sampler2DShadow s, vec4 q, float texel, float bias){
  vec3 p = q.xyz*0.5+0.5; p.z -= bias;
  float a = 0.0;
  if(uTaps<9){
    // Four taps between texels, each already an average of four.
    vec2 e = vec2(0.9,0.35)*texel;
    return 0.25*(texture(s,vec3(p.xy+e,p.z))+texture(s,vec3(p.xy-e,p.z))+texture(s,vec3(p.xy+vec2(-e.y,e.x),p.z))+texture(s,vec3(p.xy+vec2(e.y,-e.x),p.z)));
  }
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) a += texture(s, vec3(p.xy+vec2(x,y)*texel*1.25, p.z));
  return a/9.0;
}
float inside(vec4 q){ vec3 a = abs(q.xyz); return 1.0-smoothstep(0.86,0.98,max(a.x,a.y)); }
// Main sun: a sharp near map, a wide one, and one for whole dunes.
float shadeA(vec3 p, float nl){
  if(uShadows<0.5) return 1.0;
  vec4 a = uL0*vec4(p,1.0), b = uL1*vec4(p,1.0), c = uL2*vec4(p,1.0);
  float ib = inside(b)*uOn.y, ia = inside(a)*uOn.x, ic = inside(c)*uOn.z;
  float far = ib<1.0 && ic>0.0 ? mix(1.0, tap(uS2,c,1.7*uTexel.z,0.0024), ic) : 1.0;
  float mid = ib>0.0 ? mix(far, tap(uS1,b,uTexel.y,(0.0011+0.0016*(1.0-nl))*max(1.0,uTexel.y*2048.0*0.8)), ib) : far;
  return ia>0.0 && mid>0.0 ? mix(mid, tap(uS0,a,uTexel.x,(0.0004+0.0007*(1.0-nl))*max(1.0,uTexel.x*2048.0*0.8)), ia) : mid;
}
float shadeB(vec3 p, float nl){
  if(uShadows<0.5) return 1.0;
  vec4 a = uL3*vec4(p,1.0); float k = inside(a)*uOn.w;
  return k>0.0 ? mix(1.0, tap(uS3,a,uTexel.w,0.0010+0.0014*(1.0-nl)), k) : 1.0;
}
`;
const BAKE_FS = `
precision highp int;
in vec2 vUv; uniform vec2 uOrigin; uniform float uCell, uSize; out vec4 o;
${HEIGHT_GLSL}
void main(){
  vec2 p = uOrigin + (floor(vUv*uSize)-1.0)*uCell;
  float e = max(uCell, 0.5);
  float x = height(p-vec2(e,0.0))-height(p+vec2(e,0.0)), z = height(p-vec2(0.0,e))-height(p+vec2(0.0,e));
  vec3 n = normalize(vec3(x,2.0*e,z));
  o = vec4(height(p), n.x, n.z, 0.0);
}`;
const BUMPS = `
uniform vec4 uBump[17]; uniform int uBumps;
float bump(vec2 p){ float h=0.0; for(int i=0;i<17;i++){ if(i>=uBumps) break; vec4 b=uBump[i]; vec2 d=p-b.xy; h=max(h,b.z*exp(-dot(d,d)/(b.w*b.w))); } return h; }
`;
const TERRAIN_VS = `
precision highp int;
layout(location=0) in vec2 aQuad;
uniform highp sampler2D uH, uHN; uniform mat4 uVP; uniform vec2 uOrg, uNext; uniform float uCell, uEyeY, uGrid, uLast;
${BUMPS}
out vec3 vRel; out vec3 vN; out float vMorph;
vec4 lin(vec2 c){ vec2 i=floor(c), g=c-i; ivec2 q=ivec2(i)+1;
  return mix(mix(texelFetch(uHN,q,0),texelFetch(uHN,q+ivec2(1,0),0),g.x),mix(texelFetch(uHN,q+ivec2(0,1),0),texelFetch(uHN,q+ivec2(1,1),0),g.x),g.y); }
void main(){
  vec4 t = texelFetch(uH, ivec2(aQuad)+1, 0);
  vec2 c = abs(aQuad/uGrid*2.0-1.0); float k = uLast>0.5 ? 0.0 : smoothstep(0.72,0.97,max(c.x,c.y));
  if(k>0.0) t = mix(t, lin(uNext+aQuad*0.5), k);
  vec2 p = uOrg + aQuad*uCell;
  float b = bump(p);
  // The mound has to meet the next ring's coarser grid too, or the sky shows through the seam.
  vec2 odd = mod(aQuad,2.0)*uCell; if(k>0.0 && b>0.0 && odd.x+odd.y>0.0) b = mix(b, 0.5*(bump(p-odd)+bump(p+odd)), k);
  vRel = vec3(p.x, t.x+b-uEyeY, p.y);
  if(b>0.02){ float e=0.8; t.y += (bump(p-vec2(e,0.0))-bump(p+vec2(e,0.0)))*0.55; t.z += (bump(p-vec2(0.0,e))-bump(p+vec2(0.0,e)))*0.55; }
  vN = vec3(t.y, sqrt(max(0.05,1.0-t.y*t.y-t.z*t.z)), t.z);
  vMorph = b;
  gl_Position = uVP*vec4(vRel,1.0);
}`;
const TERRAIN_FS = `
precision highp int;
in vec3 vRel; in vec3 vN; in float vMorph; out vec4 fragColor;
uniform vec3 uEye; uniform vec4 uPit; uniform vec4 uSoil;
${SKY}${TONE}${SHADOW}
void main(){
  vec2 p = vRel.xz + uEye.xz; float dist = length(vRel); vec3 V = -vRel/dist;
  vec3 N = normalize(vN);
  float slope = 1.0-N.y;
  // Wind ripples: long-crested, bending round the dunes, gone on steep faces and far away.
  vec2 wd = normalize(vec2(0.55,0.835));
  float px = dist*0.0011;
  float bend = vn(p*0.11)*7.0 + vn(p*0.42)*2.2;
  float r1 = dot(p,wd)*7.6+bend, r2 = dot(p,normalize(vec2(0.74,0.67)))*2.3+vn(p*0.06)*8.0;
  float f1 = smoothstep(0.34,0.05,px*7.6)*(1.0-smoothstep(0.12,0.3,slope)), f2 = smoothstep(0.5,0.1,px*2.3)*(1.0-smoothstep(0.16,0.34,slope));
  float a1 = 0.17*f1*(0.35+0.9*vn(p*0.07+3.0)), a2 = 0.10*f2;
  N = normalize(N + vec3(wd.x,0.0,wd.y)*(cos(r1)+0.35*cos(2.0*r1))*a1 + vec3(0.74,0.0,0.67)*cos(r2)*a2);
  // Air settles in the troughs: darker and redder there, pale and sorted along the crests.
  float crest = (0.5+0.5*sin(r1))*f1, dip = (0.5-0.5*sin(r1))*f1;
  // Pebbles and chips the wind has bared, on the level and thickest where it scours.
  float peb = 0.0; vec3 pebC = vec3(0.0);
  if(uFine.x>0.5 && dist<(uFine.x>1.5?34.0:16.0) && slope<0.16){
    float scour = smoothstep(0.42,0.75,vn(p*0.075+21.0));
    for(int k=0;k<2;k++){
      float cs = k==0 ? 0.62 : 0.19; vec2 g=p/cs+float(k)*17.0, gi=floor(g), gf=fract(g)-0.5; float h=h21(gi+3.0);
      if(h < (k==0 ? 0.05+0.13*scour : 0.03+0.26*scour)){
        vec2 o=vec2(h21(gi+11.0),h21(gi+19.0))*0.4-0.2; float r=(0.05+0.11*h21(gi+29.0)*h21(gi+31.0)+(k==0?0.0:0.05)); vec2 q=(gf-o)/r; q.x*=0.75+0.5*h21(gi+5.0); float d=dot(q,q);
        float fade = (1.0-smoothstep(k==0?20.0:7.0,k==0?34.0:13.0,dist));
        if(d<1.0){ peb = fade*smoothstep(1.0,0.75,d); N = normalize(mix(N, normalize(vec3(q.x*0.9,sqrt(1.0-d)+0.25,q.y*0.9)), peb)); pebC = mix(vec3(0.10,0.075,0.065),vec3(0.36,0.27,0.21),h21(gi+37.0)); }
        else if(d<2.6) dip = max(dip, fade*0.9*(2.6-d)/1.6);
      }
    }
  }
  float grain = 0.0;
  if(uFine.x>0.5 && dist<16.0){ vec2 gp=floor(mod(p,23.0)*(190.0/exp2(floor(log2(max(dist*0.55,1.0)))))+h21(gl_FragCoord.xy)*0.7); grain = (h21(gp)-0.5)*(1.0-dist/16.0); N = normalize(N+vec3(grain,0.0,h21(gp+7.0)-0.5)*0.16*(1.0-dist/16.0)); }
  // Colour: burnt orange in the hollows, amber on the backs, pale where the wind sorts it.
  float broad = vh(p*0.0046)*0.6+vh(p*0.019)*0.4;
  vec3 base = mix(vec3(0.42,0.19,0.082), vec3(0.58,0.305,0.142), broad);
  base = mix(base, vec3(0.63,0.385,0.215), smoothstep(0.55,0.9,vn(p*0.031+9.0))*0.5);
  base = mix(base, vec3(0.38,0.155,0.065), smoothstep(0.10,0.24,slope)*0.55);
  // Long streaks of darker, heavier grains drawn out down the wind.
  float streak = vn(vec2(dot(p,wd)*0.05, dot(p,vec2(-wd.y,wd.x))*0.7)+vn(p*0.03)*2.0);
  base = mix(base, base*vec3(0.74,0.66,0.62), smoothstep(0.6,0.85,streak)*0.45*(1.0-smoothstep(0.12,0.3,slope)));
  base *= 0.93+0.14*vn(p*0.9)+0.35*grain;
  base *= 1.0+0.10*crest-vec3(0.17,0.22,0.24)*dip;
  base = mix(base, pebC*(0.8+0.4*vn(p*40.0)), peb);
  base = mix(base, vec3(0.34,0.15,0.07), clamp(vMorph*0.12,0.0,0.5)*vn(p*0.8));
  // Salt: old lake beds in the low flats, cracked in plates.
  float low = smoothstep(0.34,0.22,vh(p*0.0011+41.0))*(1.0-smoothstep(0.015,0.05,1.0-normalize(vN).y));
  if(low>0.01 && uFine.x>0.5){
    vec2 g = p*0.34, gi=floor(g), gf=fract(g); float m1=8.0,m2=8.0;
    for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); vec2 q=o+vec2(h21(gi+o),h21(gi+o+31.0))-gf; float dd=dot(q,q); if(dd<m1){m2=m1;m1=dd;} else if(dd<m2) m2=dd; }
    float crack = smoothstep(0.0,0.09,sqrt(m2)-sqrt(m1));
    base = mix(base, mix(vec3(0.27,0.15,0.085),vec3(0.55,0.405,0.285)*(0.86+0.22*vn(p*0.21)),crack), low*0.8);
  }
  base = mix(base, uSoil.rgb*dot(base,vec3(0.9,1.1,0.9)), uSoil.a);
  // Glass under the wreck, and the furrow's fresh dark sand.
  float burn = smoothstep(uPit.z, uPit.z*0.35, distance(p,uPit.xy))*uPit.w;
  base = mix(base, vec3(0.055,0.04,0.035), burn*(0.35+0.5*vn(p*0.5)));
  float la = max(dot(N,uSunA),0.0), lb = max(dot(N,uSunB),0.0);
  float ga = max(dot(normalize(vN),uSunA),0.0), gb = max(dot(normalize(vN),uSunB),0.0);
  float sa = smoothstep(-0.02,0.07,ga), sb = smoothstep(-0.02,0.07,gb);
  if(sa>0.0) sa *= shadeA(vRel,ga); if(sb>0.0) sb *= shadeB(vRel,gb);
  // Loose sand is rough: light wraps, and glows when you look across it into a sun.
  float back = pow(1.0-max(dot(N,V),0.0),3.0);
  vec3 lit = uColA*(la*0.92+0.05)*sa + uColB*(lb*0.92+0.05)*sb;
  lit += mix(uAmbGround,uAmbSky,N.y*0.5+0.5);
  if(uLamps>0) lit += lamps(vRel,N);
  if(uBursts>0) lit += bursts(vRel,N);
  vec3 c = base*lit;
  c += base*back*0.55*(uColA*sa*pow(max(dot(-V,uSunA),0.0),4.0)+uColB*sb*pow(max(dot(-V,uSunB),0.0),4.0));
  // Glints: single grains catching a sun.
  if(uFine.x>1.5 && dist<60.0){ vec2 q=floor(mod(p,29.0)*150.0); float s=h21(q+floor(V.xz*9.0)); c += uColA*sa*step(0.9975,s)*0.8*smoothstep(1.0,4.0,dist)*(1.0-dist/60.0); }
  // Sand running over the surface on the wind.
  if(uFine.z>0.5){ vec2 w = vec2(dot(p,wd),dot(p,vec2(-wd.y,wd.x)));
  float run = fbm(vec2(w.x*0.06-uClock*uWind*0.55, w.y*0.42+vn(w*0.05)*3.0));
  float veil = smoothstep(0.50,0.80,run)*uWind*smoothstep(2.0,14.0,dist)*(0.25+0.75*(1.0-max(dot(normalize(vN),V),0.0)));
  c = mix(c, mix(vec3(0.80,0.55,0.34),uSoil.rgb*1.7,uSoil.a)*(uAmbSky*1.3+uColA*0.42*max(sa,0.25)+uColB*0.3), clamp(veil*0.6,0.0,0.7)); }
  c = fogged(c, vRel, vRel.y+uEye.y);
  fragColor = finish(c);
}`;
const SOLID_VS = (worm: boolean, host = false) => `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec3 aColor;
layout(location=3) in vec4 aMat; layout(location=4) in float aBone;
uniform mat4 uVP; uniform float uClock, uWind;
out vec3 vRel; out vec3 vN; out vec3 vC; out vec4 vM; out vec3 vO; out float vCloth;
${
  worm
    ? `uniform vec3 uSpine[17]; uniform float uGape, uRear;
vec3 cr(float s, out vec3 t){ float u=clamp(s,0.0,0.9999)*16.0; int i=int(u); float k=u-float(i);
  vec3 a=uSpine[max(i-1,0)],b=uSpine[i],c=uSpine[min(i+1,16)],d=uSpine[min(i+2,16)];
  if(i==0) a=2.0*b-c; if(i>=15) d=2.0*c-b;
  t = normalize(0.5*((c-a)+(2.0*(2.0*a-5.0*b+4.0*c-d))*k+(3.0*(3.0*b-3.0*c+d-a))*k*k)+vec3(1e-5,0.0,0.0));
  return 0.5*(2.0*b+(c-a)*k+(2.0*a-5.0*b+4.0*c-d)*k*k+(3.0*b-3.0*c+d-a)*k*k*k); }`
    : host
      ? `layout(location=5) in vec4 iAt; layout(location=6) in vec4 iTurn; layout(location=7) in vec4 iHow;
uniform highp sampler2D uClips;
// One joint of one body: three rows of a turn and a move, between two pictures of a movement.
mat4 joint(int b, float f){ int a = int(f), y = a; float k = f-float(a); mat4 m = mat4(1.0);
  vec4 r0 = mix(texelFetch(uClips,ivec2(b*3,y),0),texelFetch(uClips,ivec2(b*3,y+1),0),k), r1 = mix(texelFetch(uClips,ivec2(b*3+1,y),0),texelFetch(uClips,ivec2(b*3+1,y+1),0),k), r2 = mix(texelFetch(uClips,ivec2(b*3+2,y),0),texelFetch(uClips,ivec2(b*3+2,y+1),0),k);
  return transpose(mat4(r0,r1,r2,vec4(0.0,0.0,0.0,1.0))); }
vec3 spun(vec4 q, vec3 v){ return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v); }`
      : `uniform mat4 uBones[24];`
}
void main(){
  vec3 p = aPos; ${worm ? `float cloth = 0.0;` : `float bone = floor(aBone+0.0001); float cloth = fract(aBone+0.0001)*1.02;`} vCloth = cloth;
  ${
    worm
      ? `bool nose = p.z<-0.5; float s = nose ? 0.0 : p.z, back = s*230.0, ahead = nose ? aBone : 0.0; vec3 T, P = cr(s,T), n = aNormal;
  // The spine runs head to tail, so its tangent points back.
  T = -T; vec3 R = normalize(cross(T,vec3(0.0,1.0,0.0))), U = cross(R,T);
  vO = vec3(p.x, p.y, nose ? -ahead : back);
  if(nose){
    // Closing: the lip draws together and forward, and the whole mouth hangs a little below the back.
    float w = -1.0-p.z, shut = w*(1.0-uGape), breath = w*0.022*sin(uClock*1.1+atan(p.x,p.y)*2.0);
    p.xy *= 1.0-0.74*shut+breath; ahead += shut*2.6*smoothstep(4.0,14.0,ahead); n = normalize(vec3(n.xy,n.z+0.55*shut*sign(n.z+0.2)));
    p.y -= 2.5*pow(max(ahead,0.0)/15.0,1.5); n = normalize(n+vec3(0.0,0.0,-n.y*0.045*uRear));
  } else {
    // Rings swell one after another, tail to head, as it pulls itself along; still where riders stand.
    float r = length(p.xy)+0.001, calm = 1.0-exp(-pow((back-28.0)/19.0,2.0))*smoothstep(0.1,0.7,p.y/r), a = back*0.21+uClock*2.3;
    float grow = 0.30*min(1.0,r/6.0)*calm*smoothstep(0.0,9.0,back); p.xy *= 1.0+grow*sin(a)/r; n = normalize(n+vec3(0.0,0.0,grow*0.21*cos(a)));
  }
  // Rearing: the first of it lifts clear of the sand; nothing moves where riders stand.
  float neck = smoothstep(-20.0,17.0,nose ? ahead : -back); p.y += uRear*neck*neck;
  vRel = P + R*p.x + U*p.y + T*ahead;
  vN = normalize(R*n.x + U*n.y + T*n.z);`
      : `if(cloth>0.001){
    float t = uClock*(2.2+uWind*2.4);
    p += vec3(sin(t+p.y*3.1+p.x*2.0)*0.10, sin(t*0.7+p.x*4.0)*0.02, (0.45+0.55*sin(t*0.8+p.y*2.4+p.x*1.3))*0.20)*cloth*cloth*(0.35+uWind);
  }
  ${
    host
      ? `vec3 n = aNormal; if(iHow.x>=0.0){ mat4 M = joint(int(bone),iHow.x); p = (M*vec4(p,1.0)).xyz; n = mat3(M)*n; }
  vRel = iAt.xyz+spun(iTurn,p*iAt.w); vN = normalize(spun(iTurn,n)); vO = aPos;`
      : `mat4 M = uBones[int(bone)];
  vRel = (M*vec4(p,1.0)).xyz; vN = normalize(mat3(M)*aNormal); vO = p;`
  }`
  }
  vC = pow(aColor,vec3(2.2)); vM = aMat;${host ? ` vC *= iHow.z; vM.z *= iHow.y;` : ``}
  gl_Position = uVP*vec4(vRel,1.0);
}`;

// The Sahrakai. vO: x and y across the body, z metres back from the first joint (ahead of it: minus).
const HIDE = `  float ang = atan(vO.x,vO.y), z = vO.z, worn = 0.0, px = fwidth(z)+0.12*dist*0.0011;
  vec3 burn = vC;
  if(kind==9){ // hide: broad rings, wrinkled round the body, rubbed pale on what stands proud
    turn = ang; join = 0.5*smoothstep(2.2,3.14,abs(ang));
    float drift = W(1.7,z*0.17,0.0)*2.4, w1 = W(1.5,z*0.42+drift*0.6,9.0), w2 = W(3.1,z*1.5+drift,40.0), w3 = 0.5, pore = 0.5;
    float blot = W(3.4,z*0.36,3.0)*0.55+W(8.0,z*0.95,20.0)*0.28+W(21.0,z*2.6,50.0)*0.17;
    float f2 = smoothstep(0.34,0.10,px), f3 = smoothstep(0.09,0.02,px);
    // The finest wrinkles only where they can be seen.
    if(f3>0.0){ w3 = W(9.0,z*5.2+drift*3.0,70.0); pore = vn(vec2(ang*38.0,z*4.3)); }
    // Folds: narrow and dark, with broad smooth backs between them; deeper toward a crease.
    float crease = smoothstep(0.95,0.45,ao), r1 = smoothstep(0.0,0.42,abs(w1-0.5)*2.0), r2 = smoothstep(0.0,0.5,abs(w2-0.5)*2.0);
    h = 0.20*r1*smoothstep(0.9,0.25,px)+(0.075+0.06*crease)*r2*f2+0.030*w3*f3+0.016*pore*f3+0.16*blot;
    worn = smoothstep(0.47,0.68,blot+0.10*(1.0-crease)-0.06+0.10*(w3-0.5)*f3);
    float shade1 = mix(0.62,1.0,r1)*mix(1.0,mix(0.74,1.0,r2),f2)*(0.88+0.24*mix(0.5,w3,f3))*(1.0-0.45*crease);
    base *= shade1*(0.70+0.5*blot);
    base = mix(base,vec3(0.235,0.205,0.178)*shade1*(0.9+0.2*mix(0.5,pore,f3)),worn*0.8);
    // Old scars and stains, darker and greyer.
    base = mix(base,base*vec3(0.50,0.48,0.50),smoothstep(0.55,0.75,W(1.9,z*0.19,31.0))*(1.0-0.7*worn)*0.75);
    rough = mix(0.62,0.95,worn); ao *= mix(0.72,1.0,r1);
    // Mineral seams: hair-thin, broken, down in the folds, breathing toward the head.
    float vein = abs(W(4.2,z*0.34+0.5*vn(vec2(ang*9.0,z*1.3)),4.0)-0.5), some = smoothstep(0.60,0.72,W(1.6,z*0.06+7.0,12.0))*smoothstep(0.35,0.55,vn(vec2(ang*6.0,z*0.7)));
    emit = smoothstep(0.012+px*0.04,0.001,vein)*some*(1.0-worn)*(0.5+0.5*sin(uClock*1.3+z*0.09))*0.8*smoothstep(200.0,120.0,z); burn = vec3(1.0,0.34,0.07);
    // Sand still running off its flanks, thin.
    float run = uSand<0.01 || abs(ang)>2.1 ? 0.0 : smoothstep(0.66,0.84,vn(vec2(z*1.6+drift,abs(ang)*2.4-uClock*0.9))*0.7+0.3*vn(vec2(z*5.0,abs(ang)*9.0-uClock*2.6)))*smoothstep(0.15,0.6,abs(ang))*smoothstep(2.1,1.2,abs(ang));
    base = mix(base,vec3(0.50,0.29,0.14),run*uSand*0.6);
  } else if(kind==11){ // gullet: wet, ribbed, lit from below
    float rib = vn(vec2(ang*3.0,z*1.7+vn(vec2(ang*2.0,z*0.4))*2.0)), web = abs(vn(vec2(ang*7.0,z*0.55))-0.5);
    h = 0.10*rib+0.02*vn(vec2(ang*17.0,z*5.0)); base *= 0.45+0.9*rib; rough = 0.55+0.25*rib;
    float beat = 0.72+0.28*sin(uClock*1.7+z*0.35); burn = mix(vec3(1.0,0.30,0.05),vec3(1.0,0.72,0.38),smoothstep(1.2,4.0,emit));
    emit = emit*(0.35+0.9*(1.0-rib))*beat+smoothstep(0.05,0.0,web)*0.9*smoothstep(0.0,0.12,emit)*beat;
  } else { // fangs: black glass, chipped along old breaks
    float chip = vn(vec2(vO.x*0.9+vO.y*0.7,z*0.9)); h = 0.12*chip+0.03*vn(vec2(vO.x*3.1-vO.y*2.3,z*3.0)); base *= 0.6+0.6*chip; rough = 0.07+0.12*chip; worn = 1.0;
    burn = vec3(1.0,0.40,0.09); emit *= 0.75+0.25*sin(uClock*1.7+z*0.35);
  }
  if(uFine.x>0.5) N = bent(N,h*(uFine.x>1.5?1.0:smoothstep(60.0,30.0,dist)));`;
/**
 * The card blends the noise table in 256 steps. As a colour nobody sees them, but a bump is a slope,
 * and close to the eye the steps became stairs: there the four corners are blended exactly. Only for
 * broad bumps: every use makes the shader longer to prepare.
 */
const CLOSE = `
bool exact = false;
float vq(vec2 p){ if(!exact) return vn(p); vec2 i=floor(p), g=p-i; g=g*g*(3.0-2.0*g); ivec2 a=ivec2(i)&255, b=(a+1)&255;
  return mix(mix(texelFetch(uNoise,a,0).r,texelFetch(uNoise,ivec2(b.x,a.y),0).r,g.x),mix(texelFetch(uNoise,ivec2(a.x,b.y),0).r,texelFetch(uNoise,b,0).r,g.x),g.y); }
`;
/** A pattern round the body, `k` patches to a radian, that meets itself underneath without a join. */
const WRAP = `
float turn, join;
float W(float k, float y, float o){ float a = vq(vec2(turn*k+o,y)); return join>0.0 ? mix(a,vn(vec2((turn-6.28319*sign(turn))*k+o,y)),join) : a; }
`;
// Light gathered by moving water, on whatever lies under it.
const CAUSTIC = `
uniform vec2 uDrift;
float caustic(vec2 p, float deep){ float t = uClock*0.55; vec2 q = p*0.62+0.35*vec2(vn(p*0.31+t*0.4),vn(p*0.31-t*0.3+9.0));
  float a = abs(vn(q+vec2(t*0.62,t*0.31))-0.5), b = abs(vn(q*1.37-vec2(t*0.41,t*0.57)+5.0)-0.5), n = smoothstep(0.17,0.0,a+b*0.55);
  return mix(1.0,0.62+2.4*n*n,smoothstep(0.0,0.7,deep)*exp(-deep*0.10)); }
`;
/** Light that isn't straight from a sun: the shadow of the weather overhead, and what a sheet of water throws up at the walls. */
const WEATHER = `
uniform vec4 uVeil, uVeilGap, uPoolAt; uniform vec2 uVeilGo, uPoolLit;
float veil(vec3 p){
  vec2 c = p.xz+uSunA.xz/max(uSunA.y,0.15)*(uVeil.x-p.y), q = c+uDrift+uVeilGo+uVeil.w*731.0; float cut = 1.0-uVeil.y;
  float n = 0.50*vn(q*0.0024)+0.26*vn(q*0.0071+3.1)+0.12-0.7*smoothstep(uVeilGap.z+uVeilGap.w,uVeilGap.z-uVeilGap.w,length(c-uVeilGap.xy));
  return 1.0-uVeil.z*smoothstep(cut-0.10,cut+0.20,n); }
vec3 thrown(vec3 p, vec3 n){
  vec2 d = max(max(vec2(uPoolAt.x-p.x,uPoolAt.z-p.z),vec2(p.x-uPoolAt.y,p.z-uPoolAt.w)),0.0); float up = p.y-uPoolLit.x, r = length(vec3(d,up));
  if(up<0.03 || r>9.0) return vec3(0.0);
  float net = caustic(abs(n.y)>0.7 ? p.xz+uDrift : vec2(p.x+p.z+uDrift.x+uDrift.y,p.y*1.3),0.9);
  return (uColA*0.22+uAmbSky*0.8)*max(net-0.72,0.0)*uPoolLit.y*(0.55-0.45*n.y)*exp(-r*0.30)*smoothstep(9.0,6.0,r); }
`;
/**
 * One surface shader for everything solid. Each kind of material says its colour, its shine and its
 * relief (`h`, metres) from the same pattern, so a joint that is drawn dark is also a groove that
 * the suns catch. `gone`: with the dissolve, kept apart because a `discard` stops the card skipping
 * hidden pixels. `worm`: the Sahrakai's hide and mouth instead of the other materials.
 */
const SOLID_FS = (gone: boolean, worm = false) => `
in vec3 vRel; in vec3 vN; in vec3 vC; in vec4 vM; in vec3 vO; in float vCloth; out vec4 fragColor;
uniform float uSand, uGlow, uGone, uEyeY, uSea, uWet; uniform vec4 uFlash;
${SKY}${TONE}${SHADOW}${CAUSTIC}${CLOSE}${worm ? WRAP : WEATHER}
vec2 face(vec3 p, vec3 n){ vec3 a = abs(n); return a.y>a.x&&a.y>a.z ? p.xz : a.x>a.z ? p.zy : p.xy; }
float ggx(vec3 N, vec3 V, vec3 L, float r){ vec3 H=normalize(L+V); float a=r*r, a2=a*a, d=max(dot(N,H),0.0); d=d*d*(a2-1.0)+1.0;
  float k=(r+1.0)*(r+1.0)/8.0, nl=max(dot(N,L),0.0), nv=max(dot(N,V),0.001);
  return min(a2/(3.1416*d*d)*nl/((nl*(1.0-k)+k)*(nv*(1.0-k)+k))*0.25, 24.0); }
// Bend a normal by a relief in metres, from how it changes between neighbouring pixels.
vec3 bent(vec3 N, float h){
  vec3 x = dFdx(vRel), y = dFdy(vRel), r1 = cross(y,N), r2 = cross(N,x); float d = dot(x,r1);
  vec3 g = (d<0.0?-1.0:1.0)*(dFdx(h)*r1+dFdy(h)*r2); float l = length(g), most = abs(d)*1.1;
  if(l>most) g *= most/l; // never a cliff: one bright pixel would shimmer
  return normalize(abs(d)*N-g);
}
void main(){
  vec3 N = normalize(vN); float dist = length(vRel); vec3 V = -vRel/dist; exact = dist<14.0 && uFine.x>0.5;
  if(!gl_FrontFacing) N = -N;
${gone ? "  float g=vn(vO.xy*9.0+vO.z*5.0)*0.7+vn(vO.zy*21.0)*0.3; if(g<uGone*1.1-0.05) discard;\n" : ""}  vec3 base = vC; float rough = vM.x, metal = vM.y, emit = vM.z; int kind = int(vM.w+0.02);
  // How open the spot is to the sky, worked out when the model was made (the fraction of its kind).
  float ao = 1.0-fract(vM.w+0.02)*2.0+0.04, h = 0.0, sheer = 0.0, soft = 0.0; ao = min(ao,1.0);
  float near = uFine.x>1.5 ? 1.0 : uFine.x>0.5 ? smoothstep(16.0,9.0,dist) : 0.0;
${
  worm
    ? HIDE
    : `  vec3 on = normalize(cross(dFdx(vO),dFdy(vO))+1e-9); vec2 q = face(vO,on);
  float wear = vn(q*2.3)*0.6+vn(q*9.1)*0.4;
  if(kind==1){ // dressed stone, weathered
    float row = floor(q.y/0.86), rr = h21(vec2(row,3.0)), wide = 1.5+1.5*rr; vec2 b = vec2((q.x+rr*7.0)/wide, q.y/0.86), id = floor(b), e = b-id; vec2 fw = fwidth(b)*1.2;
    // Some of them are two stones.
    float cut = h21(id+21.0); if(cut>0.62){ float s = 0.34+0.32*h21(id+5.0); if(e.x<s){ e.x /= s; id.x += 0.37; } else { e.x = (e.x-s)/(1.0-s); id.x += 0.71; } }
    vec2 m = min(e,1.0-e)*vec2(wide*(cut>0.62?0.5:1.0),0.86); float px = max(fw.x*wide,fw.y*0.86), fineN = 0.5, chip = 0.0, pit = 0.0, grit = 0.5; if(px<0.10){ fineN = vn(q*7.3); chip = 0.05*smoothstep(0.55,0.95,vn(q*2.7+id*3.0)); } if(px<0.04){ float k = smoothstep(0.04,0.02,px); pit = smoothstep(0.62,0.9,vn(q*17.0))*k; grit = mix(0.5,vn(q*41.0),k); }
    float d = min(m.x,m.y)-0.007*fineN-chip*smoothstep(0.16,0.0,max(m.x,m.y)*0.5+min(m.x,m.y)), far = smoothstep(0.25,0.7,max(fw.x,fw.y)), seam = smoothstep(-0.002,0.012+px,d), round = smoothstep(0.0,0.06+px,d);
    float run = vn(vec2(q.x*2.3,q.y*0.16))*0.62+vn(vec2(q.x*7.7,q.y*0.34))*0.38, stain = smoothstep(0.50,0.78,run)*(0.55+0.45*vn(q*0.23+11.0)), crack = smoothstep(0.045,0.0,abs(vn(q*0.9+31.0)-0.5))*smoothstep(0.52,0.7,vn(q*0.17+2.0));
    h = (0.012*seam+0.016*round+dot(e-0.5,vec2(h21(id+7.0),h21(id+9.0))-0.5)*0.045+0.011*wear+0.004*fineN+0.0016*grit-0.006*pit-0.012*crack)*(1.0-far);
    float tone = 0.74+0.42*h21(id); base = mix(base,base*vec3(1.10,1.0,0.87),h21(id+13.0)*0.7);
    base *= mix(mix(0.40,1.0,seam)*tone,0.92,far)*(0.62+0.60*wear)*(0.90+0.20*grit*(1.0-far))*(1.0-0.22*pit)*(1.0-0.45*crack); base = mix(base,base*vec3(0.42,0.46,0.47),stain*mix(0.26,0.75,min(uWet,1.0)));
    rough = clamp(rough+0.12*wear-0.34*stain*step(0.01,uWet),0.2,1.0); ao *= mix(0.5,1.0,max(seam,far))*(1.0-0.3*crack);
  } else if(kind==2){ // plated hull: paint, bare steel where it is knocked, rust where water stood
    vec2 b = q*vec2(0.62,0.8), id = floor(b), e = b-id, fw = fwidth(b)*1.2, m = min(e,1.0-e)*vec2(1.61,1.25); float px = max(fw.x*1.61,fw.y*1.25), d = min(m.x,m.y);
    float far = smoothstep(0.2,0.6,max(fw.x,fw.y)), seam = mix(smoothstep(0.004,0.022+px,d),0.95,far);
    vec2 rv = fract(q*7.0)-0.5; float bolt = smoothstep(0.22,0.10,length(rv))*step(0.03,d)*step(d,0.14)*smoothstep(0.02,0.006,px);
    float rust = smoothstep(0.52,0.74,vn(q*0.35+5.0)*0.72+0.30*vn(q*4.3)+0.10*(1.0-seam)), knock = smoothstep(0.09,0.02,d+0.10*vn(q*5.7)-0.03)*(1.0-far)*(1.0-rust), scr = smoothstep(0.62,0.95,vn(q*vec2(1.2,17.0)));
    h = (0.012*seam+0.007*bolt+0.013*vn(q*0.9)+0.005*vn(q*3.3)+0.0012*vn(q*vec2(9.0,41.0))+0.004*rust*vn(q*31.0))*(1.0-far);
    base *= mix(0.5,1.0,seam)*(0.80+0.28*h21(id+3.0)); base = mix(base,base*1.5+0.02,scr*0.3);
    rough = clamp(rough+0.30*(wear-0.5)+0.06,0.14,1.0);
    base = mix(base,vec3(0.30,0.275,0.25),knock*0.5); rough = mix(rough,0.24,knock*0.8); metal = mix(metal,1.0,knock);
    base = mix(base,mix(vec3(0.055,0.026,0.016),vec3(0.24,0.095,0.035),vn(q*11.0)),rust*0.8); rough = mix(rough,0.97,rust); metal *= 1.0-0.9*rust; ao *= mix(0.6,1.0,seam);
  } else if(kind==3){ // cloth
    float w = sin(q.x*420.0)*sin(q.y*420.0), thin = 1.0-smoothstep(0.0008,0.0028,max(fwidth(q.x),fwidth(q.y)));
    base *= 0.9+0.1*w*thin+0.18*(wear-0.5); float tug = vn(vec2(q.x*9.0-q.y*5.0,q.y*3.0+q.x*2.0)+7.0); float px3 = fwidth(q.x)+fwidth(q.y); if(px3<0.06) h = 0.0005*w*thin+0.013*vn(vec2(q.x*6.0+q.y*0.7,q.y*0.8))+0.006*(1.0-abs(tug*2.0-1.0))+0.003*vn(q*19.0); base *= 0.80+0.34*(1.0-abs(tug*2.0-1.0))*0.6+0.10*(px3<0.012?mix(0.5,vn(q*61.0),smoothstep(0.012,0.006,px3)):0.5); rough = 0.95; sheer = 1.0;
  } else if(kind==4){ // shell: black glass plates with mineral seams
    vec2 b = vec2(vO.x*0.16, vO.z*0.085); float ridge = abs(vn(b*3.0)-0.5)*2.0; float fine = vn(vO.xz*vec2(1.3,0.5));
    base *= 0.55+0.8*fine*ridge; rough = clamp(0.32+0.4*fine,0.2,0.9);
    emit *= smoothstep(0.10,0.0,ridge)*(0.55+0.45*sin(uClock*1.1-vO.z*0.07));
  } else if(kind==5){ // Mourning Star: folded steel, engraved channel
    float grainy = vn(vec2(vO.x*260.0,vO.y*26.0)+vn(vO.zy*40.0)*2.0); base *= 0.72+0.5*grainy; rough = clamp(rough+0.14*(grainy-0.5),0.08,1.0);
    emit *= 0.55+0.45*sin(uClock*2.1-vO.y*9.0);
  } else if(kind==6){ // hammered metal, and lacquer worn dull on its high places
    float beat = vn(q*46.0), dust = smoothstep(0.55,0.85,vn(q*7.0)*0.6+0.4*wear);
    h = (metal>0.6?0.0011:0.0003)*beat*smoothstep(0.010,0.003,fwidth(q.x)+fwidth(q.y))+0.0015*vn(q*8.0);
    base *= 0.78+0.32*wear+0.10*beat; rough = clamp(rough+0.30*(wear-0.5)+0.22*dust,0.09,1.0); metal *= 1.0-0.25*dust;
    if(uWet>0.0){
      float px6 = fwidth(q.x)+fwidth(q.y), chipd = 0.0, scr6 = 0.0, grime = smoothstep(0.34,0.92,vn(q*4.3+3.0)*0.52+vn(q*13.0+8.0)*0.30+vn(vec2(q.x*29.0,q.y*4.0))*0.20);
      if(px6<0.02) chipd = smoothstep(0.80,0.83+px6*8.0,vn(q*31.0)*0.62+vn(q*83.0)*0.30+0.14*vn(q*3.1+40.0))*smoothstep(0.02,0.006,px6); if(px6<0.008) scr6 = smoothstep(0.80,0.93,vn(vec2(q.x*160.0+q.y*50.0,q.y*9.0)))*smoothstep(0.008,0.002,px6);
      base = mix(base,base*vec3(0.30,0.27,0.24)+vec3(0.010,0.008,0.006),grime*0.72); rough = mix(rough,0.78,grime*0.7);
      base = mix(base,vec3(0.10,0.095,0.09),chipd*0.9); metal = mix(metal,0.85,chipd); rough = mix(rough,0.42,chipd); base = mix(base,base*0.55,scr6*0.6); h -= 0.0009*chipd+0.0004*scr6;
    }
  } else if(kind==7){ // living rock: beds, cracks, dark varnish
    float warp = vq(q*0.33)*1.6, bed = vq(vec2(vO.y*1.1+warp,3.5)), thin = vn(vec2(vO.y*4.7+warp*3.0,q.x*0.25)), crack = smoothstep(0.0,0.07,abs(vn(q*0.62+9.0)-0.5)), rub = vn(q*3.7)*0.6+vn(q*11.0)*0.4;
    h = 0.24*bed+0.07*thin+0.07*crack+0.08*rub;
    base *= (0.62+0.42*bed+0.26*thin)*(0.72+0.46*rub)*mix(0.45,1.0,crack); base = mix(base,base*vec3(0.52,0.46,0.46),smoothstep(0.5,0.8,vn(q*0.21+3.0))*0.6); ao *= mix(0.55,1.0,crack);
  } else if(kind==8){ // wood: gentle, or it turns to stripes
    float g = vn(vec2(q.x*31.0+vn(q*1.7)*3.0,q.y*1.9)); base *= 0.74+0.42*g; h = 0.0016*g; rough = clamp(rough+0.12*(g-0.5),0.4,1.0);
  } else if(kind==14){ // wet flats: soft lumps, a tide's ripple, and water lying where it is lowest
    float lump = vn(q*0.35)*0.6+vn(q*1.13+5.0)*0.4, grit = vn(q*9.0), low = smoothstep(0.42,0.27,lump), steepy = smoothstep(0.95,0.7,N.y);
    float rip = 0.5+0.5*sin(q.y*8.0+vn(q*0.7)*7.0);
    float px14 = fwidth(q.x)+fwidth(q.y), clod = vn(q*3.4)*0.6+vn(q*7.9+4.0)*0.4, sr = 0.0, stone14 = 0.0, sandy = px14<0.03 ? vn(q*47.0)*smoothstep(0.03,0.006,px14) : 0.0;
    // Pebbles: one here and there, each a size of its own, half sunk.
    if(px14<0.10){ vec2 sg = q*7.0, si = floor(sg); sr = h21(si+31.0); float r14 = 0.10+0.24*fract(sr*17.0), l14 = length((fract(sg)-0.5-(vec2(h21(si+2.0),h21(si+6.0))-0.5)*0.4)*vec2(1.0,1.0+0.6*fract(sr*7.0)))/r14; stone14 = step(0.74,sr)*sqrt(max(1.0-l14*l14,0.0))*smoothstep(0.10,0.02,px14); }
    // Prints: heel and toe, every way at once.
    vec2 pg = q*1.45, pi = floor(pg), pf = fract(pg)-0.5; float pa = h21(pi)*6.28, pr = 0.0; pf -= (vec2(h21(pi+3.0),h21(pi+9.0))-0.5)*0.4; pf = mat2(cos(pa),-sin(pa),sin(pa),cos(pa))*pf; pr = smoothstep(0.17,0.10,length(pf*vec2(1.7,0.75)))*step(0.42,h21(pi+17.0))*smoothstep(0.09,0.02,px14); low = max(low,pr*0.55*smoothstep(0.62,0.45,lump));
    h = 0.16*max(lump,0.33)+(0.016*clod+0.010*grit+0.012*rip*smoothstep(0.05,0.012,fwidth(q.y))+0.014*stone14+0.002*sandy)*(1.0-low)-0.022*pr+(steepy>0.0 ? 0.10*steepy*vn(q*2.1) : 0.0);
    base *= (0.70+0.30*lump+0.26*clod*(1.0-low)+0.12*grit*(1.0-low)+0.10*sandy)*mix(1.0,0.50,low); base = mix(base,vec3(0.115,0.12,0.125)*(0.5+0.9*fract(sr*53.0)),smoothstep(0.0,0.4,stone14)*(1.0-low)*0.8);
    rough = mix(clamp(rough+0.16*(clod-0.5)+0.1*(grit-0.5)+0.2*stone14,0.12,1.0),min(rough,0.07),low); ao *= 1.0-0.25*pr;
  } else if(kind==0 && uGlow*emit<0.05 && rough>0.2){ // leather, paint, earth: a grain, creases, and dirt where hands and weather have been
    float pq = fwidth(q.x)+fwidth(q.y), g0 = pq<0.012 ? vn(q*150.0)*smoothstep(0.012,0.003,pq) : 0.0, g1 = pq<0.06 ? mix(0.5,vn(q*37.0+vn(q*9.0)*2.0),smoothstep(0.06,0.03,pq)) : 0.5, cr = pq<0.05 ? smoothstep(0.10,0.0,abs(vn(q*13.0+5.0)-0.5))*smoothstep(0.05,0.01,pq) : 0.0;
    h = (0.0007*g0+0.0012*g1-0.0012*cr)*smoothstep(0.03,0.008,pq)+0.004*vn(q*4.7)*smoothstep(0.2,0.05,pq); base *= (0.66+0.42*wear+0.22*g1+0.10*g0)*(1.0-0.32*cr); rough = clamp(rough+0.24*(g1-0.5)+0.1*cr,0.14,1.0);
  } else if(kind==13){ // skin: small, and light gets a little way into it
    if(uWet>0.0) base = mix(vec3(dot(base,vec3(0.42,0.40,0.18))),base,0.62)*0.92;
    base *= 0.93+0.14*vn(q*70.0); rough = clamp(rough-0.12+0.2*vn(q*23.0),0.4,0.9); soft = 1.0;
  } else if(kind==10){ // water: broken-up sky, deep where you look straight down
    vec2 w = vRel.xz+uDrift; float f = smoothstep(90.0,8.0,dist), t = uClock;
    h = (0.050*vn(w*0.55+vec2(t*0.35,t*0.21))+0.022*vn(w*1.7-vec2(t*0.6,t*0.33))+0.007*vn(w*5.3+vec2(t*0.9,-t*0.7)))*f+0.05*vn(w*0.13+t*0.1);
    base *= 0.75+0.5*vn(w*0.09); rough = mix(0.16,0.05,f);
  }
  if(near>0.0 && h!=0.0) N = bent(N,h*near);`
}
  // Sand settles on top and is thrown against the foot of things.
  float settle = uSand*${worm ? "0.55*smoothstep(0.55,0.95,N.y-0.5*(worn-0.3)+0.4*(1.0-ao))" : "smoothstep(0.45,0.85,N.y+0.35*(wear-0.5))"};
  base = mix(base, vec3(0.60,0.34,0.155), settle*0.85); metal *= 1.0-settle; rough = mix(rough,1.0,settle); emit *= 1.0-settle;
  float la = max(dot(N,uSunA),0.0), lb = max(dot(N,uSunB),0.0);
  float sa = la>0.0 ? shadeA(vRel+N*0.03,la) : 0.0, sb = lb>0.0 ? shadeB(vRel+N*0.03,lb) : 0.0;
  vec3 through = vec3(0.0);
  if(sheer>0.0){
    // A sun behind thin cloth comes through it, warmer and deeper than the cloth is by itself.
    float ba = max(dot(-N,uSunA),0.0), bb = max(dot(-N,uSunB),0.0), k = sheer*(0.05+0.33*smoothstep(0.05,0.8,vCloth))*(0.35+0.65*ao);
    float ta = ba>0.02 ? shadeA(vRel+uSunA*0.30,1.0) : 0.0, tb = bb>0.02 ? shadeB(vRel+uSunB*0.30,1.0) : 0.0;
    through = (uColA*ta*(ba*0.45+0.9*pow(max(dot(-V,uSunA),0.0),6.0))+uColB*tb*(bb*0.45+0.9*pow(max(dot(-V,uSunB),0.0),6.0)))*k*pow(base,vec3(0.72))*(base/(max(base.r,max(base.g,base.b))+0.05));
  }
${worm ? "" : `  if(uVeil.z>0.0){ float w = veil(vRel); sa *= w; sb *= 0.5+0.5*w; through *= w; }
  if(soft>0.0){
    // Red goes furthest: past the edge of the shadow, and right through whatever is thin against a sun.
    float a0 = dot(N,uSunA), wa = max((a0+0.4)/1.4,0.0)-max(a0,0.0), rim = pow(1.0-max(dot(N,V),0.0),2.0), clear = shadeA(vRel+uSunA*0.14,1.0);
    through += base*uColA*clear*(wa*0.55*vec3(1.0,0.34,0.20)+pow(max(dot(-V,uSunA),0.0),4.0)*rim*1.3*vec3(1.0,0.26,0.12));
  }
`}  // Rain lies on whatever faces up: darker, and smooth where it stands.
  float film = 0.0;
  if(uWet>0.0){ float up = smoothstep(0.55,0.97,N.y)*uWet*ao; if(up>0.01){ vec2 w = vRel.xz+uDrift; film = up*(0.35+0.65*smoothstep(0.40,0.62,vn(w*0.31)*0.65+vn(w*1.3)*0.35))*smoothstep(150.0,30.0,dist); base *= 1.0-0.30*film; rough = mix(rough,0.17,film*0.85); } }
  vec3 F0 = mix(vec3(0.04),base,metal);
  float nv = max(dot(N,V),0.0), fr = pow(1.0-nv,5.0);
  vec3 F = F0+(1.0-F0)*fr*(1.0-rough*0.7);
  vec3 R = reflect(-V,N);
  vec3 env = R.y>0.0 ? (uFine.y>1.5 || (uFine.y>0.5 && (metal>0.3 || rough<0.35)) ? air(normalize(vec3(R.x,R.y+rough*0.25,R.z))) : mix(uHorizon,uZenith,1.0-exp(-(R.y+rough*0.25)*3.4))) : mix(uHorizon,uAmbGround*0.9,min(1.0,-R.y*3.0+rough*0.5));
  float amb = (0.62+0.38*N.y)*ao, open = mix(1.0,ao,0.4);
  if(vRel.y<uSea){ float net = caustic(vRel.xz+uDrift,uSea-vRel.y); sa *= net; sb *= net; }
  float side = dot(N,normalize(vec3(uSunA.x,0.25,uSunA.z))), shape = mix(0.50,1.36,smoothstep(-0.9,0.9,side)), deep = ao*mix(ao,1.0,0.45);
  vec3 c = base*(1.0-metal)*((uColA*la*sa+uColB*lb*sb)*open+mix(uAmbGround,uAmbSky,N.y*0.5+0.5)*deep*shape); amb *= mix(0.7,1.15,smoothstep(-0.9,0.9,side));
  c += through;
${worm ? "" : "  if(uPoolLit.y>0.0) c += base*thrown(vRel,N)*ao;\n"}  if(uLamps>0) c += base*(1.0-metal*0.6)*lamps(vRel,N)*open;
  if(uBursts>0){
    vec3 l; float shine = 0.0, lit = 0.0, r = clamp(rough,0.20,1.0);
    for(int i=0;i<uBursts;i++){ float k = burstAt(i,vRel,l); lit += k*(max(dot(N,l),0.0)*0.9+0.1); shine += k*ggx(N,V,l,r); }
    lit = lit/(1.0+lit*0.11); c += (base*(1.0-metal*0.6)*lit*mix(vec3(1.0,0.40,0.11),vec3(1.0,0.56,0.24),smoothstep(1.0,6.0,lit))+F*shine*1.6*vec3(1.0,0.43,0.13))*open;
  }
  c += F*env*mix(0.95,0.32,rough)*amb;
  c += F*(uColA*sa*ggx(N,V,uSunA,max(rough,0.09))+uColB*sb*ggx(N,V,uSunB,max(rough,0.09)))*open;
  // Edges against a sun: a thin line of light, only where that sun reaches.
  c += (uColA*max(sa,0.25*sheer)*pow(max(dot(-V,uSunA),0.0),3.0)+uColB*max(sb,0.25*sheer)*pow(max(dot(-V,uSunB),0.0),3.0))*pow(1.0-nv,3.0)*0.22*(base+0.05);
${worm ? "" : `  // Wet air and a pale west: every outline has a thin line of that light on it, so nobody is lost against the dark.
  if(uWet>0.0){ float ed = 1.0-nv; ed *= ed*ed; c += (uHorizon*2.1+uColA*0.16)*ed*(0.35+0.65*smoothstep(-0.6,0.8,side))*(0.30+0.70*ao)*(0.16+base*0.9)*smoothstep(70.0,8.0,dist)*(N.y>-0.5?1.0:0.4); }
`}  float heat = emit*uGlow; vec3 fire = ${worm ? "burn" : "vC"};
  // The hottest things burn white at the middle and keep their colour at the rim.
  c += mix(fire,vec3(1.0,0.76,0.42)*max(fire.r,max(fire.g,fire.b)),smoothstep(2.6,7.0,heat)*nv*nv*0.5)*heat;
  c = mix(c, uFlash.rgb, uFlash.a);
  c = fogged(c, vRel, vRel.y+uEyeY);
  fragColor = finish(c);
}`;
const DEPTH_FS = `out vec4 o; void main(){ o = vec4(1.0); }`;
const SKY_FS = `
in vec2 vUv; out vec4 fragColor; uniform mat4 uInv; uniform float uEyeY;
${SKY}${TONE}
vec3 moon(vec3 c, vec3 d, vec3 m, float r, vec3 tint, float seed){
  vec3 x = normalize(cross(m,vec3(0.0,1.0,0.0))), y = cross(x,m);
  vec2 q = vec2(dot(d,x),dot(d,y))/r; float l = dot(q,q);
  if(dot(d,m)<0.0||l>1.04) return c;
  vec3 n = normalize(x*q.x+y*q.y-m*sqrt(max(0.0,1.0-l)));
  float light = smoothstep(-0.08,0.5,dot(n,uSunA));
  float marks = smoothstep(0.25,0.75,fbm(q*2.1+seed))*0.75+0.25*fbm(q*7.0+seed*3.0);
  float edge = smoothstep(1.04,0.97,l);
  // Seen through lit air, so the dark side takes the colour of the sky.
  return mix(c, c*0.80+tint*light*(0.55+0.55*marks), edge*0.92);
}
void main(){
  vec4 a = uInv*vec4(vUv*2.0-1.0,1.0,1.0); vec3 d = normalize(a.xyz/a.w);
  // Outside: no air to light, and stars under your feet as well.
  if(uStars>1.9){ vec3 k = uZenith; float da = dot(d,uSunA);
    for(int i=0;i<2;i++){ vec3 a = abs(d); vec2 q = (a.y>a.x&&a.y>a.z ? d.xz/a.y : a.x>a.z ? d.yz/a.x+7.0 : d.xy/a.z+19.0)*(i==0?70.0:150.0); float s = h21(floor(q)); k += vec3(1.0,0.94,0.86)*step(i==0?0.991:0.975,s)*smoothstep(0.24,0.0,length(fract(q)-0.5))*(i==0?1.1:0.35)*(0.4+0.6*fract(s*91.0)); }
    k += vec3(0.05,0.045,0.07)*smoothstep(0.35,0.0,abs(dot(d,vec3(0.36,0.8,0.48))))*fbm(d.xz*5.0+d.y*3.0);
    k += uColA*(smoothstep(0.99925,0.99965,da)*16.0+pow(max(da,0.0),900.0)*1.4+pow(max(da,0.0),60.0)*0.05);
    fragColor = finish(k); return; }
  vec3 c = air(d);
  if(uStars<-0.5){
    // Under heavy weather, over water. The sun is only a paler place in it, and the sea takes over where the air stops.
    c += uColA*pow(max(dot(d,uSunA),0.0),40.0)*0.12;
    if(d.y>0.004 && uFine.y>0.5){
      vec2 q = d.xz/(d.y+0.11)*0.62, go = vec2(uClock*0.010,-uClock*0.006); float bend = vn(q*0.55+go*0.7)*1.5, big = fbm(q*0.85+go+bend*0.35), small = vn(q*3.7+go*2.1+bend)*0.6+vn(q*8.3-go*1.7)*0.4, body = big+(small-0.5)*0.24, thick = smoothstep(0.30,0.72,body);
      // Which way each lump of it faces the light, from how it changes toward the west.
      float toward = fbm((q+normalize(uSunA.xz)*0.22)*0.85+go+bend*0.35)-big, west = pow(max(dot(normalize(d.xz),normalize(uSunA.xz)),0.0),2.0), edge = clamp(0.5-toward*3.2,0.0,1.0);
      vec3 dark = mix(uZenith*0.42,uHorizon*0.30,exp(-d.y*5.0)), lit = uHorizon*(0.62+1.05*west)+uColA*(0.035+0.13*west); vec3 cl = mix(dark,lit,edge*edge*(0.30+0.70*(1.0-thick)))+uColB*0.055*(1.0-edge)*smoothstep(0.55,0.1,d.y);
      c = mix(c,cl,smoothstep(0.004,0.09,d.y)*mix(0.42,0.94,thick)); }
    c = mix(c,uHorizon*vec3(0.30,0.36,0.40),smoothstep(-0.004,-0.30,d.y)*smoothstep(0.0011,0.00062,uHaze));
    fragColor = finish(c); return; }
  float up = smoothstep(-0.01,0.12,d.y);
  if(uStars>0.01 && d.y>0.0){ vec2 g = d.xz/(d.y+0.35)*110.0; vec2 i=floor(g); float s=h21(i); vec2 o=fract(g)-0.5; c += vec3(1.0,0.92,0.8)*step(0.985,s)*smoothstep(0.22,0.0,length(o))*uStars*up*(0.4+0.6*sin(uClock*2.0+s*900.0)); }
  c = moon(c,d,normalize(vec3(0.52,0.36,-0.78)),0.135,uHorizon*0.55+vec3(0.10,0.085,0.07),2.0);
  c = moon(c,d,normalize(vec3(-0.70,0.52,-0.42)),0.05,uHorizon*0.5+vec3(0.12,0.08,0.06),7.0);
  // High ice and dust, combed by the wind.
  if(d.y>0.015){ vec2 q = d.xz/(d.y+0.16); float t = fbm(vec2(q.x*0.7+q.y*0.35, q.y*2.6-q.x*0.8)+vec2(uClock*0.006,0.0)); float s = smoothstep(0.46,0.86,t)*smoothstep(0.015,0.16,d.y)*0.6;
    vec3 lit = uHorizon*0.95 + uColA*0.12*pow(max(dot(d,uSunA),0.0),3.0) + uColB*0.1*pow(max(dot(d,uSunB),0.0),3.0); c = mix(c,lit,s); }
  float da = dot(d,uSunA), db = dot(d,uSunB); float veil = 1.0-uStorm.w*0.6;
  c += uColA*smoothstep(0.99925,0.99965,da)*16.0*veil + uColA*pow(max(da,0.0),900.0)*1.4*veil;
  c += uColB*smoothstep(0.99970,0.99986,db)*18.0*veil + uColB*pow(max(db,0.0),1600.0)*1.2*veil;
  // Below the horizon: the haze over endless sand (seen from high up).
  if(d.y<0.0) c = mix(uHorizon*0.8, uHorizon*vec3(0.62,0.44,0.32), smoothstep(0.0,-0.35,d.y));
  // Lightning inside the storm.
  float fl = step(0.985,h21(vec2(floor(uClock*7.0),3.0)))*uStorm.w; vec2 fd=normalize(d.xz+1e-5);
  c += vec3(0.9,0.7,0.55)*fl*smoothstep(0.93,1.0,dot(fd,uStorm.xy))*smoothstep(uStorm.z,0.0,d.y)*0.5;
  fragColor = finish(c);
}`;
const PUFF_VS = `
layout(location=0) in vec2 aQuad; layout(location=1) in vec4 aP; layout(location=2) in vec4 aC; layout(location=3) in vec4 aV;
uniform mat4 uVP; uniform vec3 uX, uY; uniform float uFloor; out vec2 vQ; out vec4 vC; out float vK, vUp, vLit; out vec3 vRel;
${BURST}void main(){
  vec3 c = aP.xyz; vec3 x = uX, y = uY; float s = aP.w;
  float sp = length(aV.xyz);
  if(sp>0.001){ vec3 t = aV.xyz/sp; vec3 n = normalize(cross(t,normalize(c)+vec3(1e-4))); x = n; y = t*(1.0+sp); }
  else { float a = aV.w*6.2832; x = uX*cos(a)+uY*sin(a); y = uY*cos(a)-uX*sin(a); }
  vRel = c + (x*aQuad.x + y*aQuad.y)*s; vQ = aQuad; vC = aC; vK = aV.w; vUp = c.y>uFloor&&s>0.12 ? (vRel.y-uFloor)/min(s*0.6,0.7) : 1.0;
  vLit = 0.0; vec3 l; if(aC.w>0.0) for(int i=0;i<uBursts;i++) vLit += burstAt(i,vRel,l);
  gl_Position = uVP*vec4(vRel,1.0);
}`;
const PUFF_FS = `
in vec2 vQ; in vec4 vC; in float vK, vUp, vLit; in vec3 vRel; out vec4 fragColor; ${SKY}${TONE}
void main(){
  float r = dot(vQ,vQ); if(r>1.0) discard;
  float a = (1.0-r); a *= a; vec3 c = vC.rgb;
  if(vC.a>0.0){ a *= smoothstep(0.0,1.0,vUp); a *= vC.a*(0.45+0.9*vn(vQ*1.7+vK*37.0+vRel.xz*0.05)); a *= smoothstep(0.25,1.6,length(vRel)); c *= uAmbSky*1.2+uColA*0.45+uColB*0.25+vec3(1.0,0.36,0.10)*min(vLit*0.75,1.9); if(uDirect>0.5) c=pow(tone(c*uExpo),vec3(1.0/2.2)); fragColor = vec4(c*a,a); }
  else if(vK>=1.0){
    // Fire with a body (a seed of one and over): eaten away at its edges, and cooling from white through orange to soot.
    float L = clamp(-vC.a,0.0,1.0), n = 0.63*vn(vQ*1.6+vK*41.0+vec2(0.0,L*0.6))+0.37*vn(vQ*4.1+vK*17.0), d = 1.0-r+(n-0.5)*1.7, q = smoothstep(0.12,0.5,d)*smoothstep(1.0,0.8,r); if(q<0.004) discard;
    float vein = vn(vQ*7.3+vK*29.0-vec2(0.0,L*1.4)), heat = clamp(L*1.16-(1.0-d)*0.58+(n-0.5)*1.5+(vein-0.5)*0.42,0.0,1.0); vec3 e = mix(vec3(0.020,0.018,0.018),vec3(1.15,0.20,0.025),smoothstep(0.20,0.50,heat));
    e = mix(e,vec3(3.2,1.02,0.17),smoothstep(0.48,0.80,heat)); e = mix(e,vec3(5.6,2.9,0.92),smoothstep(0.86,1.0,heat)); e *= c; a = q*min(1.0,L*3.0)*0.94;
    if(uDirect>0.5) e = pow(tone(e*uExpo),vec3(1.0/2.2)); fragColor = vec4(e*a,a);
  }
  else { float hot = max(c.r,max(c.g,c.b)); c = mix(c,vec3(1.0,0.86,0.62)*hot,smoothstep(0.55,1.0,a)*smoothstep(2.2,6.0,hot)*0.5); if(uDirect>0.5) c = min(c,vec3(1.0)); fragColor = vec4(c*a*-min(vC.a,-0.001),0.0); }
}`;
const TRAIL_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aC; uniform mat4 uVP; out vec4 vC;
void main(){ vC=aC; gl_Position=uVP*vec4(aPos,1.0); }`;
const TRAIL_FS = `in vec4 vC; out vec4 o; void main(){ o = vC; }`;
/**
 * Worked out from the picture's depth at half its size, both in one pass: how much of the space
 * around each point is filled (corners, where things meet the sand), and how much sunlit dust lies
 * between it and the eye indoors, by asking the sun's own shadow map along the way.
 */
const NEAR_FS = (shafts: boolean) => `
in vec2 vUv; uniform sampler2D uDepth; uniform mat4 uInv; uniform vec2 uPx; uniform float uAo; out vec4 o;
${shafts ? "uniform highp sampler2DShadow uS1; uniform mat4 uL1; uniform vec3 uSunA; uniform float uShaft;" : ""}
vec3 at(vec2 uv){ float d = textureLod(uDepth,uv,0.0).r; vec4 p = uInv*vec4(uv*2.0-1.0,(d-0.04)/0.96*2.0-1.0,1.0); return p.xyz/p.w; }
void main(){
  float d0 = textureLod(uDepth,vUv,0.0).r;
  if(d0<0.0401){ o = vec4(0.0,1.0,0.0,1.0); return; }
  vec3 p = at(vUv); float l = length(p), noise = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))), ao = 1.0, light = 0.0;
  if(uAo>0.5 && l<70.0){
    // The flattest pair of neighbours says which way the surface faces, so an edge doesn't bend it.
    vec3 r1 = at(vUv+vec2(uPx.x,0.0))-p, r2 = p-at(vUv-vec2(uPx.x,0.0)), u1 = at(vUv+vec2(0.0,uPx.y))-p, u2 = p-at(vUv-vec2(0.0,uPx.y));
    vec3 n = normalize(cross(dot(r1,r1)<dot(r2,r2)?r1:r2,dot(u1,u1)<dot(u2,u2)?u1:u2)); if(dot(n,p)>0.0) n = -n;
    float R = 0.8, r = clamp(R/max(l,0.6)*0.9,uPx.y*2.0,0.16), a = noise*6.2832, dark = 0.0;
    for(int i=0;i<8;i++){
      float t = (float(i)+0.5)/8.0, w = a+float(i)*2.39996;
      vec3 q = at(vUv+vec2(cos(w)*uPx.x/uPx.y,sin(w))*r*t)-p; float ql = length(q);
      dark += max(0.0,dot(q,n)/max(ql,1e-3)-0.12)*smoothstep(R*1.6,R*0.4,ql);
    }
    ao = mix(1.0,1.0-min(0.62,dark*0.22),smoothstep(70.0,30.0,l));
  }
${
  shafts
    ? `  if(uShaft>0.0){
    float far = min(l,30.0), st = far/14.0; vec3 dir = p/l;
    for(int i=0;i<14;i++){ vec3 s = dir*st*(float(i)+noise); vec4 q = uL1*vec4(s,1.0); light += texture(uS1,q.xyz*0.5+0.5-vec3(0.0,0.0,0.0012)); }
    light *= st*uShaft*(0.35+1.5*pow(max(dot(dir,uSunA),0.0),3.0));
  }\n`
    : ""
}  o = vec4(light,ao,min(l,6e4),1.0);
}`;
/** Laid over the picture at full size: of the four nearest answers, those from the same surface count. */
const OVER_FS = `
in vec2 vUv; uniform sampler2D uHalf, uDepth; uniform mat4 uInv; uniform vec2 uSize; uniform vec3 uTint; out vec4 o;
void main(){
  float d = texelFetch(uDepth,ivec2(gl_FragCoord.xy),0).r; if(d<0.0401){ o = vec4(0.0,0.0,0.0,1.0); return; }
  vec4 w = uInv*vec4(vUv*2.0-1.0,(d-0.04)/0.96*2.0-1.0,1.0); float l = length(w.xyz/w.w);
  vec2 q = vUv*uSize-0.5, i = floor(q), f = q-i; vec2 s = vec2(0.0); float n = 0.0;
  for(int k=0;k<4;k++){ vec2 e = vec2(k&1,k>>1); vec3 t = texelFetch(uHalf,ivec2(clamp(i+e,vec2(0.0),uSize-1.0)),0).rgb;
    float m = (0.05+mix(1.0-f.x,f.x,e.x)*mix(1.0-f.y,f.y,e.y))/(0.02+abs(t.z-l)/l); s += t.xy*m; n += m; }
  s /= n; o = vec4(uTint*s.x,s.y);
}`;
const FINAL_FS = `
in vec2 vUv; uniform sampler2D uScene, uBloom; uniform float uBloomOn, uBloomStrength, uExposure, uVignette, uTime; uniform vec2 uAspect;
uniform float uPacked, uSight, uHurt, uFade, uBars, uHeat, uHorizonY, uGrain, uSat, uWarm, uCool; uniform vec2 uMove, uTone; uniform vec4 uFlashC, uBlade;
out vec4 o;
${OPEN}
vec3 seen(vec2 p){ vec3 c = texture(uScene,p).rgb; return uPacked>0.5 ? opened(c) : c; }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec2 uv = vUv;
  // Heat over the far sand.
  float band = exp(-pow((uv.y-uHorizonY)*13.0,2.0))*uHeat;
  // Not over the sword: it is a metre away, not a mile.
  vec2 ba = (vUv-uBlade.xy)*vec2(1.78,1.0), be = (uBlade.zw-uBlade.xy)*vec2(1.78,1.0);
  band *= smoothstep(0.035,0.075,length(ba-be*clamp(dot(ba,be)/max(1e-5,dot(be,be)),0.0,1.0)));
  uv += band*vec2(sin(uv.y*190.0+uTime*5.1)+sin(uv.x*70.0-uTime*3.0), sin(uv.x*95.0+uTime*6.3)*0.8+sin(uv.y*240.0-uTime*8.0))*0.00075;
  vec2 d = uv-0.5; vec3 c;
  float split = uSight*0.004+uHurt*0.003;
  if(split>0.0) c = vec3(seen(uv+d*split).r,seen(uv).g,seen(uv-d*split).b); else c = seen(uv);
  // The world smears when the head turns; the sword in the hand does not.
  if(dot(uMove,uMove)>1e-7){
    vec3 s = c; float n = 1.0, off = smoothstep(0.02,0.07,length(ba-be*clamp(dot(ba,be)/max(1e-5,dot(be,be)),0.0,1.0)));
    for(int i=1;i<=4;i++){ vec2 q = uMove*float(i)*0.125*off; s += seen(clamp(uv+q,0.001,0.999))+seen(clamp(uv-q,0.001,0.999)); n += 2.0; }
    c = s/n;
  }
  if(uBloomOn>0.5) c += texture(uBloom,uv).rgb*uBloomStrength;
  c = aces(c*uExposure);
  float l = dot(c,vec3(0.2126,0.7152,0.0722));
  c = mix(vec3(l),c,uSat);
  c *= vec3(1.0+uWarm*0.16,1.0,1.0-uWarm*0.24);
  // Shadows lean to umber, lights to ivory.
  vec3 day = mix(c, c*vec3(1.05,0.985,0.90)+vec3(0.010,0.004,0.0), 0.8);
  if(uCool>0.0){
    // At night by firelight: the dark goes to deep teal, and whatever is lit by fire keeps its own colour.
    float fire = smoothstep(0.02,0.22,c.r-c.b), k = 1.0-smoothstep(0.10,0.70,l); vec3 night = c*mix(vec3(0.74,1.03,1.13),vec3(1.04,1.0,0.95),max(fire,1.0-k));
    night = mix(night, night*night*(3.0-2.0*night), 0.34)+vec3(0.0,0.0045,0.0065)*k; day = mix(day,night,uCool);
  }
  c = day;
  c = mix(c, (l*l*(3.0-2.0*l))*vec3(1.22,0.96,0.62), uSight*0.62);
  float v = length(d*vec2(1.0,0.82));
  c *= mix(1.0, smoothstep(0.92,0.28,v), uVignette);
  c = mix(c, vec3(0.30,0.02,0.01)*(0.35+l), uHurt*smoothstep(0.22,0.72,v));
  c = mix(c, uFlashC.rgb, uFlashC.a);
  c *= 1.0-uFade;
  float bar = uBars*0.115; c *= step(bar,vUv.y)*step(vUv.y,1.0-bar);
  c = pow(max(c*uTone.x,0.0),vec3(1.0/(2.2*uTone.y)));
  c += (h(vUv*vec2(1913.0,1177.0)+fract(uTime)*17.0)-0.5)*uGrain*step(bar,vUv.y)*step(vUv.y,1.0-bar);
  // What the edge smoothing goes by. Where many frames were gathered there is nothing left to smooth.
  o = vec4(c, mix(0.5,dot(c,vec3(0.299,0.587,0.114)),uPacked>0.5 ? smoothstep(0.02,0.25,texture(uScene,uv).a) : 1.0));
}`;

/** Edge smoothing, then a little crispness back: the picture is often drawn smaller than the screen. */
const LAST_FS = FXAA_FS.replace("void main(){", "void smoothed(){") + `
void main(){
  smoothed();
  vec3 a = texture(uSrc,vUv+vec2(uTexel.x,0.0)).rgb, b = texture(uSrc,vUv-vec2(uTexel.x,0.0)).rgb, c = texture(uSrc,vUv+vec2(0.0,uTexel.y)).rgb, d = texture(uSrc,vUv-vec2(0.0,uTexel.y)).rgb;
  vec3 lo = min(o.rgb,min(min(a,b),min(c,d))), hi = max(o.rgb,max(max(a,b),max(c,d)));
  // Less where the edge is hard already, so nothing gets a bright outline.
  vec3 k = sqrt(clamp(min(lo,1.0-hi)/max(hi,1e-3),0.0,1.0));
  o.rgb = clamp(o.rgb+(o.rgb*4.0-a-b-c-d)*k*0.17,lo*0.9,min(vec3(1.0),hi*1.06));
}`;

/** For a picture gathered from many frames: its edges are smooth already, so only the crispness. Capped by its own neighbours, so nothing rings. */
const CRISP_FS = FXAA_FS.replace("void main(){", "void smoothed(){") + `
void main(){
  smoothed(); vec3 m = o.rgb, a = texture(uSrc,vUv+vec2(uTexel.x,0.0)).rgb, b = texture(uSrc,vUv-vec2(uTexel.x,0.0)).rgb, c = texture(uSrc,vUv+vec2(0.0,uTexel.y)).rgb, d = texture(uSrc,vUv-vec2(0.0,uTexel.y)).rgb;
  vec3 lo = min(m,min(min(a,b),min(c,d))), hi = max(m,max(max(a,b),max(c,d))), k = sqrt(clamp(min(lo,1.0-hi)/max(hi,1e-3),0.0,1.0))*-0.155;
  o = vec4(clamp((m+(a+b+c+d)*k)/(1.0+4.0*k),0.0,1.0),1.0);
}`;

type Level = { tex: WebGLTexture; ox: number; oz: number; cell: number; /** Lowest and highest ground in each tile. */ lo: Float32Array; hi: Float32Array };
type Cut = { buf: WebGLBuffer; first: Int32Array; count: Int32Array };
const MAPS = [
  { r: 17, back: 160, far: 420, sun: 0 },
  { r: 130, back: 500, far: 1100, sun: 0 },
  { r: 1500, back: 2600, far: 5200, sun: 0 },
  { r: 42, back: 260, far: 620, sun: 1 },
];
/** Map sizes for each shadow setting (0 = not drawn), and samples taken from them. */
const SHADOWS = [
  { sizes: [0, 0, 0, 0], taps: 4 },
  { sizes: [1024, 1024, 0, 0], taps: 4 },
  { sizes: [1536, 1024, 1024, 0], taps: 4 },
  { sizes: [2048, 2048, 2048, 1024], taps: 9 },
  { sizes: [3072, 3072, 2048, 2048], taps: 9 },
] as const;
/** Terrain rings are cut into this many tiles a side; only the ones in view are drawn. */
const TILES = 8;
/** What one setting of dune detail means: cells across a ring, how many rings, the finest cell (m). */
const GRIDS = [
  { n: 80, rings: 8, cell: 0.72 },
  { n: 96, rings: 8, cell: 0.6 },
  { n: 112, rings: 9, cell: 0.42 },
  { n: 160, rings: 9, cell: 0.3 },
] as const;
/** The four side planes of a view or a light, in the space its matrix takes. */
function sides(m: number[], o: Float32Array) {
  for (let k = 0; k < 4; k++) {
    const a = k >> 1,
      s = k & 1 ? -1 : 1;
    let l = 0;
    for (let c = 0; c < 4; c++) o[k * 4 + c] = m[c * 4 + 3] + s * m[c * 4 + a];
    l = Math.hypot(o[k * 4], o[k * 4 + 1], o[k * 4 + 2]) || 1;
    for (let c = 0; c < 4; c++) o[k * 4 + c] /= l;
  }
  return o;
}
function ballIn(p: Float32Array, x: number, y: number, z: number, r: number) {
  for (let k = 0; k < 16; k += 4) if (p[k] * x + p[k + 1] * y + p[k + 2] * z + p[k + 3] < -r) return false;
  return true;
}
function boxIn(p: Float32Array, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  for (let k = 0; k < 16; k += 4) if (p[k] * (p[k] > 0 ? x1 : x0) + p[k + 1] * (p[k + 1] > 0 ? y1 : y0) + p[k + 2] * (p[k + 2] > 0 ? z1 : z0) + p[k + 3] < 0) return false;
  return true;
}
export class SunGfx {
  r: Renderer;
  gl: WebGL2RenderingContext;
  hooks: RenderHooks;
  frame!: Frame;
  /** Cells across a terrain ring, and how many rings. */
  grid = 0;
  levels: Level[] = [];
  private gridBuf: WebGLBuffer;
  /** Index lists for a ring, one for each place the finer ring inside it can sit. */
  private cuts = new Map<number, Cut>();
  /** Tiles from the middle out, so near ground is drawn first and hides the rest. */
  private order: number[] = [];
  private noise: WebGLTexture;
  private multi: { multiDrawArraysWEBGL(mode: number, first: Int32Array, fo: number, counts: Int32Array, co: number, n: number): void; multiDrawElementsWEBGL(mode: number, counts: Int32Array, co: number, type: number, offsets: Int32Array, oo: number, n: number): void } | null;
  private runCount = new Int32Array(TILES * TILES);
  private runFirst = new Int32Array(TILES * TILES);
  /** The look in force. Set by the scene. */
  q: Gfx = { ...PRESETS.high };
  /** What the last frame cost the card, counted as it was sent. */
  readonly count = { calls: 0, tris: 0 };
  private bakeFB: WebGLFramebuffer;
  private quad: WebGLBuffer;
  private puffBuf: WebGLBuffer;
  private trailBuf: WebGLBuffer;
  private maps: { fb: WebGLFramebuffer; tex: WebGLTexture; vp: number[]; /** The same as it was drawn, before the eye moved on. */ at: number[]; size: number; /** Where the eye was when it was drawn. */ eye: V3; age: number }[] = [];
  private mapsFor = -1;
  private beat = 0;
  private dummy: WebGLTexture;
  private p: Record<"bake" | "terrain" | "terrainDepth" | "solid" | "gone" | "solidDepth" | "worm" | "wormDepth" | "host" | "hostDepth" | "sky" | "puff" | "trail" | "near" | "shafts" | "over" | "clouds" | "orbit" | "planet" | "pool" | "breath", WebGLProgram>;
  private terrainOnce = -1;
  drawn = 0;
  readonly timer: GpuTimer;
  prepass = true;
  readonly resolve: Resolve;
  private lasts: WebGLProgram[];
  constructor(r: Renderer) {
    if (!r.webgl2 || !r.hdr) throw Error("SUNBOUND needs WebGL 2 with float textures. Try a current Chrome, Edge, Safari or Firefox.");
    this.r = r;
    const gl = (this.gl = r.gl as WebGL2RenderingContext);
    this.gridBuf = gl.createBuffer()!;
    this.bakeFB = gl.createFramebuffer()!;
    this.puffBuf = gl.createBuffer()!;
    this.trailBuf = gl.createBuffer()!;
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    this.p = {
      bake: r.program(QUAD_VS, BAKE_FS),
      terrain: r.program(TERRAIN_VS, TERRAIN_FS),
      terrainDepth: r.program(TERRAIN_VS, DEPTH_FS),
      solid: r.program(SOLID_VS(false), SOLID_FS(false)),
      gone: r.program(SOLID_VS(false), SOLID_FS(true)),
      solidDepth: r.program(SOLID_VS(false), DEPTH_FS),
      host: r.program(SOLID_VS(false, true), SOLID_FS(false)),
      hostDepth: r.program(SOLID_VS(false, true), DEPTH_FS),
      worm: r.program(SOLID_VS(true), SOLID_FS(false, true)),
      wormDepth: r.program(SOLID_VS(true), DEPTH_FS),
      sky: r.program(QUAD_VS, SKY_FS),
      puff: r.program(PUFF_VS, PUFF_FS),
      trail: r.program(TRAIL_VS, TRAIL_FS),
      near: r.program(QUAD_VS, NEAR_FS(false)),
      shafts: r.program(QUAD_VS, NEAR_FS(true)),
      over: r.program(QUAD_VS, OVER_FS),
      clouds: r.program(QUAD_VS, CLOUD_FS(SKY, TONE)),
      orbit: r.program(QUAD_VS, ORBIT_FS(SKY, TONE)),
      planet: r.program(QUAD_VS, PLANET_FS(SKY, TONE)),
      pool: r.program(POOL_VS, POOL_FS(SKY, TONE)),
      breath: r.program(BREATH_VS, BREATH_FS(SKY, TONE)),
    };
    this.timer = new GpuTimer(gl);
    this.multi = gl.getExtension("WEBGL_multi_draw");
    // The table behind every smooth pattern: 256 × 256 random numbers that repeat.
    this.noise = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    const grain = new Float32Array(256 * 256);
    let seed = 1234567;
    for (let i = 0; i < grain.length; i++) {
      seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
      let h = seed ^ (seed >>> 12);
      h = Math.imul(h, 0x297a2d39);
      grain[i] = ((h ^ (h >>> 15)) >>> 0) / 4294967296;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 256, 256, 0, gl.RED, gl.FLOAT, grain);
    for (const [k, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
    // A 1×1 depth texture stands in for shadow maps that are off: every sampler stays valid.
    this.dummy = gl.createTexture()!;
    this.depthTexture(this.dummy, 1);
    this.lasts = [r.program(QUAD_VS, CRISP_FS), r.program(QUAD_VS, LAST_FS)];
    this.resolve = new Resolve(r, () => this.drawQuad());
    this.hooks = {
      noReflection: true,
      settings: { shadow: 16, reflect: false, bloomLevels: 3, bloomStep: 4, post: true, scale: 1, soft: 1, aa: true },
      shadowBox: { r: 1, back: 1, far: 3, snap: false },
      composite: r.program(QUAD_VS, FINAL_FS),
      last: this.lasts[0],
      shadow: () => this.shadows(),
      sky: (v, ctx) => {
        // The sky itself comes after everything solid (`opaque`): only what is left of it is worked out.
        this.bake(ctx);
      },
      opaque: (v, ctx) => this.opaque(v, ctx),
      transparent: (_v, ctx) => this.transparent(ctx),
      resolve: (from) => this.gather(from),
      compositeUniforms: (p) => {
        const g = this.frame.grade;
        gl.uniform1f(r.u(p, "uPacked"), this.q.aa ? 1 : 0);
        gl.uniform1f(r.u(p, "uSight"), g.sight);
        gl.uniform1f(r.u(p, "uHurt"), g.hurt);
        gl.uniform1f(r.u(p, "uFade"), g.fade);
        gl.uniform1f(r.u(p, "uBars"), g.bars);
        gl.uniform1f(r.u(p, "uHeat"), g.heat);
        gl.uniform1f(r.u(p, "uHorizonY"), g.horizon);
        gl.uniform1f(r.u(p, "uGrain"), g.grain);
        gl.uniform1f(r.u(p, "uSat"), g.sat);
        gl.uniform1f(r.u(p, "uWarm"), g.warm);
        gl.uniform1f(r.u(p, "uCool"), g.cool ?? 0);
        gl.uniform2fv(r.u(p, "uMove"), g.move);
        gl.uniform2f(r.u(p, "uTone"), this.bright, this.gamma);
        gl.uniform4fv(r.u(p, "uFlashC"), g.flash);
        gl.uniform4fv(r.u(p, "uBlade"), g.blade);
      },
    };
    r.hooks = this.hooks;
  }
  /** The frame just drawn, gathered with those before it into one of the canvas's own size. */
  private gather(from: Target) {
    this.hooks.last = this.lasts[this.q.aa ? 0 : 1];
    if (!this.q.aa) return null;
    if (this.depth?.w !== from.w || this.depth.h !== from.h || !this.copied) this.copyDepth();
    this.copied = false;
    const gl = this.gl;
    gl.bindVertexArray(this.r.vao!);
    const out = this.resolve.run(from, this.depth!.tex, this.hooks.out ?? [from.w, from.h]);
    gl.bindVertexArray(this.r.vao!);
    return out;
  }
  private copied = false;
  /** The player's own screen: brightness and gamma, 1 as the pictures were made. */
  bright = 1;
  gamma = 1;
  /** Take on a look. Only what really changed is made anew. */
  apply(q: Gfx) {
    const s = this.hooks.settings!,
      levels = [0, 2, 3][q.bloom],
      again = s.bloomLevels !== levels;
    this.q = q;
    s.aa = q.aa;
    s.bloomLevels = levels;
    if (again) this.r.dropTargets();
  }
  mesh(data: Float32Array, reach?: number, parts?: Float32Array | null): Mesh {
    const gl = this.gl,
      buf = gl.createBuffer()!,
      vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (const [i, n, o] of [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 4, 36], [4, 1, 52]]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, SOLID_STRIDE * 4, o);
    }
    gl.bindVertexArray(this.r.vao!);
    let r = (reach ?? 0) ** 2;
    if (reach === undefined) for (let i = 0; i < data.length; i += SOLID_STRIDE) r = Math.max(r, data[i] ** 2 + data[i + 1] ** 2 + data[i + 2] ** 2);
    return { vao, buf, count: data.length / SOLID_STRIDE, r: Math.sqrt(r), parts: parts ?? undefined };
  }
  private depthTexture(tex: WebGLTexture, size: number) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  /** Rings of grid for this quality: finer near the feet when the card can take it. */
  private setGrid() {
    const { n, rings, cell } = GRIDS[this.q.detail];
    if (n === this.grid) return;
    const gl = this.gl;
    this.grid = n;
    for (const l of this.levels) gl.deleteTexture(l.tex);
    for (const c of this.cuts.values()) gl.deleteBuffer(c.buf);
    this.cuts.clear();
    const v = new Float32Array((n + 1) * (n + 1) * 2);
    for (let j = 0, o = 0; j <= n; j++) for (let i = 0; i <= n; i++) (v[o++] = i), (v[o++] = j);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridBuf);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    const mid = (TILES - 1) / 2,
      far = (t: number) => Math.hypot((t % TILES) - mid, Math.floor(t / TILES) - mid);
    this.order = Array.from({ length: TILES * TILES }, (_, i) => i).sort((a, b) => far(a) - far(b));
    this.levels = Array.from({ length: rings }, (_, l) => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, n + 3, n + 3);
      for (const [k, w] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
      return { tex, ox: NaN, oz: NaN, cell: cell * 2 ** l, lo: new Float32Array(TILES * TILES), hi: new Float32Array(TILES * TILES) };
    });
  }
  /**
   * The triangles of one ring, tile by tile, leaving out what the finer ring inside it covers
   * (all but one row, so the two always overlap). `hx`, `hz`: the cell that ring starts at.
   */
  private cut(hx: number, hz: number): Cut {
    const key = hx < 0 ? -1 : hx * 1000 + hz;
    let c = this.cuts.get(key);
    if (c) return c;
    const gl = this.gl,
      n = this.grid,
      T = n / TILES,
      idx = new Uint16Array(n * n * 6),
      first = new Int32Array(TILES * TILES),
      count = new Int32Array(TILES * TILES);
    let o = 0;
    for (let t = 0; t < TILES * TILES; t++) {
      first[t] = o * 2;
      const x0 = (t % TILES) * T,
        z0 = Math.floor(t / TILES) * T;
      for (let j = z0; j < z0 + T; j++)
        for (let i = x0; i < x0 + T; i++) {
          if (hx >= 0 && i > hx && i < hx + n / 2 - 1 && j > hz && j < hz + n / 2 - 1) continue;
          const a = j * (n + 1) + i,
            b = a + 1,
            c2 = a + n + 1,
            d = c2 + 1;
          // Diagonals alternate, so ridges don't comb one way.
          idx.set((i + j) & 1 ? [a, c2, b, b, c2, d] : [a, d, b, a, c2, d], o);
          o += 6;
        }
      count[t] = o - first[t] / 2;
    }
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx.subarray(0, o), gl.STATIC_DRAW);
    this.cuts.set(key, (c = { buf, first, count }));
    return c;
  }
  /** Move rings that the camera has left behind, and bake their new heights. */
  private bake(ctx: FrameCtx) {
    if (this.terrainOnce === ctx.time && this.levels.length) return;
    this.terrainOnce = ctx.time;
    if (!this.frame.terrain) return;
    this.setGrid();
    const gl = this.gl,
      r = this.r,
      [ex, , ez] = this.frame.eye;
    let on = false;
    for (const l of this.levels) {
      const step = l.cell * 2,
        half = (this.grid / 2) * l.cell;
      const ox = Math.round((ex - half) / step) * step,
        oz = Math.round((ez - half) / step) * step;
      if (ox === l.ox && oz === l.oz) continue;
      l.ox = ox;
      l.oz = oz;
      this.bounds(l);
      if (!on) {
        on = true;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bakeFB);
        gl.viewport(0, 0, this.grid + 3, this.grid + 3);
        gl.disable(gl.DEPTH_TEST);
        gl.useProgram(this.p.bake);
      }
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, l.tex, 0);
      gl.uniform2f(r.u(this.p.bake, "uOrigin"), ox, oz);
      gl.uniform1f(r.u(this.p.bake, "uCell"), l.cell);
      gl.uniform1f(r.u(this.p.bake, "uSize"), this.grid + 3);
      this.drawQuad();
    }
    if (on) {
      gl.enable(gl.DEPTH_TEST);
      // Back to the picture. (From the shadow pass the next map sets its own target anyway.)
      gl.bindFramebuffer(gl.FRAMEBUFFER, r.hdrT?.fb ?? null);
      gl.viewport(0, 0, ctx.w, ctx.h);
    }
  }
  /** How high the ground gets in each tile, with room for what a few samples can miss. */
  private bounds(l: Level) {
    const T = (this.grid / TILES) * l.cell,
      e = this.edge,
      spare = Math.min(60, T * 0.4) + 7;
    for (let j = 0; j <= TILES; j++) for (let i = 0; i <= TILES; i++) e[j * (TILES + 1) + i] = height(l.ox + i * T, l.oz + j * T);
    for (let t = 0; t < TILES * TILES; t++) {
      const i = t % TILES,
        j = Math.floor(t / TILES),
        k = j * (TILES + 1) + i,
        m = height(l.ox + (i + 0.5) * T, l.oz + (j + 0.5) * T);
      l.lo[t] = Math.min(m, e[k], e[k + 1], e[k + TILES + 1], e[k + TILES + 2]) - spare;
      l.hi[t] = Math.max(m, e[k], e[k + 1], e[k + TILES + 1], e[k + TILES + 2]) + spare;
    }
  }
  private edge = new Float32Array((TILES + 1) * (TILES + 1));
  private drawQuad() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    for (const i of [1, 2, 3, 4]) gl.disableVertexAttribArray(i);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
  private air(p: WebGLProgram, ctx: { direct: boolean }) {
    const gl = this.gl,
      r = this.r,
      f = this.frame,
      l = f.look;
    gl.uniform3fv(r.u(p, "uSunA"), l.sunA);
    gl.uniform3fv(r.u(p, "uColA"), l.colA);
    gl.uniform3fv(r.u(p, "uSunB"), l.sunB);
    gl.uniform3fv(r.u(p, "uColB"), l.colB);
    gl.uniform3fv(r.u(p, "uZenith"), l.zenith);
    gl.uniform3fv(r.u(p, "uHorizon"), l.horizon);
    gl.uniform3fv(r.u(p, "uAmbSky"), l.ambSky);
    gl.uniform3fv(r.u(p, "uAmbGround"), l.ambGround);
    gl.uniform1f(r.u(p, "uHaze"), l.haze);
    gl.uniform1f(r.u(p, "uStars"), l.stars);
    gl.uniform1f(r.u(p, "uClock"), this.clock);
    gl.uniform1f(r.u(p, "uWind"), f.wind);
    gl.uniform4fv(r.u(p, "uStorm"), f.storm);
    const n = Math.min(6, (f.lamps?.length ?? 0) / 4);
    gl.uniform1i(r.u(p, "uLamps"), n);
    gl.uniform3f(r.u(p, "uLampC"), ...(f.lampTint ?? ([1, 0.52, 0.2] as V3)));
    if (n) gl.uniform4fv(r.u(p, "uLamp[0]"), f.lamps!);
    const m = Math.min(4, (f.bursts?.length ?? 0) / 4);
    gl.uniform1i(r.u(p, "uBursts"), m);
    if (m) gl.uniform4fv(r.u(p, "uBurst[0]"), f.bursts!);
    gl.uniform1f(r.u(p, "uWet"), this.q.surface > 0 ? (f.wet ?? 0) : 0);
    gl.uniform1f(r.u(p, "uDirect"), ctx.direct ? 1 : 0);
    gl.uniform1f(r.u(p, "uExpo"), l.exposure);
    gl.uniform3f(r.u(p, "uFine"), this.q.surface, this.q.reflect, this.q.air);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.uniform1i(r.u(p, "uNoise"), 8);
    gl.activeTexture(gl.TEXTURE0);
  }
  /** Where the water's surface is, and which way the world lies under the moving eye. */
  private waters(p: WebGLProgram) {
    const f = this.frame;
    this.gl.uniform1f(this.r.u(p, "uSea"), f.sea ?? -1e9);
    // Neither is worth its cost on the plainest setting.
    const v = this.q.surface > 0 ? f.veil : undefined, lit = this.q.surface > 1 && f.pool?.lit ? f.pool.lit : 0;
    this.gl.uniform4f(this.r.u(p, "uVeil"), ...(v?.at ?? [0, 0, 0, 0] as const));
    if (v) this.gl.uniform4f(this.r.u(p, "uVeilGap"), ...v.gap), this.gl.uniform2f(this.r.u(p, "uVeilGo"), ...v.go);
    this.gl.uniform2f(this.r.u(p, "uPoolLit"), f.pool?.y ?? 0, lit);
    if (lit) this.gl.uniform4f(this.r.u(p, "uPoolAt"), ...f.pool!.box);
    // Patterns repeat every 256 cells: whole kilometres off keep their precision.
    this.gl.uniform2f(this.r.u(p, "uDrift"), f.eye[0] % 5120, f.eye[2] % 5120);
  }
  clock = 0;
  private bindShadows(p: WebGLProgram) {
    const gl = this.gl,
      r = this.r,
      on = this.q.shadow > 0 && this.maps.length > 0;
    gl.uniform1f(r.u(p, "uShadows"), on ? 1 : 0);
    const texel = [1, 1, 1, 1],
      have = [0, 0, 0, 0];
    MAPS.forEach((_, i) => {
      const m = on ? this.maps[i] : undefined;
      gl.activeTexture(gl.TEXTURE4 + i);
      gl.bindTexture(gl.TEXTURE_2D, m?.size ? m.tex : this.dummy);
      gl.uniform1i(r.u(p, "uS" + i), 4 + i);
      if (!m?.size) return;
      have[i] = 1;
      texel[i] = 1 / m.size;
      gl.uniformMatrix4fv(r.u(p, "uL" + i), false, m.vp);
    });
    gl.uniform4fv(r.u(p, "uTexel"), texel);
    gl.uniform4fv(r.u(p, "uOn"), have);
    gl.uniform1i(r.u(p, "uTaps"), SHADOWS[this.q.shadow].taps);
    gl.activeTexture(gl.TEXTURE0);
  }
  /** Depth from each sun. Called inside the renderer's own shadow pass, whose target is restored. */
  private shadows() {
    const gl = this.gl,
      f = this.frame;
    const want = SHADOWS[this.q.shadow];
    if (this.mapsFor !== this.q.shadow) {
      this.mapsFor = this.q.shadow;
      for (const m of this.maps) gl.deleteTexture(m.tex), gl.deleteFramebuffer(m.fb);
      this.maps = MAPS.map((_, i) => {
        const size = want.sizes[i],
          tex = gl.createTexture()!,
          fb = gl.createFramebuffer()!;
        if (size) {
          this.depthTexture(tex, size);
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
          gl.drawBuffers([gl.NONE]);
          gl.readBuffer(gl.NONE);
        }
        return { fb, tex, vp: [], at: [], size, eye: [0, 0, 0] as V3, age: 1e9 };
      });
    }
    this.beat++;
    this.bake({ time: this.clock, w: 1, h: 1 } as FrameCtx);
    this.muster();
    // The bake left its own state; the renderer's shadow target comes back at the end.
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 2.5);
    MAPS.forEach((m, i) => {
      const map = this.maps[i];
      if (!map.size) return;
      // Whole dunes hardly change from one picture to the next, and people a long way off only
      // a little: those maps are drawn in turns, and moved with the eye in between.
      // The second sun's are the fainter ones: they take the turns the middle map leaves free.
      const every = i === 2 ? 6 : i !== 0 && this.q.shadow < 4 ? 2 : 1,
        moved: V3 = [f.eye[0] - map.eye[0], f.eye[1] - map.eye[1], f.eye[2] - map.eye[2]];
      if (++map.age < 8 && Math.hypot(...moved) < m.r * 0.06 && this.beat % every !== 0) {
        const v = map.at;
        map.vp = [...v];
        for (let k = 0; k < 3; k++) map.vp[12 + k] = v[12 + k] + v[k] * moved[0] + v[4 + k] * moved[1] + v[8 + k] * moved[2];
        return;
      }
      map.age = 0;
      map.eye = [...f.eye];
      map.vp = map.at = this.lightMatrix(m, map.size, m.sun ? f.look.sunB : f.look.sunA);
      gl.bindFramebuffer(gl.FRAMEBUFFER, map.fb);
      gl.viewport(0, 0, map.size, map.size);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      if (f.terrain && i !== 0 && i !== 3) this.terrain(this.p.terrainDepth, map.vp, i === 1 ? 2 : 4, i === 1 ? 7 : this.levels.length);
      this.solids(this.p.solidDepth, this.p.wormDepth, map.vp, i === 2 ? "far" : "near", null);
      this.many(map.vp, i === 2 ? "far" : "near", null);
    });
    gl.disable(gl.POLYGON_OFFSET_FILL);
    if (f.pool) this.reflection(f.pool);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.r.shadow!.fb);
    gl.viewport(0, 0, this.r.shadow!.size, this.r.shadow!.size);
    gl.useProgram(this.r.depthProg!);
  }
  private mirror: { fb: WebGLFramebuffer; tex: WebGLTexture; depth: WebGLRenderbuffer; w: number; h: number; age: number; vp: number[]; eye: V3 } | null = null;
  /** The world upside down, for water to show. Small and now and then where the card is slow: a picture kept, not a live one. */
  private reflection(pool: Pool) {
    const gl = this.gl,
      f = this.frame;
    if (pool.y > -0.005) return;
    const k = this.q.shadow > 3 ? 0.7 : [0.3, 0.38, 0.42][this.q.reflect],
      w = Math.max(64, Math.round(gl.drawingBufferWidth * k)),
      h = Math.max(36, Math.round(gl.drawingBufferHeight * k));
    if (!this.mirror || this.mirror.w !== w || this.mirror.h !== h) {
      if (this.mirror) gl.deleteTexture(this.mirror.tex), gl.deleteRenderbuffer(this.mirror.depth), gl.deleteFramebuffer(this.mirror.fb);
      const tex = gl.createTexture()!,
        depth = gl.createRenderbuffer()!,
        fb = gl.createFramebuffer()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      this.mirror = { fb, tex, depth, w, h, age: 1e9, vp: [...f.vp], eye: [...f.eye] };
    }
    const m = this.mirror;
    // On the frames the shadow maps leave free: the two dearest never fall together. But a head that
    // turns quickly sees round the edge of an old one, so then it is drawn every time.
    let turned = 0;
    for (let i = 0; i < 12; i++) turned = Math.max(turned, Math.abs(f.vp[i] - m.vp[i]));
    if (++m.age < 8 && turned < 0.07 && this.q.shadow < 4 && this.beat % [4, 2, 2][this.q.reflect] !== 1) return;
    m.age = 0;
    m.vp = [...f.vp];
    m.eye = [...f.eye];
    gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb);
    gl.viewport(0, 0, w, h);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const ctx = { direct: false, time: this.clock, w, h } as FrameCtx,
      was = f.invVP,
      vp = mirrored(f.vp, pool.y);
    // The sky as the water sees it: every direction with its height turned over.
    f.invVP = was.map((v, i) => (i % 4 === 1 ? -v : v));
    this.sky(ctx);
    gl.depthRange(0.04, 1);
    if (f.clouds) this.clouds(f.clouds, ctx, f.invVP, null);
    gl.frontFace(gl.CW);
    this.solids(this.p.solid, this.p.worm, vp, "all", ctx, true);
    this.many(vp, "all", ctx, true);
    gl.frontFace(gl.CCW);
    gl.depthRange(0, 1);
    f.invVP = was;
  }
  /** Each sheet of cloud over the whole picture, behind whatever stands nearer. Without a view of depth it is only painted on. */
  private clouds(c: Clouds, ctx: FrameCtx, inv: number[], vp: number[] | null) {
    const gl = this.gl,
      r = this.r,
      p = this.p.clouds;
    gl.useProgram(p);
    this.air(p, ctx);
    gl.uniformMatrix4fv(r.u(p, "uInv"), false, inv);
    gl.uniformMatrix4fv(r.u(p, "uVP"), false, vp ?? this.frame.vp);
    gl.uniform1f(r.u(p, "uEyeY"), this.frame.eye[1]);
    gl.uniform2f(r.u(p, "uGo"), (c.go[0] + this.frame.eye[0]) % 40960, (c.go[1] + this.frame.eye[2]) % 40960);
    gl.uniform4f(r.u(p, "uGap"), ...c.gap);
    const n = Math.min(8, c.wakes.length / 4);
    gl.uniform1i(r.u(p, "uWakes"), n);
    if (n) gl.uniform4fv(r.u(p, "uWake[0]"), c.wakes);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (!vp) gl.disable(gl.DEPTH_TEST);
    // Farthest first.
    for (const l of [...c.layers].sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).slice(0, this.q.air ? 4 : 3)) {
      gl.uniform4f(r.u(p, "uLay"), ...l);
      this.drawQuad();
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  private pool(o: Pool, ctx: FrameCtx) {
    const gl = this.gl,
      r = this.r,
      f = this.frame,
      p = this.p.pool;
    if (o.y > -0.005) return;
    gl.useProgram(p);
    this.air(p, ctx);
    gl.uniformMatrix4fv(r.u(p, "uVP"), false, f.vp);
    gl.uniform4f(r.u(p, "uBox"), ...o.box);
    gl.uniform1f(r.u(p, "uY"), o.y);
    gl.uniform1f(r.u(p, "uEyeY"), f.eye[1]);
    gl.uniform1f(r.u(p, "uShake"), o.shake);
    gl.uniform1f(r.u(p, "uSwell"), o.swell ?? 0);
    gl.uniform4f(r.u(p, "uTint"), ...o.tint, o.depth);
    gl.uniform2f(r.u(p, "uSize"), ctx.w, ctx.h);
    gl.uniform2f(r.u(p, "uDrift"), f.eye[0] % 5120, f.eye[2] % 5120);
    const n = Math.min(6, o.rings.length / 3);
    gl.uniform1i(r.u(p, "uRings"), n);
    if (n) gl.uniform3fv(r.u(p, "uRing[0]"), o.rings);
    gl.uniform1f(r.u(p, "uHave"), this.mirror ? 1 : 0);
    const w = this.mirror;
    gl.uniformMatrix4fv(r.u(p, "uWas"), false, w?.vp ?? f.vp);
    gl.uniform3f(r.u(p, "uWent"), f.eye[0] - (w?.eye[0] ?? f.eye[0]), f.eye[1] - (w?.eye[1] ?? f.eye[1]), f.eye[2] - (w?.eye[2] ?? f.eye[2]));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.mirror?.tex ?? this.noise);
    gl.uniform1i(r.u(p, "uMirror"), 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
  /** An upright box of light around the camera, moved in whole texels so shadows don't crawl. */
  private lightMatrix(m: (typeof MAPS)[number], size: number, to: V3) {
    const e = this.frame.eye;
    const z = to,
      l = Math.hypot(z[0], z[2]) || 1,
      x: V3 = [z[2] / l, 0, -z[0] / l],
      y: V3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const t = (2 * m.r) / size;
    const snap = (a: V3) => {
      const d = e[0] * a[0] + e[1] * a[1] + e[2] * a[2];
      return Math.round(d / t) * t - d;
    };
    const n = 1,
      f2 = m.far;
    return [
      x[0] / m.r, y[0] / m.r, (-2 * z[0]) / (f2 - n), 0,
      x[1] / m.r, y[1] / m.r, (-2 * z[1]) / (f2 - n), 0,
      x[2] / m.r, y[2] / m.r, (-2 * z[2]) / (f2 - n), 0,
      -snap(x) / m.r, -snap(y) / m.r, (2 * m.back - (f2 + n)) / (f2 - n), 1,
    ];
  }
  private terrain(p: WebGLProgram, vp: number[], from: number, to: number) {
    const gl = this.gl,
      r = this.r,
      f = this.frame,
      [ex, ey, ez] = f.eye;
    gl.useProgram(p);
    gl.uniformMatrix4fv(r.u(p, "uVP"), false, vp);
    gl.uniform1f(r.u(p, "uEyeY"), ey);
    gl.uniform1f(r.u(p, "uGrid"), this.grid);
    const n = Math.min(17, f.bumps.length / 4);
    gl.uniform1i(r.u(p, "uBumps"), n);
    if (n) gl.uniform4fv(r.u(p, "uBump[0]"), f.bumps);
    gl.uniform1i(r.u(p, "uH"), 0);
    gl.uniform1i(r.u(p, "uHN"), 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.gridBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    for (const i of [1, 2, 3, 4]) gl.disableVertexAttribArray(i);
    const planes = sides(vp, this.sides),
      T = (this.grid / TILES),
      first = this.runFirst,
      count = this.runCount;
    for (let i = from; i < Math.min(to, this.levels.length); i++) {
      const l = this.levels[i],
        next = this.levels[Math.min(i + 1, this.levels.length - 1)],
        finer = i > from ? this.levels[i - 1] : null;
      const c = finer ? this.cut(Math.round((finer.ox - l.ox) / l.cell), Math.round((finer.oz - l.oz) / l.cell)) : this.cut(-1, 0);
      let n = 0;
      for (const t of this.order) {
        if (!c.count[t]) continue;
        const x = l.ox - ex + (t % TILES) * T * l.cell,
          z = l.oz - ez + Math.floor(t / TILES) * T * l.cell;
        if (!boxIn(planes, x, l.lo[t] - ey, z, x + T * l.cell, l.hi[t] - ey, z + T * l.cell)) continue;
        first[n] = c.first[t];
        count[n++] = c.count[t];
        this.count.tris += c.count[t] / 3;
      }
      if (!n) continue;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, l.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, next.tex);
      gl.uniform2f(r.u(p, "uOrg"), l.ox - ex, l.oz - ez);
      gl.uniform2f(r.u(p, "uNext"), (l.ox - next.ox) / next.cell, (l.oz - next.oz) / next.cell);
      gl.uniform1f(r.u(p, "uCell"), l.cell);
      gl.uniform1f(r.u(p, "uLast"), i === this.levels.length - 1 ? 1 : 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, c.buf);
      if (this.multi) this.multi.multiDrawElementsWEBGL(gl.TRIANGLES, count, 0, gl.UNSIGNED_SHORT, first, 0, n);
      else for (let k = 0; k < n; k++) gl.drawElements(gl.TRIANGLES, count[k], gl.UNSIGNED_SHORT, first[k]);
      this.count.calls += this.multi ? 1 : n;
    }
    gl.activeTexture(gl.TEXTURE0);
  }
  private sides = new Float32Array(16);
  /** Can any of it be in the picture? The bones say where it is, the mesh how far it reaches. */
  private inView(it: Item, planes: Float32Array) {
    if (it.spine) return true;
    const b = it.bones,
      n = b.length / 16;
    // Cloth blows a little past the model.
    const near = (k: number, slack: number) => {
      const o = k * 16,
        s = Math.hypot(b[o], b[o + 1], b[o + 2]);
      return ballIn(planes, b[o + 12], b[o + 13], b[o + 14], it.mesh.r * s + slack);
    };
    if (n === 1) return near(0, 0.3);
    for (let k = 0; k < n; k++) if (near(k, 0.5)) return true;
    return false;
  }
  private clips: WebGLTexture | null = null;
  private crowds = new Map<Mesh, { vao: WebGLVertexArrayObject; buf: WebGLBuffer; room: number; cast?: { of: Mesh; vao: WebGLVertexArrayObject } }>();
  /** The movements a crowd shares: a row for each picture, three numbers-of-four for each joint. */
  setClips(data: Float32Array, wide: number) {
    const gl = this.gl;
    this.clips ??= gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.clips);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, wide, data.length / 4 / wide, 0, gl.RGBA, gl.FLOAT, data);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
  }
  /** One model and the list of who wears it. */
  private ranked(mesh: Mesh, who: WebGLBuffer) {
    const gl = this.gl, vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
    for (const [i, n, o] of [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 4, 36], [4, 1, 52]]) gl.enableVertexAttribArray(i), gl.vertexAttribPointer(i, n, gl.FLOAT, false, SOLID_STRIDE * 4, o);
    gl.bindBuffer(gl.ARRAY_BUFFER, who);
    for (const i of [0, 1, 2]) gl.enableVertexAttribArray(5 + i), gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, HOST_STRIDE * 4, i * 16), gl.vertexAttribDivisor(5 + i, 1);
    return vao;
  }
  /** This frame's many-of-the-same, sent to the card once and drawn in every pass. */
  private muster() {
    const gl = this.gl;
    for (const h of this.frame.hosts ?? []) {
      if (!h.n) continue;
      let c = this.crowds.get(h.mesh);
      if (!c) {
        const buf = gl.createBuffer()!;
        c = { vao: this.ranked(h.mesh, buf), buf, room: 0 };
        this.crowds.set(h.mesh, c);
      }
      if (h.cast && c.cast?.of !== h.cast) {
        if (c.cast) gl.deleteVertexArray(c.cast.vao);
        c.cast = { of: h.cast, vao: this.ranked(h.cast, c.buf) };
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, c.buf);
      if (h.n > c.room) gl.bufferData(gl.ARRAY_BUFFER, (c.room = Math.ceil(h.n * 1.4) + 8) * HOST_STRIDE * 4, gl.DYNAMIC_DRAW);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, h.data, 0, h.n * HOST_STRIDE);
    }
    gl.bindVertexArray(this.r.vao!);
  }
  /** Things of a few hundred faces cover little: drawing them twice costs more than it saves. */
  private many(vp: number[], pass: "all" | "near" | "far" | "depth", ctx: FrameCtx | null, mirror = false) {
    const list = this.frame.hosts;
    if (!list?.length) return;
    const gl = this.gl, r = this.r, p = ctx ? this.p.host : this.p.hostDepth;
    let begun = false;
    for (const h of list) {
      if (!h.n || (!ctx && pass !== "depth" && !h.shadow) || (pass === "far" && !h.far) || (mirror && h.still === false) || (pass === "depth" && h.mesh.count < SMALL)) continue;
      if (!begun) {
        begun = true;
        gl.useProgram(p);
        gl.uniformMatrix4fv(r.u(p, "uVP"), false, vp);
        if (ctx) {
          this.air(p, ctx);
          this.bindShadows(p);
          gl.uniform1f(r.u(p, "uEyeY"), this.frame.eye[1]);
          this.waters(p);
          gl.uniform1f(r.u(p, "uSand"), 0.05);
          gl.uniform1f(r.u(p, "uGlow"), 1);
          gl.uniform1f(r.u(p, "uGone"), 0);
          gl.uniform4f(r.u(p, "uFlash"), 0, 0, 0, 0);
        } else gl.uniform1f(r.u(p, "uClock"), this.clock), gl.uniform1f(r.u(p, "uWind"), this.frame.wind);
        gl.activeTexture(gl.TEXTURE0 + CLIP_UNIT);
        gl.bindTexture(gl.TEXTURE_2D, this.clips);
        gl.uniform1i(r.u(p, "uClips"), CLIP_UNIT);
        gl.activeTexture(gl.TEXTURE0);
      }
      const c = this.crowds.get(h.mesh)!, cast = (mirror || (!ctx && pass !== "depth")) && this.q.shadow < 4 ? c.cast : undefined, count = (cast?.of ?? h.mesh).count;
      gl.bindVertexArray(cast?.vao ?? c.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, count, h.n);
      this.count.calls++;
      this.count.tris += (count / 3) * h.n;
      if (ctx) this.drawn += h.n;
    }
    gl.bindVertexArray(r.vao!);
  }
  private partFirst = new Int32Array(700);
  private partCount = new Int32Array(700);
  /** Only those places of a big model that are in view, neighbours in the list sent as one. */
  private inParts(it: Item, planes: Float32Array) {
    const gl = this.gl, P = it.mesh.parts!, b = it.bones, s = Math.hypot(b[0], b[1], b[2]), F = this.partFirst, C = this.partCount;
    let n = 0;
    for (let i = 0; i < P.length && n < F.length; i += PART) {
      const x = P[i + 2], y = P[i + 3], z = P[i + 4];
      // Cloth blows a little past the model.
      if (!ballIn(planes, b[0] * x + b[4] * y + b[8] * z + b[12], b[1] * x + b[5] * y + b[9] * z + b[13], b[2] * x + b[6] * y + b[10] * z + b[14], P[i + 5] * s + 0.6)) continue;
      if (n && F[n - 1] + C[n - 1] === P[i]) C[n - 1] += P[i + 1];
      else (F[n] = P[i]), (C[n++] = P[i + 1]);
      this.count.tris += P[i + 1] / 3;
    }
    if (!n) return;
    if (this.multi) this.multi.multiDrawArraysWEBGL(gl.TRIANGLES, F, 0, C, 0, n);
    else for (let i = 0; i < n; i++) gl.drawArrays(gl.TRIANGLES, F[i], C[i]);
  }
  private solids(solid: WebGLProgram, worm: WebGLProgram, vp: number[], pass: "all" | "near" | "far" | "hands" | "depth", ctx: FrameCtx | null, mirror = false) {
    const gl = this.gl,
      r = this.r;
    let bound: WebGLProgram | null = null;
    const planes = sides(vp, this.sides);
    for (const it of this.frame.items) {
      if ((pass === "hands") !== !!it.view) continue;
      if (pass === "depth" ? it.ghost || it.gone : ctx ? it.ghost : it.shadow === false) continue;
      if (pass === "far" && !it.far) continue;
      if (pass !== "hands" && !this.inView(it, planes)) continue;
      const p = it.spine ? worm : ctx && it.gone ? this.p.gone : solid;
      if (p !== bound) {
        bound = p;
        gl.useProgram(p);
        gl.uniformMatrix4fv(r.u(p, "uVP"), false, vp);
        if (ctx) {
          this.air(p, ctx);
          this.bindShadows(p);
          gl.uniform1f(r.u(p, "uEyeY"), this.frame.eye[1]);
          this.waters(p);
        } else {
          gl.uniform1f(r.u(p, "uClock"), this.clock);
          gl.uniform1f(r.u(p, "uWind"), this.frame.wind);
        }
      }
      if (it.spine) gl.uniform3fv(r.u(p, "uSpine[0]"), it.spine), gl.uniform1f(r.u(p, "uGape"), it.gape ?? 0.7), gl.uniform1f(r.u(p, "uRear"), it.rear ?? 0);
      else gl.uniformMatrix4fv(r.u(p, "uBones[0]"), false, it.bones);
      if (ctx) {
        gl.uniform1f(r.u(p, "uSand"), it.sand ?? 0);
        gl.uniform1f(r.u(p, "uGlow"), it.glow ?? 1);
        gl.uniform1f(r.u(p, "uGone"), it.gone ?? 0);
        gl.uniform4fv(r.u(p, "uFlash"), it.flash ?? [0, 0, 0, 0]);
        this.drawn++;
      }
      const mesh = it.low && this.q.shadow < 4 && (mirror || (!ctx && pass !== "depth")) ? it.low : it.mesh;
      gl.bindVertexArray(mesh.vao);
      if (mesh.parts && pass !== "hands") this.inParts(it, planes);
      else gl.drawArrays(gl.TRIANGLES, 0, mesh.count), (this.count.tris += mesh.count / 3);
      this.count.calls++;
    }
    gl.bindVertexArray(r.vao!);
  }
  private sky(ctx: FrameCtx, behind = false) {
    const gl = this.gl,
      o = this.frame.orbit,
      w = this.frame.planet,
      p = o ? this.p.orbit : w ? this.p.planet : this.p.sky;
    gl.useProgram(p);
    if (w && !o) {
      gl.uniform3f(this.r.u(p, "uFrom"), ...w.eye);
      gl.uniform4f(this.r.u(p, "uWorld"), w.t, w.air, w.flash, w.threads);
      gl.uniform1fv(this.r.u(p, "uCity[0]"), w.cities as number[]);
    }
    if (o) gl.uniform3f(this.r.u(p, "uOrbit"), ctx.w / Math.max(1, ctx.h), o.k, o.t);
    this.air(p, ctx);
    gl.uniformMatrix4fv(this.r.u(p, "uInv"), false, this.frame.invVP);
    gl.uniform1f(this.r.u(p, "uEyeY"), this.frame.eye[1]);
    // As far off as anything can be: whatever has been drawn already is in front of it.
    if (behind) gl.depthRange(1, 1), gl.depthFunc(gl.LEQUAL);
    else gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    this.drawQuad();
    gl.depthMask(true);
    if (behind) gl.depthRange(0, 1), gl.depthFunc(this.func);
    else gl.enable(gl.DEPTH_TEST);
  }
  private func = 0;
  private opaque(_v: ViewDraw, ctx: FrameCtx) {
    const gl = this.gl,
      r = this.r,
      f = this.frame;
    this.drawn = 0;
    // Hands first (they cover the most), in their own thin slice of depth so nothing pokes through.
    gl.depthRange(0, 0.04);
    this.solids(this.p.solid, this.p.worm, f.handVP, "hands", ctx);
    gl.depthRange(0.04, 1);
    // Depth alone first, set back a hair: then each pixel's costly shading runs once.
    if (this.prepass) {
      gl.colorMask(false, false, false, false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 2);
      this.solids(this.p.solidDepth, this.p.wormDepth, f.vp, "depth", null);
      this.many(f.vp, "depth", null);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(true, true, true, true);
    }
    this.solids(this.p.solid, this.p.worm, f.vp, "all", ctx);
    this.many(f.vp, "all", ctx);
    if (f.terrain) {
      const p = this.p.terrain;
      gl.useProgram(p);
      this.air(p, ctx);
      this.bindShadows(p);
      gl.uniform3f(r.u(p, "uEye"), f.eye[0], f.eye[1], f.eye[2]);
      gl.uniform4f(r.u(p, "uPit"), 0, 4, 44, 0.85);
      gl.uniform4f(r.u(p, "uSoil"), ...f.soil);
      this.terrain(p, f.vp, 0, this.levels.length);
    }
    this.func ||= gl.getParameter(gl.DEPTH_FUNC) as number;
    this.sky(ctx, true);
    gl.depthRange(0, 1);
  }
  private depth: { fb: WebGLFramebuffer; tex: WebGLTexture; half: WebGLTexture; halfFB: WebGLFramebuffer; w: number; h: number } | null = null;
  /** One for each size the picture is drawn at, so changing it makes nothing anew. */
  private depths = new Map<number, NonNullable<SunGfx["depth"]>>();
  /** The picture's depth, copied where a shader can read it, then the darkening and the dust it implies. */
  private copyDepth() {
    const gl = this.gl,
      T = this.r.hdrT!;
    if (this.depths.size > 11) {
      for (const d of this.depths.values()) {
        for (const t of [d.tex, d.half]) gl.deleteTexture(t);
        for (const f of [d.fb, d.halfFB]) gl.deleteFramebuffer(f);
      }
      this.depths.clear();
    }
    this.depth = this.depths.get(T.w * 65536 + T.h) ?? null;
    const w = Math.ceil(T.w / 2),
      h = Math.ceil(T.h / 2);
    if (!this.depth) {
      const make = (format: number, w: number, h: number, to: number) => {
        const tex = gl.createTexture()!,
          fb = gl.createFramebuffer()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, to, gl.TEXTURE_2D, tex, 0);
        return [tex, fb] as const;
      };
      gl.activeTexture(gl.TEXTURE0);
      const [tex, fb] = make(gl.DEPTH_COMPONENT24, T.w, T.h, gl.DEPTH_ATTACHMENT),
        [half, halfFB] = make(gl.RGBA16F, w, h, gl.COLOR_ATTACHMENT0);
      this.depths.set(T.w * 65536 + T.h, (this.depth = { fb, tex, half, halfFB, w: T.w, h: T.h }));
    }
    const D = this.depth;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, D.fb);
    gl.blitFramebuffer(0, 0, T.w, T.h, 0, 0, T.w, T.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb);
    this.copied = true;
  }
  private occlude(ao: boolean, shaft: number) {
    const gl = this.gl,
      r = this.r,
      T = r.hdrT;
    if (!T) return;
    this.copyDepth();
    const D = this.depth!,
      w = Math.ceil(T.w / 2),
      h = Math.ceil(T.h / 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, D.halfFB);
    gl.viewport(0, 0, w, h);
    const sun = this.maps[1],
      p = shaft > 0 && sun?.size ? this.p.shafts : this.p.near;
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, D.tex);
    gl.uniform1i(r.u(p, "uDepth"), 0);
    gl.uniformMatrix4fv(r.u(p, "uInv"), false, this.frame.invVP);
    gl.uniform2f(r.u(p, "uPx"), 1 / w, 1 / h);
    gl.uniform1f(r.u(p, "uAo"), ao ? 1 : 0);
    if (p === this.p.shafts) {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, sun.tex);
      gl.uniform1i(r.u(p, "uS1"), 5);
      gl.uniformMatrix4fv(r.u(p, "uL1"), false, sun.vp);
      gl.uniform3fv(r.u(p, "uSunA"), this.frame.look.sunA);
      gl.uniform1f(r.u(p, "uShaft"), shaft);
      gl.activeTexture(gl.TEXTURE0);
    }
    this.drawQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb);
    gl.viewport(0, 0, T.w, T.h);
    const o = this.p.over;
    gl.useProgram(o);
    gl.uniform1i(r.u(o, "uDepth"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, D.half);
    gl.uniform1i(r.u(o, "uHalf"), 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniformMatrix4fv(r.u(o, "uInv"), false, this.frame.invVP);
    gl.uniform2f(r.u(o, "uSize"), w, h);
    gl.uniform3fv(r.u(o, "uTint"), this.frame.look.colA);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
    this.drawQuad();
    gl.enable(gl.DEPTH_TEST);
  }
  private transparent(ctx: FrameCtx) {
    const gl = this.gl,
      r = this.r,
      f = this.frame;
    const shaft = this.q.air > 1 && this.q.shadow > 2 ? (f.shafts ?? 0) : 0;
    if (this.q.ao || shaft > 0.0005) this.occlude(this.q.ao, shaft);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.depthRange(0.04, 1);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (f.marks.length) {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-2, -4);
      this.strip(f.marks, f.vp);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    if (f.clouds || f.pool || f.breath) {
      gl.bindVertexArray(r.vao!);
      if (f.clouds) this.clouds(f.clouds, ctx, f.invVP, f.vp);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      if (f.pool) this.pool(f.pool, ctx);
      if (f.breath) {
        const p = this.p.breath,
          o = f.breath;
        gl.useProgram(p);
        this.air(p, ctx);
        gl.uniformMatrix4fv(r.u(p, "uVP"), false, f.vp);
        gl.uniform3f(r.u(p, "uAt"), ...o.at);
        gl.uniform2f(r.u(p, "uHalf"), o.hw, o.hh);
        gl.uniform2f(r.u(p, "uState"), o.wipe, o.left);
        this.drawQuad();
      }
    }
    if (f.puffCount) {
      const p = this.p.puff,
        m = f.vp;
      gl.useProgram(p);
      this.air(p, ctx);
      gl.uniformMatrix4fv(r.u(p, "uVP"), false, m);
      gl.uniform1f(r.u(p, "uFloor"), f.floor ?? -1e9);
      // Screen axes in the world, from the view's own matrix.
      const lx = Math.hypot(m[0], m[4], m[8]) || 1,
        ly = Math.hypot(m[1], m[5], m[9]) || 1;
      gl.uniform3f(r.u(p, "uX"), m[0] / lx, m[4] / lx, m[8] / lx);
      gl.uniform3f(r.u(p, "uY"), m[1] / ly, m[5] / ly, m[9] / ly);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.puffBuf);
      gl.bufferData(gl.ARRAY_BUFFER, f.puffs.subarray(0, f.puffCount * 12), gl.DYNAMIC_DRAW);
      for (const [i, o] of [[1, 0], [2, 16], [3, 32]]) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, o);
        gl.vertexAttribDivisor(i, 1);
      }
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, f.puffCount);
      for (const i of [1, 2, 3]) gl.vertexAttribDivisor(i, 0);
    }
    gl.depthRange(0, 1);
    if (f.trail.length) {
      gl.disable(gl.CULL_FACE);
      gl.depthRange(0, 0.04);
      this.strip(f.trail, f.handVP);
      gl.depthRange(0, 1);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  /** Loose triangles: position 3, premultiplied colour 4. */
  private strip(data: Float32Array, vp: number[]) {
    const gl = this.gl,
      p = this.p.trail;
    gl.useProgram(p);
    gl.uniformMatrix4fv(this.r.u(p, "uVP"), false, vp);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    for (const i of [2, 3]) gl.disableVertexAttribArray(i);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 7);
  }
  /** For the height check in scripts/dev: heights the card baked for one ring. */
  readLevel(i: number) {
    const gl = this.gl,
      l = this.levels[i],
      n = this.grid + 3,
      out = new Float32Array(n * n * 4);
    const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bakeFB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, l.tex, 0);
    gl.readPixels(0, 0, n, n, gl.RGBA, gl.FLOAT, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    return { n, ox: l.ox, oz: l.oz, cell: l.cell, data: out };
  }
}
