/**
 * The game's own files (pages, code, styles, pictures) as browsers get them. A page is some 150
 * small modules, and the server may sit behind a slow or patchy line, so:
 * - every address carries `?v=` and the build's fingerprint. That address never changes its
 *   content, so browsers and a CDN may keep it for good; after a deploy the addresses are new;
 * - a page names all the modules it will need, so they are asked for at once instead of one layer
 *   of imports after another;
 * - a built server keeps the files in memory, compressed.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { posix, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const TEXT = /\.(ts|js|html|css)$/;
const KEPT = /\.(js|html|css|jpg)$/;
/** An address of ours in quotes or brackets, in a page, a style or an import. */
const OURS = /(['"(])((?:\.{1,2})?\/[\w./-]+\.(?:js|css|jpg))(['")])/g;
const STATIC_IMPORT = /(?:\bfrom|\bimport)\s*['"](\.{1,2}\/[\w./-]+\.js)['"]/g;

/** `from "./a.ts"` and `import("./a.ts")` as a browser needs them. scripts/build.mjs does the same. */
export const toBrowser = (ts: string) =>
  stripTypeScriptTypes(ts).replaceAll(/(\bfrom\s+|\bimport\s*\(\s*)(['"][^'"]+)\.ts(['"])/g, "$1$2.js$3");

export const stamp = (text: string, version: string) => text.replaceAll(OURS, `$1$2?v=${version}$3`);

/** Every module that `entry` (an address like "/kart.js") needs before it can run, itself first. */
export function modulesOf(entry: string, read: (address: string) => string | null): string[] {
  const seen = new Set([entry]);
  for (const at of seen) {
    const code = read(at);
    if (code === null) {
      seen.delete(at); // not one of our files: a line in a comment, say
      continue;
    }
    for (const m of code.matchAll(STATIC_IMPORT)) {
      // Pages' code is served from "/", the shared code from "/shared/": "../shared/x.js" from "/a.js" is "/shared/x.js".
      seen.add(posix.resolve(posix.dirname(at), m[1]));
    }
  }
  return [...seen];
}

const br = promisify(brotliCompress),
  gz = promisify(gzip);
export interface Asset {
  body: Buffer;
  br?: Buffer;
  gzip?: Buffer;
}

export class Assets {
  readonly version: string;
  private client: string;
  private shared: string;
  private built: boolean;
  /** Built server: each file as it is on disk, by address. */
  private raw = new Map<string, Buffer>();
  private ready = new Map<string, Asset>();
  constructor(client: string, shared: string, built: boolean) {
    this.client = client;
    this.shared = shared;
    this.built = built;
    if (!built) {
      this.version = Date.now().toString(36);
      return;
    }
    const hash = createHash("sha256");
    for (const [dir, at] of [[client, "/"], [shared, "/shared/"]] as const)
      for (const f of (readdirSync(dir) as string[]).filter((n) => KEPT.test(n)).sort()) {
        const data = readFileSync(resolve(dir, f));
        this.raw.set(at + f, data);
        hash.update(at + f + "\0").update(data).update("\0");
      }
    this.version = hash.digest("hex").slice(0, 12);
  }
  private address(file: string) {
    const inShared = file.startsWith(this.shared + sep);
    return (inShared ? "/shared/" : "/") + relative(inShared ? this.shared : this.client, file).split(sep).join("/");
  }
  private source = (address: string): string | null => {
    const kept = this.raw.get(address);
    if (kept) return kept.toString();
    if (this.built) return null;
    const file = address.startsWith("/shared/") ? resolve(this.shared, address.slice(8)) : resolve(this.client, address.slice(1));
    try {
      return toBrowser(readFileSync(file.replace(/\.js$/, ".ts"), "utf8"));
    } catch {
      return null;
    }
  };
  private finish(file: string, data: Buffer): Buffer {
    if (!TEXT.test(file)) return data;
    let text = data.toString();
    if (file.endsWith(".ts")) text = toBrowser(text);
    if (file.endsWith(".html"))
      text = text.replace("</head>", () => {
        const entries = [...text.matchAll(/<script type="module" src="(\/[\w./-]+\.js)"/g)].map((m) => m[1]);
        const all = new Set(entries.flatMap((e) => modulesOf(e, this.source)));
        return [...all].map((a) => `<link rel="modulepreload" href="${a}" />`).join("\n") + "\n</head>";
      });
    return Buffer.from(stamp(text, this.version));
  }
  /** A file as it is sent; null when a built server has no such file in memory (sound is read from disk). */
  async get(file: string): Promise<Asset | null> {
    if (!this.built) return { body: this.finish(file, await readFile(file)) };
    const address = this.address(file),
      had = this.ready.get(address);
    if (had) return had;
    const raw = this.raw.get(address);
    if (!raw) return null;
    const a: Asset = { body: this.finish(file, raw) };
    this.ready.set(address, a);
    return a;
  }
  /** Compress everything in the background, a few files at a time; until then they go as they are. */
  async compress() {
    const todo = [...this.raw.keys()].filter((a) => TEXT.test(a));
    const work = async () => {
      for (let at = todo.pop(); at; at = todo.pop()) {
        const file = at.startsWith("/shared/") ? resolve(this.shared, at.slice(8)) : resolve(this.client, at.slice(1));
        const a = (await this.get(file))!;
        a.gzip = await gz(a.body, { level: 9 });
        a.br = await br(a.body, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: a.body.length } });
      }
    };
    await Promise.all([work(), work()]);
  }
}

/** The smallest form a browser says it takes. */
export function pick(a: Asset, accept: string): { body: Buffer; encoding: "br" | "gzip" | null } {
  const takes = (n: string) => accept.split(",").some((p) => p.trim().split(";")[0] === n && !/;\s*q=0(\.0*)?\s*$/.test(p));
  if (a.br && takes("br")) return { body: a.br, encoding: "br" };
  if (a.gzip && takes("gzip")) return { body: a.gzip, encoding: "gzip" };
  return { body: a.body, encoding: null };
}
