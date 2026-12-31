/**
 * GitHub's CI machines have no GPU, so the 3D pages render in software and are very slow there
 * (and their speed varies a lot from run to run). On CI, every page gets a much longer default
 * wait (clicks, waits, page loads); elsewhere Playwright's usual 30 s stands. Page loads wait for
 * the HTML to be parsed, not the full "load" event: every test then waits for the element it
 * needs. Explicit per-call timeouts in the tests are stretched with `slow()`.
 */
import { createServer } from "node:net";
const WAIT = process.env.CI ? 240_000 : 30_000;
const patientPage = (page) => {
  page.setDefaultTimeout(WAIT);
  page.setDefaultNavigationTimeout(WAIT);
  const goto = page.goto.bind(page);
  page.goto = (url, o = {}) => goto(url, { waitUntil: "domcontentloaded", ...o });
  return page;
};
const patient = (ctx) => {
  ctx.setDefaultTimeout(WAIT);
  ctx.setDefaultNavigationTimeout(WAIT);
  const newPage = ctx.newPage.bind(ctx);
  ctx.newPage = async (...a) => patientPage(await newPage(...a));
  return ctx;
};
export function patientBrowser(browser) {
  const newContext = browser.newContext.bind(browser),
    newPage = browser.newPage.bind(browser);
  browser.newContext = async (o) => patient(await newContext(o));
  browser.newPage = async (o) => {
    const page = await newPage(o);
    patient(page.context());
    return patientPage(page);
  };
  return browser;
}

/** How long a mission may take to be there, before `slow()`: 60 to 85 s was measured on a slow computer, and it was cut off at 80. */
export const LOAD = 60_000;

/** A port nobody is using, so that the same check can run from two folders at once. */
export const freePort = () =>
  new Promise((ok, no) => {
    const s = createServer().once("error", no);
    s.listen(0, "127.0.0.1", () => {
      const port = String(s.address().port);
      s.close(() => ok(port));
    });
  });

/** A fixed wait in a test, stretched 4× on CI for the same reason. */
export const slow = (ms) => (process.env.CI ? ms * 4 : ms);

/**
 * SUNBOUND in a test: the look to draw it with, for every page of a context. Without a graphics card
 * one picture took a second or more on a slow computer, and all pages of a browser wait in one line
 * to draw, so steps ran out of time that had nothing wrong with them. There it is drawn small, about
 * three times as fast, with everything still in it: shadows, light and all. (scripts/sunbound-screen-smoke.mjs
 * checks the looks themselves, at full size.) A test's own saved options win.
 */
export const sunboundLook = (context) =>
  context.addInitScript((card) => {
    // This one is for the games' own previews in the hub, and for SUNBOUND only if nothing else is saved.
    localStorage.getItem("pov-quality") ?? localStorage.setItem("pov-quality", "low");
    if (!card) localStorage.getItem("sunbound-options") ?? localStorage.setItem("sunbound-options", JSON.stringify({ preset: "performance", over: { scale: 0.4, aa: false } }));
  }, !!process.env.SUNBOUND_GPU);

/**
 * fetch for a test's own requests. The server closes a connection nobody has used for some seconds, and
 * on a slow computer a request can go out on it in that very moment: "read ECONNRESET", with nothing
 * wrong. Asked once more, on a new connection. A server that has stopped refuses that one too.
 */
export const steadyFetch = (...a) =>
  fetch(...a).catch((e) => {
    if (!["ECONNRESET", "EPIPE", "UND_ERR_SOCKET"].includes(e?.cause?.code)) throw e;
    return fetch(...a);
  });
