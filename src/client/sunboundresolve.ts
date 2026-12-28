/**
 * SUNBOUND: one sharp picture out of many. Every frame the world is drawn a fraction of a pixel to
 * one side of where it was drawn before, at whatever size the card has time for; here those frames
 * are gathered into a picture of the screen's own size. Each point finds where it was a moment ago
 * from its depth and the camera, so nothing smears when the head turns, and what no longer fits its
 * surroundings (somebody walked past, a light went out) is let go of at once.
 *
 * The gathered picture is kept squeezed into 0..1 (`pack`), so one glaring spark can't outweigh
 * everything round it; the last pass opens it again (`OPEN`). Beside the colour is kept how little is
 * known about a point: one that has only just come into sight has its edges smoothed the older way.
 */
import { qinv, qmul, type Q4, type V3 } from "../shared/sunbound.ts";
import { single } from "./sunboundpose.ts";
import type { Renderer, Target } from "./renderer.ts";

/** GLSL: back from squeezed to light. Shared with the last pass. */
export const OPEN = `vec3 opened(vec3 c){ return c/max(1.0-max(c.r,max(c.g,c.b)),0.0009); }`;
const VS = `
layout(location=0) in vec2 aPos; out vec2 vUv; void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.0,1.0); }`;
const FS = `
in vec2 vUv; out vec4 o; uniform highp sampler2D uSrc, uPast, uDepth; uniform vec2 uIn, uOut, uJit; uniform highp mat4 uInv, uWas, uWasNear; uniform highp vec3 uWent; uniform float uFresh, uNear;
vec3 pack(vec3 c){ c = max(c,vec3(0.0)); return c/(1.0+max(c.r,max(c.g,c.b))); }
vec3 ycc(vec3 c){ return vec3(dot(c,vec3(0.25,0.5,0.25)),dot(c,vec3(0.5,0.0,-0.5)),dot(c,vec3(-0.25,0.5,-0.25))); }
vec3 rgb(vec3 c){ float t = c.x-c.z; return vec3(t+c.y,c.x+c.z,t-c.y); }
// The kept picture, read with a curve instead of a straight blend: read plainly, it would go soft a little more every frame.
vec3 past(vec2 uv){
  vec2 s = uv*uOut, c = floor(s-0.5)+0.5, f = s-c, w0 = f*(-0.5+f*(1.0-0.5*f)), w1 = 1.0+f*f*(-2.5+1.5*f), w2 = f*(0.5+f*(2.0-1.5*f)), w3 = f*f*(-0.5+0.5*f), w12 = w1+w2;
  vec2 a = (c-1.0)/uOut, b = (c+w2/w12)/uOut, d = (c+2.0)/uOut; vec4 r = vec4(0.0);
  r += vec4(texture(uPast,vec2(b.x,a.y)).rgb,1.0)*w12.x*w0.y; r += vec4(texture(uPast,vec2(a.x,b.y)).rgb,1.0)*w0.x*w12.y; r += vec4(texture(uPast,b).rgb,1.0)*w12.x*w12.y;
  r += vec4(texture(uPast,vec2(d.x,b.y)).rgb,1.0)*w3.x*w12.y; r += vec4(texture(uPast,vec2(b.x,d.y)).rgb,1.0)*w12.x*w3.y; return max(r.rgb/r.a,vec3(0.0));
}
void main(){
  vec2 p = vUv*uIn, ratio = uOut/uIn; ivec2 i = ivec2(floor(p+uJit)), top = ivec2(uIn)-1; float k = 2.29*ratio.x*ratio.x;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0), fine = vec3(0.0), wide = vec3(0.0); float wf = 0.0, ww = 0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    ivec2 q = clamp(i+ivec2(x,y),ivec2(0),top); vec3 c = ycc(pack(texelFetch(uSrc,q,0).rgb)); vec2 d = vec2(i+ivec2(x,y))+0.5-uJit-p; float l = dot(d,d), a = exp(-k*l), b = exp(-1.9*l);
    m1 += c; m2 += c*c; fine += c*a; wf += a; wide += c*b; ww += b;
  }
  m1 /= 9.0; vec3 dev = sqrt(max(m2/9.0-m1*m1,vec3(0.0))); wide /= ww; fine = wf>1e-4 ? fine/wf : wide;
  // Of what is about here, the nearest thing says where this point was: so an edge travels with the thing it is the edge of.
  float z = texelFetch(uDepth,clamp(i,ivec2(0),top),0).r; vec2 off = vec2(0.0);
  for(int n=0;n<4;n++){ ivec2 e = n<2 ? ivec2(n*4-2,0) : ivec2(0,n*4-10); e /= 2; float t = texelFetch(uDepth,clamp(i+e,ivec2(0),top),0).r; if(t<z){ z = t; off = vec2(e)/uIn; } }
  vec2 was = vUv; bool hand = z<0.0401;
  if(!hand){
    vec4 w = uInv*vec4((vUv+off)*2.0-1.0,(z-0.04)/0.96*2.0-1.0,1.0); vec3 at = w.xyz/w.w; vec4 c = dot(at,at)<uNear*uNear ? uWasNear*vec4(at,1.0) : uWas*vec4(at+uWent,1.0);
    was = c.w>0.0 ? c.xy/c.w*0.5+0.5-off : vec2(-1.0);
  }
  bool gone = uFresh>0.5 || any(lessThan(was,vec2(0.0))) || any(greaterThan(was,vec2(1.0)));
  if(gone){ o = vec4(rgb(wide),1.0); return; }
  float unsure = texture(uPast,was).a;
  float moved = length((was-vUv)*uOut);
  vec3 h = ycc(past(was)), lo = m1-dev*mix(1.35,1.0,min(1.0,moved)), hi = m1+dev*mix(1.35,1.0,min(1.0,moved));
  // Pulled in along the line to the middle, not a colour at a time: that would tint it.
  vec3 mid = (lo+hi)*0.5, ext = (hi-lo)*0.5+1e-4, v = h-mid, u = abs(v/ext); float far = max(u.x,max(u.y,u.z)); if(far>1.0) h = mid+v/far;
  // Where what was kept does not fit, there is only this one frame: then its smooth reading, and the last pass sees to the edge.
  float lost = smoothstep(1.3,3.5,far); unsure = max(lost,unsure*0.8); fine = mix(fine,wide,max(lost,unsure*0.7)); wf = mix(wf,1.0,lost);
  float a = lost*0.45+(hand ? 0.2 : mix(0.075,0.13,min(1.0,moved*0.1)))*clamp(wf*1.15,0.12,1.0);
  // The brighter of two counts for less, so points of light don't boil.
  float wa = a/(1.0+fine.x), wb = (1.0-a)/(1.0+h.x);
  o = vec4(max(rgb((fine*wa+h*wb)/(wa+wb)),vec3(0.0)),unsure);
}`;

