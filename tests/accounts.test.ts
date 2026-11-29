// Optional accounts: sign up / log in, sessions, Google sign-in checks (no real Google calls).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const DATA = mkdtempSync(join(tmpdir(), "sportle-acct-"));
process.env.DATA_DIR = DATA;
const A = await import("../src/server/accounts.ts");

const req = (cookie = "") => ({ headers: { cookie } }) as any;
const cookieOf = (set: string) => set.split(";")[0];
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const idToken = (claims: Record<string, unknown>) => `${b64({ alg: "RS256" })}.${b64(claims)}.sig`;

test("sign up, log in, wrong password and unknown email get the same answer", async () => {
  A.resetAccounts();
  await assert.rejects(A.signUp({ email: "nope", password: "longenough1" }), /valid email/);
  await assert.rejects(A.signUp({ email: "a@b.co", password: "short" }), /at least 8/);
  const a = await A.signUp({ email: " Ana@Example.COM ", password: "longenough1", name: "Ana<script>" });
  assert.equal(a.email, "ana@example.com");
  assert.equal(a.name, "Anascript", "markup characters are stripped from names");
  assert.ok(a.pass && !JSON.stringify(a).includes("longenough1"), "only a hash is kept");
  await assert.rejects(A.signUp({ email: "ana@example.com", password: "longenough1" }), /already an account/);
  assert.equal((await A.logIn({ email: "ANA@example.com", password: "longenough1" })).id, a.id);
  const wrong = await A.logIn({ email: "ana@example.com", password: "wrongwrong" }).catch((e) => e.message);
  const unknown = await A.logIn({ email: "who@example.com", password: "wrongwrong" }).catch((e) => e.message);
  assert.equal(wrong, unknown, "no hint about which emails have accounts");
});

test("sessions: cookie flags, lookup by cookie, logout ends it, only a hash of the token is stored", async () => {
  A.resetAccounts();
  const a = await A.signUp({ email: "s@example.com", password: "longenough1" });
  const t = A.startSession(a);
  const c = A.sessionCookie(t, true);
  assert.match(c, /HttpOnly/);
  assert.match(c, /SameSite=Lax/);
  assert.match(c, /Secure/);
  assert.doesNotMatch(A.sessionCookie(t, false), /Secure/, "plain http (local dev) can't use Secure cookies");
  assert.equal(A.currentAccount(req(cookieOf(c)))?.id, a.id);
  assert.equal(A.currentAccount(req("sportle_session=forged")), null);
  A.saveAccounts();
  const file = readFileSync(join(DATA, "accounts.json"), "utf8");
  assert.ok(!file.includes(t), "raw session token is never written to disk");
  assert.equal(statSync(join(DATA, "accounts.json")).mode & 0o077, 0, "accounts file is private to the server user");
  A.endSession(req(cookieOf(c)));
  assert.equal(A.currentAccount(req(cookieOf(c))), null);
});

test("Google ID token checks: issuer, audience, expiry, verified email", () => {
  const ok = { iss: "https://accounts.google.com", aud: "cid", exp: Date.now() / 1000 + 60, sub: "g1", email: "G@Example.com", email_verified: true, given_name: "Gee" };
  assert.deepEqual(A.checkIdToken(idToken(ok), "cid"), { sub: "g1", email: "g@example.com", name: "Gee" });
  assert.throws(() => A.checkIdToken(idToken({ ...ok, aud: "other" }), "cid"));
  assert.throws(() => A.checkIdToken(idToken({ ...ok, iss: "https://evil.example" }), "cid"));
  assert.throws(() => A.checkIdToken(idToken({ ...ok, exp: Date.now() / 1000 - 1 }), "cid"), /expired/);
  assert.throws(() => A.checkIdToken(idToken({ ...ok, email_verified: false }), "cid"), /verified email/);
  assert.throws(() => A.checkIdToken("garbage", "cid"));
});

