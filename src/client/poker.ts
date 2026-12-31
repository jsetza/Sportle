import {dailyStorageKey} from "./net.ts";
import {dailyDate} from "./daily-game.ts";
/**
 * Sportle Poker: the TV table (/poker) and the phone hand (/poker/phone).
 * Same transport as the other games (authenticated HTTP + SSE snapshots with reconnect) and the
 * same pairing QR. The server owns the deck, the rules and the chips, and sends each viewer only
 * what it may see: the TV (and a spectator screen) gets public state, a phone gets public state
 * plus its own two cards. The phone shows them only while you hold to peek (or tilt to peek, if
 * turned on). Actions carry an id that only goes up, the turn number and a timestamp.
 *
 * With no phone, the person at the computer takes a seat at the screen itself (dock() below): the
 * same cards, buttons and checks as a phone's, with keys as well. The server then sends that screen
 * that one seat's cards. Alone with bots they lie open; with anyone else at the table they stay
 * face down until held, because others can see the screen too.
 *
 * Play chips only: no real money, no purchases, no prizes.
 */
import { getAccount } from "./account.ts"; // adds Sign in to the top bar and the phone join card
import { Connection } from "./net.ts";
import { PokerScene, TABLE_Y, boardPoint, seatColor, seatPoint } from "./pokerscene.ts";
import { drawQR } from "./qr.ts";
import { mountSound } from "./soundpanel.ts";
import { BLIND_EVERY, GestureReader, PeekTilt, STACKS, TIMERS, actionWords, cardText, suitOf } from "../shared/poker.ts";
import type { Card, Gesture, PokerView, SeatView } from "../shared/poker.ts";
import { OUTFITS } from "../shared/types.ts";
import type { Input } from "../shared/types.ts";

