/**
 * SUNBOUND, Reenacted: Orris from outside. One sphere, asked for along each ray, so it is really
 * there whichever way anybody looks out of the ship: a black sea, plateaus of iron, weather, the
 * storm the fleet is making for with its pale ring, and six pools of city light under it. Used
 * only by sunboundgfx.ts, which owns the shared shader text.
 */
import type { V3 } from "../shared/sunbound.ts";
import { CITIES } from "../shared/sunboundshore.ts";

export type Planet = {
  /** Where the eye is from the planet's middle, in radii: more than 1. */
  eye: V3;
  /** Seconds, for the weather. */
  t: number;
  /** How bright each of the six cities is. */
  cities: readonly number[];
  /** How far the air has closed in (0..1): at 1 there is only the horizon's colour. */
  air: number;
  /** Lightning inside the storm (0..1), and guns firing up through it. */
  flash: number;
  /** A thread from the capital to each city that has answered (0..1). */
  threads: number;
};
/** The middle of the storm on the planet: everything below lies round this. */
export const STORM: V3 = [0, 0.99756, 0.0698];
/** Where the eye is on the way in, `fly` seconds into the war. */
export function approach(fly: number): V3 {
  const k = Math.min(1, Math.max(0, fly / 60)), a = 0.42 + (0.1 - 0.42) * k * k * (3 - 2 * k), d = 1.17 + (1.012 - 1.17) * k ** 1.25;
  return [-0.035 * (1 - k) * d, Math.cos(a) * d, Math.sin(a) * d];
}

