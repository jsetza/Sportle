import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { Assets, modulesOf, pick, toBrowser } from "../src/server/assets.ts";

async function site(kart = 'import { b } from "./b.js";\nimport "../shared/c.js";\nconst later = () => import("./late.js");\n') {
  const dir = await mkdtemp(join(tmpdir(), "sportle-assets-"));
  await mkdir(join(dir, "client"));
  await mkdir(join(dir, "shared"));
  const put = (f: string, s: string) => writeFile(join(dir, f), s);
  await put("client/kart.js", kart);
  await put("client/b.js", 'export { d as b } from "../shared/d.js"; // from "./gone.js"\n');
  await put("client/late.js", "export const late = 1;\n");
  await put("shared/c.js", 'import { d } from "./d.js";\n');
  await put("shared/d.js", "export const d = 1;\n");
  await put("client/kart.html", '<html><head><link rel="stylesheet" href="/style.css" /></head><body><script type="module" src="/kart.js"></script></body></html>');
  await put("client/style.css", "body { color: red }\n");
  return { a: new Assets(join(dir, "client"), join(dir, "shared"), true), at: (f: string) => join(dir, f) };
}

test("a page names every module it needs, and none that is only wanted later", async () => {
  const { a, at } = await site();
  const html = (await a.get(at("client/kart.html")))!.body.toString();
  const named = [...html.matchAll(/modulepreload" href="([^"?]+)\?v=([^"]+)"/g)];
  assert.deepEqual(named.map((m) => m[1]).sort(), ["/b.js", "/kart.js", "/shared/c.js", "/shared/d.js"]);
  assert.ok(named.every((m) => m[2] === a.version));
  assert.ok(html.includes(`/style.css?v=${a.version}"`));
  // The addresses in the code are the ones that were named, or a browser would fetch each file twice.
  const kart = (await a.get(at("client/kart.js")))!.body.toString();
  assert.ok(kart.includes(`"./b.js?v=${a.version}"`) && kart.includes(`import("./late.js?v=${a.version}")`));
});

test("the fingerprint is the build's: the same files keep it, a changed file changes it", async () => {
  const one = await site(),
    two = await site(),
    other = await site("export {};\n");
  assert.equal(one.a.version, two.a.version);
  assert.notEqual(one.a.version, other.a.version);
});

test("compressed files are the same files, and only for browsers that take them", async () => {
  const { a, at } = await site();
  await a.compress();
  const f = (await a.get(at("client/kart.js")))!;
  assert.deepEqual(brotliDecompressSync(pick(f, "gzip, deflate, br").body), f.body);
  assert.deepEqual(gunzipSync(pick(f, "gzip").body), f.body);
  assert.equal(pick(f, "").encoding, null);
  assert.equal(pick(f, "br;q=0, identity").encoding, null);
});

test("every import in Sportle's own code reaches a file, whichever way it is written", async () => {
  const src = resolve(import.meta.dirname, "../src");
  const { readFileSync, existsSync, readdirSync } = await import("node:fs");
  const disk = (address: string) => join(src, address.startsWith("/shared/") ? address : "client" + address).replace(/\.js$/, ".ts");
  for (const page of readdirSync(join(src, "client")).filter((f) => f.endsWith(".html"))) {
    const entry = /<script type="module" src="([^"]+)"/.exec(readFileSync(join(src, "client", page), "utf8"))![1];
    const needs = modulesOf(entry, (a) => (existsSync(disk(a)) ? toBrowser(readFileSync(disk(a), "utf8")) : null));
    assert.ok(needs.length > 5, page);
  }
  const hub = toBrowser(readFileSync(join(src, "client/hub.ts"), "utf8"));
  const late = [...hub.matchAll(/import\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(late.length > 15);
  for (const f of late) assert.ok(f.endsWith(".js") && existsSync(disk(f.replace(/^\.\.?/, ""))), f);
});