const app = document.querySelector<HTMLDivElement>("#app")!;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const lastWrite = new Map<string, string>();
/** Only touch the DOM when a value changed (snapshots arrive ~30×/s). */
const put = (id: string, html: string) => {
  if (lastWrite.get(id) === html) return;
  lastWrite.set(id, html);
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** Seat colors for style.css (`[data-seat]`). The site's security policy blocks style="…" in HTML, so they are set from here. */
for (let i = 0; i < 8; i++) document.documentElement.style.setProperty("--seat" + i, `rgb(${seatColor(i).map((c) => Math.round(c * 255)).join(",")})`);
const net = new Connection();
const params = new URLSearchParams(location.search),
  hash = new URLSearchParams(location.hash.slice(1));
function error(e: unknown) {
  const el = document.getElementById("error");
  if (el) el.textContent = e instanceof Error ? e.message : e ? String(e) : "";
}
const money = (n: number) => "$" + n.toLocaleString("en-US");
const ordinal = (n: number) => n + (["th", "st", "nd", "rd"][((n % 100) - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th");
/** An HTML playing card (face, or back when c is null). */
const cardHtml = (c: Card | null, cls = "") =>
  c
    ? `<span class="pkcard ${suitOf(c) === "h" || suitOf(c) === "d" ? "red" : "black"} ${cls}" aria-label="${esc(cardText(c))}"><b>${esc(cardText(c).slice(0, -1))}</b><i>${esc(cardText(c).slice(-1))}</i></span>`
    : `<span class="pkcard back ${cls}" aria-label="card face down"></span>`;
const STREET: Record<string, string> = { waiting: "Waiting", preflop: "Pre-flop", flop: "Flop", turn: "Turn", river: "River", showdown: "Showdown", done: "Hand over" };
const STYLE_NAME: Record<string, string> = { tight: "tight", loose: "loose", aggressive: "aggressive", station: "calling station" };
const status = (s: SeatView, v: PokerView) =>
  s.busted ? "OUT" : s.leaving ? "LEAVING" : s.folded ? "FOLDED" : s.allIn ? "ALL IN" : s.sittingOut ? "SITTING OUT" : s.away ? (s.screen ? "AWAY" : "PHONE AWAY") : v.toAct === s.seat ? "TO ACT" : !s.inHand && v.phase === "playing" ? "NEXT HAND" : "";
const winningCards = (v: PokerView) => new Set((v.result?.hands ?? []).filter((h) => h.win).flatMap((h) => h.best));

// ——————————————————————— A hand: the same on a phone and at the computer ———————————————————————
const TIMER_HTML = `<div class="pktimerbar hidden" id="pTimer"><i></i></div>`;
const ACTS_HTML = `<section class="pkacts hidden" id="pActs">
    <div class="pkbtns"><button class="pkb fold" id="aFold">Fold</button><button class="pkb call" id="aCall">Check</button><button class="pkb raise" id="aRaise">Bet</button><button class="pkb allin" id="aAllin">All-in</button></div>
    <p class="pkwhy" id="pWhy"></p>
    <div class="pkraise hidden" id="pRaise"><div class="pkamt"><button class="ghost" id="rMinus" aria-label="Less">−</button><b id="rAmt">$0</b><button class="ghost" id="rPlus" aria-label="More">+</button></div><input type="range" id="rRange" aria-label="Raise to"><div class="pkquick"><button class="ghost" data-q="min">Min</button><button class="ghost" data-q="half">½ pot</button><button class="ghost" data-q="pot">Pot</button><button class="ghost" data-q="max">All-in</button></div><div class="row"><button class="ghost" id="rCancel">Cancel</button><button class="cta" id="rGo">Raise to $0</button></div></div>
  </section>
  <section class="pkpre hidden" id="pPre"><label class="check"><input type="checkbox" id="preCF"> Check/Fold</label><label class="check"><input type="checkbox" id="preCA"> Call any</label></section>`;
const CONFIRM_HTML = `<div class="pkconfirm hidden" id="pConfirm" role="dialog" aria-modal="true" aria-labelledby="cText"><p id="cText"></p><div class="row"><button class="ghost" id="cNo">Cancel</button><button class="cta" id="cYes">Yes</button></div></div>`;
const shown = (id: string) => !$(id).classList.contains("hidden");

/** Your two cards: face down until you press and hold, or until `open()` says they may lie open. */
function cardsPanel(get: () => PokerView | null, open: () => boolean) {
  let peeking = false;
  const el = $("pCards");
  const draw = () => {
    const v = get(),
      me = v?.me;
    const cards = me?.cards ?? [];
    const show = (peeking || open()) && cards.length === 2;
    // The faces are only in the page while they may be seen.
    put("pCards", cards.length === 2 ? (show ? cards.map((c) => cardHtml(c, "big")).join("") : cardHtml(null, "big") + cardHtml(null, "big")) : `<p class="fine">${v?.phase === "playing" ? "Not in this hand" : "Cards come when the hand is dealt"}</p>`);
    $("pHidden").classList.toggle("hidden", cards.length !== 2 || show);
    put("pMine", show && me?.hand ? esc(me.hand) : "");
    el.classList.toggle("peek", show);
  };
  const setPeek = (on: boolean) => {
    if (peeking === on) return;
    peeking = on;
    draw();
  };
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    setPeek(true);
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(ev, () => setPeek(false));
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") setPeek(true);
  });
  el.addEventListener("keyup", () => setPeek(false));
  return {
    draw,
    setPeek,
    get peeking() {
      return peeking;
    },
  };
}

/** The buttons of a turn: fold, check or call, bet or raise, all in, and what to do in advance. */
function betting(get: () => PokerView | null, o: { onTurn: () => void; keys?: boolean }) {
  let actId = Date.now(),
    raiseTo = 0,
    lastTurn = -1;
  /** The server's last refusal on this turn (shown instead of the usual reasons). */
  let serverMsg = "";
  const label = (id: string, text: string, key = "") => put(id, esc(text) + (o.keys && key ? ` <kbd>${key}</kbd>` : ""));
  const say = (msg: string) => put("pWhy", esc(msg));
  label("aFold", "Fold", "F");
  label("aAllin", "All-in", "A");
  label("rCancel", "Cancel", "Esc");
  // ——— Confirm sheet ———
  let onYes: (() => void) | null = null,
    askedAt = -1;
  /** `turn`: the question is about this turn only, and goes away with it. */
  const ask = (text: string, yes: string, fn: () => void, turn = -1) => {
    put("cText", esc(text));
    label("cYes", yes, "Enter");
    label("cNo", "Cancel", "Esc");
    onYes = fn;
    askedAt = turn;
    $("pConfirm").classList.remove("hidden");
    if (o.keys) $("cYes").focus();
  };
  const closeAsk = () => {
    onYes = null;
    $("pConfirm").classList.add("hidden");
  };
  $("cNo").onclick = closeAsk;
  $("cYes").onclick = () => {
    const f = onYes;
    closeAsk();
    f?.();
  };
  // ——— Actions ———
  async function send(type: string, amount?: number) {
    const v = get();
    if (!v?.me?.legal) return;
    error("");
    const id = ++actId;
    $("pRaise").classList.add("hidden");
    try {
      const r = await net.api("poker/act", { id, turn: v.turnNo, type, amount, t: Date.now() + net.offset });
      if (!r.accepted && r.error && r.error !== "Already applied") say((serverMsg = r.error));
    } catch (e) {
      error(e);
    }
  }
  $("aFold").onclick = () => {
    const v = get(),
      L = v?.me?.legal;
    if (!L) return;
    if (L.check) ask("Fold? You could check for free.", "Fold anyway", () => send("fold"), v!.turnNo);
    else send("fold");
  };
  $("aCall").onclick = () => {
    const L = get()?.me?.legal;
    if (!L) return;
    send(L.check ? "check" : "call");
  };
  $("aAllin").onclick = () => {
    const v = get(),
      L = v?.me?.legal;
    const s = v?.me ? v.seats[v.me.seat] : null;
    if (!L?.allIn || !s) return;
    ask(`Go all in for ${money(s.stack + s.bet)}?`, "All in", () => send("allin"), v!.turnNo);
  };
  const range = $<HTMLInputElement>("rRange");
  const setRaise = (to: number) => {
    const v = get(),
      L = v?.me?.legal;
    if (!L?.raise) return;
    const stepSz = v!.sb || 1;
    raiseTo = Math.max(L.minTo, Math.min(L.maxTo, to === L.maxTo ? to : Math.round(to / stepSz) * stepSz));
    range.value = String(raiseTo);
    put("rAmt", money(raiseTo));
    label("rGo", raiseTo >= L.maxTo ? `All in ${money(raiseTo)}` : `${L.isBet ? "Bet" : "Raise to"} ${money(raiseTo)}`, "Enter");
  };
  $("aRaise").onclick = () => {
    const v = get(),
      L = v?.me?.legal;
    if (!L?.raise) return;
    range.min = String(L.minTo);
    range.max = String(L.maxTo);
    range.step = String(v!.sb || 1);
    $("pRaise").classList.remove("hidden");
    setRaise(L.minTo);
    // The arrow keys then change the amount and Enter confirms it.
    if (o.keys) range.focus();
  };
  // The slider's steps may stop short of the whole stack: its far end means all of it.
  range.oninput = () => setRaise(Number(range.value) + Number(range.step) > Number(range.max) ? Number(range.max) : Number(range.value));
  const nudge = (d: number) => setRaise(raiseTo + d * (get()?.bb ?? 10));
  $("rMinus").onclick = () => nudge(-1);
  $("rPlus").onclick = () => nudge(1);
  $("rCancel").onclick = () => $("pRaise").classList.add("hidden");
  const quick = (k: string) => {
    const v = get(),
      L = v?.me?.legal;
    if (!v || !L) return;
    const call = L.call,
      pot = v.potTotal,
      mine = v.seats[v.me!.seat]!.bet;
    setRaise(k === "min" ? L.minTo : k === "max" ? L.maxTo : mine + call + Math.round((pot + call) * (k === "half" ? 0.5 : 1)));
    if (o.keys) range.focus();
  };
  document.querySelectorAll<HTMLButtonElement>("#pRaise [data-q]").forEach((b, i) => {
    if (o.keys) b.insertAdjacentHTML("beforeend", ` <kbd>${i + 1}</kbd>`);
    b.onclick = () => quick(b.dataset.q!);
  });
  // Raising needs this one confirm tap.
  $("rGo").onclick = () => {
    const L = get()?.me?.legal;
    if (!L?.raise) return;
    if (raiseTo >= L.maxTo) send("allin");
    else send("raise", raiseTo);
  };
  // Pre-actions while waiting.
  const preSync = () => net.api("poker/pre", { checkFold: $<HTMLInputElement>("preCF").checked, callAny: $<HTMLInputElement>("preCA").checked }).catch(error);
  $("preCF").onchange = () => {
    if ($<HTMLInputElement>("preCF").checked) $<HTMLInputElement>("preCA").checked = false;
    preSync();
  };
  $("preCA").onchange = () => {
    if ($<HTMLInputElement>("preCA").checked) $<HTMLInputElement>("preCF").checked = false;
    preSync();
  };
  // Timer bar.
  setInterval(() => {
    const v = get();
    if (!v?.me?.legal || !v.deadline) return;
    const left = Math.max(0, v.deadline - (Date.now() + net.offset));
    const bar = document.querySelector<HTMLElement>("#pTimer i");
    if (bar) bar.style.width = ((left / (v.options.timer * 1000)) * 100).toFixed(1) + "%";
    $("pTimer").classList.toggle("low", left < 6000);
  }, 200);
  /** A new snapshot: only the legal moves, with the right amounts. */
  function update(v: PokerView) {
    const me = v.me!,
      mine = v.seats[me.seat]!;
    const L = me.legal;
    const bet = v.street === "done" ? 0 : v.currentBet;
    put("pStats", `<span><small>STACK</small><b>${money(mine.stack)}</b></span><span><small>TO CALL</small><b>${money(Math.max(0, Math.min(mine.stack, bet - mine.bet)))}</b></span><span><small>POT</small><b>${money(v.potTotal)}</b></span><span><small>BET</small><b>${money(bet)}</b></span>`);
    $("pTimer").classList.toggle("hidden", !(L && v.deadline));
    const myTurn = !!L;
    $("pActs").classList.toggle("hidden", !myTurn);
    document.body.classList.toggle("myturn", myTurn);
    // A question about a turn that has gone must not be answered on the next one.
    if (onYes && askedAt >= 0 && (!L || askedAt !== v.turnNo)) closeAsk();
    if (myTurn && v.turnNo !== lastTurn) {
      lastTurn = v.turnNo;
      o.onTurn();
      $("pRaise").classList.add("hidden");
      serverMsg = "";
    }
    if (L) {
      label("aCall", L.check ? "Check" : L.callAllIn ? `Call ${money(L.call)} (all in)` : `Call ${money(L.call)}`, "C");
      label("aRaise", L.isBet ? "Bet" : "Raise", "R");
      $<HTMLButtonElement>("aRaise").disabled = !L.raise;
      $<HTMLButtonElement>("aAllin").disabled = !L.allIn;
      const reasons = [!L.check && L.why.check, !L.raise && L.why.raise].filter(Boolean) as string[];
      say(serverMsg || reasons.join(" · "));
    }
    // ——— Pre-actions while waiting ———
    const waiting = v.phase === "playing" && mine.inHand && !mine.folded && !mine.allIn && !L && v.street !== "done" && v.street !== "showdown";
    $("pPre").classList.toggle("hidden", !waiting);
    if (waiting) {
      $<HTMLInputElement>("preCF").checked = me.pre.checkFold;
      $<HTMLInputElement>("preCA").checked = me.pre.callAny;
    }
  }
  return { ask, closeAsk, send, update, quick, nudge, refuse: (m: string) => say((serverMsg = m)) };
}
/** How the hand ended, for one seat ("" while it's still going). */
function outcome(v: PokerView, seat: number): string {
  if (!v.result || v.street !== "done") return "";
  const won = v.result.awards.filter((a) => a.seat === seat).reduce((a, x) => a + x.amount, 0);
  const h = v.result.hands.find((x) => x.seat === seat);
  const winners = [...new Set(v.result.awards.map((a) => a.seat))].map((k) => v.seats[k]?.name ?? "?");
  const best = v.result.hands.find((x) => x.win);
  return won ? `<b>You win ${money(won)}</b>${h ? ` · ${esc(h.label)}` : v.result.byFold ? " · everyone folded" : ""}` : `${esc(winners.join(" & "))} ${winners.length > 1 ? "win" : "wins"}${best ? " · " + esc(best.label) : ""}`;
}

if (location.pathname === "/poker/phone") phone();
else tv();

// ——————————————————————————— TV ———————————————————————————
function tv() {
  void getAccount();
  const sel = (id: string, list: readonly number[], fmt: (n: number) => string, d: number) => `<select id="${id}">${list.map((n) => `<option value="${n}" ${n === d ? "selected" : ""}>${fmt(n)}</option>`).join("")}</select>`;
  app.innerHTML = `<canvas id="court" aria-label="3D poker table"></canvas>
<header class="topbar"><span></span><nav><a class="link" href="/unlimited" id="allGames">All games</a><button class="link" id="music">Music: Chill pop</button><button class="link" id="settingsOpen">Music &amp; sound</button><button class="link" id="sound">Sound on</button><button class="link" id="howtoOpen">How to play</button><button class="link" id="fullscreen">Fullscreen</button></nav></header>
<aside class="panel" id="panel">
  <div class="wordmark" aria-label="Sportle"><span><b>SPORT</b>LE</span><i></i></div>
  <p class="tagline">Poker. <b>On your phone, or right here.</b></p>
  <p class="pkfun" id="pkFun">♠ Play chips · just for fun. No real money, nothing to buy, no prizes.</p>
  <div id="setup">
    <div class="step" id="stepMode">
      <a class="link back" href="/unlimited">← All games</a>
      <h2 class="stephead">Who's playing?</h2>
      <button class="choice" id="goHere"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20M9 16v4M15 16v4"/></svg><span><b>Play on this computer</b><small>no phone needed · you against 1–7 bots</small></span><i>→</i></button>
      <button class="choice" id="goLocal"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="8" r="3.4"/><circle cx="16.5" cy="8.5" r="3"/><path d="M2 21c1-3.6 3.4-5.4 6-5.4s5 1.8 6 5.4M14 15.8c2.6-.4 5.6 1 7 5.2"/></svg><span><b>Friends here</b><small>everyone scans this QR · 2–8 seats · bots optional</small></span><i>→</i></button>
      <button class="choice" id="goBots"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="7" width="14" height="11" rx="3"/><path d="M12 3v4M9 12h.01M15 12h.01"/></svg><span><b>You vs bots</b><small>with your phone · 1–7 bots · Rookie, Club or Pro</small></span><i>→</i></button>
      <button class="choice" id="goOnline"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg><span><b>Online table</b><small>other households join with the room code on their phones</small></span><i>→</i></button>
      <button class="choice" id="goWatch"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/></svg><span><b>Watch a table</b><small>this screen joins someone's online table as a spectator</small></span><i>→</i></button>
    </div>
    <div class="step hidden" id="stepOptions">
      <button class="link back" id="backMode">← Who's playing</button>
      <h2 class="stephead" id="optHead">Table</h2>
      <div class="pkopts">
        <label for="myName" class="pkmyname hidden">Your name</label><input id="myName" class="pkmyname hidden" maxlength="16" autocomplete="off" placeholder="Player">
        <label for="optBots">Bots</label>${sel("optBots", [0, 1, 2, 3, 4, 5, 6, 7], (n) => (n ? String(n) : "None"), 2)}
        <label for="optLevel">Bot level</label><select id="optLevel"><option value="rookie">Rookie</option><option value="club" selected>Club</option><option value="pro">Pro</option></select>
        <label for="optStack">Starting chips</label>${sel("optStack", STACKS, money, 1000)}
        <label for="optBlinds">Blinds</label><select id="optBlinds"><option value="10">5 / 10</option><option value="20" selected>10 / 20</option><option value="50">25 / 50</option><option value="100">50 / 100</option></select>
        <label for="optEvery">Blinds go up</label>${sel("optEvery", BLIND_EVERY, (n) => (n ? `every ${n} hands` : "never"), 0)}
        <label for="optTimer">Time to act</label>${sel("optTimer", TIMERS, (n) => (n ? `${n} s` : "no timer"), 30)}
      </div>
      <button class="cta" id="create">Open the table <span>→</span></button>
    </div>
    <div class="step hidden" id="stepWatch">
      <button class="link back" id="backMode2">← Who's playing</button>
      <h2 class="stephead">Watch a table</h2>
      <p class="fine">Enter the room code from the host's screen. This screen shows the table only: nobody's cards.</p>
      <label for="watchCode">Room code</label><input id="watchCode" maxlength="6" autocomplete="off" placeholder="ABC123">
      <button class="cta" id="watch">Watch <span>→</span></button>
    </div>
  </div>
  <div id="lobby" class="hidden">
    <div class="eyebrow" id="connection">Connecting</div>
    <div id="pairing" class="pairing"><div class="qrtile"><canvas id="qr" class="qr"></canvas></div><div><small>Room code</small><div class="roomcode" id="roomcode"></div><p class="fine" id="pairHint">Scan with your phone camera.</p><button class="link" id="refreshPair">Refresh pairing link</button></div></div>
    <p class="fine pkinvite hidden" id="invite"></p>
    <div class="pkhere hidden" id="hereRow"><input id="hereName" maxlength="16" autocomplete="off" placeholder="Your name" aria-label="Your name"><button class="ghost" id="sitHere">Play on this computer</button></div>
    <div class="pkhere hidden" id="hereSeat"><span id="hereWho"></span><button class="ghost" id="sitOut">Sit out next hand</button><button class="ghost" id="standUp">Give up my seat</button></div>
    <p class="fine" id="lobbyMode"></p>
    <h3 class="bhead">Seats <small id="seatCount"></small></h3>
    <ol id="seats" class="border pkseats"></ol>
    <div class="bcontrols"><div class="row"><button id="addBot" class="ghost">+ Add a bot</button></div><button id="start" class="cta">Deal <span>→</span></button><div class="row inplay"><button id="pause" class="ghost">Pause</button><button id="resume" class="ghost">Resume</button><button id="endGame" class="ghost">End game</button></div></div>
    <button id="leave" class="link">← Leave the table</button>
  </div>
  <div id="error" role="alert"></div>
</aside>
<button class="paneltab" id="panelToggle" aria-controls="panel">Room</button>
<div class="pkover" id="pkOver" aria-live="polite"><div class="pkboard" id="pkBoard"></div><div class="pkpot" id="pkPot"></div>${Array.from({ length: 8 }, (_, i) => `<div class="pkseat hidden" id="pkSeat${i}"></div>`).join("")}</div>
<div class="pkbanner hidden" id="pkBanner" aria-live="assertive"></div>
<div class="pkinfo hidden" id="pkInfo"></div>
<div class="pklog hidden" id="pkLog"></div>
<section class="pkdock hidden" id="pkDock" aria-label="Your hand">
  <div class="pkdcards"><div class="pkcards" id="pCards" role="button" tabindex="0" aria-label="Your cards. Hold to peek when others are at the table."></div><p class="pkhidden hidden" id="pHidden">🔒 <b>Hold the cards<span class="pkbykey"> or <kbd>P</kbd></span> to peek</b></p><p class="pkmine" id="pMine"></p></div>
  <div class="pkdmain"><section class="pkstats" id="pStats"></section>${TIMER_HTML}${ACTS_HTML}<p class="pkdwait" id="pkWait" aria-live="polite"></p><div class="row pkdrow"><button class="cta hidden" id="nextHand"></button><button class="cta hidden" id="newGame"></button><button class="cta hidden" id="imBack">I'm back</button></div></div>
</section>
${CONFIRM_HTML}
<div class="message" id="message">Pick who's playing to open a table.</div>
<div class="gameover pkover2 hidden" id="gameover" role="dialog" aria-labelledby="goTitle"><small>FINAL STANDINGS</small><h2 id="goTitle">Game over</h2><div id="goBody"></div><button class="cta" id="again">Play again <kbd class="pkkey">N</kbd> <span>↻</span></button><p class="fine">Play chips · the chips reset every game.</p><p class="fine goerr" id="goErr" role="alert"></p><a class="link" href="/unlimited" id="backGames">Back to Games</a></div>
<dialog id="howto"><h2>How to play</h2><ol><li><b>Open a table</b> and scan the QR with each phone (up to 8 seats). Add bots if you like. Online: other households open the invite link or enter the room code on their phones.</li><li><b>Your phone is your hand.</b> Your two cards stay hidden: press and hold on them to peek. Nobody else's phone ever gets your cards, and neither does the TV.</li><li><b>No phone?</b> Pick <i>Play on this computer</i>. Use the buttons or the keys: <kbd>F</kbd> fold, <kbd>C</kbd> check or call, <kbd>R</kbd> bet or raise (arrows change the amount, <kbd>Enter</kbd> confirms), <kbd>A</kbd> all-in, <kbd>N</kbd> next hand. Alone with bots your cards lie open. When another person is at the table they stay face down: hold the cards, or hold <kbd>P</kbd>, to peek.</li><li><b>On your turn</b> the phone buzzes (or flashes): Fold, Check or Call, Bet/Raise (pick an amount, then confirm) or All-in.</li><li><b>No-limit Texas Hold'em</b>: two cards each, five shared cards (flop, turn, river), the best five-card hand wins. Blinds and the dealer button move round each hand. All-ins make side pots; ties split the pot.</li><li><b>Time to act</b>: when the timer runs out, the phone checks if it can, otherwise folds, and sits out until it acts again.</li><li>The game ends when one player has all the chips, or when the host ends it (standings by chips).</li></ol><p class="fine">Play chips only, just for fun: no real money, no buying chips, no prizes. Chips reset every game; signed-in players keep light stats (hands played and won, biggest pot).</p><button class="cta" id="howtoClose">Got it</button></dialog>`;
  let scene: PokerScene;
  try {
    scene = new PokerScene($<HTMLCanvasElement>("court"));
  } catch (e) {
    error(e);
    return;
  }
  let cur: PokerView | null = null;
  let host = false,
    watching = false,
    pair = "",
    publicOrigin: string | null = null,
    mode: "local" | "bots" | "online" = "local",
    here = false,
    back = false;
  const step = (id: string) => document.querySelectorAll(".step").forEach((el) => el.classList.toggle("hidden", el.id !== id));
  const opts = (m: typeof mode, onThis = false) => {
    mode = m;
    here = onThis;
    document.querySelectorAll(".pkmyname").forEach((el) => el.classList.toggle("hidden", !here));
    // Alone with bots nobody is waiting, so there is no clock unless you ask for one.
    $<HTMLSelectElement>("optTimer").value = here ? "0" : "30";
    ($<HTMLSelectElement>("optBots").options[0] as HTMLOptionElement).disabled = here;
    $("create").innerHTML = (here ? "Deal me in" : "Open the table") + " <span>→</span>";
    $("optHead").textContent = here ? "Play on this computer" : m === "bots" ? "You vs bots" : m === "online" ? "Online table" : "Friends here";
    $<HTMLSelectElement>("optBots").value = m === "bots" ? "3" : m === "online" ? "0" : "0";
    step("stepOptions");
  };
  $("goHere").onclick = () => opts("bots", true);
  $("goLocal").onclick = () => opts("local");
  $("goBots").onclick = () => opts("bots");
  $("goOnline").onclick = () => opts("online");
  $("goWatch").onclick = () => step("stepWatch");
  $("backMode").onclick = $("backMode2").onclick = () => step("stepMode");
  $("create").onclick = () => create().catch(error);
  $("watch").onclick = () => watch($<HTMLInputElement>("watchCode").value).catch(error);
  $("howtoOpen").onclick = () => $<HTMLDialogElement>("howto").showModal();
  $("howtoClose").onclick = () => $<HTMLDialogElement>("howto").close();
  $("fullscreen").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  $("panelToggle").onclick = () => document.body.classList.toggle("panel-open");
  const music = mountSound({ scene, musicBtn: $("music"), soundBtn: $("sound"), openBtn: $("settingsOpen"), sfxNote: "cards, chips, wins" });
  fetch("/api/config")
    .then((r) => r.json())
    .then((c) => {
      publicOrigin = c.publicOrigin;
      if (net.room) pairing();
    })
    .catch(() => {});
  const act = (id: string, fn: () => unknown) =>
    ($(id).onclick = () => {
      error("");
      Promise.resolve().then(fn).catch(error);
    });
  function pairing() {
    $("roomcode").textContent = net.room;
    const qr = $<HTMLCanvasElement>("qr");
    qr.classList.add("hidden");
    $("refreshPair").classList.toggle("hidden", !pair);
    if (watching && !host) {
      $("pairHint").textContent = "Spectator screen: the table only, nobody's cards.";
    }
    if (!pair) return;
    if (publicOrigin) {
      const url = publicOrigin + "/poker/phone?room=" + net.room + "#pair=" + pair;
      try {
        drawQR(qr, url);
        qr.classList.remove("hidden");
        $("pairHint").textContent = "Scan to take a seat. Manual code: " + net.room + ".";
      } catch (e) {
        $("pairHint").textContent = String(e);
      }
      const link = publicOrigin + "/poker/phone?room=" + net.room;
      $("invite").innerHTML = `Invite another household: open <b>${esc(link)}</b> on a phone (or ${esc(publicOrigin)}/poker/phone and the code <b>${esc(net.room)}</b>). A second TV can choose <i>Watch a table</i>.`;
    } else {
      $("pairHint").textContent = "Phones need HTTPS. Run npm run tunnel (or deploy and set PUBLIC_ORIGIN). Localhost is a desktop preview only.";
      $("pairHint").classList.add("notice");
      $("invite").textContent = "";
    }
  }
  // Keep a pairing link alive so typed room codes keep working (links expire after 10 minutes).
  setInterval(() => {
    if (net.credential && pair && !net.gone)
      net
        .api("pair", {})
        .then((r) => {
          pair = r.pair;
          sessionStorage.setItem(host ? "poker-host" : "poker-watch", JSON.stringify({ room: net.room, credential: net.credential, pair }));
          pairing();
        })
        .catch(() => {});
  }, 300000);
  function entered() {
    $("setup").classList.add("hidden");
    $("lobby").classList.remove("hidden");
    document.body.classList.add("in-room");
    document.body.classList.toggle("pkwatch", watching && !host);
    pairing();
    net.clock().catch(error);
    net.stream();
  }
  async function create() {
    const bb = Number($<HTMLSelectElement>("optBlinds").value);
    const r = await net.api("create", {
      game: "poker",
      mode,
      bots: Number($<HTMLSelectElement>("optBots").value),
      options: { stack: Number($<HTMLSelectElement>("optStack").value), bb, blindEvery: Number($<HTMLSelectElement>("optEvery").value), timer: Number($<HTMLSelectElement>("optTimer").value), botLevel: $<HTMLSelectElement>("optLevel").value },
      ...(location.hash.includes("seed=") ? { seed: Number(hash.get("seed")) } : {}),
    });
    net.room = r.code;
    net.credential = r.credential;
    host = true;
    pair = r.pair;
    publicOrigin = r.publicOrigin;
    sessionStorage.setItem(dailyStorageKey("poker-host"), JSON.stringify({ room: r.code, credential: r.credential, pair: r.pair }));
    render(r.state);
    try {
      if (here) {
        await sit($<HTMLInputElement>("myName").value);
        await net.api("start", {});
      }
    } finally {
      entered();
    }
  }
  /** Take a seat at this screen, with no phone. After a reload it gives the same seat back. */
  async function sit(name: string) {
    name = name.trim().slice(0, 16);
    if (name) localStorage.setItem("poker-name", name);
    await net.api("poker/seat", { name: name || "Player", outfit: localStorage.getItem("pov-outfit") || "classic" });
  }
  {
    const fill = (name: string) => {
      for (const id of ["myName", "hereName"]) if (!$<HTMLInputElement>(id).value) $<HTMLInputElement>(id).value = name.slice(0, 16);
    };
    fill(localStorage.getItem("poker-name") ?? "");
    getAccount().then((a) => a && fill(a.name));
  }
  async function watch(code: string) {
    const room = code.trim().toUpperCase();
    if (!/^[A-F0-9]{6}$/.test(room)) throw Error("Enter the six-character room code.");
    net.room = room;
    const r = await net.api("join", { role: "display" });
    net.credential = r.credential;
    pair = r.pair;
    watching = true;
    sessionStorage.setItem(dailyStorageKey("poker-watch"), JSON.stringify({ room, credential: r.credential, pair }));
    render(r.state);
    entered();
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(dailyStorageKey("poker-host")) || "null") ?? JSON.parse(sessionStorage.getItem(dailyStorageKey("poker-watch")) || "null");
    if (saved?.room && saved.credential) {
      net.room = saved.room;
      net.credential = saved.credential;
      pair = saved.pair;
      host = !!sessionStorage.getItem(dailyStorageKey("poker-host"));
      watching = !host;
      back = true;
      entered();
    } else if (params.get("watch")) watch(params.get("watch")!).catch(error);
  } catch {
    /* fresh start */
  }
  net.onStatus = (s) => put("connection", esc(s) + " · " + net.room + (watching && !host ? " · spectator" : ""));
  net.onGone = () => {
    sessionStorage.removeItem(dailyStorageKey("poker-host"));
    sessionStorage.removeItem(dailyStorageKey("poker-watch"));
    location.reload();
  };
  net.onState = (s) => {
    if (s.game === "poker") render(s.state as PokerView);
  };
  act("refreshPair", async () => {
    pair = (await net.api("pair", {})).pair;
    pairing();
  });
  act("start", () => net.api("start", {}));
  act("addBot", () => net.api("poker/bot", {}));
  act("pause", () => net.api("pause", {}));
  act("resume", () => net.api("resume", {}));
  act("endGame", () => (confirm("End the game now? Standings go by chips.") ? net.api("poker/end", {}) : null));
  $("again").onclick = () => {
    $("goErr").textContent = "";
    net.api("rematch", {}).catch((e) => ($("goErr").textContent = e instanceof Error ? e.message : String(e)));
  };
  act("leave", () => {
    sessionStorage.removeItem(dailyStorageKey("poker-host"));
    sessionStorage.removeItem(dailyStorageKey("poker-watch"));
    net.stop();
    location.href = "/poker";
  });
  $("seats").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-bot]");
    if (!b || !host) return;
    net.api(b.dataset.do === "style" ? "poker/botstyle" : "poker/unbot", { id: b.dataset.bot }).catch(error);
  });
  if (location.hash.includes("test"))
    (window as any).__pokerTv = {
      get state() {
        return cur;
      },
      api: (a: string, d: unknown) => net.api(a, d),
    };
  // ——— Playing at this computer, with no phone ———
  /** Someone else is at the table, so this screen isn't yours alone. */
  const company = (v: PokerView) => v.seats.some((s) => s && !s.bot && s.id !== v.me?.id);
  const cards = cardsPanel(
    () => cur,
    () => !!cur?.me && !company(cur),
  );
  const bet = betting(() => cur, { keys: true, onTurn: () => scene.tone(620, 830, 0.16, 0.05, "triangle") });
  const dock = $("pkDock");
  // The table keeps the part of the screen above your hand.
  new ResizeObserver(() => document.body.style.setProperty("--dock", dock.offsetHeight + "px")).observe(dock);
  $("nextHand").innerHTML = "Next hand <kbd>N</kbd>";
  $("newGame").innerHTML = "New game <kbd>N</kbd>";
  act("sitHere", () => sit($<HTMLInputElement>("hereName").value));
  act("sitOut", () => net.api("poker/sitout", { on: true }));
  act("imBack", () => net.api("poker/sitout", { on: false }));
  act("standUp", () => bet.ask("Give up your seat? Your chips leave with you (they're play chips).", "Give up my seat", () => net.api("poker/leave", {}).catch(error)));
  act("nextHand", () => net.api("poker/next", {}));
  act("newGame", async () => {
    if (cur?.phase === "playing") await net.api("poker/end", {});
    await net.api("rematch", {});
  });
  function mine(v: PokerView) {
    const me = v.me,
      seat = me ? v.seats[me.seat]! : null;
    const playing = v.phase === "playing";
    const others = company(v);
    $("hereRow").classList.toggle("hidden", !!me || v.seats.every(Boolean));
    $("hereSeat").classList.toggle("hidden", !me);
    dock.classList.toggle("hidden", !me || !playing);
    document.body.classList.toggle("pkme", !!me && playing);
    document.body.classList.toggle("pkseat", !!me);
    scene.low = !!me && playing;
    if (!me || !seat) {
      bet.closeAsk();
      document.body.classList.remove("myturn");
      return;
    }
    // The page was reloaded: say you're here again, so a seat that timed out is dealt in.
    if (back) sit("").catch(error);
    back = false;
    put("hereWho", `You're in seat ${me.seat + 1}, on this computer.`);
    $("sitOut").classList.toggle("hidden", !playing || seat.sitOutNext || seat.sittingOut);
    cards.draw();
    bet.update(v);
    const over = v.street === "done" && !!v.result;
    $("nextHand").classList.toggle("hidden", !(playing && over && !others && seat.stack > 0 && !v.paused));
    $("newGame").classList.toggle("hidden", !(playing && host && seat.busted && !others && !dailyDate));
    $("imBack").classList.toggle("hidden", !(playing && (seat.sitOutNext || seat.sittingOut)));
    const act = v.toAct >= 0 ? v.seats[v.toAct] : null;
    put(
      "pkWait",
      v.paused
        ? "Paused"
        : seat.busted
          ? `<b>You're out of chips.</b>${over ? " " + outcome(v, me.seat) : ""}`
          : over
            ? outcome(v, me.seat)
            : seat.sittingOut
              ? "<b>Sitting out.</b> You'll be dealt in when you're back."
              : me.legal
                ? ""
                : !seat.inHand
                  ? "You're in from the next hand."
                  : `${seat.folded ? "You folded. " : seat.allIn ? "You're all in. " : ""}${act ? `${esc(act.name)} is thinking…` : ""}`,
    );
  }
  /** Keys do what the buttons on the screen do, and only while those can be pressed. */
  const press = (id: string) => {
    const b = $<HTMLButtonElement>(id);
    if (b.offsetParent && !b.disabled) b.click();
  };
  addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (!cur?.me || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
    if (t.closest("select, textarea, input:not([type=range]):not([type=checkbox])")) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === "p") return cards.setPeek(true);
    const onButton = !!t.closest("button, a, summary");
    if (shown("pConfirm")) {
      if (key === "Escape") bet.closeAsk();
      else if (key === "Enter" && !onButton && !e.repeat) press("cYes");
      return;
    }
    if (shown("pActs") && shown("pRaise")) {
      const way = key === "ArrowRight" || key === "ArrowUp" ? 1 : key === "ArrowLeft" || key === "ArrowDown" ? -1 : 0;
      if (way) {
        e.preventDefault();
        return bet.nudge(way);
      }
      if (key === "Escape") return press("rCancel");
      if (key === "Enter" && !onButton && !e.repeat) return press("rGo");
      const q = ["min", "half", "pot", "max"][Number(key) - 1];
      if (q) return bet.quick(q);
    }
    if (e.repeat) return;
    if (key === "f") press("aFold");
    else if (key === "c") press("aCall");
    else if (key === "r") press("aRaise");
    else if (key === "a") press("aAllin");
    else if (key === "n") press(shown("gameover") ? "again" : shown("newGame") ? "newGame" : "nextHand");
  });
  addEventListener("keyup", (e) => e.key.toLowerCase() === "p" && cards.setPeek(false));
  addEventListener("blur", () => cards.setPeek(false));
  // Heartbeat: keeps the seat "connected". A phone does this with its input packets.
  setInterval(() => {
    if (cur?.me && net.credential && !net.gone) net.api("poker/here", {}).catch(() => {});
  }, 2000);
  setInterval(() => {
    if (cur?.me && net.credential && !net.gone) net.clock().catch(() => {});
  }, 15000);
  // ——— Overlays follow the 3D table every frame ———
  const place = (el: HTMLElement, p: [number, number] | null, keep = false) => {
    if (!p) return void (el.style.display = "none");
    el.style.display = "";
    let [x, y] = p;
    if (keep) {
      // Keep seat panels on screen.
      const hw = el.offsetWidth / 2 + 8,
        hh = el.offsetHeight / 2 + 8;
      x = Math.max(hw, Math.min(innerWidth - hw, x));
      y = Math.max(hh + 84, Math.min(scene.canvas.clientHeight - hh - (cur?.me ? 0 : 70), y));
    }
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
  };
  const follow = () => {
    requestAnimationFrame(follow);
    const v = cur;
    if (!v || v.phase === "lobby") return;
    for (let i = 0; i < 8; i++) {
      const el = $("pkSeat" + i);
      if (!v.seats[i]) continue;
      const [x, z] = seatPoint(i, 1.52);
      place(el, scene.project(x, 1.85, z), true);
    }
    const [bx, bz] = boardPoint(2);
    place($("pkBoard"), scene.project(bx, TABLE_Y, bz));
    place($("pkPot"), scene.project(0, TABLE_Y, 0.62));
    // Timer bars.
    const left = v.deadline ? Math.max(0, v.deadline - (Date.now() + net.offset)) : 0;
    const bar = document.querySelector<HTMLElement>(`#pkSeat${v.toAct} .pktimer i`);
    if (bar && v.options.timer) bar.style.width = ((left / (v.options.timer * 1000)) * 100).toFixed(1) + "%";
    const secs = document.querySelector<HTMLElement>(`#pkSeat${v.toAct} .pktimer b`);
    if (secs) secs.textContent = v.deadline ? Math.ceil(left / 1000) + "s" : "";
  };
  follow();
  // Callouts: an action shows on its seat for ~2.4 s.
  const calloutUntil = new Map<number, { n: number; until: number }>();
  // ——— Rendering ———
  function render(v: PokerView) {
    cur = v;
    mine(v);
    scene.update(v);
    const playing = v.phase !== "lobby";
    const live = v.phase === "playing";
    music.intensity = live ? 1 : 0;
    document.body.classList.toggle("playing", playing);
    $("start").classList.toggle("hidden", !host || v.phase !== "lobby");
    $("addBot").classList.toggle("hidden", !host || v.phase === "playing" && v.street !== "done" && v.street !== "waiting");
    $("pause").classList.toggle("hidden", !host || !live || v.paused);
    $("resume").classList.toggle("hidden", !host || !v.paused);
    $("endGame").classList.toggle("hidden", !host || !live);
    $("invite").classList.toggle("hidden", v.mode !== "online" && !watching);
    put("lobbyMode", `${v.mode === "online" ? "Online table" : v.mode === "bots" ? "You vs bots" : "Friends here"} · ${money(v.options.stack)} each · blinds ${v.options.sb}/${v.options.bb}${v.options.blindEvery ? ` (up every ${v.options.blindEvery} hands)` : ""} · ${v.options.timer ? v.options.timer + " s to act" : "no timer"} · bots: ${v.options.botLevel}`);
    const seated = v.seats.filter(Boolean) as SeatView[];
    put("seatCount", `${seated.length}/8`);
    put(
      "seats",
      seated.length
        ? seated
            .map(
              (s) =>
                `<li><span class="num" data-seat="${s.seat}">${s.seat + 1}</span><b>${esc(s.name)}</b><small>${s.bot ? `bot · ${s.level} · ${STYLE_NAME[s.style!] ?? ""}` : s.id === v.me?.id ? "you · this computer" : s.screen ? (s.away ? "away" : "on a computer") : s.away ? "phone away" : "phone ✓"}${playing ? ` · ${money(s.stack)}` : ""}</small>${host && s.bot && v.phase === "lobby" ? `<span class="pkbotbtns"><button class="ghost" data-bot="${s.id}" data-do="style">Style</button><button class="ghost" data-bot="${s.id}" data-do="remove" aria-label="Remove ${esc(s.name)}">✕</button></span>` : ""}</li>`,
            )
            .join("")
        : `<li class="empty">No one yet: scan the QR, or play on this computer.</li>`,
    );
    const humans = seated.filter((s) => !s.bot).length;
    $("start").innerHTML = (seated.length >= 2 ? "Deal" : "Need 2 players") + " <span>→</span>";
    ($("start") as HTMLButtonElement).disabled = seated.length < 2;
    void humans;
    // ——— Table overlays ———
    $("pkOver").classList.toggle("hidden", !playing);
    const wins = winningCards(v);
    put("pkBoard", v.board.length ? v.board.map((c) => cardHtml(c, wins.has(c) ? "win" : "")).join("") : "");
    const potNow = v.pots.reduce((a, p) => a + p.amount, 0);
    put(
      "pkPot",
      v.street === "done" || !potNow
        ? ""
        : v.pots.length > 1
          ? v.pots.map((p, i) => `<span><small>${i ? "SIDE POT " + i : "MAIN POT"}</small><b>${money(p.amount)}</b></span>`).join("")
          : `<span><small>POT</small><b>${money(potNow)}</b></span>`,
    );
    const now = performance.now();
    for (let i = 0; i < 8; i++) {
      const s = v.seats[i];
      $("pkSeat" + i).classList.toggle("hidden", !s || !playing);
      if (!s) continue;
      if (s.last && calloutUntil.get(i)?.n !== s.last.n) calloutUntil.set(i, { n: s.last.n, until: now + 2400 });
      const call = s.last && (calloutUntil.get(i)?.until ?? 0) > now && s.last.kind !== "sb" && s.last.kind !== "bb" ? actionWords(s.last) : "";
      const hand = v.result?.hands.find((h) => h.seat === i);
      const won = v.result?.awards.filter((a) => a.seat === i).reduce((a, x) => a + x.amount, 0) ?? 0;
      const badges = [v.button === i ? `<em class="b-d">D</em>` : "", v.sbSeat === i && v.street !== "waiting" ? `<em class="b-sb">SB</em>` : "", v.bbSeat === i && v.street !== "waiting" ? `<em class="b-bb">BB</em>` : ""].join("");
      const st = status(s, v);
      const el = $("pkSeat" + i);
      el.className = `pkseat${v.toAct === i ? " turn" : ""}${s.folded || s.sittingOut || s.busted ? " out" : ""}${won && v.street === "done" ? " won" : ""}`;
      put(
        "pkSeat" + i,
        `${call ? `<div class="pkcall k-${s.last!.kind}">${esc(call)}</div>` : ""}<div class="pkname"><i data-seat="${i}"></i><b>${esc(s.name)}</b>${badges}</div><div class="pkstack">${money(s.stack)}${s.bet ? ` <small>bet ${money(s.bet)}</small>` : ""}</div>${st ? `<div class="pkst">${st}</div>` : ""}${v.toAct === i && v.deadline ? `<div class="pktimer"><i></i><b></b></div>` : ""}${s.shown ? `<div class="pkshown">${s.shown.map((c) => cardHtml(c, wins.has(c) && hand?.win ? "win" : "")).join("")}</div>` : ""}${hand ? `<div class="pklabel${hand.win ? " win" : ""}">${esc(hand.label)}</div>` : ""}${won && v.street === "done" ? `<div class="pkwon">+${money(won)}</div>` : ""}`,
      );
    }
    // ——— Banner: the winner and the winning hand ———
    let banner = "";
    if (v.result && v.street === "done") {
      const byWinner = new Map<number, number>();
      for (const a of v.result.awards) byWinner.set(a.seat, (byWinner.get(a.seat) ?? 0) + a.amount);
      banner = [...byWinner]
        .map(([k, amt]) => {
          const h = v.result!.hands.find((x) => x.seat === k);
          return `<b>${esc(v.seats[k]?.name ?? "?")}</b> wins ${money(amt)}${h ? ` · ${esc(h.label)}` : v.result!.byFold ? " · everyone else folded" : ""}`;
        })
        .join("<br>");
    }
    $("pkBanner").classList.toggle("hidden", !banner);
    put("pkBanner", banner);
    $("pkInfo").classList.toggle("hidden", !live);
    put("pkInfo", `<span>HAND <b>${v.handNo}</b></span><span>${esc(STREET[v.street] ?? "")}</span><span>BLINDS <b>${v.sb}/${v.bb}</b></span>${v.nextLevelIn ? `<span>UP IN <b>${v.nextLevelIn}</b></span>` : ""}`);
    $("pkLog").classList.toggle("hidden", !live);
    put("pkLog", v.log.slice(-6).map((l) => `<p>${esc(l)}</p>`).join(""));
    put("message", esc(v.paused ? "Paused" : v.phase === "lobby" ? (seated.length >= 2 ? "Ready when you are: press Deal" : "Scan the QR to take a seat · add bots in the panel") : v.toAct >= 0 ? `${v.seats[v.toAct]?.name ?? ""} to act${v.currentBet ? ` · ${money(v.currentBet)} to call` : ""}` : v.message));
    // ——— Final standings ———
    $("gameover").classList.toggle("hidden", v.phase !== "over");
    if (v.phase === "over") {
      const w = v.standings.filter((s) => s.place === 1);
      put("goTitle", esc(w.map((s) => s.name).join(" & ")) + (w.length > 1 ? " share 1st!" : " wins!"));
      put("goBody", `<table class="drank"><thead><tr><th></th><th>Player</th><th>Chips</th></tr></thead><tbody>${v.standings.map((s) => `<tr><td>${ordinal(s.place)}</td><th>${esc(s.name)}${s.bot ? " <small>bot</small>" : ""}</th><td>${money(s.stack)}</td></tr>`).join("")}</tbody></table>`);
      $("again").classList.toggle("hidden", !host);
    }
  }
}

