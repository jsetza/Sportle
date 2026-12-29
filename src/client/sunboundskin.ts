/**
 * SUNBOUND: what surfaces are made of, up close. Eight pictures of a material, each a square that
 * repeats, painted by the card once when the game starts (nothing is downloaded): which way the
 * surface leans (red, green), how light it is (blue) and how rough (alpha). They are kept in every
 * size down to one pixel, so a wall far off or seen from the side is read at the size it is seen:
 * sharp near the eye, calm in the distance, and never a pattern finer than a pixel.
 */
import type { Renderer } from "./renderer.ts";

/** Metres each square covers. In order: stone, ground, metal, cloth, leather, rock, sand, plaster. */
const ACROSS = [2.4, 3.2, 1.5, 0.34, 0.6, 5, 2.6, 1.8];
const VS = `
layout(location=0) in vec2 aPos; out vec2 vUv; void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0.0,1.0); }`;
const FS = `
precision highp float; precision highp int;
in vec2 vUv; out vec4 o; uniform int uLayer; uniform float uSide, uAcross;
uint mixed(uint x){ x ^= x>>16; x *= 0x7feb352du; x ^= x>>15; x *= 0x846ca68bu; x ^= x>>16; return x; }
vec2 h2(ivec2 i, int n){ i = ((i%n)+n)%n; uint a = mixed(uint(i.x)+uint(i.y)*7919u+uint(uLayer)*104729u+uint(n)*31u), b = mixed(a+77u); return vec2(float(a&0xffffu),float(b&0xffffu))/65535.0; }
// Smooth noise that meets itself after n cells, about -0.7..0.7.
float g(vec2 p, int n){
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f*f*f*(f*(f*6.0-15.0)+10.0);
  float a = dot(h2(i,n)*2.0-1.0,f), b = dot(h2(i+ivec2(1,0),n)*2.0-1.0,f-vec2(1,0)), c = dot(h2(i+ivec2(0,1),n)*2.0-1.0,f-vec2(0,1)), d = dot(h2(i+ivec2(1,1),n)*2.0-1.0,f-vec2(1,1));
  return mix(mix(a,b,u.x),mix(c,d,u.x),u.y)*1.4; }
float cloud(vec2 uv, int n, int turns){ float s = 0.0, a = 0.5; for(int k=0;k<turns;k++){ s += a*g(uv*float(n),n); n *= 2; a *= 0.5; } return s; }
// Distance to the nearest of scattered points and to the edge between two of them, and which it was.
vec3 cells(vec2 uv, int n, out vec2 id){
  vec2 p = uv*float(n); ivec2 i = ivec2(floor(p)); vec2 f = fract(p), best = vec2(0.0); float d1 = 9.0, d2 = 9.0; id = vec2(0.0);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 h = h2(i+ivec2(x,y),n), r = vec2(x,y)+0.15+0.7*h-f; float d = dot(r,r); if(d<d1){ d2 = d1; d1 = d; id = h2(i+ivec2(x,y)+ivec2(n/2),n); best = r; } else if(d<d2) d2 = d; }
  return vec3(sqrt(d1),sqrt(d2)-sqrt(d1),best.x); }
// How high (m), how light (1 is as painted), how rough (0 as painted).
vec3 at(vec2 uv){
  vec2 id; float h = 0.0, l = 1.0, r = 0.0, big = cloud(uv,3,5);
  if(uLayer==0){ // dressed stone: tooled flat, a few chips and pits, hairline cracks
    float skin = cloud(uv,12,6); vec2 far = uv+0.05*vec2(cloud(uv,5,4),cloud(uv.yx,5,4)); vec3 pits = cells(far,34,id); float rp = 0.05+0.26*id.y*id.y*id.y, pit = smoothstep(rp,rp*0.4,pits.x)*step(0.55,id.x)*smoothstep(-0.05,0.20,g(uv*4.0+1.0,4));
    vec3 br = cells(uv+0.02*vec2(cloud(uv,6,3),cloud(uv.yx,6,3)),3,id); float crack = smoothstep(0.016,0.0,br.y)*smoothstep(0.02,0.22,big+0.10);
    float tool = g(vec2(uv.x*96.0+uv.y*32.0,uv.y*32.0),32)*smoothstep(-0.1,0.3,g(uv*5.0,5));
    h = 0.0050*big+0.0030*skin+0.0005*tool-0.0030*pit-0.0035*crack; l = 1.0+0.22*big+0.12*skin-0.20*pit-0.42*crack; r = 0.10*skin+0.12*pit;
  } else if(uLayer==1){ // trodden wet ground: lumps, grit pressed in, small stones
    float lump = cloud(uv,5,6), clod = 1.0-abs(cloud(uv,9,4))*2.6; vec2 bent = uv+0.022*vec2(cloud(uv,11,3),cloud(uv.yx,11,3)); vec3 a = cells(bent,13,id); float ra = 0.10+0.22*id.y*id.y, sa = step(0.80,id.x)*smoothstep(ra,ra*0.72,a.x); float ta = fract(id.y*7.0);
    vec3 b = cells(bent+0.37,42,id); float rb = 0.10+0.20*id.y, sb = step(0.72,id.x)*smoothstep(rb,rb*0.6,b.x); float tb = fract(id.y*7.0), grit = cloud(uv,48,4);
    h = 0.017*lump+0.004*clod+0.0050*sa*(1.0+0.6*cloud(uv,30,3))+0.0022*sb+0.0016*grit; l = 0.92+0.34*lump+0.10*clod+0.14*grit; l = mix(l,0.72+0.62*ta+0.2*grit,sa*0.85); l = mix(l,0.70+0.66*tb,sb*0.6); r = 0.16*lump+0.24*sa+0.16*sb;
  } else if(uLayer==2){ // plate: rolled flat, dented a little, long scratches, dirt in the low places
    float dent = cloud(uv,4,3), film = cloud(uv,7,6), s1 = pow(max(1.0-abs(g(vec2(uv.x*6.0+uv.y*2.0,uv.y*150.0+uv.x*8.0),2)),0.0),26.0)*smoothstep(0.05,0.35,g(uv*7.0,7)), s2 = pow(max(1.0-abs(g(vec2(uv.x*120.0-uv.y*8.0,uv.y*4.0),4)),0.0),30.0)*smoothstep(0.1,0.4,g(uv*6.0+3.0,6));
    h = 0.0030*dent+0.0004*film-0.0003*(s1+s2); l = 1.0+0.16*film+0.10*dent+0.10*(s1+s2); r = 0.34*film+0.10*dent-0.10*(s1+s2);
  } else if(uLayer==3){ // cloth: threads over and under, worn thin in places
    vec2 t = uv*64.0; float over = mod(floor(t.x)+floor(t.y),2.0), a = sin(fract(t.x)*3.14159), b = sin(fract(t.y)*3.14159), th = mix(a*(0.6+0.4*b),b*(0.6+0.4*a),over);
    h = 0.00045*th+0.0010*big; l = 0.90+0.16*th+0.16*big; r = 0.05*big;
  } else if(uLayer==4){ // leather: fine wrinkled cells, soft creases
    vec3 c = cells(uv+0.012*vec2(cloud(uv,8,3),cloud(uv.yx,8,3)),44,id); float grain = smoothstep(0.0,0.22,c.y), fold = 1.0-smoothstep(0.0,0.10,abs(cloud(uv,4,4)));
    h = 0.00055*grain-0.0016*fold+0.0012*big; l = 0.93+0.07*grain-0.16*fold+0.24*big; r = -0.10*grain+0.20*big+0.08*fold;
  } else if(uLayer==5){ // living rock: broken faces, one behind another
    vec3 c = cells(uv+0.05*vec2(cloud(uv,4,4),cloud(uv.yx,4,4)),5,id); float face = id.x, edge = smoothstep(0.0,0.10,c.y); vec3 d = cells(uv+0.03*vec2(cloud(uv,7,3),cloud(uv.yx,7,3)),14,id);
    h = 0.030*face*edge+0.030*big+0.010*id.x*smoothstep(0.0,0.14,d.y)+0.006*cloud(uv,20,4); l = 0.86+0.14*edge+0.30*big+0.10*smoothstep(0.0,0.14,d.y)*id.x+0.10*cloud(uv,20,4); r = 0.10*big;
  } else if(uLayer==6){ // sand: even, with a grain you see only at your feet, and a chip here and there
    float fine = cloud(uv,64,4), soft = cloud(uv,6,4); vec3 c = cells(uv,20,id); float rc = 0.08+0.14*id.y, s = step(0.86,id.x)*smoothstep(rc,rc*0.4,c.x);
    h = 0.0016*fine+0.006*soft+0.0060*s; l = 1.0+0.13*fine+0.16*soft; l = mix(l,0.55+0.7*id.y,s*0.8); r = 0.0;
  } else { // plaster, paint, packed earth
    float skin = cloud(uv,10,6), flake = smoothstep(0.16,0.20,cloud(uv,5,5)+0.02*skin); h = 0.0024*big+0.0015*skin-0.0012*flake; l = 1.0+0.18*big+0.10*skin-0.13*flake; r = 0.12*skin+0.08*flake;
  }
  return vec3(h,l,r); }
void main(){
  float e = 1.0/uSide, m = uAcross*e; vec3 c = at(vUv); float x = at(vUv+vec2(e,0.0)).x-at(vUv-vec2(e,0.0)).x, y = at(vUv+vec2(0.0,e)).x-at(vUv-vec2(0.0,e)).x;
  // Slopes up to 1 in 1, squeezed so the gentle ones keep their fineness.
  vec2 s = vec2(x,y)/(2.0*m); s = clamp(s,-1.0,1.0); s = sign(s)*sqrt(abs(s));
  o = vec4(s*0.5+0.5,clamp(c.y*0.5,0.0,1.0),clamp(c.z+0.5,0.0,1.0));
}`;
/** GLSL: read one. `skin(q, layer)`: q in metres on the surface. Slope in xy, lightness in z (1 as painted), roughness to add in w. */
export const SKIN_GLSL = `
uniform highp sampler2DArray uSkin;
const float ACROSS[8] = float[8](${ACROSS.map((a) => (1 / a).toFixed(5)).join(",")});
vec4 skin(vec2 q, int k){ vec4 t = texture(uSkin,vec3(q*ACROSS[k],float(k))); vec2 s = t.xy*2.0-1.0; return vec4(s*abs(s),t.z*2.0,t.w-0.5); }
// How steeply smoothstep(a,b,x) climbs at x.
float climb(float a, float b, float x){ float t = clamp((x-a)/(b-a),0.0,1.0); return 6.0*t*(1.0-t)/(b-a); }
// Lean a surface by a slope along q, whatever way q lies on it: from how both change across the picture, which over one triangle they do evenly.
vec3 leant(vec3 N, vec3 p, vec2 q, vec2 slope){
  vec3 a = dFdx(p), b = dFdy(p), u = cross(b,N), v = cross(N,a); vec2 x = dFdx(q), y = dFdy(q); float d = dot(a,u); if(abs(d)<1e-12) return N;
  vec3 g = (u*(slope.x*x.x+slope.y*x.y)+v*(slope.x*y.x+slope.y*y.y))/d; return normalize(N-g); }
`;
/** Paint them. Takes the card a few thousandths of a second. */
export function paintSkins(r: Renderer, quad: () => void): WebGLTexture {
  const gl = r.gl as WebGL2RenderingContext, tex = gl.createTexture()!, fb = gl.createFramebuffer()!, p = r.program(VS, FS), n = ACROSS.length,
    // Pixels along one side. Without a graphics card the page paints them itself, and small ones will do.
    e = gl.getExtension("WEBGL_debug_renderer_info"), side = /swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER))) ? 256 : 1024;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(side) + 1, gl.RGBA8, side, side, n);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.viewport(0, 0, side, side);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.useProgram(p);
  gl.uniform1f(r.u(p, "uSide"), side);
  for (let i = 0; i < n; i++) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, i);
    gl.uniform1i(r.u(p, "uLayer"), i);
    gl.uniform1f(r.u(p, "uAcross"), ACROSS[i]);
    quad();
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
  // Read along the slant of a floor, not as a blur round one point of it.
  const a = gl.getExtension("EXT_texture_filter_anisotropic");
  if (a) gl.texParameterf(gl.TEXTURE_2D_ARRAY, a.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
  return tex;
}
