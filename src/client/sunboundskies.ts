/**
 * SUNBOUND, Reenacted: three pictures the renderer can't make out of solid things. A sheet of
 * cloud with something flying through it, a planet seen from outside, and shallow water that
 * reflects what is really there. Used only by sunboundgfx.ts, which owns the shared shader text.
 */
import type { V3 } from "../shared/sunbound.ts";

/** Sheets of cloud. Heights are above the eye; at most four are drawn. */
export type Clouds = {
  /** Height above the eye (m), how much of the sky it covers (0..1), how solid it is (0..1), and which cloud it is. */
  layers: [number, number, number, number][];
  /** How far it has gone by (m). */
  go: [number, number];
  /** What has been carved in it: up to eight, each a place (camera-relative x, z) and the way it trails. */
  wakes: Float32Array;
  /** A gap: camera-relative x, z, radius and softness (m). */
  gap: [number, number, number, number];
};
/** Water lying on something flat: camera-relative x0, x1, z0, z1 and height, and rings spreading on it (x, z, age). */
export type Pool = {
  /** Open water rather than a basin: how much it moves (0..1). */
  swell?: number; box: [number, number, number, number]; y: number; rings: Float32Array; tint: V3; depth: number; shake: number; /** How much light it throws up at what stands round it (0..1). */ lit?: number };
/** Breath on a pane that faces +z: its middle from the eye, half its size, how much has been wiped away and how much is left. */
export type Breath = { at: V3; hw: number; hh: number; wipe: number; left: number };
/** The planet, instead of the sky: how far the picture has pulled back (0..1), and seconds. */
export type Orbit = { k: number; t: number };

export const CLOUD_FS = (SKY: string, TONE: string) => `
in vec2 vUv; out vec4 fragColor; uniform mat4 uInv, uVP; uniform float uEyeY; uniform vec4 uLay, uGap; uniform vec2 uGo, uFar;
uniform vec4 uWake[8]; uniform int uWakes;
${SKY}${TONE}
float thick(vec2 p){
  vec2 q = p+uGo+uLay.w*731.0;
  float n = 0.50*vn(q*0.0024)+0.26*vn(q*0.0071+3.1)+0.15*vn(q*0.021+9.0)+0.09*vn(q*0.066+5.0);
  for(int i=0;i<uWakes;i++){
    vec2 r = p-uWake[i].xy; float s = dot(r,uWake[i].zw), l = abs(dot(r,vec2(-uWake[i].w,uWake[i].z)));
    float w = 34.0+max(s,0.0)*0.075+18.0*vn(vec2(s*0.012,float(i)*7.0));
    n -= 0.62*smoothstep(-90.0,40.0,s)*exp(-max(s,0.0)*0.00055)*smoothstep(w*1.5,w*0.35,l);
    // The cloud it pushed aside stands up along both edges.
    n += 0.10*smoothstep(-20.0,80.0,s)*exp(-max(s,0.0)*0.0009)*smoothstep(w,0.0,abs(l-w*1.9));
  }
  n -= 0.7*smoothstep(uGap.z+uGap.w,uGap.z-uGap.w,length(p-uGap.xy)+90.0*(vn(p*0.011)-0.5));
  return n;
}
void main(){
  vec4 a = uInv*vec4(vUv*2.0-1.0,1.0,1.0); vec3 d = normalize(a.xyz/a.w);
  if(abs(d.y)<0.0015 || uLay.x*d.y<=0.0) discard;
  float t = uLay.x/d.y; if(t>11500.0) discard;
  vec3 p = d*t; float n = thick(p.xz), cut = 1.0-uLay.y;
  float body = smoothstep(cut-0.10,cut+0.20,n);
  if(body<0.004) discard;
  // Lit on the side the sun is, by asking how much cloud stands that way.
  vec2 s = normalize(uSunA.xz+1e-4); float n2 = thick(p.xz+s*70.0), lit = clamp(0.52+(n-n2)*2.4,0.0,1.0), up = uLay.x<0.0 ? 1.0 : 0.0;
  float thin = 1.0-smoothstep(cut,cut+0.34,n), face = pow(max(dot(d,uSunA),0.0),5.0);
  vec3 c = mix(uAmbSky*vec3(0.62,0.68,0.86)+uColA*0.05, uAmbSky*0.55+uColA*(0.015+0.27*lit*lit)+uColB*0.05*lit, up)*(0.58+0.5*n);
  c = mix(c, c*vec3(0.5,0.55,0.7), (1.0-up)*smoothstep(cut,cut+0.5,n)*0.7);
  c += uColA*face*thin*0.55;
  c = fogged(c,p,p.y+uEyeY);
  float k = body*uLay.z*smoothstep(8.0,90.0,t)*smoothstep(11500.0,7000.0,t);
  vec4 q = uVP*vec4(p,1.0); gl_FragDepth = 0.04+0.96*clamp(q.z/q.w*0.5+0.5,0.0,1.0);
  fragColor = vec4(finish(c).rgb*k,k);
}`;