/** Sixteen places inside a pixel, spread evenly in whatever order they are cut short. */
const halton = (i: number, b: number) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) (f /= b), (r += f * (i % b)); return r; };
const STEPS: readonly (readonly [number, number])[] = Array.from({ length: 32 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
const mul = (a: number[], b: number[]) => { const o = new Array<number>(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
/** Shift everything a view shows by part of a pixel. */
export function nudged(vp: readonly number[], x: number, y: number): number[] {
  const o = [...vp];
  for (let c = 0; c < 4; c++) (o[c * 4] += x * vp[c * 4 + 3]), (o[c * 4 + 1] += y * vp[c * 4 + 3]);
  return o;
}
/** What moves with the eye (a cabin, a sled): out to how far, and how it is turned. */
export type Carry = { r: number; q: Q4 };
type Carried = { r: number; back: number[] };

export class Resolve {
  private prog: WebGLProgram;
  private kept: Target[] = [];
  private crisp: Target | null = null;
  private n = 0;
  private fresh = true;
  private was: { vp: number[]; eye: V3 } | null = null;
  private now: { vp: number[]; eye: V3; inv: number[]; carried: Carried | null } | null = null;
  private jit: [number, number] = [0, 0];
  private carry: Carry | null = null;
  private r: Renderer;
  private quad: () => void;
  constructor(r: Renderer, quad: () => void) {
    this.r = r;
    this.quad = quad;
    this.prog = r.program(VS, FS);
  }
  /** Nothing that was seen before counts any more: another place, another camera. */
  forget() {
    this.fresh = true;
  }
  /** Where in the pixel this frame is drawn. The views come back shifted by it. */
  aim(vp: number[], hand: number[], inv: number[], eye: V3, w: number, h: number, carry: Carry | null): { vp: number[]; hand: number[]; inv: number[] } {
    const s = STEPS[this.n % STEPS.length];
    this.jit = [s[0], s[1]];
    if (this.now && Math.hypot(eye[0] - this.now.eye[0], eye[1] - this.now.eye[1], eye[2] - this.now.eye[2]) > 9) this.fresh = true;
    const carried = carry && { r: carry.r, back: [...single(this.carry ? qmul(this.carry.q, qinv(carry.q)) : [0, 0, 0, 1], [0, 0, 0])] };
    this.carry = carry && { r: carry.r, q: [...carry.q] };
    this.was = this.now;
    this.now = { vp: [...vp], eye: [...eye], inv, carried };
    const x = (2 * s[0]) / w, y = (2 * s[1]) / h;
    const back = [...inv];
    for (let i = 0; i < 4; i++) back[12 + i] -= x * inv[i] + y * inv[4 + i];
    return { vp: nudged(vp, x, y), hand: nudged(hand, x, y), inv: back };
  }
  /** Gather the frame just drawn. `depth`: its depth where a shader can read it. */
  run(from: Target, depth: WebGLTexture, out: readonly [number, number]): { tex: WebGLTexture; w: number; h: number; ldr: Target } {
    const r = this.r, gl = r.gl as WebGL2RenderingContext, [w, h] = out;
    if (!this.crisp || this.crisp.w !== w || this.crisp.h !== h) {
      this.drop();
      this.kept = [r.target(w, h, true, false), r.target(w, h, true, false)];
      this.crisp = r.target(w, h, false, false);
      this.fresh = true;
    }
    const to = this.kept[this.n & 1], past = this.kept[(this.n + 1) & 1], now = this.now!, was = this.was ?? now, p = this.prog;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    [[from.tex, "uSrc"], [past.tex, "uPast"], [depth, "uDepth"]].forEach(([t, name], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t as WebGLTexture);
      gl.uniform1i(r.u(p, name as string), i);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(r.u(p, "uIn"), from.w, from.h);
    gl.uniform2f(r.u(p, "uOut"), w, h);
    gl.uniform2f(r.u(p, "uJit"), this.jit[0], this.jit[1]);
    gl.uniformMatrix4fv(r.u(p, "uInv"), false, now.inv);
    gl.uniformMatrix4fv(r.u(p, "uWas"), false, was.vp);
    gl.uniformMatrix4fv(r.u(p, "uWasNear"), false, now.carried ? mul(was.vp, now.carried.back) : was.vp);
    gl.uniform1f(r.u(p, "uNear"), now.carried?.r ?? 0);
    gl.uniform3f(r.u(p, "uWent"), now.eye[0] - was.eye[0], now.eye[1] - was.eye[1], now.eye[2] - was.eye[2]);
    gl.uniform1f(r.u(p, "uFresh"), this.fresh ? 1 : 0);
    this.quad();
    this.fresh = false;
    this.n++;
    return { tex: to.tex, w, h, ldr: this.crisp };
  }
  drop() {
    const gl = this.r.gl;
    for (const t of [...this.kept, ...(this.crisp ? [this.crisp] : [])]) gl.deleteFramebuffer(t.fb), gl.deleteTexture(t.tex);
    this.kept = [];
    this.crisp = null;
  }
}