// ——————————————————————————— PHONE ———————————————————————————
function phone() {
  app.innerHTML = `<div class="phone pkphone"><header class="phead"><div class="logo"><b>Sport</b>le</div><span class="pstat"><span>POKER</span>·<i class="dot" id="pDot"></i><span id="connection">NOT CONNECTED</span></span></header>
<div id="join" class="card"><div class="ruler" aria-hidden="true"></div><h1>Your hand.<br>On your phone.</h1><p>Your cards stay on this phone. Peek, then bet, call or fold from here.</p><p class="pkfun">♠ Play chips · just for fun</p><div class="number">01 / TAKE A SEAT</div><label for="code">Room code</label><input id="code" maxlength="6" autocomplete="off" placeholder="ABC123"><label for="nickname">Your name</label><input id="nickname" maxlength="16" placeholder="Player"><label for="outfit">Outfit</label><select id="outfit">${OUTFITS.map((o) => `<option value="${o.id}">${o.name}</option>`).join("")}</select><button class="full" id="connect">Take a seat</button></div>
<div id="controls" class="hidden">
  <section class="pktable" id="pTable" aria-label="The table"></section>
  <section class="pkhand" id="pHand">
    <div class="pkcards" id="pCards" role="button" tabindex="0" aria-label="Your cards. Press and hold to peek."></div>
    <p class="pkhidden" id="pHidden">🔒 Cards are hidden · <b>press and hold to peek</b></p>
    <p class="pkmine" id="pMine"></p>
  </section>
  <section class="pkstats" id="pStats"></section>
  ${TIMER_HTML}
  ${ACTS_HTML}
  <section class="pkres hidden" id="pRes"></section>
  <section class="pkhist" id="pHist" aria-label="This hand"></section>
  <details class="pkmenu" id="pMenu"><summary>Seat &amp; settings</summary>
    <div class="row"><button class="ghost" id="sitOut">Sit out next hand</button><button class="ghost hidden" id="imBack">I'm back</button><button class="ghost" id="leaveSeat">Leave seat</button></div>
    <label class="check"><input type="checkbox" id="optTilt"> Tilt the phone up toward you to peek</label>
    <label class="check"><input type="checkbox" id="optGest"> Motion gestures: tap face-down twice = check · flick away = fold · push forward = all-in (fold and all-in still ask)</label>
    <p class="fine" id="pAcct"></p>
  </details>
</div>
${CONFIRM_HTML}
<div id="error" role="alert"></div><div class="gflash" id="flash"></div></div>`;
  document.body.classList.add("controller");
  $<HTMLInputElement>("code").value = params.get("room") || "";
  {
    const name = localStorage.getItem("poker-name");
    if (name) $<HTMLInputElement>("nickname").value = name;
    const o = $<HTMLSelectElement>("outfit");
    const so = localStorage.getItem("pov-outfit");
    if (OUTFITS.some((x) => x.id === so)) o.value = so!;
    o.onchange = () => localStorage.setItem("pov-outfit", o.value);
  }
  getAccount().then((a) => {
    if (a && !localStorage.getItem("poker-name")) $<HTMLInputElement>("nickname").value = a.name.slice(0, 16);
  });
  let state: PokerView | null = null;
  let seq = 0,
    inflight = 0,
    tiltPeek = false,
    gestures = localStorage.getItem("poker-gestures") === "1",
    tiltOn = localStorage.getItem("poker-tilt") === "1",
    wake: any = null,
    sensorsOn = false;
  const tilt = new PeekTilt();
  const reader = new GestureReader();
  $<HTMLInputElement>("optTilt").checked = tiltOn;
  $<HTMLInputElement>("optGest").checked = gestures;
  /** Turn: a buzz on Android; iPhone has no web vibration, so the screen flashes instead. */
  const flash = () => {
    navigator.vibrate?.([120, 60, 120]);
    const f = $("flash");
    f.classList.remove("on");
    void f.offsetWidth;
    f.classList.add("on");
  };
  const cards = cardsPanel(() => state, () => tiltPeek);
  const bet = betting(() => state, { onTurn: flash });
  // ——— Sensors (only for tilt-to-peek and gestures, both optional) ———
  const enableSensors = async () => {
    if (sensorsOn) return true;
    try {
      if (!window.isSecureContext) throw Error("Motion needs HTTPS (open the link from the TV's QR).");
      const D = (window as any).DeviceMotionEvent,
        O = (window as any).DeviceOrientationEvent;
      if (!D || !O) throw Error("This browser has no motion sensors. The buttons work as usual.");
      const asks = [];
      if (typeof D.requestPermission === "function") asks.push(D.requestPermission());
      if (typeof O.requestPermission === "function") asks.push(O.requestPermission());
      const res = await Promise.all(asks);
      if (res.some((v) => v !== "granted")) throw Error("Motion permission denied. The buttons still work.");
      addEventListener("deviceorientation", (e) => {
        if (e.beta === null || e.gamma === null) return;
        const on = tiltOn && tilt.feed(e.beta, e.gamma);
        if (on !== tiltPeek) {
          tiltPeek = on;
          cards.draw();
        }
      });
      addEventListener("devicemotion", (e) => {
        if (!gestures) return;
        const a = e.acceleration,
          g = e.accelerationIncludingGravity,
          r = e.rotationRate;
        if (!a || !g || !r) return;
        const out = reader.feed({ t: performance.now(), ax: a.x || 0, ay: a.y || 0, az: a.z || 0, gx: g.x || 0, gy: g.y || 0, gz: g.z || 0, ra: r.alpha || 0, rb: r.beta || 0, rg: r.gamma || 0 });
        if (out) gesture(out);
      });
      sensorsOn = true;
      return true;
    } catch (e) {
      error(e);
      return false;
    }
  };
  $<HTMLInputElement>("optTilt").onchange = async (e) => {
    const on = (e.target as HTMLInputElement).checked;
    if (on && !(await enableSensors())) return void ((e.target as HTMLInputElement).checked = false);
    tiltOn = on;
    tiltPeek = false;
    localStorage.setItem("poker-tilt", on ? "1" : "0");
    cards.draw();
  };
  $<HTMLInputElement>("optGest").onchange = async (e) => {
    const on = (e.target as HTMLInputElement).checked;
    if (on && !(await enableSensors())) return void ((e.target as HTMLInputElement).checked = false);
    gestures = on;
    reader.reset();
    localStorage.setItem("poker-gestures", on ? "1" : "0");
  };
  function gesture(g: Gesture) {
    const L = state?.me?.legal;
    if (!L) return;
    navigator.vibrate?.(40);
    if (g === "check") {
      if (L.check) bet.send("check");
      else {
        navigator.vibrate?.([60, 60, 60]);
        bet.refuse(L.why.check ?? "Can't check");
      }
    } else if (g === "fold") bet.ask("Fold this hand?", "Fold", () => bet.send("fold"), state!.turnNo);
    else if (g === "allin" && L.allIn) bet.ask(`Go all in for ${money((state!.me ? state!.seats[state!.me.seat]?.stack : 0) ?? 0)}?`, "All in", () => bet.send("allin"), state!.turnNo);
  }
  $("sitOut").onclick = () => net.api("poker/sitout", { on: true }).catch(error);
  $("imBack").onclick = () => net.api("poker/sitout", { on: false }).catch(error);
  $("leaveSeat").onclick = () =>
    bet.ask("Leave your seat? Your chips leave with you (they're play chips).", "Leave seat", async () => {
      await net.api("poker/leave", {}).catch(() => {});
      localStorage.removeItem("poker-controller-" + net.room);
      net.stop();
      location.replace("/poker/phone?room=" + net.room);
    });
  // ——— Joining ———
  async function claim(credential?: string) {
    const room = (params.get("room") || $<HTMLInputElement>("code").value).trim().toUpperCase();
    if (!/^[A-F0-9]{6}$/.test(room)) throw Error("Enter the six-character room code from the TV.");
    net.room = room;
    const name = ($<HTMLInputElement>("nickname")?.value || localStorage.getItem("poker-name") || "Player").trim();
    const r = await net.api("join", { name, pair: hash.get("pair") || undefined, credential, outfit: localStorage.getItem("pov-outfit") || "classic" });
    localStorage.setItem("poker-controller-" + room, r.credential);
    if (!credential) {
      localStorage.setItem("poker-name", name);
      // A fresh page without the pairing token in the address. (Tests keep their hooks.)
      location.replace("/poker/phone?room=" + room + (location.hash.includes("test") ? "&test=1#test" : ""));
      return;
    }
    net.credential = r.credential;
    seq = r.seq + 1;
    document.body.classList.add("joined");
    $("join").replaceChildren();
    $("join").classList.add("hidden");
    $("controls").classList.remove("hidden");
    phoneState(r.state);
    await net.clock();
    net.stream();
    if ("wakeLock" in navigator) wake = await (navigator as any).wakeLock.request("screen").catch(() => null);
    if (tiltOn || gestures) enableSensors();
  }
  $("connect").onclick = () => claim().catch(error);
  {
    const room = (params.get("room") || "").toUpperCase();
    const savedCred = localStorage.getItem("poker-controller-" + room);
    if (/^[A-F0-9]{6}$/.test(room) && savedCred) {
      $("join").classList.add("hidden");
      claim(savedCred).catch(() => {
        localStorage.removeItem("poker-controller-" + room);
        location.replace("/poker/phone?room=" + room);
      });
    }
  }
  net.onStatus = (s) => {
    put("connection", esc(s.toUpperCase()));
    $("pDot").className = "dot" + (s === "Connected" ? " live" : " wait");
  };
  net.onGone = (reason) => error(reason + ". Scan the QR on the TV again.");
  net.onState = (s) => {
    if (s.game === "poker") phoneState(s.state as PokerView);
  };
  function phoneState(v: PokerView) {
    state = v;
    const me = v.me;
    if (!me) {
      put("pTable", `<p class="fine">You're not seated at this table. ${v.phase === "lobby" ? "" : ""}<a href="/poker/phone?room=${esc(net.room)}">Take a seat again</a></p>`);
      $("pActs").classList.add("hidden");
      return;
    }
    const mine = v.seats[me.seat]!;
    // ——— Compact table: board, pot, seats ———
    const wins = winningCards(v);
    put(
      "pTable",
      `<div class="pkhead"><span>${v.phase === "lobby" ? "Waiting for the host to deal" : v.phase === "over" ? "Game over" : `Hand ${v.handNo} · ${STREET[v.street]}`}</span><span>Blinds ${v.sb || v.options.sb}/${v.bb || v.options.bb}</span></div><div class="pkmini">${[0, 1, 2, 3, 4].map((i) => (v.board[i] ? cardHtml(v.board[i], "mini" + (wins.has(v.board[i]) ? " win" : "")) : `<span class="pkcard slot mini"></span>`)).join("")}</div><div class="pkpotline">${v.pots.length > 1 ? v.pots.map((p, i) => `${i ? "Side " + i : "Main"} ${money(p.amount)}`).join(" · ") : `Pot ${money(v.potTotal)}`}</div><ul class="pkminiseats">${v.seats
        .filter((s): s is SeatView => !!s)
        .map((s) => `<li class="${v.toAct === s.seat ? "turn" : ""}${s.seat === me.seat ? " me" : ""}${s.folded || s.sittingOut || s.busted ? " out" : ""}"><i data-seat="${s.seat}"></i><b>${esc(s.name)}</b>${v.button === s.seat ? "<em>D</em>" : ""}<span>${money(s.stack)}</span>${s.bet ? `<small>bet ${money(s.bet)}</small>` : ""}<small>${s.shown ? s.shown.map((c) => cardText(c)).join(" ") : status(s, v) === "TO ACT" ? "…" : status(s, v).toLowerCase()}</small></li>`)
        .join("")}</ul>`,
    );
    cards.draw();
    bet.update(v);
    // ——— Result ———
    let res = outcome(v, me.seat);
    if (v.phase === "over") {
      const place = v.standings.find((s) => s.id === me.id);
      res = `<b>Game over</b> · you finished ${place ? ordinal(place.place) : ""} with ${money(mine.stack)}.<br><small>Play again from the TV keeps your seat.</small>`;
    } else if (mine.busted) res = "<b>You're out of chips</b> · watch the rest, or play again when the game ends.";
    else if (mine.sittingOut) res = "<b>Sitting out</b> · tap I'm back to be dealt in.";
    $("pRes").classList.toggle("hidden", !res);
    put("pRes", res);
    // ——— History, menu ———
    put("pHist", v.log.slice(-5).map((l) => `<p>${esc(l)}</p>`).join(""));
    $("sitOut").classList.toggle("hidden", mine.sitOutNext || mine.sittingOut);
    $("imBack").classList.toggle("hidden", !(mine.sitOutNext || mine.sittingOut));
    put("pAcct", me.stats ? `Your stats: ${me.stats.hands} hands played · ${me.stats.won} won · biggest pot ${money(me.stats.biggestPot)}` : "Sign in to keep light stats (hands played and won, biggest pot). Chips always reset.");
  }
  // Heartbeat (~2 Hz): keeps the seat "connected"; carries a sequence number and timestamp.
  setInterval(async () => {
    if (!net.credential || net.gone || inflight >= 1 || document.hidden) return;
    inflight++;
    const input: Input & Record<string, unknown> = { seq: seq++, t: Date.now() + net.offset, pitch: 0, roll: 0, yaw: 0, strength: 0, direction: 0, swing: false, sensors: false, calibrated: false };
    try {
      await net.api("input", input);
    } catch {
      put("connection", "RECONNECTING");
    } finally {
      inflight--;
    }
  }, 500);
  setInterval(() => {
    if (net.credential) net.clock().catch(() => {});
  }, 5000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cards.setPeek(false);
      reader.reset();
      net.api("background", {}).catch(() => {});
      wake?.release?.();
      wake = null;
    } else if (net.credential) {
      net.kick();
      if ("wakeLock" in navigator) (navigator as any).wakeLock.request("screen").then((w: any) => (wake = w)).catch(() => {});
    }
  });
  if (location.hash.includes("test"))
    (window as any).__pokerPhone = {
      get state() {
        return state;
      },
      get peeking() {
        return cards.peeking;
      },
      gesture,
    };
}
