// Test-only synthetic katana for SUNBOUND. Builds deviceorientation angles for a phone held in a
// given way and plays compact hand movements. Used by tests/sunbound-blade.test.ts and the
// browser smoke; never imported by the game.
const R = 180 / Math.PI;
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const about = (axis, deg) => {
  const l = Math.hypot(...axis),
    s = Math.sin(deg / R / 2);
  return [(axis[0] / l) * s, (axis[1] / l) * s, (axis[2] / l) * s, Math.cos(deg / R / 2)];
};
/** Phone → earth quaternion to the alpha, beta, gamma a browser would report. */
export function euler(q) {
  const [x, y, z, w] = q;
  const m1 = 2 * (x * y - z * w),
    m4 = 1 - 2 * (x * x + z * z),
    m6 = 2 * (x * z - y * w),
    m7 = 2 * (y * z + x * w),
    m8 = 1 - 2 * (x * x + y * y);
  const b = Math.asin(Math.max(-1, Math.min(1, m7)));
  if (m8 >= 0) return { alpha: (Math.atan2(-m1, m4) * R + 360) % 360, beta: b * R, gamma: Math.atan2(-m6, m8) * R };
  return { alpha: (Math.atan2(m1, -m4) * R + 360) % 360, beta: (b >= 0 ? 180 : -180) - b * R, gamma: Math.atan2(m6, -m8) * R };
}
/**
 * A phone held like a sword hilt with the display toward `heading` degrees (anticlockwise from
 * east; 90 = north), the top leaning `lean` degrees toward it, then turned by the hand:
 * `right` (tip toward the right), `up` (tip up and back), `roll` (about the phone's long axis).
 */
export function hold({ heading = 90, lean = 40, right = 0, up = 0, roll = 0 } = {}) {
  // Upright phone, screen toward the player who faces north.
  let q = about([1, 0, 0], 90);
  q = qmul(q, about([0, 1, 0], roll));
  // Lean the top toward the display (north): turn about east.
  q = qmul(about([1, 0, 0], -lean + up), q);
  // Sweep right: the tip swings sideways about an axis at right angles to the blade.
  const l = (lean - up) / R;
  q = qmul(about([0, Math.cos(l), -Math.sin(l)], right), q);
  return euler(qmul(about([0, 0, 1], heading - 90), q));
}
/** A smooth hand movement from one pose to another: samples at `hz` with a minimum-jerk profile. */
export function* move(from, to, ms, hz = 60) {
  const n = Math.max(1, Math.round((ms / 1000) * hz));
  for (let i = 1; i <= n; i++) {
    const u = i / n,
      k = u * u * u * (10 - 15 * u + 6 * u * u);
    const pose = {};
    for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
      const rest = key === "heading" ? 90 : key === "lean" ? 40 : 0,
        a = from[key] ?? rest,
        b = to[key] ?? rest;
      pose[key] = a + (b - a) * k;
    }
    yield hold(pose);
  }
}
/** Compact cuts: start and end offsets in degrees around neutral. */
export const CUTS = {
  left: [{ right: 32, up: 0 }, { right: -38, up: 0 }],
  right: [{ right: -32, up: 0 }, { right: 38, up: 0 }],
  down: [{ right: 0, up: 34 }, { right: 0, up: -42 }],
  up: [{ right: 0, up: -34 }, { right: 0, up: 40 }],
  downleft: [{ right: 24, up: 24 }, { right: -26, up: -30 }],
  downright: [{ right: -24, up: 24 }, { right: 26, up: -30 }],
  upleft: [{ right: 24, up: -24 }, { right: -26, up: 28 }],
  upright: [{ right: -24, up: -24 }, { right: 26, up: 28 }],
};