export const ORBIT_FS = (SKY: string, TONE: string) => `
in vec2 vUv; out vec4 fragColor; uniform vec3 uOrbit; ${SKY}${TONE}
float canyon(vec2 p){ float n = vh(p*3.1+4.0)*0.6+vh(p*7.3+1.0)*0.28+vh(p*16.0)*0.12; return abs(n-0.5); }
void main(){
  // The picture's own measure: 1 is half its height.
  vec2 p = (vUv*2.0-1.0)*vec2(uOrbit.x,1.0); float k = uOrbit.y, t = uOrbit.z;
  float z = mix(5.4,1.0,k); vec2 S = vec2(-0.16,0.34);
  // It begins looking straight down on the weather, and falls back until the edge of the world shows.
  float R = mix(9.0,1.72,k)*1.0; vec2 C = mix(vec2(0.0),vec2(-0.42,-1.02),k)-S*R*0.0;
  vec2 q = mix(p/z*0.32, (p-C)/R, smoothstep(0.0,1.0,k));
  float l2 = dot(q,q), l = sqrt(l2);
  vec3 L = normalize(vec3(-0.86,0.40,0.34)), M = normalize(vec3(0.985,0.10,-0.14));
  vec3 c = vec3(0.0);
  vec2 g = floor(vUv*vec2(uOrbit.x,1.0)*620.0); float st = h21(g); c += vec3(0.9,0.93,1.0)*step(0.9982,st)*(0.12+0.5*fract(st*911.0));
  float px = 1.4/(R*540.0);
  if(l<1.0+px){
    vec3 n = vec3(q,sqrt(max(0.0,1.0-l2)));
    float day = smoothstep(-0.10,0.34,dot(n,L)), dusk = smoothstep(-0.20,0.02,dot(n,L))*smoothstep(0.30,0.02,dot(n,L));
    vec2 w = q*(1.0+0.35*l2); float land = 0.5*vn(w*2.3+8.0)+0.27*vn(w*6.1)+0.15*vn(w*17.0)+0.08*vn(w*47.0);
    vec3 ground = mix(vec3(0.30,0.105,0.050),vec3(0.58,0.33,0.17),smoothstep(0.30,0.70,land));
    ground = mix(ground,vec3(0.66,0.47,0.30),smoothstep(0.62,0.74,vn(w*5.0+30.0))*0.5);
    // Dune fields, too fine to be more than a grain; and the canyon, wider where it is deep.
    ground *= 0.86+0.28*vn(vec2(w.x*150.0+w.y*60.0,w.y*36.0)); float gorge = canyon(w), deep = vn(w*4.0+50.0);
    ground = mix(ground,vec3(0.10,0.045,0.040),smoothstep(0.004+0.022*deep*deep,0.0,gorge)*0.8);
    // Weather, wound round the place the seven ships are: seven arms, as there were seven wakes.
    vec2 e = q-vec2(-0.02,0.02); float r = length(e), an = atan(e.y,e.x), lr = log(r+0.010);
    float ragged = 0.55*vn(e*26.0+3.0)+0.30*vn(e*70.0)+0.15*vn(e*190.0), wind = an*7.0+lr*5.4+t*0.05+1.9*(ragged-0.5);
    float arm = 0.5+0.5*sin(wind), fine = 0.5+0.5*sin(wind*3.0+lr*11.0+2.0*ragged), storm = exp(-r*4.2);
    float cl = smoothstep(0.30,0.92,(arm*0.72+fine*0.22)*(0.35+1.1*ragged)*min(1.0,storm*1.9)+storm*0.10);
    cl *= smoothstep(0.004,0.022,r);
    float sheet = 0.6*vn(vec2(w.x*3.1+0.8*vn(w*6.0),w.y*7.0)+20.0)+0.27*vn(w*17.0+4.0)+0.13*vn(w*52.0); cl = max(cl,0.75*smoothstep(0.56,0.80,sheet)*(1.0-0.8*storm));
    // Cloud stands above the ground and throws a little shade.
    float rough2 = vn(e*70.0+L.xy*0.5)-vn(e*70.0); vec3 s = mix(ground*(1.0-0.35*smoothstep(0.1,0.5,cl)),vec3(0.80,0.70,0.61)*(0.84+0.5*rough2+0.2*ragged),cl);
    // The moon that broke: a round shadow with one side gone, and the pieces still following.
    vec2 ms = (q-vec2(0.10,0.40))*mat2(0.94,0.34,-0.34,0.94)*vec2(1.0,1.32); float mr = length(ms);
    float bite = ms.x-0.045-0.030*abs(fract(ms.y*13.0)-0.5)*2.0-0.045*vn(vec2(ms.y*34.0,2.0))-0.02*vn(vec2(ms.y*90.0,5.0));
    float dark = smoothstep(0.150,0.118,mr)*smoothstep(0.012,-0.012,bite), bits = 0.0;
    for(int i=0;i<6;i++){ float g2 = float(i); vec2 b2 = ms-vec2(0.115+0.032*g2+0.01*sin(g2*7.0),0.05*sin(g2*2.4)+0.012*g2); bits = max(bits,smoothstep(0.022-0.0025*g2,0.010-0.0012*g2,abs(b2.x+0.4*b2.y)+abs(b2.y)*1.2)); }
    day *= 1.0-0.9*max(dark,bits*0.8);
    c = s*day*vec3(1.45,1.12,0.84)*(0.35+0.65*max(dot(n,L),0.0))+s*dusk*vec3(0.9,0.25,0.06);
    // On the dark side a thread of towns follows the water that isn't there any more.
    float night = 1.0-smoothstep(-0.14,0.05,dot(n,L)), road = smoothstep(0.030,0.003,canyon(w))*(0.35+0.65*smoothstep(0.35,0.6,vn(w*6.0+11.0)));
    vec2 cell = q*230.0, id = floor(cell); float town = step(0.66,h21(id))*smoothstep(0.42,0.06,length(fract(cell)-0.5));
    c += vec3(1.0,0.56,0.20)*night*road*(0.10+2.6*town)*smoothstep(1.0,0.9,l);
    // Copper air, thicker toward the edge.
    float rim = pow(1.0-n.z,3.2); c = mix(c,vec3(1.5,0.62,0.22)*(day*0.9+dusk*0.5+0.015),rim*0.75);
    float second = smoothstep(0.10,0.72,dot(n,M)); c += vec3(0.42,0.66,1.0)*second*pow(1.0-n.z,2.0)*0.9;
    c *= smoothstep(1.0+px,1.0-px,l);
  }
  float o = max(l-1.0,0.0)*R; vec2 e2 = q/max(l,1e-4);
  float sun = smoothstep(-0.35,0.7,dot(vec3(e2,0.0),L)), second = pow(max(dot(normalize(vec3(e2,0.0)),M),0.0),18.0);
  if(l>=1.0-px) c += vec3(1.5,0.58,0.20)*exp(-o*46.0)*sun*1.2+vec3(0.55,0.78,1.0)*(exp(-o*120.0)*2.6+exp(-o*24.0)*0.35)*second;
  fragColor = finish(c*smoothstep(0.0,0.12,1.0));
}`;

