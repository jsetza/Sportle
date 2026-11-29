// Optional Sportle account (owner request): Sign in / Sign up / Continue with Google.
// Playing never needs an account. Signed in, your name is filled in on the phone and your
// ranked rating follows you to any phone you sign in on (the server's src/server/accounts.ts).
//
// Importing this module is enough: it adds a "Sign in" button to the TV top bar and a line on
// the phone's join card whenever either appears on the page.

export type Account = { name: string; email: string; google: boolean; password: boolean; rankKey: string };

let current: Account | null = null;
let googleOn = false;
let loaded: Promise<Account | null> | null = null;
const listeners = new Set<(a: Account | null) => void>();

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
async function post(path: string, data: unknown = {}) {
  const r = await fetch("/api/auth/" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
    credentials: "same-origin",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j.error || "Something went wrong. Try again.");
  return j;
}
function set(a: Account | null) {
  current = a;
  for (const f of listeners) f(a);
}
/** The signed-in account, or null (asks the server once per page). */
export function getAccount(): Promise<Account | null> {
  loaded ??= fetch("/api/auth/me", { credentials: "same-origin" })
    .then((r) => r.json())
    .then((j) => {
      googleOn = !!j.google;
      set(j.account ?? null);
      return current;
    })
    .catch(() => null);
  return loaded;
}
export const onAccount = (f: (a: Account | null) => void) => (listeners.add(f), () => listeners.delete(f));

// ——— Dialog ———
let dlg: HTMLDialogElement | null = null;
function dialog() {
  if (dlg) return dlg;
  dlg = document.createElement("dialog");
  dlg.id = "account";
  dlg.className = "acct";
  dlg.setAttribute("aria-labelledby", "acctTitle");
  document.body.appendChild(dlg);
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg!.close();
  });
  return dlg;
}
function render(tab: "login" | "signup", message = "") {
  const d = dialog();
  if (current) {
    d.innerHTML = `<h2 id="acctTitle">Your account</h2>
      <p class="acct-who"><b>${esc(current.name)}</b><small>${esc(current.email)}${current.google ? " · Google" : ""}</small></p>
      <p class="fine">Your name is filled in when you join a game, and your ranked rating follows you to any phone you sign in on.</p>
      <form id="acctNameForm" class="acct-form"><label for="acctName">Name</label><input id="acctName" maxlength="20" value="${esc(current.name)}" autocomplete="nickname"><button class="ghost" type="submit">Save name</button></form>
      <p class="acct-msg" id="acctMsg" role="alert">${esc(message)}</p>
      <div class="acct-row"><button class="link" id="acctOut" type="button">Log out</button><button class="cta" id="acctDone" type="button">Done</button></div>`;
    d.querySelector<HTMLFormElement>("#acctNameForm")!.onsubmit = async (e) => {
      e.preventDefault();
      try {
        set((await post("name", { name: d.querySelector<HTMLInputElement>("#acctName")!.value })).account);
        render("login", "Saved.");
      } catch (err) {
        render("login", (err as Error).message);
      }
    };
    d.querySelector<HTMLButtonElement>("#acctOut")!.onclick = async () => {
      await post("logout").catch(() => {});
      set(null);
      d.close();
    };
    d.querySelector<HTMLButtonElement>("#acctDone")!.onclick = () => d.close();
    return;
  }
  const signup = tab === "signup";
  d.innerHTML = `<h2 id="acctTitle">${signup ? "Create your account" : "Sign in"}</h2>
    <p class="fine">Optional: you can always play without one. An account keeps your name and your ranked rating on any phone.</p>
    <div class="acct-tabs" role="tablist"><button role="tab" type="button" id="acctTabIn" aria-selected="${!signup}">Log in</button><button role="tab" type="button" id="acctTabUp" aria-selected="${signup}">Sign up</button></div>
    ${googleOn ? `<button class="acct-google" type="button" id="acctGoogle"><svg viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"/><path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33Z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"/></svg>Continue with Google</button><p class="acct-or"><span>or</span></p>` : ""}
    <form id="acctForm" class="acct-form">
      ${signup ? `<label for="acctName">Name</label><input id="acctName" maxlength="20" autocomplete="nickname" placeholder="What players see">` : ""}
      <label for="acctEmail">Email</label><input id="acctEmail" type="email" autocomplete="email" required>
      <label for="acctPass">Password</label><input id="acctPass" type="password" minlength="${signup ? 8 : 1}" autocomplete="${signup ? "new-password" : "current-password"}" required>
      ${signup ? `<small class="fine">At least 8 characters.</small>` : ""}
      <p class="acct-msg" id="acctMsg" role="alert">${esc(message)}</p>
      <button class="cta" type="submit" id="acctGo">${signup ? "Create account" : "Log in"}</button>
    </form>
    <button class="link acct-close" type="button" id="acctClose">Not now</button>`;
  d.querySelector<HTMLButtonElement>("#acctTabIn")!.onclick = () => render("login");
  d.querySelector<HTMLButtonElement>("#acctTabUp")!.onclick = () => render("signup");
  d.querySelector<HTMLButtonElement>("#acctClose")!.onclick = () => d.close();
  const g = d.querySelector<HTMLButtonElement>("#acctGoogle");
  if (g) g.onclick = () => (location.href = "/api/auth/google?next=" + encodeURIComponent(location.pathname + location.search));
  d.querySelector<HTMLFormElement>("#acctForm")!.onsubmit = async (e) => {
    e.preventDefault();
    const go = d.querySelector<HTMLButtonElement>("#acctGo")!;
    go.disabled = true;
    try {
      const data = {
        email: d.querySelector<HTMLInputElement>("#acctEmail")!.value,
        password: d.querySelector<HTMLInputElement>("#acctPass")!.value,
        name: d.querySelector<HTMLInputElement>("#acctName")?.value,
      };
      set((await post(signup ? "signup" : "login", data)).account);
      d.close();
    } catch (err) {
      go.disabled = false;
      const m = d.querySelector("#acctMsg");
      if (m) m.textContent = (err as Error).message;
    }
  };
}
export function openAccount(tab: "login" | "signup" = "login", message = "") {
  void getAccount().then(() => {
    render(tab, message);
    const d = dialog();
    if (!d.open) d.showModal();
  });
}

