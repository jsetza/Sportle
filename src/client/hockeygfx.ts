// Hockey-only passes. Table coordinates are in metres. The 3D world uses six units per metre.
import type { Renderer, RenderHooks, ViewDraw, FrameCtx } from "./renderer.ts";
import type { Game, Body } from "../shared/hockey.ts";
const surface = `
in vec2 aPos; uniform mat4 vp; out vec2 uv;
void main(){ uv=aPos*vec2(1.,.5);gl_Position=vp*vec4(uv.x*6.,0.,uv.y*6.,1.); }`;
const paint = `
in vec2 uv;
uniform vec3 home,away;
uniform float direct,air,ice;
uniform vec4 light[5],hit[8];
uniform vec3 wash;
uniform vec2 target;
out vec4 fragColor;
float aa(float x,float w,float px){return 1.-smoothstep(w-px,w+px,abs(x));}
void main(){
 vec2 a=abs(uv);vec2 corner=max(a-vec2(.92,.42),vec2(0.));
 if(dot(corner,corner)>.0064)discard;
 float px=max(fwidth(uv.x),fwidth(uv.y))*.62;
 vec3 side=mix(home,away,smoothstep(-.24,.24,uv.x));
 vec2 goal=vec2(a.x-1.,a.y);
 float outer=length(goal);
 float edge=min(.5-a.y,1.-a.x);
 vec3 col=vec3(.004,.009,.024)+side*(.011+.06*ice+.12*pow(a.y*2.,5.));
 col+=vec3(.012,.018,.024)*pow(max(0.,cos(uv.x*4.+uv.y*2.)),8.);
 float r=length(uv);
 float marks=aa(r-.173,.003,px)+aa(r-.197,.0012,px)+aa(outer-.242,.003,px)+aa(outer-.266,.0013,px)
 +aa(uv.x,.0028,px)*step(.197,r)+aa(length(a-vec2(.57,.25))-.032,.0024,px);
 float dots=aa(length(a-vec2(.57,.25)),.009,px);
 float rim=aa(edge-.023,.0018,px)*smoothstep(.14,.19,outer);
 vec2 q=uv*48.;
 float grate=1.-smoothstep(.048,.127,length(fract(q+.5)-.5));
 col+=side*(.07*air*grate*(1.-smoothstep(.003,.008,px))+dots+marks*.56+rim*.42);
 // Split loop emblem, drawn in the centre of the ice.
 vec2 emblem=vec2(uv.x+.45*uv.y,uv.y);
 float mark=aa(length(emblem-vec2(0.,sign(uv.y)*.033))-.033,.005,px);
 col+=side*mark*.5;
 col+=side*.44/(1.+1200.*outer*outer);
 col+=side*aa(edge,.009,px)*step(a.y,.13)*step(.9,a.x)*.55;
 // Low has no bloom pass. A soft additive strip on the surface follows the rail.
 if(direct>.5)col+=side*.43*exp(-36.*edge);
 if(target.x>.5)col+=vec3(1.,.64,.05)*aa(uv.y-target.y,.08,px)*smoothstep(.92,.99,uv.x)*3.;
 for(int i=0;i<5;i++){
 vec4 l=light[i]; if(l.x>10.)continue; vec2 d=uv-l.xy; d.x/=1.+l.w*.09;
 vec3 tint=i==0?vec3(.7,.94,1.):mix(home,away,l.z);
 float d2=dot(d,d);
 col+=tint*(.78/(1.+540.*d2)+.24*exp(-220.*dot(d-vec2(0.,.05),d-vec2(0.,.05)))*(.6+uv.y*.66));
 }
 for(int j=0;j<8;j++){
 vec4 h=hit[j];
 if(h.z>=0.&&h.z<.4){
 float dis=length(uv-h.xy);
 col+=mix(home,away,h.w)*(1.-h.z*2.5)*(.48*aa(dis-h.z*.67,.004,px)+1.7*exp(-15.*dis-85.*edge));
 }}
 col+=mix(home,away,wash.z)*max(0.,1.-wash.y/.6)*exp(-12.*abs(abs(uv.x-wash.x)-wash.y*3.5));
 if(direct>.5)col=pow(col/(col+vec3(.7)),vec3(.4545));
 fragColor=vec4(col,1.);
}`;
const ribbonVS = `in vec4 aPos;out float fade;void main(){gl_Position=vec4(aPos.xy,aPos.z,1.);fade=aPos.w;}`;
const ribbonFS = `in float fade;uniform vec3 tint;out vec4 fragColor;void main(){fragColor=vec4(tint*fade*fade,1.);}`;
const sparksVS = `
uniform vec4 hit[8];uniform mat4 vp;uniform vec3 home,away;out vec3 glow;
void main(){
 int j=gl_InstanceID/32; float k=float(gl_InstanceID%32);
 vec4 h=hit[j];float age=h.z;
 if(age<0.||age>.4){gl_Position=vec4(2.,2.,2.,1.);glow=vec3(0.);return;}
 float angle=2.4*k+float(j);vec2 dir=vec2(cos(angle),sin(angle));
 float v=.22+fract(sin(k*14.)*44.)*.72;
 vec2 p=h.xy+dir*age*v;
 vec2 quad=vec2(float(gl_VertexID%2),float(gl_VertexID/2))-.5;
 gl_Position=vp*vec4(p.x*6.,.08+age*(3.-age*7.)*v,p.y*6.,1.);
 gl_Position.xy+=(dir*quad.x*.13+vec2(-dir.y,dir.x)*quad.y*.05)*(1.-age*2.5);
 glow=mix(home,away,h.w)*2.*(1.-age*2.5);
}`;
const sparksFS = `in vec3 glow;out vec4 fragColor;void main(){fragColor=vec4(glow,1.);}`;
export class HockeyGfx implements RenderHooks {
  noReflection = true;
  r: Renderer;
  plate: WebGLProgram;
  strip: WebGLProgram;
  sparks?: WebGLProgram;
  tile: WebGLBuffer;
  trail: WebGLBuffer;
  history = new Float32Array(48);
  ribbon = new Float32Array(24 * 8);
  lights = new Float32Array(20);
  ripples = new Float32Array(32);
  n = 0;
  index = 0;
  speed = 0;
  reduced = false;
  air = 1;
  ice = 0;
  home = [0.03, 0.9, 1];
  away = [1, 0.02, 0.35];
  wash = [0, 1, 0];
  target = [0, 0];
  constructor(r: Renderer) {
    this.r = r;
    const gl = r.gl;
    this.plate = r.program(
      surface,
      r.webgl2 ? paint : paint.replaceAll(/fwidth\(uv\.[xy]\)/g, ".003"),
    );
    this.strip = r.program(ribbonVS, ribbonFS);
    if (r.webgl2) this.sparks = r.program(sparksVS, sparksFS);
    this.tile = gl.createBuffer()!;
    this.trail = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tile);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, 1, 1, 1, -1, -1, 1, -1]),
      gl.STATIC_DRAW,
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trail);
    gl.bufferData(gl.ARRAY_BUFFER, this.ribbon.byteLength, gl.DYNAMIC_DRAW);
  }
  update(g: Game | undefined, p: Body, players: Body[]) {
    this.target[0] = g?.mode === 0 ? 1 : 0;
    this.target[1] = g?.target || 0;
    this.speed = Math.hypot(p.vx, p.vy);
    this.lights.fill(20);
    this.lights[0] = p.x;
    this.lights[1] = p.y;
    this.lights[3] = 0;
    for (let i = 0; i < players.length; i++) {
      const b = players[i],
        off = (i + 1) * 4;
      this.lights[off] = b.x;
      this.lights[off + 1] = b.y;
      this.lights[off + 2] = g?.players[i]?.team ?? i % 2;
      this.lights[off + 3] = Math.hypot(b.vx, b.vy);
    }
    this.ripples.fill(10);
    this.wash[1] = 1;
    if (g && !this.reduced)
      for (let i = 0; i < g.events.length; i++) {
        const h = g.events[i],
          age = g.time - h.time;
        if (h.kind === "goal") {
          this.wash[0] = h.x;
          this.wash[1] = age;
          this.wash[2] = h.team;
        }
        if (h.power < 1) continue;
        this.ripples[4 * i] = h.x;
        this.ripples[4 * i + 1] = h.y;
        this.ripples[4 * i + 2] = age;
        this.ripples[4 * i + 3] = h.team < 0 ? Number(h.x > 0) : h.team;
      }
    this.air =
      g?.phase === "goal" && !this.reduced ? Math.max(0.06, 1 - g.wait * 2) : 1;
    const i = (this.index + 23) % 24;
    // A repeated position (paused, replay frames) would give the ribbon a zero-length segment.
    if (this.n && Math.hypot(p.x - this.history[i * 2], p.y - this.history[i * 2 + 1]) < 1e-4) return;
    if (
      this.n &&
      Math.hypot(p.x - this.history[i * 2], p.y - this.history[i * 2 + 1]) >
        0.45
    )
      this.n = 0;
    this.history[this.index * 2] = p.x;
    this.history[this.index * 2 + 1] = p.y;
    this.index = (this.index + 1) % 24;
    this.n = Math.min(this.n + 1, 24);
  }
  uniforms(program: WebGLProgram, v: ViewDraw) {
    const r = this.r,
      gl = r.gl;
    gl.useProgram(program);
    gl.uniformMatrix4fv(r.u(program, "vp"), false, v.vp);
    gl.uniform3fv(r.u(program, "home"), this.home);
    gl.uniform3fv(r.u(program, "away"), this.away);
    gl.uniform4fv(r.u(program, "hit[0]"), this.ripples);
  }
  opaque(v: ViewDraw, ctx: FrameCtx) {
    const r = this.r,
      gl = r.gl,
      p = this.plate;
    this.uniforms(p, v);
    gl.uniform4fv(r.u(p, "light[0]"), this.lights);
    gl.uniform1f(r.u(p, "air"), this.air);
    gl.uniform1f(r.u(p, "ice"), this.ice);
    gl.uniform1f(r.u(p, "direct"), Number(ctx.direct));
    gl.uniform3fv(r.u(p, "wash"), this.wash);
    gl.uniform2fv(r.u(p, "target"), this.target);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tile);
    for (let i = 1; i < 4; i++) gl.disableVertexAttribArray(i);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  transparent(v: ViewDraw, ctx: FrameCtx) {
    if (this.reduced || this.n < 2) return;
    const r = this.r,
      gl = r.gl,
      m = v.vp,
      p = this.strip;
    let lx = 0,
      ly = 0;
    for (let i = 0; i < this.n; i++) {
      const idx = 2 * ((this.index + 24 - this.n + i) % 24),
        x = this.history[idx] * 6,
        z = this.history[idx + 1] * 6;
      const w = m[3] * x + m[7] * 0.052 + m[11] * z + m[15];
      const u = (m[0] * x + m[4] * 0.052 + m[8] * z + m[12]) / w,
        b = (m[1] * x + m[5] * 0.052 + m[9] * z + m[13]) / w;
      const d = (m[2] * x + m[6] * 0.052 + m[10] * z + m[14]) / w,
        du = (u - lx) * ctx.w,
        dv = (b - ly) * ctx.h;
      const k = i / this.n,
        width = (k * 0.051 * ctx.h * Math.min(1.2, 11 / Math.max(1, w))) / (Math.hypot(du, dv) || 1);
      for (let j = 0; j < 2; j++) {
        const a = i * 8 + j * 4,
          t = j ? 1 : -1;
        this.ribbon[a] = u + (dv * width * t) / ctx.w;
        this.ribbon[a + 1] = b - (du * width * t) / ctx.h;
        this.ribbon[a + 2] = d;
        this.ribbon[a + 3] = k;
      }
      lx = u;
      ly = b;
    }
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (this.speed > 0.15) {
      gl.useProgram(p);
      const k = Math.min(1, this.speed / 7),
        hot = Math.max(0, (this.speed - 7) / 4);
      gl.uniform3f(r.u(p, "tint"), k, 0.85 - 0.78 * k + hot, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trail);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ribbon);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.n * 2);
    }
    if (this.sparks) {
      this.uniforms(this.sparks, v);
      (gl as WebGL2RenderingContext).drawArraysInstanced(
        gl.TRIANGLE_STRIP,
        0,
        4,
        256,
      );
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }
}
