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
 * - The Sahrakai: one long mesh bent along its spine on the graphics card.
 */
import { HEIGHT_GLSL, height } from "../shared/sunboundworld.ts";
import { QUAD_VS, type FrameCtx, type RenderHooks, type Renderer, type ViewDraw } from "./renderer.ts";
import type { V3 } from "../shared/sunbound.ts";
import { GpuTimer } from "./sunboundperf.ts";
import { PRESETS, type Gfx } from "./sunboundquality.ts";

export const SOLID_STRIDE = 14;
/** `r`: how far its vertices reach from their own bone. */
export type Mesh = { vao: WebGLVertexArrayObject; buf: WebGLBuffer; count: number; r: number };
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
  view?: boolean;
  /** Seen only by the suns: the player's own shadow. */
  ghost?: boolean;
  spine?: Float32Array;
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
export type Frame = {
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
  /** x, z (camera-relative), radius, depth of a pit. */
  terrain: boolean;
  /** What the ground is made of instead of red sand: a colour, and how much of it. */
  soil: [number, number, number, number];
  grade: { sight: number; hurt: number; fade: number; bars: number; heat: number; horizon: number; grain: number; sat: number; /** Colder or warmer, -1 to 1, and how far the picture slid since the last one. */ warm: number; move: [number, number]; blade: [number, number, number, number]; flash: [number, number, number, number] };
};

const SKY = `
uniform vec3 uSunA, uColA, uSunB, uColB, uZenith, uHorizon, uAmbSky, uAmbGround;
uniform float uHaze, uStars, uClock, uWind; uniform vec4 uStorm;
uniform vec4 uLamp[6]; uniform int uLamps;
// Lamps: small warm lights with no shadows, for night yards.
vec3 lamps(vec3 rel, vec3 n){ vec3 c = vec3(0.0);
  for(int i=0;i<uLamps;i++){ vec3 l = uLamp[i].xyz-rel; float d = length(l);
    c += vec3(1.0,0.52,0.2)*uLamp[i].w*(max(dot(n,l/d),0.0)*0.85+0.15)*smoothstep(15.0,2.0,d)/(1.0+d*d*0.06); }
  return c; }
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
  c += uColA*(0.10*pow(a,6.0)*(0.4+low) + 0.16*pow(a,48.0));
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
  float k = 1.0-exp(-d*dens);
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
const SOLID_VS = (worm: boolean) => `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec3 aColor;
layout(location=3) in vec4 aMat; layout(location=4) in float aBone;
uniform mat4 uVP; uniform float uClock, uWind;
out vec3 vRel; out vec3 vN; out vec3 vC; out vec4 vM; out vec3 vO; out float vCloth;
${
  worm
    ? `uniform vec3 uSpine[17];
vec3 cr(float s, out vec3 t){ float u=clamp(s,0.0,0.9999)*16.0; int i=int(u); float k=u-float(i);
  vec3 a=uSpine[max(i-1,0)],b=uSpine[i],c=uSpine[min(i+1,16)],d=uSpine[min(i+2,16)];
  if(i==0) a=2.0*b-c; if(i>=15) d=2.0*c-b;
  t = normalize(0.5*((c-a)+(2.0*(2.0*a-5.0*b+4.0*c-d))*k+(3.0*(3.0*b-3.0*c+d-a))*k*k)+vec3(1e-5,0.0,0.0));
  return 0.5*(2.0*b+(c-a)*k+(2.0*a-5.0*b+4.0*c-d)*k*k+(3.0*b-3.0*c+d-a)*k*k*k); }`
    : `uniform mat4 uBones[24];`
}
void main(){
  vec3 p = aPos; ${worm ? `bool nose = aPos.z>0.0124 && aPos.z<0.0126; float bone = nose ? aBone : 0.0; float cloth = nose ? 0.0 : fract(aBone)*1.02;` : `float bone = floor(aBone+0.0001); float cloth = fract(aBone+0.0001)*1.02;`} vCloth = cloth;
  ${
    worm
      ? `float s = p.z; vec3 T, P = cr(s,T);
  // The spine runs head to tail, so its tangent points back.
  T = -T; vec3 R = normalize(cross(T,vec3(0.0,1.0,0.0))), U = cross(R,T);
  float ahead = bone; // metres the head reaches past the first joint
  p.y += cloth*2.6*sin(uClock*1.7-s*34.0)*min(1.0,abs(p.x)*0.05);
  vRel = P + R*p.x + U*p.y + T*ahead;
  vN = normalize(R*aNormal.x + U*aNormal.y + T*aNormal.z);
  vO = vec3(p.x, p.y, s*230.0);`
      : `if(cloth>0.001){
    float t = uClock*(2.2+uWind*2.4);
    p += vec3(sin(t+p.y*3.1+p.x*2.0)*0.10, sin(t*0.7+p.x*4.0)*0.02, (0.45+0.55*sin(t*0.8+p.y*2.4+p.x*1.3))*0.20)*cloth*cloth*(0.35+uWind);
  }
  mat4 M = uBones[int(bone)];
  vRel = (M*vec4(p,1.0)).xyz; vN = normalize(mat3(M)*aNormal); vO = p;`
  }
  vC = pow(aColor,vec3(2.2)); vM = aMat;
  gl_Position = uVP*vec4(vRel,1.0);
}`;
/** `gone`: with the dissolve. Kept apart because a `discard` stops the card skipping hidden pixels. */
const SOLID_FS = (gone: boolean) => `
in vec3 vRel; in vec3 vN; in vec3 vC; in vec4 vM; in vec3 vO; in float vCloth; out vec4 fragColor;
uniform float uSand, uGlow, uGone, uEyeY; uniform vec4 uFlash;
${SKY}${TONE}${SHADOW}
float n3(vec3 p, vec3 n){ vec3 a = abs(n); return a.y>a.x&&a.y>a.z ? vn(p.xz) : a.x>a.z ? vn(p.zy) : vn(p.xy); }
vec2 face(vec3 p, vec3 n){ vec3 a = abs(n); return a.y>a.x&&a.y>a.z ? p.xz : a.x>a.z ? p.zy : p.xy; }
float ggx(vec3 N, vec3 V, vec3 L, float r){ vec3 H=normalize(L+V); float a=r*r, a2=a*a, d=max(dot(N,H),0.0); d=d*d*(a2-1.0)+1.0;
  float k=(r+1.0)*(r+1.0)/8.0, nl=max(dot(N,L),0.0), nv=max(dot(N,V),0.001);
  return min(a2/(3.1416*d*d)*nl/((nl*(1.0-k)+k)*(nv*(1.0-k)+k))*0.25, 24.0); }