export const PLANET_FS = (SKY: string, TONE: string) => `
in vec2 vUv; out vec4 fragColor; uniform mat4 uInv; uniform vec3 uFrom; uniform vec4 uWorld; uniform float uCity[6];
${SKY}${TONE}
const vec2 CITY[6] = vec2[6](${CITIES.map((c) => `vec2(${Math.sin(c.a).toFixed(4)},${(-Math.cos(c.a)).toFixed(4)})`).join(",")});
float fine(vec2 p, float px){ float s = 0.0, a = 0.5, f = 1.0; for(int i=0;i<6;i++){ s += a*mix(vn(p*f+float(i)*9.1),0.5,clamp(px*f*1.6,0.0,1.0)); a *= 0.52; f *= 2.13; } return s; }
void main(){
  vec4 a = uInv*vec4(vUv*2.0-1.0,1.0,1.0); vec3 d = normalize(a.xyz/a.w), E = uFrom;
  vec3 c = vec3(0.0011,0.0014,0.0022);
  for(int i=0;i<2;i++){ vec3 u = abs(d); vec2 q = (u.y>u.x&&u.y>u.z ? d.xz/u.y : u.x>u.z ? d.yz/u.x+7.0 : d.xy/u.z+19.0)*(i==0?70.0:150.0); float s = h21(floor(q)); c += vec3(0.86,0.92,1.0)*step(i==0?0.990:0.974,s)*smoothstep(0.24,0.0,length(fract(q)-0.5-0.26*(vec2(fract(s*3571.0),fract(s*6173.0))*2.0-1.0)))*(i==0?0.75:0.22)*(0.4+0.6*fract(s*713.0)); }
  float sun = dot(d,uSunA), sun2 = dot(d,uSunB);
  float b = dot(E,d), hh = dot(E,E)-b*b, disc = 1.0-hh, near = sqrt(max(hh,1e-6));
  bool hit = disc>0.0 && b<0.0;
  if(!hit) c += uColA*(smoothstep(0.99925,0.99965,sun)*16.0+pow(max(sun,0.0),900.0)*1.2+pow(max(sun,0.0),40.0)*0.05)+uColB*(smoothstep(0.9997,0.99986,sun2)*14.0+pow(max(sun2,0.0),1200.0));
  // The air at the edge: a thin blue-grey line that burns where the first sun is behind it.
  float limb = b<0.0 ? max(near-1.0,0.0) : length(E)-1.0;
  vec3 out3 = normalize(E+d*max(-b,0.0)); float lit = smoothstep(-0.25,0.35,dot(out3,uSunA)), lit2 = smoothstep(-0.1,0.4,dot(out3,uSunB));
  if(!hit) c += (vec3(0.42,0.60,0.86)*lit*1.5+uColA*0.6*lit*pow(max(sun,0.0),3.0)+vec3(0.35,0.5,0.6)*lit2*0.22)*(exp(-limb*170.0)*0.85+exp(-limb*42.0)*0.16);
  if(hit){
    float t = -b-sqrt(disc); vec3 n = normalize(E+d*t), S = vec3(${STORM.map((v) => v.toFixed(4)).join(",")});
    float px = t*0.0011/max(0.05,-dot(n,d));
    vec3 X = normalize(cross(S,vec3(0.0,0.0,-1.0))), Z = cross(X,S); vec2 w = vec2(dot(n,X),dot(n,Z))*vec2(-1.0,1.0); float r = length(w), an = atan(w.y,w.x);
    float mu = max(-dot(n,d),0.0), day = smoothstep(-0.10,0.22,dot(n,uSunA)), dusk = smoothstep(-0.18,0.0,dot(n,uSunA))*smoothstep(0.22,0.0,dot(n,uSunA)), moonlit = 0.030+0.05*max(dot(n,uSunB),0.0);
    float land = fine(w*3.3+vec2(8.0,3.0),px*3.3), ridge = abs(fine(w*9.0+vec2(1.0,31.0),px*9.0)-0.5), shore = smoothstep(0.50,0.535,land+0.08*smoothstep(0.42,0.1,r));
    vec3 sea = vec3(0.010,0.024,0.026), iron = mix(vec3(0.11,0.075,0.055),vec3(0.20,0.165,0.14),smoothstep(0.5,0.72,land)); iron *= 0.55+0.9*smoothstep(0.0,0.07,ridge);
    vec3 g = mix(sea,iron,shore);
    // Weather: long torn sheets, wound tighter and darker the nearer they are to the storm.
    float torn = fine(w*24.0+4.0,px*24.0), arm = 0.5+0.5*sin(an*5.0+log(r+0.02)*7.5-uWorld.x*0.035+3.6*(torn-0.5));
    float sheet = smoothstep(0.52,0.78,fine(vec2(w.x*5.0+torn*0.5,w.y*9.0)+uWorld.x*0.0016,px*9.0)+0.10*torn);
    float storm = smoothstep(0.30,0.06,r+0.05*(torn-0.5)), ring = exp(-pow((r-0.262-0.025*(torn-0.5))/0.030,2.0))*(0.55+0.7*torn), cl = clamp(max(sheet*(1.0-0.55*storm),max(storm*(0.55+0.55*arm),ring)),0.0,1.0);
    vec3 cloud = mix(vec3(0.62,0.66,0.70),vec3(0.075,0.085,0.105)*(0.6+0.9*arm*torn),storm*0.92); cloud = mix(cloud,vec3(0.80,0.84,0.86),clamp(ring,0.0,1.0));
    float rough2 = vn(w*90.0+uSunA.xz*0.7)-vn(w*90.0);
    vec3 s = mix(g,cloud*(0.85+0.6*rough2*smoothstep(0.02,0.0,px)),cl);
    c = s*(uColA*day*(0.12+0.88*max(dot(n,uSunA),0.0))+uColA*vec3(1.0,0.42,0.18)*dusk*0.35+vec3(0.55,0.72,0.95)*moonlit*(1.0+3.5*ring));
    // The sea holds the second sun in a long smear.
    vec3 R = reflect(d,n); c += uColB*pow(max(dot(R,uSunB),0.0),60.0)*(1.0-shore)*(1.0-cl)*0.5+uColA*pow(max(dot(R,uSunA),0.0),90.0)*(1.0-shore)*(1.0-cl)*0.6;
    // Six pools of orange light, seen through the cloud over them.
    for(int i=0;i<6;i++){
      vec2 q = w-CITY[i]*(0.150+0.02*float(i%3)); float l = length(q); float street = 0.55+0.9*step(0.62,h21(floor(q*620.0+3.0)))*smoothstep(0.02,0.0,px)*smoothstep(0.030,0.0,l);
      c += vec3(1.0,0.45,0.13)*uCity[i]*(exp(-l*l*5200.0)*1.7*street+exp(-l*31.0)*0.16)*(1.0-0.45*cl);
      vec2 e = CITY[i]*(0.150+0.02*float(i%3)); float along = clamp(dot(w,e)/dot(e,e),0.0,1.0), off = length(w-e*along), reach = clamp(uWorld.w*6.0-float(i),0.0,1.0);
      c += vec3(1.0,0.62,0.25)*exp(-off*off*1.6e5)*step(1.0-reach,along)*step(0.001,reach)*1.4;
    }
    c += vec3(1.0,0.72,0.42)*exp(-r*r*9000.0)*uWorld.w*2.0;
    // Lightning has a place, and shows how deep the cloud is there.
    vec2 bolt = vec2(h21(vec2(floor(uWorld.x*2.3),4.0)),h21(vec2(floor(uWorld.x*2.3),9.0)))*0.34-0.17;
    c += vec3(0.62,0.74,1.0)*uWorld.z*storm*exp(-dot(w-bolt,w-bolt)*900.0)*(0.4+torn)*2.2;
    // Air between here and the ground, thicker to the edge.
    float rim = pow(1.0-mu,3.6); c = mix(c,vec3(0.34,0.50,0.72)*(day*1.0+lit2*0.10+0.012)+uColA*0.5*day*pow(max(sun,0.0),3.0),clamp(rim*0.85,0.0,1.0));
  }
  c = mix(c,uHorizon,uWorld.y);
  fragColor = finish(c);
}`;