test("Google sign-in: new account, same account next time, and a squatted email loses its password", async () => {
  A.resetAccounts();
  const g = A.googleAccount({ sub: "g-1", email: "new@example.com", name: "New" });
  assert.equal(A.googleAccount({ sub: "g-1", email: "new@example.com", name: "New" }).id, g.id);
  // Someone signs up first with an email they don't own…
  const squat = await A.signUp({ email: "owner@example.com", password: "squatter-pw" });
  const t = A.startSession(squat);
  // …then the real owner proves the address with Google: same account, squatter is locked out.
  const owner = A.googleAccount({ sub: "g-2", email: "owner@example.com", name: "Owner" });
  assert.equal(owner.id, squat.id);
  assert.equal(owner.pass, undefined);
  await assert.rejects(A.logIn({ email: "owner@example.com", password: "squatter-pw" }));
  assert.equal(A.currentAccount(req("sportle_session=" + t)), null, "the squatter's session is ended");
});

test("only same-site paths are allowed as the page to return to after Google", () => {
  assert.equal(A.safeNext("/kart"), "/kart");
  assert.equal(A.safeNext("/bowling?x=1"), "/bowling?x=1");
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", 5, ""]) assert.equal(A.safeNext(bad), "/");
});

test("password and sign-up attempts are limited per address", () => {
  for (let i = 0; i < 10; i++) assert.ok(A.allowAttempt("9.9.9.9"));
  assert.equal(A.allowAttempt("9.9.9.9"), false);
  assert.ok(A.allowAttempt("8.8.8.8"));
});

test("over HTTP: sign up sets the cookie, /me knows you, changes need Origin, Google start redirects with PKCE", async () => {
  const PORT = 31486,
    B = `http://127.0.0.1:${PORT}`;
  const child = spawn(process.execPath, ["src/server/index.ts"], {
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(PORT), DATA_DIR: mkdtempSync(join(tmpdir(), "sportle-acct-http-")), GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "secret" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr.resume();
  try {
    await new Promise<void>((ok, no) => {
      child.stdout.once("data", () => ok());
      child.once("exit", (c) => no(Error("server exited " + c)));
      setTimeout(() => no(Error("startup timeout")), 8000).unref();
    });
    const post = (path: string, data: unknown, headers: Record<string, string> = {}) =>
      fetch(B + path, { method: "POST", headers: { "content-type": "application/json", origin: B, ...headers }, body: JSON.stringify(data) });
    const r = await post("/api/auth/signup", { email: "h@example.com", password: "longenough1", name: "Hal" });
    assert.equal(r.status, 200);
    const c = cookieOf(r.headers.get("set-cookie") || "");
    assert.match(c, /^sportle_session=/);
    const me = await (await fetch(B + "/api/auth/me", { headers: { cookie: c } })).json();
    assert.equal(me.account.name, "Hal");
    assert.equal(me.google, true);
    assert.equal(me.account.pass, undefined, "no password data is ever sent to the page");
    const noOrigin = await fetch(B + "/api/auth/logout", { method: "POST", headers: { cookie: c } });
    assert.equal(noOrigin.status, 403);
    const foreign = await post("/api/auth/login", {}, { origin: "https://evil.example" });
    assert.equal(foreign.status, 403);
    const g = await fetch(B + "/api/auth/google?next=/boxing", { redirect: "manual" });
    assert.equal(g.status, 302);
    const loc = new URL(g.headers.get("location")!);
    assert.equal(loc.origin + loc.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(loc.searchParams.get("code_challenge_method"), "S256");
    assert.equal(loc.searchParams.get("redirect_uri"), B + "/api/auth/google/callback");
    // A callback with a state this browser didn't start is refused (back to the start page).
    const cb = await fetch(B + "/api/auth/google/callback?state=forged&code=x", { redirect: "manual" });
    assert.equal(cb.headers.get("location"), "/?signin=failed");
  } finally {
    child.kill();
  }
});