export const POOL_VS = `
layout(location=0) in vec2 aQuad; uniform mat4 uVP; uniform vec4 uBox; uniform float uY; out vec3 vRel; out vec2 vQ;
void main(){ vQ = aQuad*0.5+0.5; vRel = vec3(mix(uBox.x,uBox.y,vQ.x),uY,mix(uBox.z,uBox.w,vQ.y)); gl_Position = uVP*vec4(vRel,1.0); }`;
export const POOL_FS = (SKY: string, TONE: string) => `
in vec3 vRel; in vec2 vQ; out vec4 fragColor; uniform sampler2D uMirror; uniform mat4 uWas; uniform vec3 uWent; uniform vec2 uSize, uDrift; uniform vec3 uRing[6]; uniform int uRings; uniform vec4 uBox, uTint; uniform float uEyeY, uShake, uHave, uSwell;
${SKY}${TONE}
void main(){
  vec2 w = vRel.xz+uDrift; float dist = length(vRel); vec3 V = -vRel/dist;
  // The edge of a sheet of water is never a line.
  vec2 e = min(vQ,1.0-vQ)*vec2(uBox.y-uBox.x,uBox.w-uBox.z); float shore = min(e.x,e.y)-0.55+0.9*(vn(w*0.9)-0.5)+0.35*(vn(w*3.7)-0.5);
  if(shore<0.0) discard;
  float near = smoothstep(40.0,2.0,dist); vec2 n = vec2(0.0); float lift = 0.0;
  for(int i=0;i<uRings;i++){
    vec2 r = vRel.xz-uRing[i].xy; float d = length(r)+1e-3, age = uRing[i].z, front = d-age*0.95;
    float a = exp(-age*0.85)*exp(-abs(front)*(2.6+age*0.3))*smoothstep(0.0,0.08,age)/(1.0+d*0.35);
    n += r/d*sin(front*27.0)*a*0.55; lift += cos(front*27.0)*a;
  }
  // The winch, felt through the deck.
  float h1 = vn(w*2.1+uClock*0.23), h2 = vn(w*2.1+vec2(0.31,0.0)+uClock*0.23), h3 = vn(w*2.1+vec2(0.0,0.31)+uClock*0.23);
  n += vec2(h2-h1,h3-h1)*0.05*(1.0+uShake*3.0)*near;
  n += vec2(sin(w.x*41.0+uClock*52.0),sin(w.y*37.0-uClock*47.0))*0.012*uShake*near;
  if(uSwell>0.0){
    // Open water: long waves coming in, shorter ones across them, and every drop of the rain near the eye.
    float a1 = w.y*0.21+w.x*0.05+uClock*1.1+1.6*vn(w*0.031), a2 = w.y*0.47-w.x*0.23+uClock*1.7+1.3*vn(w*0.09+4.0);
    float far = 1.0/(1.0+dist*0.012); n += uSwell*far*(vec2(0.05,0.21)*cos(a1)*0.32+vec2(-0.23,0.47)*cos(a2)*0.10);
    float c1 = vn(w*0.75+vec2(0.3,1.1)*uClock), c2 = vn(w*0.75+vec2(0.34,0.0)+vec2(0.3,1.1)*uClock), c3 = vn(w*0.75+vec2(0.0,0.34)+vec2(0.3,1.1)*uClock);
    n += uSwell*vec2(c2-c1,c3-c1)*0.22*far;
    if(dist<26.0){ vec2 cell = floor(w*1.7), q = fract(w*1.7)-0.5; float s = h21(cell), t1 = fract(uClock*1.3+s), r1 = length(q-0.22*vec2(s-0.5,fract(s*37.0)-0.5)); n += uSwell*normalize(q+1e-3)*sin((r1-t1*0.5)*62.0)*exp(-abs(r1-t1*0.5)*26.0)*(1.0-t1)*0.20*smoothstep(26.0,8.0,dist); }
  }
  vec3 N = normalize(vec3(-n.x,1.0,-n.y)); vec4 was = uWas*vec4(vRel+uWent,1.0); vec2 uv = was.w>0.01 ? was.xy/was.w*0.5+0.5 : gl_FragCoord.xy/uSize;
  float slope = 1.0/(1.0+dist*0.12);
  vec2 at = uv+vec2(n.x,-n.y*0.0+length(n)*0.5*sign(n.y))*0.16*slope;
  vec3 R = reflect(-V,N); R.y = abs(R.y);
  vec3 seen = uHave>0.5 ? texture(uMirror,clamp(at,0.002,0.998)).rgb : air(normalize(R));
  float fr = 0.05+0.95*pow(1.0-clamp(dot(V,N),0.0,1.0),4.0);
  vec3 c = mix(uTint.rgb*(uAmbSky+uColA*max(uSunA.y,0.0)*0.6)*(0.8+0.3*vn(w*1.3)),seen,clamp(fr+0.08,0.0,1.0));
  vec3 H = normalize(V+uSunA); c += uColA*pow(max(dot(N,H),0.0),420.0)*2.2; H = normalize(V+uSunB); c += uColB*pow(max(dot(N,H),0.0),600.0)*2.0;
  c += vec3(0.5)*uAmbSky*max(lift,0.0)*0.25;
  c = fogged(c,vRel,vRel.y+uEyeY);
  float k = smoothstep(0.0,0.10,shore)*uTint.a;
  fragColor = vec4(finish(c).rgb*k,k);
}`;

