import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";

test("walking about the invasion shakes nobody, holds nobody fast and throws nobody", () => {
  const r = spawnSync(process.execPath, ["scripts/dev/sunbound-shakes.ts", "r_shore,r_line,r_crown,ashes", "150"], { encoding: "utf8", timeout: 60000 });
  assert.doesNotMatch(r.stdout, /BAD/, r.stdout);
  assert.equal(r.stdout.match(/^ok/gm)?.length, 4, r.stdout + r.stderr);
});