void main(){
  vec3 N = normalize(vN); float dist = length(vRel); vec3 V = -vRel/dist;
  if(!gl_FrontFacing) N = -N;
${gone ? "  float g=vn(vO.xy*9.0+vO.z*5.0)*0.7+vn(vO.zy*21.0)*0.3; if(g<uGone*1.1-0.05) discard;\n" : ""}  vec3 base = vC; float rough = vM.x, metal = vM.y, emit = vM.z; int kind = int(vM.w+0.5);
  vec3 on = normalize(cross(dFdx(vO),dFdy(vO))+1e-9); vec2 q = face(vO,on);
  float wear = vn(q*2.3)*0.6+vn(q*9.1)*0.4;
  if(kind==1){ // dressed stone, weathered
    float row = floor(q.y/1.15); vec2 b = vec2((q.x+mod(row,2.0)*1.3)/2.6, q.y/1.15); vec2 e = fract(b); vec2 fw = fwidth(b)*1.2;
    float seam = smoothstep(0.0,0.018+fw.x,min(e.x,1.0-e.x))*smoothstep(0.0,0.03+fw.y,min(e.y,1.0-e.y));
    float far = smoothstep(0.25,0.7,max(fw.x,fw.y));
    base *= mix(mix(0.42,1.0,seam)*(0.82+0.32*h21(floor(b))),0.9,far)*(0.72+0.5*wear); rough = min(1.0,rough+0.15*wear);
  } else if(kind==2){ // plated hull
    vec2 b = q*vec2(0.62,0.8); vec2 e = fract(b); vec2 fw=fwidth(b)*1.2; float seam = smoothstep(0.0,0.012+fw.x,min(e.x,1.0-e.x))*smoothstep(0.0,0.014+fw.y,min(e.y,1.0-e.y));
    seam = mix(seam,0.95,smoothstep(0.2,0.6,max(fw.x,fw.y)));
    base *= mix(0.45,1.0,seam)*(0.78+0.3*h21(floor(b)+3.0)); float scr = smoothstep(0.62,0.95,vn(q*vec2(1.2,17.0)));
    base = mix(base,base*1.5+0.02,scr*0.3); rough = clamp(rough+0.28*(wear-0.5)+0.1,0.12,1.0);
    base *= mix(1.0,0.35,smoothstep(0.55,0.85,vn(q*0.35+5.0))*0.75);
  } else if(kind==3){ // cloth
    float w = 0.5+0.5*sin(q.x*420.0)*sin(q.y*420.0); base *= 0.8+0.2*mix(w,0.5,smoothstep(0.0008,0.0028,max(fwidth(q.x),fwidth(q.y))))+0.18*(wear-0.5); rough = 0.95;
  } else if(kind==4){ // Sahrakai shell: black glass plates with mineral seams
    vec2 b = vec2(vO.x*0.16, vO.z*0.085); float ridge = abs(vn(b*3.0)-0.5)*2.0; float fine = vn(vO.xz*vec2(1.3,0.5));
    base *= 0.55+0.8*fine*ridge; rough = clamp(0.32+0.4*fine,0.2,0.9);
    emit *= smoothstep(0.10,0.0,ridge)*(0.55+0.45*sin(uClock*1.1-vO.z*0.07));
  } else if(kind==5){ // Mourning Star: folded steel, engraved channel
    float grainy = vn(vec2(vO.x*260.0,vO.y*26.0)+vn(vO.zy*40.0)*2.0); base *= 0.72+0.5*grainy;
    emit *= 0.55+0.45*sin(uClock*2.1-vO.y*9.0);
  } else if(kind==6){ // hammered gold and lacquer
    base *= 0.8+0.35*wear; rough = clamp(rough+0.25*(wear-0.5),0.1,1.0);
  }
  // Sand settles on top and is thrown against the foot of things.
  float settle = uSand*smoothstep(0.45,0.85,N.y+0.35*(wear-0.5));
  base = mix(base, vec3(0.60,0.34,0.155), settle*0.85); metal *= 1.0-settle; rough = mix(rough,1.0,settle); emit *= 1.0-settle;
  float la = max(dot(N,uSunA),0.0), lb = max(dot(N,uSunB),0.0);
  float sa = la>0.0 ? shadeA(vRel+N*0.03,la) : 0.0, sb = lb>0.0 ? shadeB(vRel+N*0.03,lb) : 0.0;
  if(kind==3||vCloth>0.0){ la = la*0.75+0.25*max(dot(-N,uSunA),0.0); lb = lb*0.75; sa = max(sa,0.0); }
  vec3 F0 = mix(vec3(0.04),base,metal);
  float fr = pow(1.0-max(dot(N,V),0.0),5.0);
  vec3 F = F0+(1.0-F0)*fr*(1.0-rough*0.7);
  vec3 R = reflect(-V,N);
  vec3 env = R.y>0.0 ? (uFine.y>1.5 || (uFine.y>0.5 && (metal>0.3 || rough<0.35)) ? air(normalize(vec3(R.x,R.y+rough*0.25,R.z))) : mix(uHorizon,uZenith,1.0-exp(-(R.y+rough*0.25)*3.4))) : mix(uHorizon,uAmbGround*0.9,min(1.0,-R.y*3.0+rough*0.5));
  float amb = 0.62+0.38*N.y;
  vec3 c = base*(1.0-metal)*(uColA*la*sa+uColB*lb*sb+mix(uAmbGround,uAmbSky,N.y*0.5+0.5));
  if(uLamps>0) c += base*(1.0-metal*0.6)*lamps(vRel,N);
  c += F*env*mix(0.95,0.32,rough)*amb;
  c += F*(uColA*sa*ggx(N,V,uSunA,max(rough,0.09))+uColB*sb*ggx(N,V,uSunB,max(rough,0.09)));
  c += vC*emit*uGlow;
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
  vec3 c = air(d);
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
uniform mat4 uVP; uniform vec3 uX, uY; out vec2 vQ; out vec4 vC; out float vK; out vec3 vRel;
void main(){
  vec3 c = aP.xyz; vec3 x = uX, y = uY; float s = aP.w;
  float sp = length(aV.xyz);
  if(sp>0.001){ vec3 t = aV.xyz/sp; vec3 n = normalize(cross(t,normalize(c)+vec3(1e-4))); x = n; y = t*(1.0+sp); }
  else { float a = aV.w*6.2832; x = uX*cos(a)+uY*sin(a); y = uY*cos(a)-uX*sin(a); }
  vRel = c + (x*aQuad.x + y*aQuad.y)*s; vQ = aQuad; vC = aC; vK = aV.w;
  gl_Position = uVP*vec4(vRel,1.0);
}`;
const PUFF_FS = `
in vec2 vQ; in vec4 vC; in float vK; in vec3 vRel; out vec4 fragColor; ${SKY}${TONE}
void main(){
  float r = dot(vQ,vQ); if(r>1.0) discard;
  float a = (1.0-r); a *= a; vec3 c = vC.rgb;
  if(vC.a>0.0){ a *= vC.a*(0.45+0.9*vn(vQ*1.7+vK*37.0+vRel.xz*0.05)); a *= smoothstep(0.25,1.6,length(vRel)); c *= uAmbSky*1.2+uColA*0.45+uColB*0.25; if(uDirect>0.5) c=pow(tone(c*uExpo),vec3(1.0/2.2)); fragColor = vec4(c*a,a); }
  else { if(uDirect>0.5) c = min(c,vec3(1.0)); fragColor = vec4(c*a*-min(vC.a,-0.001),0.0); }
}`;
const TRAIL_VS = `
layout(location=0) in vec3 aPos; layout(location=1) in vec4 aC; uniform mat4 uVP; out vec4 vC;
void main(){ vC=aC; gl_Position=uVP*vec4(aPos,1.0); }`;
const TRAIL_FS = `in vec4 vC; out vec4 o; void main(){ o = vC; }`;
/**
 * Darkening where things meet: how much of the space around each point is filled, from depth alone.
 * Drawn over the lit picture before dust and light, and never on the sword and hands.
 */
const AO_FS = `
in vec2 vUv; uniform sampler2D uDepth; uniform mat4 uInv; uniform vec2 uPx; out vec4 o;
vec3 at(vec2 uv){ float d = texture(uDepth,uv).r; vec4 p = uInv*vec4(uv*2.0-1.0,(d-0.04)/0.96*2.0-1.0,1.0); return p.xyz/p.w; }
void main(){
  float d0 = texture(uDepth,vUv).r;
  if(d0<0.0401||d0>0.99999){ o = vec4(1.0); return; }
  vec3 p = at(vUv); float l = length(p);
  vec3 n = normalize(cross(dFdx(p),dFdy(p))); if(dot(n,p)>0.0) n = -n;
  float R = 0.75, r = clamp(R/max(l,0.6)*0.9,uPx.y*3.0,0.16);
  float a = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))*6.2832, dark = 0.0;
  for(int i=0;i<10;i++){
    float t = (float(i)+0.5)/10.0, w = a+float(i)*2.39996;
    vec3 q = at(vUv+vec2(cos(w)*uPx.x/uPx.y,sin(w))*r*t)-p; float ql = length(q);
    dark += max(0.0,dot(q,n)/max(ql,1e-3)-0.12)*smoothstep(R*1.6,R*0.4,ql);
  }
  o = vec4(vec3(mix(1.0,1.0-min(0.62,dark*0.17),smoothstep(70.0,30.0,l))),1.0);
}`;
const FINAL_FS = `
in vec2 vUv; uniform sampler2D uScene, uBloom; uniform float uBloomOn, uBloomStrength, uExposure, uVignette, uTime; uniform vec2 uAspect;
uniform float uSight, uHurt, uFade, uBars, uHeat, uHorizonY, uGrain, uSat, uWarm; uniform vec2 uMove, uTone; uniform vec4 uFlashC, uBlade;
out vec4 o;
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
  if(split>0.0) c = vec3(texture(uScene,uv+d*split).r,texture(uScene,uv).g,texture(uScene,uv-d*split).b); else c = texture(uScene,uv).rgb;
  // The world smears when the head turns; the sword in the hand does not.
  if(dot(uMove,uMove)>1e-7){
    vec3 s = c; float n = 1.0, off = smoothstep(0.02,0.07,length(ba-be*clamp(dot(ba,be)/max(1e-5,dot(be,be)),0.0,1.0)));
    for(int i=1;i<=4;i++){ vec2 q = uMove*float(i)*0.125*off; s += texture(uScene,clamp(uv+q,0.001,0.999)).rgb+texture(uScene,clamp(uv-q,0.001,0.999)).rgb; n += 2.0; }
    c = s/n;
  }
  if(uBloomOn>0.5) c += texture(uBloom,uv).rgb*uBloomStrength;
  c = aces(c*uExposure);
  float l = dot(c,vec3(0.2126,0.7152,0.0722));
  c = mix(vec3(l),c,uSat);
  c *= vec3(1.0+uWarm*0.16,1.0,1.0-uWarm*0.24);
  // Shadows lean to umber, lights to ivory.
  c = mix(c, c*vec3(1.05,0.985,0.90)+vec3(0.010,0.004,0.0), 0.8);
  c = mix(c, (l*l*(3.0-2.0*l))*vec3(1.22,0.96,0.62), uSight*0.62);
  float v = length(d*vec2(1.0,0.82));
  c *= mix(1.0, smoothstep(0.92,0.28,v), uVignette);
  c = mix(c, vec3(0.30,0.02,0.01)*(0.35+l), uHurt*smoothstep(0.22,0.72,v));
  c = mix(c, uFlashC.rgb, uFlashC.a);
  c *= 1.0-uFade;
  float bar = uBars*0.115; c *= step(bar,vUv.y)*step(vUv.y,1.0-bar);
  c = pow(max(c*uTone.x,0.0),vec3(1.0/(2.2*uTone.y)));
  c += (h(vUv*vec2(1913.0,1177.0)+fract(uTime)*17.0)-0.5)*uGrain*step(bar,vUv.y)*step(vUv.y,1.0-bar);
  o = vec4(c, dot(c,vec3(0.299,0.587,0.114)));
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
  private multi: { multiDrawElementsWEBGL(mode: number, counts: Int32Array, co: number, type: number, offsets: Int32Array, oo: number, n: number): void } | null;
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
  private p: Record<"bake" | "terrain" | "terrainDepth" | "solid" | "gone" | "solidDepth" | "worm" | "wormDepth" | "sky" | "puff" | "trail" | "ao", WebGLProgram>;
  private terrainOnce = -1;
  drawn = 0;
  readonly timer: GpuTimer;
  prepass = true;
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
      worm: r.program(SOLID_VS(true), SOLID_FS(false)),
      wormDepth: r.program(SOLID_VS(true), DEPTH_FS),
      sky: r.program(QUAD_VS, SKY_FS),
      puff: r.program(PUFF_VS, PUFF_FS),
      trail: r.program(TRAIL_VS, TRAIL_FS),
      ao: r.program(QUAD_VS, AO_FS),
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
    this.hooks = {
      noReflection: true,
      settings: { shadow: 16, reflect: false, bloomLevels: 6, post: true, scale: 1, soft: 1, aa: true },
      shadowBox: { r: 1, back: 1, far: 3, snap: false },
      composite: r.program(QUAD_VS, FINAL_FS),
      shadow: () => this.shadows(),
      sky: (v, ctx) => {
        this.bake(ctx);
        this.sky(ctx);
      },
      opaque: (v, ctx) => this.opaque(v, ctx),
      transparent: (_v, ctx) => this.transparent(ctx),
      compositeUniforms: (p) => {
        const g = this.frame.grade;
        gl.uniform1f(r.u(p, "uSight"), g.sight);
        gl.uniform1f(r.u(p, "uHurt"), g.hurt);
        gl.uniform1f(r.u(p, "uFade"), g.fade);
        gl.uniform1f(r.u(p, "uBars"), g.bars);
        gl.uniform1f(r.u(p, "uHeat"), g.heat);
        gl.uniform1f(r.u(p, "uHorizonY"), g.horizon);
        gl.uniform1f(r.u(p, "uGrain"), g.grain);
        gl.uniform1f(r.u(p, "uSat"), g.sat);
        gl.uniform1f(r.u(p, "uWarm"), g.warm);
        gl.uniform2fv(r.u(p, "uMove"), g.move);
        gl.uniform2f(r.u(p, "uTone"), this.bright, this.gamma);
        gl.uniform4fv(r.u(p, "uFlashC"), g.flash);
        gl.uniform4fv(r.u(p, "uBlade"), g.blade);
      },
    };
    r.hooks = this.hooks;
  }
  /** The player's own screen: brightness and gamma, 1 as the pictures were made. */
  bright = 1;
  gamma = 1;
  /** Take on a look. Only what really changed is made anew. */
  apply(q: Gfx) {
    const s = this.hooks.settings!,
      levels = [0, 4, 6][q.bloom],
      again = s.bloomLevels !== levels;
    this.q = q;
    s.aa = q.aa;
    s.bloomLevels = levels;
    if (again) this.r.dropTargets();
  }
  mesh(data: Float32Array, reach?: number): Mesh {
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
    return { vao, buf, count: data.length / SOLID_STRIDE, r: Math.sqrt(r) };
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
    if (n) gl.uniform4fv(r.u(p, "uLamp[0]"), f.lamps!);
    gl.uniform1f(r.u(p, "uDirect"), ctx.direct ? 1 : 0);
    gl.uniform1f(r.u(p, "uExpo"), l.exposure);
    gl.uniform3f(r.u(p, "uFine"), this.q.surface, this.q.reflect, this.q.air);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.uniform1i(r.u(p, "uNoise"), 8);
    gl.activeTexture(gl.TEXTURE0);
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
    // The bake left its own state; the renderer's shadow target comes back at the end.
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.6, 2.5);
    MAPS.forEach((m, i) => {
      const map = this.maps[i];
      if (!map.size) return;
      // Whole dunes hardly change from one picture to the next, and people a long way off only
      // a little: those maps are drawn in turns, and moved with the eye in between.
      const every = i === 2 ? 6 : i === 1 && this.q.shadow < 4 ? 2 : 1,
        moved: V3 = [f.eye[0] - map.eye[0], f.eye[1] - map.eye[1], f.eye[2] - map.eye[2]];
      if (++map.age < 8 && Math.hypot(...moved) < m.r * 0.06 && this.beat % every !== (i === 2 ? 1 : 0)) {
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
    });
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.r.shadow!.fb);
    gl.viewport(0, 0, this.r.shadow!.size, this.r.shadow!.size);
    gl.useProgram(this.r.depthProg!);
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
  private solids(solid: WebGLProgram, worm: WebGLProgram, vp: number[], pass: "all" | "near" | "far" | "hands" | "depth", ctx: FrameCtx | null) {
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
        } else {
          gl.uniform1f(r.u(p, "uClock"), this.clock);
          gl.uniform1f(r.u(p, "uWind"), this.frame.wind);
        }
      }
      if (it.spine) gl.uniform3fv(r.u(p, "uSpine[0]"), it.spine);
      else gl.uniformMatrix4fv(r.u(p, "uBones[0]"), false, it.bones);
      if (ctx) {
        gl.uniform1f(r.u(p, "uSand"), it.sand ?? 0);
        gl.uniform1f(r.u(p, "uGlow"), it.glow ?? 1);
        gl.uniform1f(r.u(p, "uGone"), it.gone ?? 0);
        gl.uniform4fv(r.u(p, "uFlash"), it.flash ?? [0, 0, 0, 0]);
        this.drawn++;
      }
      gl.bindVertexArray(it.mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, it.mesh.count);
      this.count.calls++;
      this.count.tris += it.mesh.count / 3;
    }
    gl.bindVertexArray(r.vao!);
  }
  private sky(ctx: FrameCtx) {
    const gl = this.gl,
      p = this.p.sky;
    gl.useProgram(p);
    this.air(p, ctx);
    gl.uniformMatrix4fv(this.r.u(p, "uInv"), false, this.frame.invVP);
    gl.uniform1f(this.r.u(p, "uEyeY"), this.frame.eye[1]);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    this.drawQuad();
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }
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
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(true, true, true, true);
    }
    this.solids(this.p.solid, this.p.worm, f.vp, "all", ctx);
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
    gl.depthRange(0, 1);
  }
  private depth: { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } | null = null;
  /** The picture's depth, copied where a shader can read it, then the darkening it implies. */
  private occlude() {
    const gl = this.gl,
      r = this.r,
      T = r.hdrT;
    if (!T) return;
    if (this.depth && (this.depth.w !== T.w || this.depth.h !== T.h)) {
      gl.deleteTexture(this.depth.tex);
      gl.deleteFramebuffer(this.depth.fb);
      this.depth = null;
    }
    if (!this.depth) {
      const tex = gl.createTexture()!,
        fb = gl.createFramebuffer()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, T.w, T.h);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
      this.depth = { fb, tex, w: T.w, h: T.h };
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.depth.fb);
    gl.blitFramebuffer(0, 0, T.w, T.h, 0, 0, T.w, T.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb);
    const p = this.p.ao;
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.depth.tex);
    gl.uniform1i(r.u(p, "uDepth"), 0);
    gl.uniformMatrix4fv(r.u(p, "uInv"), false, this.frame.invVP);
    gl.uniform2f(r.u(p, "uPx"), 1 / T.w, 1 / T.h);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.enable(gl.DEPTH_TEST);
  }
  private transparent(ctx: FrameCtx) {
    const gl = this.gl,
      r = this.r,
      f = this.frame;
    if (this.q.ao) this.occlude();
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
    if (f.puffCount) {
      const p = this.p.puff,
        m = f.vp;
      gl.useProgram(p);
      this.air(p, ctx);
      gl.uniformMatrix4fv(r.u(p, "uVP"), false, m);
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
