/**
 * Sky Glide world builder, run in a Web Worker so loading a course never freezes the screen:
 * builds the course's block world, bakes its light, then meshes chunks nearest the camera first
 * and posts each one as soon as it is ready (buffers are transferred, not copied).
 *
 * Messages in: { type: "build", gen, id, near: [x, z] } and { type: "near", gen, near }.
 * Messages out: { type: "light", gen, sky, water } once, then { type: "chunk", gen, mesh } per
 * chunk, then { type: "done", gen, ms }.
 */
import { COURSES, NX, NZ, OX, OZ, B, course } from "../shared/glide.ts";
import { CHUNK, bakeLight, meshChunk, outerFor, waterMap } from "./glidemesh.ts";
import type { LightField } from "./glidemesh.ts";

type Job = { gen: number; id: string; near: [number, number]; todo: [number, number][]; light: LightField; cells: Uint8Array; edge: number; sea: boolean; t0: number };
let job: Job | null = null;
const post = (m: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);
self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.type === "build") {
    const t0 = performance.now();
    const c = course(m.id);
    sent.add(m.id);
    const light = bakeLight(c.world.cells);
    const water = waterMap(c.world.cells);
    const o = outerFor(c.def);
    // The sky light is copied (the worker keeps meshing with it).
    post({ type: "light", gen: m.gen, sky: light.sky.slice(), water }, [water.buffer]);
    const todo: [number, number][] = [];
    for (let z = 0; z < NZ / CHUNK; z++) for (let x = 0; x < NX / CHUNK; x++) todo.push([x, z]);
    job = { gen: m.gen, id: m.id, near: m.near, todo, light, cells: c.world.cells, edge: o.y, sea: o.water, t0 };
    setTimeout(step, 0);
  } else if (m.type === "near" && job && m.gen === job.gen) job.near = m.near;
};
function step() {
  const j = job;
  if (!j || !j.todo.length) return;
  // A few chunks per turn, nearest to the camera first; then yield for new messages.
  const t = performance.now();
  while (j.todo.length && performance.now() - t < 12) {
    let bi = 0,
      bd = Infinity;
    j.todo.forEach((q, i) => {
      const d = (OX + (q[0] + 0.5) * CHUNK * B - j.near[0]) ** 2 + (OZ + (q[1] + 0.5) * CHUNK * B - j.near[1]) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    const [cx, cz] = j.todo.splice(bi, 1)[0];
    const mesh = meshChunk(j.cells, j.light, cx, cz, j.edge, j.sea);
    if (mesh) post({ type: "chunk", gen: j.gen, mesh }, [mesh.solid, mesh.water, mesh.falls]);
    else post({ type: "chunk", gen: j.gen, mesh: null });
  }
  if (j.todo.length) setTimeout(step, 0);
  else {
    post({ type: "done", gen: j.gen, ms: performance.now() - j.t0 });
    setTimeout(prefetch, 50);
  }
}
/**
 * Once the current course is up, build the other courses' worlds here too and hand each one to
 * the page (a copy, transferred), so a later course change never builds a world on the main thread.
 */
const sent = new Set<string>();
function prefetch() {
  if (job && job.todo.length) return; // busy meshing: try again when that's done
  const next = COURSES.find((d) => !sent.has(d.id));
  if (!next) return;
  sent.add(next.id);
  const c = course(next.id);
  const cells = c.world.cells.slice();
  post({ type: "world", id: next.id, cells, feat: c.features }, [cells.buffer]);
  setTimeout(prefetch, 30);
}
