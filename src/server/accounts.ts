// Optional Sportle accounts (owner request): sign up / log in with email and password, or with
// Google. Playing never needs an account; an account keeps a player's name and their ranked
// rating (a ranked key that follows them to any phone they sign in on).
//
// Stored in DATA_DIR/accounts.json (outside the repo). Passwords are kept only as scrypt
// hashes with a per-user salt. Sessions are random tokens in an HttpOnly cookie; the server
// stores only a SHA-256 of each token. Google sign-in is the standard OAuth 2.0 authorization
// code flow with PKCE, done on the server (no Google script on the page), enabled only when
// GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

export type Account = {
  id: string;
  email: string;
  name: string;
  /** scrypt hash and salt (hex); absent for Google-only accounts. */
  pass?: { salt: string; hash: string };
  /** Google's stable user id ("sub"). */
  google?: string;
  /** The ranked key this account plays ranked with (sent only to the signed-in owner). */
  rankKey: string;
  created: number;
};
type Session = { user: string; expires: number };

const DIR = process.env.DATA_DIR || "data";
const FILE = join(DIR, "accounts.json");
const accounts = new Map<string, Account>();
const sessions = new Map<string, Session>();
let dirty = false;

export const COOKIE = "sportle_session";
const OAUTH_COOKIE = "sportle_oauth";
const SESSION_DAYS = 30;
const MIN_PASSWORD = 8;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const token = (bytes = 32) => randomBytes(bytes).toString("base64url");

export function loadAccounts(file = FILE) {
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    for (const a of data.accounts || []) if (a?.id && a.email) accounts.set(a.id, a);
    const now = Date.now();
    for (const [k, s] of Object.entries(data.sessions || {}) as [string, Session][])
      if (s.expires > now && accounts.has(s.user)) sessions.set(k, s);
  } catch {
    /* first run: no file yet */
  }
}
export function saveAccounts(file = FILE) {
  if (!dirty) return;
  try {
    mkdirSync(DIR, { recursive: true });
    const data = { accounts: [...accounts.values()], sessions: Object.fromEntries(sessions) };
    writeFileSync(file + ".tmp", JSON.stringify(data), { mode: 0o600 });
    renameSync(file + ".tmp", file);
    dirty = false;
  } catch (e) {
    console.error("[accounts] could not save:", e);
  }
}
/** For tests: start empty. */
export function resetAccounts() {
  accounts.clear();
  sessions.clear();
  dirty = false;
}

