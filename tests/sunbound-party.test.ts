// SUNBOUND with friends: one world, several bodies. Joining, sharing foes, falling and being
// lifted, travelling together, dropping out, and whole missions played side by side.
import test from "node:test";
import assert from "node:assert/strict";
import { TUNING as C } from "../src/shared/sunbound.ts";
import { GATES } from "../src/shared/sunboundworld.ts";
import { CAMPAIGN, emptySave } from "../src/shared/sunboundstory.ts";
import { FRIEND_ACTS, joinParty, leaveParty, newSun, phoneJoins, stepSun, sunAct, sunInput, sunPhone, sunView, type Sun } from "../src/server/sunbound.ts";
import { SPECS, spawn, type Foe } from "../src/server/sunboundstate.ts";
import { tough } from "../src/server/sunboundcrowd.ts";
import { strikePlayer, startSwing } from "../src/server/sunboundfight.ts";
import { cleanName } from "../src/server/sunboundparty.ts";
import { createSunRoom, dropSunFriend, joinSun, joinSunFriend, sunBody } from "../src/server/rooms.ts";
import { Player } from "../scripts/sunbound-player.ts";

const all = () => ({ ...emptySave(), all: true });
const T0 = 1_700_000_000_000;
/** Several scripted players in one world, on one clock. */
class Crew {
  players: Player[];
  g: Sun;
  now = T0;
  n = 0;
  constructor(g: Sun, names: string[]) {
    this.g = g;
    g.open = true;
    names.forEach((n, i) => joinParty(g, "f" + i, n, null, this.now));
    this.players = g.party.map((b) => new Player(b));
  }
  run(seconds: number, think?: (p: Player) => void, until?: () => boolean, gone: Player[] = []) {
    for (let i = 0; i < seconds * 120; i++) {
      this.now += 1000 / 120;
      this.n++;
      this.players.forEach((p, k) => {
        p.now = this.now;
        if (gone.includes(p)) return;
        p.g.viewed = this.now;
        if ((this.n + k) % 3) return;
        think?.(p);
        p.send();
      });
      stepSun(this.g, this.now);
      if (until?.()) return true;
    }
    return !until;
  }
}
function ring(friends = ["Ash"]) {
  const g = newSun(all(), 5);
  sunAct(g, { do: "start", mission: "training" });
  g.foes = [];
  const c = new Crew(g, friends);
  c.run(1.2);
  g.queue = [];
  return { g, c, f: g.party[1] };
}
/** Out of the training rules, where nobody can fall. */
function field(friends = ["Ash"], stage = "patrol") {
  const g = newSun({ ...all(), at: { m: "ashes", s: stage, t: 0, d: 0 } }, 5);
  const c = new Crew(g, friends);
  sunAct(g, { do: "continue" });
  g.foes = [];
  c.run(1.5);
  return { g, c, f: g.party[1] };
}
const put = (g: Sun, k: Foe["k"], d = 2, o: Partial<Foe> = {}) =>
  spawn(g, k, g.x + Math.sin(g.yaw) * d, g.z - Math.cos(g.yaw) * d, { h: g.yaw + Math.PI, y: g.y, seen: true, notice: 1, s: "circle", next: 1e9, guardAt: 1e9, ...o });
const finite = (g: Sun) => g.party.every((p) => [p.x, p.y, p.z, p.yaw, p.pitch, p.hp, ...p.bq, ...p.bp].every(Number.isFinite));