export const BREATH_VS = `
layout(location=0) in vec2 aQuad; uniform mat4 uVP; uniform vec3 uAt; uniform vec2 uHalf; out vec2 vP; out vec3 vRel;
void main(){ vP = aQuad*uHalf; vRel = uAt+vec3(vP,0.0); gl_Position = uVP*vec4(vRel,1.0); }`;
export const BREATH_FS = (SKY: string, TONE: string) => `
in vec2 vP; in vec3 vRel; out vec4 fragColor; uniform vec2 uHalf; uniform vec2 uState; uniform float uEyeY; ${SKY}${TONE}
void main(){
  vec2 p = vP; float r = length(p), a = atan(p.y,p.x);
  float fog = smoothstep(1.0,0.45,length(p/uHalf)+0.18*(vn(p*5.0)-0.5))*(0.80+0.20*vn(p*90.0));
  // Seven arms, drawn with one finger, each a little unsure of itself.
  float line = 0.0;
  for(int i=0;i<7;i++){
    float s = clamp((r-0.05)/0.46,0.0,1.0), want = float(i)*0.8976+s*1.75+0.03*sin(r*31.0+float(i)*4.0), off = abs(mod(a-want+3.14159,6.28318)-3.14159)*r;
    line = max(line,smoothstep(0.0125,0.006,off)*step(0.05,r)*smoothstep(0.53+0.03*float(i%3),0.50,r));
  }
  // The side of a hand, right to left, and the drops it leaves.
  vec2 h = p-vec2(0.36,-0.02); float reach = mix(0.60,-0.42,uState.x), swipe = smoothstep(0.30,0.24,abs(h.y+0.05*sin(h.x*7.0))+0.03*vn(p*24.0))*smoothstep(reach-0.03,reach+0.03,h.x)*smoothstep(0.62,0.54,h.x)*step(0.001,uState.x);
  float k = fog*(1.0-0.88*line)*(1.0-0.94*swipe)*uState.y; k *= 0.86;
  vec3 c = (uAmbSky*1.15+uColA*0.10+uHorizon*0.25)*(0.85+0.2*vn(p*60.0));
  fragColor = vec4(finish(c).rgb*k,k);
}`;
/** Column-major 4×4: the inverse, by cofactors. */
export function inverse4(m: ArrayLike<number>): number[] {
  const o: number[] = new Array(16),
    s = (a: number, b: number) => m[a] * m[b];
  const b00 = s(0, 5) - s(1, 4), b01 = s(0, 6) - s(2, 4), b02 = s(0, 7) - s(3, 4), b03 = s(1, 6) - s(2, 5), b04 = s(1, 7) - s(3, 5), b05 = s(2, 7) - s(3, 6),
    b06 = s(8, 13) - s(9, 12), b07 = s(8, 14) - s(10, 12), b08 = s(8, 15) - s(11, 12), b09 = s(9, 14) - s(10, 13), b10 = s(9, 15) - s(11, 13), b11 = s(10, 15) - s(11, 14);
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06 || 1e-20);
  o[0] = (m[5] * b11 - m[6] * b10 + m[7] * b09) * d; o[1] = (m[2] * b10 - m[1] * b11 - m[3] * b09) * d; o[2] = (m[13] * b05 - m[14] * b04 + m[15] * b03) * d; o[3] = (m[10] * b04 - m[9] * b05 - m[11] * b03) * d;
  o[4] = (m[6] * b08 - m[4] * b11 - m[7] * b07) * d; o[5] = (m[0] * b11 - m[2] * b08 + m[3] * b07) * d; o[6] = (m[14] * b02 - m[12] * b05 - m[15] * b01) * d; o[7] = (m[8] * b05 - m[10] * b02 + m[11] * b01) * d;
  o[8] = (m[4] * b10 - m[5] * b08 + m[7] * b06) * d; o[9] = (m[1] * b08 - m[0] * b10 - m[3] * b06) * d; o[10] = (m[12] * b04 - m[13] * b02 + m[15] * b00) * d; o[11] = (m[9] * b02 - m[8] * b04 - m[11] * b00) * d;
  o[12] = (m[5] * b07 - m[4] * b09 - m[6] * b06) * d; o[13] = (m[0] * b09 - m[1] * b07 + m[2] * b06) * d; o[14] = (m[13] * b01 - m[12] * b03 - m[14] * b00) * d; o[15] = (m[8] * b03 - m[9] * b01 + m[10] * b00) * d;
  return o;
}
/**
 * The same view of a world turned over about the water, with everything under the water cut off:
 * the near plane is laid along the surface. `y` is the water's height above the eye (negative).
 */
export function mirrored(vp: ArrayLike<number>, y: number): number[] {
  const m = Array.from(vp);
  // First the turn: (x, y', z) with y' = 2·y - y0.
  for (let k = 0; k < 4; k++) {
    m[12 + k] += m[4 + k] * 2 * y;
    m[4 + k] = -m[4 + k];
  }
  // Keep what stands above it, a hair more so its own edge doesn't show.
  const C = [0, 1, 0, -(y - 0.01)],
    inv = inverse4(m),
    row = (i: number, v: number[]) => v[0] * inv[i * 4] + v[1] * inv[i * 4 + 1] + v[2] * inv[i * 4 + 2] + v[3] * inv[i * 4 + 3],
    c = [0, 1, 2, 3].map((i) => row(i, C)),
    q = [Math.sign(c[0]) || 1, Math.sign(c[1]) || 1, 1, 1],
    a = 2 / (c[0] * q[0] + c[1] * q[1] + c[2] * q[2] + c[3] * q[3]);
  if (Number.isFinite(a) && a > 0) for (let k = 0; k < 4; k++) m[2 + k * 4] = a * C[k] - m[3 + k * 4];
  return m;
}