// ——— Passwords ———
const scryptAsync = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(pw.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));
async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return { salt: salt.toString("hex"), hash: (await scryptAsync(pw, salt)).toString("hex") };
}
async function checkPassword(pw: string, p: { salt: string; hash: string }) {
  const got = await scryptAsync(pw, Buffer.from(p.salt, "hex"));
  const want = Buffer.from(p.hash, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}
/** A fixed hash so a login for an unknown email costs the same time as a real one. */
let decoy: { salt: string; hash: string } | null = null;

// ——— Validation ———
const cleanEmail = (v: unknown) => {
  const e = typeof v === "string" ? v.trim().toLowerCase() : "";
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
};
const cleanName = (v: unknown) =>
  typeof v === "string"
    ? v
        .replace(/[\u0000-\u001f\u007f<>]/g, "")
        .trim()
        .slice(0, 20)
    : "";
const byEmail = (email: string) => [...accounts.values()].find((a) => a.email === email);
const byGoogle = (sub: string) => [...accounts.values()].find((a) => a.google === sub);

function newAccount(email: string, name: string): Account {
  const a: Account = { id: token(12), email, name: name || email.split("@")[0].slice(0, 20), rankKey: token(24), created: Date.now() };
  accounts.set(a.id, a);
  dirty = true;
  return a;
}
/** What the signed-in owner sees about their own account. */
export const publicAccount = (a: Account) => ({
  name: a.name,
  email: a.email,
  google: !!a.google,
  password: !!a.pass,
  rankKey: a.rankKey,
});

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function signUp(input: { email?: unknown; password?: unknown; name?: unknown }) {
  const email = cleanEmail(input.email);
  if (!email) throw new AuthError("Enter a valid email address.");
  const pw = typeof input.password === "string" ? input.password : "";
  if (pw.length < MIN_PASSWORD) throw new AuthError(`Use a password of at least ${MIN_PASSWORD} characters.`);
  if (pw.length > 200) throw new AuthError("That password is too long.");
  if (byEmail(email)) throw new AuthError("There's already an account with that email. Log in instead.", 409);
  const a = newAccount(email, cleanName(input.name));
  a.pass = await hashPassword(pw);
  dirty = true;
  return a;
}

export async function logIn(input: { email?: unknown; password?: unknown }) {
  const email = cleanEmail(input.email);
  const pw = typeof input.password === "string" ? input.password.slice(0, 200) : "";
  const a = email ? byEmail(email) : undefined;
  decoy ??= await hashPassword("decoy-password");
  const ok = await checkPassword(pw, a?.pass ?? decoy);
  if (!a || !a.pass || !ok) throw new AuthError("That email and password don't match.", 401);
  return a;
}

export function rename(a: Account, name: unknown) {
  const n = cleanName(name);
  if (!n) throw new AuthError("Enter a name.");
  a.name = n;
  dirty = true;
  return a;
}

// ——— Sessions (cookie) ———
export function startSession(a: Account) {
  const t = token();
  sessions.set(sha(t), { user: a.id, expires: Date.now() + SESSION_DAYS * 864e5 });
  dirty = true;
  return t;
}
function cookies(req: IncomingMessage) {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export function currentAccount(req: IncomingMessage): Account | null {
  const t = cookies(req)[COOKIE];
  if (!t) return null;
  const s = sessions.get(sha(t));
  if (!s) return null;
  if (s.expires < Date.now()) {
    sessions.delete(sha(t));
    dirty = true;
    return null;
  }
  return accounts.get(s.user) ?? null;
}
export function endSession(req: IncomingMessage) {
  const t = cookies(req)[COOKIE];
  if (t && sessions.delete(sha(t))) dirty = true;
}
/** Cookie attributes: HttpOnly, SameSite=Lax, and Secure whenever the site is served over HTTPS. */
function cookie(name: string, value: string, maxAge: number, secure: boolean) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}
export const sessionCookie = (t: string, secure: boolean) => cookie(COOKIE, t, SESSION_DAYS * 86400, secure);
export const clearCookie = (secure: boolean) => cookie(COOKIE, "", 0, secure);

// ——— Per-IP limit on password attempts and sign-ups ———
const tries = new Map<string, { t: number; n: number }>();
export function allowAttempt(ip: string, max = 10, windowMs = 60_000) {
  const now = Date.now();
  let b = tries.get(ip);
  if (!b || now - b.t > windowMs) tries.set(ip, (b = { t: now, n: 0 }));
  if (tries.size > 10_000) for (const [k, v] of tries) if (now - v.t > windowMs) tries.delete(k);
  return ++b.n <= max;
}

// ——— Google sign-in (OAuth 2.0 authorization code + PKCE) ———
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
export const googleConfig = () => {
  const id = process.env.GOOGLE_CLIENT_ID || "",
    secret = process.env.GOOGLE_CLIENT_SECRET || "";
  return id && secret ? { id, secret } : null;
};
const pending = new Map<string, { verifier: string; next: string; expires: number }>();
/** Only same-site paths are allowed as the place to return to after signing in. */
export const safeNext = (v: unknown) =>
  typeof v === "string" && /^\/(?![\\/])[\w\-./?=&#%]*$/.test(v) && v.length < 200 ? v : "/";

export function googleStart(res: ServerResponse, origin: string, next: unknown, secure: boolean) {
  const g = googleConfig();
  if (!g) throw new AuthError("Google sign-in isn't set up on this server.", 404);
  const now = Date.now();
  for (const [k, p] of pending) if (p.expires < now) pending.delete(k);
  if (pending.size > 5000) throw new AuthError("Too many sign-ins in progress. Try again shortly.", 429);
  const state = token(24),
    verifier = token(48);
  pending.set(state, { verifier, next: safeNext(next), expires: now + 10 * 60_000 });
  const q = new URLSearchParams({
    client_id: g.id,
    redirect_uri: origin + "/api/auth/google/callback",
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  res.writeHead(302, {
    location: GOOGLE_AUTH + "?" + q,
    "set-cookie": cookie(OAUTH_COOKIE, state, 600, secure),
    "cache-control": "no-store",
  });
  res.end();
}

/** Checks the ID token Google returned from its token endpoint (over TLS, with our secret). */
export function checkIdToken(idToken: string, clientId: string, now = Date.now()) {
  const part = idToken.split(".")[1];
  if (!part) throw new AuthError("Google sign-in failed.", 401);
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    throw new AuthError("Google sign-in failed.", 401);
  }
  if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") throw new AuthError("Google sign-in failed.", 401);
  if (c.aud !== clientId) throw new AuthError("Google sign-in failed.", 401);
  if (typeof c.exp !== "number" || c.exp * 1000 < now) throw new AuthError("Google sign-in expired. Try again.", 401);
  if (typeof c.sub !== "string" || !c.sub) throw new AuthError("Google sign-in failed.", 401);
  const email = cleanEmail(c.email);
  if (!email || c.email_verified !== true) throw new AuthError("Your Google account needs a verified email.", 401);
  return { sub: c.sub, email, name: cleanName(c.given_name || c.name) };
}

/** Finds or creates the account for a verified Google identity. */
export function googleAccount(id: { sub: string; email: string; name: string }) {
  let a = byGoogle(id.sub);
  if (!a) {
    const existing = byEmail(id.email);
    if (existing && existing.pass) {
      // Sign-up doesn't verify email, so whoever made this password account may not own the
      // address. Google has just proved the real owner: drop that password and its sessions,
      // so a squatter who signed up first can't keep access to the linked account.
      delete existing.pass;
      for (const [k, s] of sessions) if (s.user === existing.id) sessions.delete(k);
    }
    a = existing ?? newAccount(id.email, id.name);
    a.google = id.sub;
    dirty = true;
  }
  return a;
}

export async function googleFinish(req: IncomingMessage, u: URL, origin: string) {
  const g = googleConfig();
  if (!g) throw new AuthError("Google sign-in isn't set up on this server.", 404);
  if (u.searchParams.get("error")) throw new AuthError("Google sign-in was cancelled.", 400);
  const state = u.searchParams.get("state") || "",
    code = u.searchParams.get("code") || "";
  const p = pending.get(state);
  pending.delete(state);
  if (!p || p.expires < Date.now() || cookies(req)[OAUTH_COOKIE] !== state || !code)
    throw new AuthError("Google sign-in expired. Try again.", 400);
  const r = await fetch(GOOGLE_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: g.id,
      client_secret: g.secret,
      redirect_uri: origin + "/api/auth/google/callback",
      grant_type: "authorization_code",
      code_verifier: p.verifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await r.json().catch(() => ({}))) as { id_token?: string };
  if (!r.ok || !data.id_token) throw new AuthError("Google sign-in failed.", 401);
  return { account: googleAccount(checkIdToken(data.id_token, g.id)), next: p.next };
}
export const clearOauthCookie = (secure: boolean) => cookie(OAUTH_COOKIE, "", 0, secure);
