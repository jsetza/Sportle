// Conservative vertical bounds for the dock, ice holes and pads at every wave phase.
import { spots, wave, surface as s } from "../../src/shared/fishing.ts";
import assert from "node:assert/strict";
for (const [i, name] of spots.entries()) {
  const floor = i === 3 ? s.iceY - s.iceRadiusY : s.dockY - s.dockThickness / 2;
  const gap =
    Math.min(floor, i === 0 ? s.padY - s.padRadiusY : Infinity) - wave(i);
  console.log(name, gap.toFixed(3), "m minimum surface clearance");
  assert.ok(gap > 0.005);
}