test("a friend is a second body in the same world", () => {
  const { g, c, f } = ring();
  assert.equal(g.party.length, 2);
  assert.equal(f.seat, 1);
  assert.equal(f.foes, g.foes);
  f.stage = "x";
  assert.equal(g.stage, "x", "world fields are the leader's");
  g.stage = "ring";
  const x = g.x;
  c.players[1].mv = [0, 1];
  c.run(1, (p) => p === c.players[1] && (p.mv = [0, 1]));
  assert.ok(Math.hypot(f.x - g.x, f.z - g.z) > 2, "each walks alone");
  assert.equal(g.x, x);
  assert.deepEqual(Object.keys(newSun(null, 1)).sort(), Object.keys(f).sort(), "no field is missing from a friend");
});
test("joining needs an open door, a free place and a decent name", () => {
  const g = newSun(null, 1);
  assert.throws(() => joinParty(g, "a", "Ash", null), /isn’t open/);
  sunAct(g, { do: "party", open: true, name: "Mira" });
  assert.equal(g.name, "Mira");
  const a = joinParty(g, "a", "  <b>Ash</b>\u0000 ", null);
  assert.equal(a.name, "bAshb");
  assert.equal(joinParty(g, "b", "mira", null).name, "mira 2", "two people never share a name");
  assert.equal(joinParty(g, "c", "", null).name, "Blade");
  assert.throws(() => joinParty(g, "d", "Late", null), /full/);
  leaveParty(g, "a");
  assert.deepEqual(g.party.map((p) => p.seat), [0, 2, 3]);
  assert.equal(joinParty(g, "e", "New", null).seat, 1, "the empty place is filled first");
  leaveParty(g, "ren");
  assert.equal(g.party[0], g, "the leader can't be removed");
  assert.equal(cleanName("x".repeat(40)).length, 16);
  assert.equal(cleanName({} as unknown), "");
  assert.equal(cleanName("李雷"), "李雷");
});
test("both cut the same enemy, and each cut belongs to whoever made it", () => {
  const { g, c, f } = ring();
  const d = put(g, "infantry", 1.9);
  const hp = d.hp;
  assert.ok(startSwing(g, { id: 1, dx: 1, dy: 0, p: 0.7, k: "slash" }));
  c.run(0.5);
  const once = d.hp;
  Object.assign(d, { g: null, s: "circle", a: 0, x: g.x, z: g.z - 1.9 });
  assert.ok(once < hp);
  f.x = d.x + 1.5;
  f.z = d.z;
  f.yaw = -Math.PI / 2;
  assert.ok(startSwing(f, { id: 1, dx: 1, dy: 0, p: 0.7, k: "slash" }));
  c.run(0.5);
  assert.ok(d.hp < once, "the friend's cut lands too");
  assert.deepEqual([...new Set(g.events.filter((e) => e.k === "hit").map((e) => e.w))].sort(), [0, 1]);
  assert.equal(sunView(g).friends[0].n, "Ash");
  assert.equal(sunView(f).friends[0].seat, 0);
  assert.equal(sunView(f).seat, 1);
});
test("enemies share themselves out, hold out longer, and turn on whoever hurts them", () => {
  const { g, c, f } = field();
  f.x = g.x + 8;
  f.z = g.z;
  for (let i = 0; i < 4; i++) put(g, "infantry", 5, { x: g.x + 4 + (i % 2), z: g.z - 4 - i, next: 1e9 });
  c.run(4);
  assert.deepEqual([...new Set(g.foes.map((e) => e.prey))].sort(), [0, 1], "nobody is left with nobody");
  assert.ok(tough(g, "executioner") > tough(g, "infantry") && tough(g, "infantry") > 1);
  assert.equal(tough(newSun(null, 1), "executioner"), 1, "alone, nothing changes");
});
test("a fallen friend is lifted, not lost; when all fall, everyone goes back together", () => {
  const { g, c, f } = field();
  const e = put(f, "infantry", 2);
  f.hp = 1;
  const blow = SPECS.infantry.attacks[0];
  assert.equal(strikePlayer(f, e, blow), "hurt");
  assert.ok(f.down > 0, "down");
  assert.equal(g.phase, "play", "the fight goes on");
  assert.equal(sunPhone(f).down, true);
  assert.equal(startSwing(f, { id: 9, dx: 1, dy: 0, p: 0.7, k: "slash" }), false);
  e.next = 1e9;
  Object.assign(e, { s: "circle", atk: null, x: g.x + 40, z: g.z });
  g.x = f.x + 1;
  g.z = f.z;
  g.y = f.y;
  c.run(1.2);
  assert.match(g.prompt?.t ?? "", /Lift Ash up/);
  c.players[0].press("interact");
  c.run(0.2);
  assert.equal(f.down, 0);
  assert.ok(f.hp >= 40);
  // Both down: the attempt ends for everybody and nobody is left lying there.
  Object.assign(f, { down: 1, hp: 0 });
  g.hp = 1;
  Object.assign(e, { x: g.x, z: g.z - 1 });
  strikePlayer(g, e, blow);
  assert.equal(g.phase, "dead");
  assert.equal(sunView(f).phase, "dead");
  c.run(1.6);
  sunAct(f, { do: "retry" });
  c.run(0.2);
  assert.equal(g.phase, "play");
  assert.ok(g.party.every((p) => !p.down && p.hp === C.health));
  assert.ok(Math.hypot(f.x - g.x, f.z - g.z) < 4, "side by side again");
});
test("with the fighting over, the fallen get up on their own", () => {
  const { g, c, f } = field();
  Object.assign(f, { down: 1, hp: 0 });
  g.x += 40;
  c.run(6);
  assert.equal(f.down, 0);
});
test("friends ease apart instead of standing in one another, and a fallen one stays put", () => {
  const { g, c, f } = field();
  Object.assign(f, { x: g.x, z: g.z });
  c.run(1.5);
  const d = Math.hypot(f.x - g.x, f.z - g.z);
  assert.ok(d > 0.9 && d < 1.5, String(d));
  Object.assign(f, { x: g.x + 0.2, z: g.z, down: 1, hp: 0 });
  const at = f.x;
  c.run(0.5);
  assert.equal(f.x, at);
});
test("a friend's screen going dark leaves the others playing; the host's makes everyone wait", () => {
  const { g, c, f } = field();
  const [host, ash] = c.players;
  c.run(5, undefined, undefined, [ash]);
  assert.equal(f.away, true);
  assert.equal(g.paused, false);
  put(g, "infantry", 3);
  c.run(1, undefined, undefined, [ash]);
  assert.equal(g.foes.at(-1)!.prey, 0, "nobody attacks an empty chair");
  c.run(0.5);
  assert.equal(f.away, false);
  c.run(5, undefined, undefined, [host]);
  assert.equal(g.paused, true);
  c.run(0.3);
  sunAct(g, { do: "resume" });
  c.run(0.3);
  assert.equal(g.paused, false);
});
test("a friend's katana dropping out doesn't stop the world", () => {
  const { g, c, f } = field();
  phoneJoins(f, "right");
  assert.ok(sunInput(f, "phone", { seq: 1, t: c.now, mv: [0, 0], look: [0, 0], btn: Array(9).fill(0).slice(0, c.players[0].btn.length), ready: true }, c.now));
  c.run(4);
  assert.equal(g.paused, false);
  assert.equal(sunView(f, c.now).phone, "away");
  assert.equal(sunView(g, c.now).crew[1].phone, "away");
});
test("what a friend's screen may ask for is short, and difficulty stays the host's", () => {
  const { g, f } = field();
  assert.deepEqual([...FRIEND_ACTS], ["options", "retry", "regroup", "ready", "tune"]);
  const level = g.level;
  sunAct(f, { do: "options", level: level === "story" ? "warrior" : "story", cinema: true, hand: "left" });
  assert.equal(g.level, level);
  assert.equal(f.cinema, true);
  assert.equal(g.cinema, false, "comfort settings are each player's own");
  assert.equal(f.hand, -1);
  f.x += 50;
  sunAct(f, { do: "regroup" });
  assert.ok(Math.hypot(f.x - g.x, f.z - g.z) < 4);
});
test("everyone has a sled, and a wreck costs time, not the run", () => {
  const g = newSun({ ...all(), at: { m: "horizon", s: "run", t: 0, d: 0 } }, 2);
  const c = new Crew(g, ["Ash"]);
  sunAct(g, { do: "continue" });
  const f = g.party[1];
  assert.ok(f.sled && g.sled && f.sled !== g.sled);
  c.run(4, (p) => p.drive());
  assert.ok(f.sled!.sp > 5);
  assert.notEqual(f.x, g.x);
  f.sled!.hull = 0;
  c.run(0.1);
  assert.equal(g.phase, "play");
  assert.equal(f.sled!.hull, 1);
  assert.equal(f.sled!.left, g.sled!.left, "one storm for both");
  assert.match(sunView(f).goal?.n ?? "", new RegExp("of " + GATES.length));
});
test("each phone belongs to the screen it was paired with", () => {
  const r = createSunRoom({ save: null });
  assert.throws(() => joinSunFriend(r, "Ash", null), /isn’t open/);
  sunAct(r.sun!, { do: "party", open: true });
  const a = joinSunFriend(r, "Ash", null);
  const s = r.sessions.get(a.credential)!;
  assert.equal(sunBody(r, s)!.name, "Ash");
  const host = joinSun(r, "host", "right"),
    mine = joinSun(r, a.displayId!, "left");
  assert.equal(sunBody(r, r.sessions.get(host.credential))!.seat, 0);
  assert.equal(sunBody(r, r.sessions.get(mine.credential))!.seat, 1);
  assert.equal(r.sun!.party[1].hand, -1);
  assert.equal(r.sun!.hand, 1);
  // Ash pairs a new phone: only Ash's old one ends.
  const again = joinSun(r, a.displayId!, "right");
  assert.ok(r.sessions.has(host.credential));
  assert.ok(!r.sessions.has(mine.credential));
  // Typed by hand: the plain code is the host's sword, "-2" is seat 2's.
  const typed = joinSun(r, "", "right", undefined, "2");
  assert.equal(sunBody(r, r.sessions.get(typed.credential))!.seat, 1);
  assert.ok(!r.sessions.has(again.credential));
  assert.throws(() => joinSun(r, "", "right", undefined, "4"), /Nobody/);
  // Sent away: screen and phone both end, at once.
  dropSunFriend(r, r.sun!.party[1].id);
  assert.equal(r.sun!.party.length, 1);
  assert.ok(!r.sessions.has(a.credential) && !r.sessions.has(typed.credential));
  assert.equal(s.expires, 0);
  assert.equal(sunBody(r, s), undefined);
});
test("snapshots with four players stay small and never carry the others' saves", () => {
  const { g, c } = field(["Ash", "Bex", "Cal"]);
  g.party[2].save.echoes.push("secret-echo" as never);
  c.run(1);
  const v = JSON.stringify(sunView(g));
  assert.ok(v.length < 7000, String(v.length));
  assert.ok(!v.includes("secret-echo"));
  assert.ok(!/NaN|Infinity/.test(v));
  assert.equal(sunView(g).friends.length, 3);
});
for (const [i, m] of CAMPAIGN.entries())
  test("together: " + m.id + " can be finished by " + (i % 2 ? "four" : "two"), () => {
    const g = newSun(all(), 1);
    const c = new Crew(g, i % 2 ? ["Ash", "Bex", "Cal"] : ["Ash"]);
    sunAct(g, { do: "start", mission: m.id });
    // A checkpoint in a friend's own campaign is theirs, whatever the host is playing.
    const own = { m: m.id === "ashes" ? "horizon" : "ashes", s: "run", t: 3, d: 1 };
    g.party[1].save.at = { ...own };
    for (let n = 0; n < 2400 && g.phase !== "done"; n++) {
      c.run(0.25, (p) => {
        if (!p.g.down) p.play();
      });
      assert.ok(finite(g), "sane positions at " + g.stage);
      assert.ok(g.deaths < 8, m.id + " is stuck at " + g.stage);
      if (g.phase === "dead") c.run(1.5), c.players[0].press("interact"), c.run(0.1);
    }
    assert.equal(g.phase, "done", m.id + " stopped at " + g.stage);
    for (const p of g.party) assert.ok(p.save.done[m.id], p.name + " keeps it");
    assert.deepEqual(g.party[1].save.at, own);
  });