// ——— Where it shows: the TV top bar and the phone's join card ———
function topbarButton(nav: Element) {
  if (nav.querySelector("#acctBtn")) return;
  const b = document.createElement("button");
  b.className = "link acct-btn";
  b.id = "acctBtn";
  b.type = "button";
  b.onclick = () => openAccount();
  const show = (a: Account | null) => {
    b.textContent = a ? a.name : "Sign in";
    b.title = a ? "Your account" : "Sign in or create an account (optional)";
    b.classList.toggle("in", !!a);
  };
  show(current);
  onAccount(show);
  nav.prepend(b);
}
function joinLine(card: Element) {
  if (card.querySelector("#acctLine")) return;
  const p = document.createElement("p");
  p.className = "acctline";
  p.id = "acctLine";
  const name = card.querySelector<HTMLInputElement>("#nickname");
  const show = (a: Account | null) => {
    p.innerHTML = a
      ? `Signed in as <b>${esc(a.name)}</b> · <button type="button" class="link">Account</button>`
      : `<button type="button" class="link">Sign in</button> to keep your name and rank on any phone (optional)`;
    p.querySelector("button")!.onclick = () => openAccount();
    if (a && name && !name.value) name.value = a.name;
  };
  show(current);
  onAccount(show);
  card.prepend(p);
}
function scan() {
  const nav = document.querySelector(".topbar nav");
  if (nav) topbarButton(nav);
  const card = document.querySelector("#join.card");
  if (card && card.querySelector("#nickname")) joinLine(card);
}
if (typeof document !== "undefined") {
  void getAccount().then(() => {
    // Back from Google with an error: say so.
    const q = new URLSearchParams(location.search);
    if (q.get("signin") === "failed") {
      history.replaceState(null, "", location.pathname + location.hash);
      openAccount("login", "Google sign-in didn't finish. Try again, or use email.");
    }
  });
  const start = () => {
    scan();
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start();
  else addEventListener("DOMContentLoaded", start);
}
