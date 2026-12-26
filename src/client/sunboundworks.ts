/** The workshop: builds models by name in a worker, so the page never stops to do it. */
import { makeModel } from "./sunboundmake.ts";
const self2 = globalThis as unknown as { onmessage: ((e: { data: string }) => void) | null; postMessage(m: unknown, move?: Transferable[]): void };
self2.onmessage = (e) => {
  try {
    const data = makeModel(e.data);
    let r = 0;
    for (let i = 0; i < data.length; i += 14) r = Math.max(r, data[i] ** 2 + data[i + 1] ** 2 + data[i + 2] ** 2);
    self2.postMessage({ name: e.data, data, r: Math.sqrt(r) }, [data.buffer as ArrayBuffer]);
  } catch {
    self2.postMessage({ name: e.data, data: null, r: 0 });
  }
};
