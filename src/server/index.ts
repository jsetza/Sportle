import {allowedDate, dailyFor} from "../shared/daily.ts";
import {attachDaily, attemptFor, completeDaily, historyFor, publicDaily} from "./daily.ts";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve, extname, dirname } from "node:path";
import { Assets, pick } from "./assets.ts";
import {
  createRoom,
  rooms,
  joinController,
  issuePair,
  checkPair,
  setTeam,
  acceptMove,
  rematch,
  begin,
  setRules,
  chooseSide,
  swapSides,
  dropPause,
  hostPause,
  resume,
  acceptInput,
  housekeeping,
  token,
} from "./rooms.ts";
import { step, announce } from "./engine.ts";
import { createBowlRoom, joinBowler } from "./rooms.ts";
import {
  botForTurn,
  reorder,
  setOptions,
  skipTurn,
  startBowl,
  stepBowl,
} from "./bowling.ts";
import { LANES, MAX_BOWLERS } from "../shared/bowling.ts";
import { createKartRoom, joinRacer } from "./rooms.ts";
import { createGlideRoom, joinFlyer } from "./rooms.ts";
import { createJetsRoom, joinPilot } from "./rooms.ts";
import { createBomberRoom, joinBomber } from "./rooms.ts";
import {
  bomberBackground,
  bomberKeyboard,
  bomberView,
  pauseBomber,
  resetKeyboard as bomberKeyboardReset,
  retry as bomberRetry,
  selectInstant as bomberInstant,
  selectMission as bomberSelect,
  setOwner as bomberOwner,
  setPlanner as bomberPlanner,
  setRole as bomberRole,
  setSettings as bomberSettings,
  skipIntro as bomberSkip,
  startMission as bomberStart,
  stepBomberLoop,
  toMap as bomberMap,
} from "./bomber.ts";
import {
  acesView,
  addPilot as jetsAddPilot,
  again as jetsAgain,
  humans as jetsHumans,
  jetsBackground,
  jetsLive,
  keyboardInput as jetsKeys,
  pauseAces,
  removePilot as jetsRemove,
  setJet as jetsSetJet,
  setOptions as jetsOptions,
  startAces,
  stepAces,
  toLobby as jetsLobby,
} from "./jets.ts";
import { FACTIONS, MAPS as JET_MAPS } from "../shared/jets.ts";
import type { BotLevel as JetBot, MapId as JetMap, Mode as JetMode, TimeId as JetTime } from "../shared/jets.ts";
import type { JetType } from "../shared/aircraft.ts";
import {
  addFlyer as glideAddFlyer,
  glideBackground,
  glideLive,
  glideView,
  humans as glideHumans,
  keyboardInput as glideKeys,
  pauseGlide,
  raceAgain as glideAgain,
  removeFlyer as glideRemove,
  setOptions as glideOptions,
  startGlide,
  stepGlide,
  toLobby as glideLobby,
} from "./glide.ts";
import { COURSES as GLIDE_COURSES, WINGS } from "../shared/glide.ts";
import type { BotLevel as GlideBot, CourseId as GlideCourse, GlideMode } from "../shared/glide.ts";
import {
  botForNow,
  humans as kartHumans,
  kartBackground,
  kartLive,
  kartView,
  nextRace,
  setOptions as kartOptions,
  startKart,
  stepKart,
  toLobby,
} from "./kart.ts";
import { BODIES, CUP } from "../shared/kart.ts";
import { createBoxRoom, joinBoxer } from "./rooms.ts";
import {
  botForNow as boxBotForNow,
  boxBackground,
  boxLive,
  boxView,
  gloveOf,
  humans as boxHumans,
  nextOpponent,
  setHand,
  setOptions as boxOptions,
  setReady as boxReady,
  startBox,
  stepBox,
  toLobby as boxLobby,
} from "./boxing.ts";
import { BOTS as BOX_BOTS, RINGS } from "../shared/boxing.ts";
import { createGolfRoom, joinGolfer } from "./rooms.ts";
import {
  botForTurn as golfBotFor,
  golfBackground,
  humans as golfHumans,
  live as golfLive,
  setOptions as golfOptions,
  startGolf,
  stepGolf,
  toLobby as golfLobby,
} from "./golf.ts";
import { COURSES, MAX_GOLFERS } from "../shared/golf.ts";
import type { BotLevel as GolfBot, CourseId, GolfMode } from "../shared/golf.ts";
import { soloHost, attach as addPulse, pads, records, pulseInput, startPulse, stepPulse, finish as finishPulse } from "./pulse.ts"
import { createPulseRoom, joinPulse } from "./rooms.ts"
import {stepFishing,identify,input as rodInput,start as startFishing,add as addRod} from "./fishing.ts";
import { hostMallet } from "../shared/hockey.ts";
import { addHockey, disconnect, hockeyInput, startHockey, stepHockey } from "./hockey.ts";
import { addPaddler, disconnect as rowAway, rowingInput, startRowing, stepRowing, endRowing, setOptions as rowOptions } from "./rowing.ts";
import { createRowingRoom, joinRowing } from "./rooms.ts";
import { FRIEND_ACTS, displayJoins, phoneLeaves, stepSun, sunAct, sunInput, sunPhone, sunView } from "./sunbound.ts";
import { Pack } from "../shared/sunbounddelta.ts";
import { listenWire } from "./wire.ts";
import type { Sun } from "./sunboundstate.ts";
import { campaignOf, missionOf } from "../shared/sunboundstory.ts";
import { createSunRoom, dropSunFriend, joinSun, joinSunFriend, sunBody } from "./rooms.ts";
import { createHockeyRoom, joinHockey, createFishingRoom, joinFishing, createDerbyRoom, joinDerbyPhone, createSliceRoom, joinSlicer } from "./rooms.ts";
import { addSlicer, pauseSlice, rematch as sliceRematch, removeSlicer, sliceInput, sliceOptions, sliceView, startSlice, stepSlice } from "./slice.ts";
import {
  advance as derbyAdvance,
  derbyBackground,
  derbyView,
  keyboardSwing,
  pauseDerby,
  resetKeyboard as derbyKeyboardReset,
  setHand as derbySetHand,
  setOptions as derbyOptions,
  setOwner as derbyOwner,
  skipPractice as derbySkip,
  startDerby,
  stepDerby,
  toLobby as derbyLobby,
} from "./derby.ts";
import { createPokerRoom, joinPokerSeat, pokerSeatOf, sitAtScreen } from "./rooms.ts";
import {
  act as pokerAct,
  addBot as pokerAddBot,
  background as pokerBackground,
  cycleStyle as pokerStyle,
  dealNext as pokerNext,
  endNow as pokerEnd,
  forceNextHand,
  leaveSeat as pokerLeave,
  pausePoker,
  pokerView,
  presence as pokerPresence,
  rematch as pokerRematch,
  removeBot as pokerRemoveBot,
  setOptions as pokerOptions,
  setPre as pokerPre,
  sitOut as pokerSitOut,
  startGame as pokerStart,
  stepPoker,
  toLobby as pokerLobby,
} from "./poker.ts";
import type { BotId as BoxBot, BotLevel as BoxLevel, BoxMode, RingId } from "../shared/boxing.ts";
import type { BodyId, BotLevel as KartBot, KartMode, TrackId } from "../shared/kart.ts";
import type { BotLevel, LaneId } from "../shared/bowling.ts";
import {
  createLobby,
  search,
  cancel,
  matchmake,
  rankedTick,
  setRank,
} from "./ranked.ts";
import { loadRatings, saveRatings, leaderboard, rankId } from "./ratings.ts";
import {
  AuthError,
  allowAttempt,
  clearCookie,
  clearOauthCookie,
  currentAccount,
  endSession,
  googleConfig,
  googleFinish,
  googleStart,
  loadAccounts,
  logIn,
  publicAccount,
  rename,
  saveAccounts,
  sessionCookie,
  signUp,
  startSession,
} from "./accounts.ts";
import type { RankedQueue } from "../shared/types.ts";
import type { Room, Session } from "./rooms.ts";
import { detectOrigin, detectPlatform, clientIp } from "./hosting.ts";
import type { ServerResponse } from "node:http";
import type { Mode, Difficulty, MapId, Outfit } from "../shared/types.ts";
import { MAPS, OUTFITS, cleanGear, cleanRules } from "../shared/types.ts";
const source = dirname(fileURLToPath(import.meta.url));
const built = source.includes("/dist/");
const root = resolve(source, "../client");
/** Pages, code, styles and pictures; their addresses carry a fingerprint of the build. */
const assets = new Assets(root, resolve(source, "../shared"), built);
const port = Number(process.env.PORT || 3000),
  host = process.env.HOST || "0.0.0.0";
const origin = detectOrigin(process.env).replace(/\/$/, "");
const platform = detectPlatform(process.env);
export function publicOrigin(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) &&
      u.pathname === "/" &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
      ? u.origin
      : null;
  } catch {
    return null;
  }
}
const publicURL = publicOrigin(origin);
/** SUNBOUND's own address, when it has one (SUNBOUND_ORIGIN): the same server, its front page. */
const sunURL = publicOrigin((process.env.SUNBOUND_ORIGIN || "").replace(/\/$/, ""));
const atSun = (req: { headers: { host?: string } }) => !!sunURL && req.headers.host === new URL(sunURL).host;
/** Where its phones and friends should go: an address, and the path of its front page there. */
const sunPlace = () => ({ publicOrigin: sunURL || publicURL, home: sunURL ? "" : "/sunbound" });
const streams = new Map<ServerResponse, { room: Room; session: Session; pack?: Pack }>();
const rate = new Map<string, { t: number; n: number }>();
function json(res: ServerResponse, data: unknown, status = 200) {
  res.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(data));
}
/** The site's own address, for Google's redirect and for deciding on Secure cookies. */
const siteOrigin = (req: any) =>
  publicURL || (req.headers["x-forwarded-proto"] === "https" ? "https://" : "http://") + req.headers.host;
/** Optional accounts: sign up, log in, log out, rename, and Google sign-in (src/server/accounts.ts). */
async function auth(req: any, res: ServerResponse, u: URL, path: string, ip: string) {
  const origin = siteOrigin(req),
    secure = origin.startsWith("https://");
  try {
    if (path === "/api/auth/me" && req.method === "GET") {
      const a = currentAccount(req);
      return json(res, { account: a ? publicAccount(a) : null, google: !!googleConfig() });
    }
    if (path === "/api/auth/google" && req.method === "GET") return googleStart(res, origin, u.searchParams.get("next"), secure);
    if (path === "/api/auth/google/callback" && req.method === "GET") {
      try {
        const { account, next } = await googleFinish(req, u, origin);
        res.writeHead(302, {
          location: next,
          "set-cookie": [sessionCookie(startSession(account), secure), clearOauthCookie(secure)],
          "cache-control": "no-store",
        });
        return res.end();
      } catch (e) {
        if (!(e instanceof AuthError)) console.error("[accounts] google:", e);
        res.writeHead(302, { location: "/?signin=failed", "set-cookie": clearOauthCookie(secure), "cache-control": "no-store" });
        return res.end();
      }
    }
    if (req.method !== "POST") return json(res, { error: "Not found" }, 404);
    // Account changes only from this site's own pages (browsers always send Origin on these).
    if (!req.headers.origin) return json(res, { error: "Origin required" }, 403);
    if (path === "/api/auth/logout") {
      endSession(req);
      res.setHeader("set-cookie", clearCookie(secure));
      return json(res, { ok: true });
    }
    if (path === "/api/auth/name") {
      const a = currentAccount(req);
      if (!a) return json(res, { error: "Not signed in" }, 401);
      return json(res, { account: publicAccount(rename(a, (await body(req)).name)) });
    }
    if (path === "/api/auth/signup" || path === "/api/auth/login") {
      if (!allowAttempt(ip)) return json(res, { error: "Too many tries. Wait a minute and try again." }, 429);
      const a = await body(req);
      const account = path === "/api/auth/signup" ? await signUp(a) : await logIn(a);
      res.setHeader("set-cookie", sessionCookie(startSession(account), secure));
      return json(res, { account: publicAccount(account) });
    }
    return json(res, { error: "Not found" }, 404);
  } catch (e) {
    if (e instanceof AuthError) return json(res, { error: e.message }, e.status);
    throw e;
  }
}
/**
 * A room's snapshot for one viewer. Fishing only shares a catch book with its owner. Poker is a hidden-information game: a phone gets public state plus
 * only its own hole cards, and so does a screen whose person sat down there with no phone; every
 * other TV, display or anyone else gets public state only.
 */
function view(r: Room, s?: Session) {
  const snapshot = gameView(r, s);
  const attempt = attemptFor(r);
  return attempt && (!s || s.role === "host") ? {
    ...snapshot,
    daily: {date: attempt.challenge.date, result: attempt.result, gaveUp: attempt.gaveUp, account: !!attempt.account},
  } : snapshot;
}
function gameView(r: Room, s?: Session) {
  if (r.poker) {
    return { code: r.code, game: "poker", state: pokerView(r.poker, pokerSeatOf(r, s)?.seat ?? null), serverTime: Date.now() };
  }
  if (r.bomber)
    return { code: r.code, game: "bomber", state: bomberView(r.bomber), serverTime: Date.now() };
  if (r.jets)
    return { code: r.code, game: "jets", state: acesView(r.jets), serverTime: Date.now() };
  if (r.glide)
    return { code: r.code, game: "glide", state: glideView(r.glide), serverTime: Date.now() };
  if (r.pulse) return {code:r.code,game:"pulse",state:r.pulse,serverTime:Date.now()}
  if (r.hockey) return { code:r.code, game:"hockey",state:r.hockey,serverTime:Date.now() };
  if (r.rowing) return { code: r.code, game: "rowing", state: r.rowing, serverTime: Date.now() };
  // The phone gets a small status; the display gets the world.
  if (r.sun) {
    const g = sunBody(r, s) ?? r.sun;
    return { code: r.code, game: "sunbound", state: s?.role === "controller" ? sunPhone(g) : sunView(g), serverTime: Math.round(worldAt * 100) / 100 };
  }
  if (r.slice)
    return { code: r.code, game: "slice", state: sliceView(r.slice), serverTime: Date.now() };
  if (r.fishing) {
    const mine = s?.role === "host" ? "keyboard" : s?.playerId;
    const players = r.fishing.players.map(p => p.id === mine ? p : { ...p, book: {count:0, best:{}} });
    return { code: r.code, game: "fishing", state: { ...r.fishing, players }, serverTime: Date.now() };
  }
  if (r.derby)
    return { code: r.code, game: "derby", state: derbyView(r.derby), serverTime: Date.now() };
  if (r.golf)
    return { code: r.code, game: "golf", state: r.golf, serverTime: Date.now() };
  if (r.box)
    return { code: r.code, game: "boxing", state: boxView(r.box), serverTime: Date.now() };
  if (r.kart)
    return { code: r.code, game: "kart", state: kartView(r.kart), serverTime: Date.now() };
  if (r.bowl)
    return { code: r.code, game: "bowling", state: r.bowl, serverTime: Date.now() };
  return { code: r.code, state: r.state, serverTime: Date.now() };
}
async function body(req: any) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 8192) throw Error("Request too large");
  }
  return JSON.parse(text || "{}");
}
/** Music files the owner supplies under src/client/music/ (licensed audio only). */
const AUDIO: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  wav: "audio/wav",
};
/** Supplied music files by style, e.g. { house: "/music/house.mp3" } (checked per request). */
function musicFiles() {
  const out: Record<string, string> = {};
  try {
    for (const f of readdirSync(resolve(root, "music"))) {
      const m = /^(house|chill|synthwave|lofi)\.(mp3|m4a|ogg|wav)$/.exec(f);
      if (m && !out[m[1]]) out[m[1]] = "/music/" + f;
    }
  } catch {
    /* no music folder */
  }
  return out;
}
// Only the date guard uses the fixture clock. Gameplay timestamps still use real time.
const dailyDateNow = () => process.env.SPORTLE_TEST === "1" && process.env.SPORTLE_DAILY_TEST_DATE
  ? Date.parse(process.env.SPORTLE_DAILY_TEST_DATE + "T12:00:00Z") : Date.now();
const server = createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Permissions-Policy",
    "accelerometer=(self), gyroscope=(self), magnetometer=(self)",
  );
  try {
    const u = new URL(req.url || "/", `http://${req.headers.host}`),
      path = u.pathname;
    // Health check for hosting platforms (Render healthCheckPath, Fly checks, uptime monitors).
    if (path === "/healthz")
      return json(res, {
        ok: true,
        rooms: rooms.size,
        uptime: process.uptime(),
      });
    if (path.startsWith("/api/")) {
      const requestOrigin = req.headers.origin;
      if (
        requestOrigin &&
        requestOrigin !== publicURL &&
        requestOrigin !== sunURL &&
        requestOrigin !== `http://${req.headers.host}` &&
        requestOrigin !== `https://${req.headers.host}`
      )
        return json(res, { error: "Origin rejected" }, 403);
      if (path === "/api/config")
        return json(res, {
          publicOrigin: publicURL,
          serverTime: Date.now(),
          sunbound: sunURL,
          music: musicFiles(),
          google: !!googleConfig(),
        });
      if (path === "/api/clock") return json(res, { serverTime: Date.now() });
      const ip = clientIp(req.headers, req.socket.remoteAddress, platform);
      const authed = /^Bearer ./.test(req.headers.authorization || "");
      // Per-IP limits apply to unauthenticated traffic only. Authenticated controller traffic is
      // budgeted per session below, so several households behind one NAT are not throttled together.
      if (!authed) {
        let bucket = rate.get(ip);
        if (!bucket || Date.now() - bucket.t > 60000) {
          bucket = { t: Date.now(), n: 0 };
          rate.set(ip, bucket);
        }
        if (++bucket.n > 1200)
          return json(res, { error: "Too many requests" }, 429);
      }
      if (path.startsWith("/api/auth/")) return await auth(req, res, u, path, ip);
      if (path === "/api/daily/result") return json(res, {error:"Results come from the game server"}, 405);
      if (req.method === "GET" && path === "/api/daily") {
        const date = u.searchParams.get("date") || new Date().toISOString().slice(0,10);
        if (!allowedDate(date, dailyDateNow())) return json(res, {error:"Daily date is outside the allowed window"}, 400);
        return json(res, publicDaily(date));
      }
      if(req.method==="GET"&&path==="/api/pulse/profile")return json(res,records(currentAccount(req)?.id))
      if (req.method === "GET" && path === "/api/daily/me") {
        const account = currentAccount(req);
        if (!account) return json(res, {error:"Sign in to see account progress"},401);
        return json(res, {history: historyFor(account.id)});
      }
      if (req.method === "POST" && path === "/api/create") {
        let a = await body(req);
        const date = a.daily;
        if (date !== undefined && (typeof date !== "string" || !allowedDate(date, dailyDateNow())))
          return json(res, {error:"Daily date is outside the allowed window"}, 400);
        const challenge = date === undefined ? null : dailyFor(date);
        if (challenge) {
          if ((a.game ?? "pickleball") !== challenge.game)
            return json(res, {error:"Open today's sport from the Daily page"}, 409);
          a = {...challenge.setup, game: challenge.game};
        }
        const created = (r: Room) => {
          if (challenge) {
            attachDaily(r, challenge, currentAccount(req)?.id);
            if (r.bomber) {
              r.bomber.mission = challenge.setup.mission as string;
              r.bomber.phase = "briefing";
            }
          }
          return view(r);
        };
        if (a.game === "bomber") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const r = createBomberRoom();
          // Signed in: progress is the account's (merged with this browser's); else the browser's own copy.
          bomberOwner(r.bomber!, currentAccount(req)?.id ?? null, a.progress ?? null);
          return json(res, {
            ...created(r),
            credential: r.host,
            displayId: "host",
            pair: r.pair,
            pairExpires: r.pairExpires,
            publicOrigin: publicURL,
          });
        }
        if (a.game === "jets") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const mode = (["royale", "duel", "team", "training", "free"].includes(a.mode) ? a.mode : "royale") as JetMode;
          const map = (JET_MAPS.some((m) => m.id === a.map) ? a.map : "archipelago") as JetMap;
          const time = (["dawn", "noon", "sunset", "night"].includes(a.time) ? a.time : "sunset") as JetTime;
          const level = (["rookie", "veteran", "ace"].includes(a.level) ? a.level : "veteran") as JetBot;
          const r = createJetsRoom({
            mode,
            map,
            time,
            level,
            squads: a.squads === "duos" ? "duos" : "solo",
            bots: Number.isInteger(a.bots) && a.bots >= 0 && a.bots <= 15 ? a.bots : 11,
            best: a.best === 5 ? 5 : 3,
            pickups: a.pickups === true,
            teamSize: a.teamSize === 4 ? 4 : 2,
            target: Number.isInteger(a.target) && a.target >= 3 && a.target <= 30 ? a.target : 10,
            ff: a.ff === true,
          });
          if (a.shared === true) r.jets!.shared = true;
          return json(res, {
            ...created(r),
            credential: r.host,
            displayId: "host",
            pair: r.pair,
            pairExpires: r.pairExpires,
            publicOrigin: publicURL,
          });
        }
        if (a.game === "glide") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const mode = (["race", "trial", "challenge"].includes(a.mode) ? a.mode : "race") as GlideMode;
          const courseId = (GLIDE_COURSES.some((c) => c.id === a.course) ? a.course : "islands") as GlideCourse;
          const level = (["rookie", "club", "pro"].includes(a.level) ? a.level : "club") as GlideBot;
          const laps = Number.isInteger(a.laps) && a.laps >= 1 && a.laps <= 3 ? a.laps : 2;
          const bots = Number.isInteger(a.bots) && a.bots >= 0 && a.bots <= 7 ? a.bots : 5;
          const r = createGlideRoom(mode, courseId, laps, bots, level);
          if (a.shared === true) r.glide!.shared = true;
          return json(res, {
            ...created(r),
            credential: r.host,
            displayId: "host",
            pair: r.pair,
            pairExpires: r.pairExpires,
            publicOrigin: publicURL,
          });
        }
        if (a.game === "kart") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const mode = (["race", "cup", "trial"].includes(a.mode) ? a.mode : "race") as KartMode;
          const trackId = (CUP.includes(a.track) ? a.track : "court") as TrackId;
          const bot = (["rookie", "club", "pro"].includes(a.bot) ? a.bot : "club") as KartBot;
          const laps = Number.isInteger(a.laps) && a.laps >= 1 && a.laps <= 5 ? a.laps : 3;
          const r = createKartRoom(mode, trackId, bot, a.items !== false, laps);
          if (a.shared === true) r.kart!.shared = true;
          return json(res, {
            ...created(r),
            credential: r.host,
            displayId: "host",
            pair: r.pair,
            pairExpires: r.pairExpires,
            publicOrigin: publicURL,
          });
        }
        if (a.game === "poker") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const mode = a.mode === "online" ? "online" : a.mode === "bots" ? "bots" : "local";
          const bots = Number.isInteger(a.bots) ? Math.max(0, Math.min(7, a.bots)) : 0;
          // Tests only (POKER_TEST=1): a seed for the bots' choices.
          const seed = challenge?.seed ?? (process.env.POKER_TEST === "1" && Number.isInteger(a.seed) ? a.seed : undefined);
          const r = createPokerRoom(mode, typeof a.options === "object" && a.options ? a.options : {}, bots, seed);
          return json(res, {
            ...created(r),
            credential: r.host,
            displayId: "host",
            pair: r.pair,
            pairExpires: r.pairExpires,
            publicOrigin: publicURL,
          });
        }
        if(a.game==="pulse"){
          if(rooms.size>=100)throw Error("Server room limit reached")
          const r=createPulseRoom(a,!!challenge)
          const owner=currentAccount(req)?.id
          if(owner&&r.pulse!.mode<4)soloHost.set(r.pulse!,owner)
          return json(res,{...created(r),credential:r.host,pair:r.pair,publicOrigin:publicURL})
        }
        if (a.game === "sunbound") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const r = createSunRoom(a);
          return json(res, { ...created(r), credential: r.host, displayId: "host", pair: r.pair, ...sunPlace() });
        }
        if (a.game === "rowing") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const r = createRowingRoom(a);
          return json(res, { ...created(r), credential: r.host, displayId: "host", pair: r.pair, publicOrigin: publicURL });
        }
        if (a.game === "hockey") {
          if(rooms.size>=100)throw Error("Server room limit reached")
          const r=createHockeyRoom(a)
          return json(res,{...created(r),credential:r.host,displayId:"host",pair:r.pair,publicOrigin:publicURL})
        }
        if (a.game === "slice") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          // Daily: the day's seed, so every player gets the same patterns. Tests (SPORTLE_TEST=1) may fix a seed.
          const seed = challenge?.seed ?? (process.env.SPORTLE_TEST === "1" && Number.isInteger(a.seed) ? a.seed : undefined);
          const r = createSliceRoom(a, seed, !!challenge);
          return json(res, {
            ...created(r),
            credential: r.host,
            displayId: "host",
            pair: r.pair,
            pairExpires: r.pairExpires,
            publicOrigin: publicURL,
          });
        }
        if (a.game === "fishing"){
          if(rooms.size>=100)throw Error("Server room limit reached")
          const r=createFishingRoom(a,!!challenge)
          return json(res,{...created(r),credential:r.host,pair:r.pair,publicOrigin:publicURL})
        }
        if (a.game === "derby") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const names = Array.isArray(a.names) ? a.names.filter((n: unknown) => typeof n === "string").map((n: string) => n.trim().slice(0, 16) || "Player") : [];
          const r = createDerbyRoom(a.mode === "pass" ? "pass" : "solo", names);
          derbyOwner(r.derby!, currentAccount(req)?.id ?? null);
          return json(res, {
            ...created(r),
            credential: r.host,
            displayId: "host",
            pair: r.pair,
            pairExpires: r.pairExpires,
            publicOrigin: publicURL,
          });
        }
        if (a.game === "golf") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const mode = (["course", "range", "putting"].includes(a.mode) ? a.mode : "course") as GolfMode;
          const course = (COURSES.some((c) => c.id === a.course) ? a.course : "maple") as CourseId;
          const bot = (["rookie", "club", "pro"].includes(a.bot) ? a.bot : "") as GolfBot;
          const bots = Number.isInteger(a.bots) ? a.bots : 1;
          const r = createGolfRoom(mode, course, bot, bots, a.players === "single" ? 1 : MAX_GOLFERS);
          // Quick tests: no wind.
          if (a.calm === true) r.golf!.calm = true;
          return json(res, {
            ...created(r),
            credential: r.host,
            displayId: "host",
            pair: r.pair,
            pairExpires: r.pairExpires,
            publicOrigin: publicURL,
          });
        }
        if (a.game === "boxing") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const mode = (["solo", "versus", "training"].includes(a.mode) ? a.mode : "solo") as BoxMode;
          const ring = (RINGS.some((x) => x.id === a.ring) ? a.ring : "neon") as RingId;
          const level = (["rookie", "club", "pro"].includes(a.level) ? a.level : "club") as BoxLevel;
          const opponent = (BOX_BOTS.some((x) => x.id === a.opponent) ? a.opponent : "zola") as BoxBot;
          // Quick matches (and tests): shorter rounds or less health; normal fights are 3 × 60 s.
          const roundTime = Number.isFinite(a.roundTime) ? a.roundTime : undefined;
          const hp = Number.isFinite(a.hp) ? a.hp : undefined;
          const r = createBoxRoom(mode, ring, level, opponent, a.drill === "mitts" ? "mitts" : "bag", { roundTime, hp });
          return json(res, {
            ...created(r),
            credential: r.host,
            displayId: "host",
            pair: r.pair,
            pairExpires: r.pairExpires,
            publicOrigin: publicURL,
          });
        }
        if (a.game === "bowling") {
          if (rooms.size >= 100) throw Error("Server room limit reached");
          const lane = (LANES.some((l) => l.id === a.lane) ? a.lane : "neon") as LaneId;
          const bot = (["easy", "medium", "hard"].includes(a.bot) ? a.bot : "") as BotLevel;
          const r = createBowlRoom(
            a.mode === "practice" ? "practice" : "game",
            lane,
            bot,
            a.players === "single" ? 1 : MAX_BOWLERS,
          );
          return json(res, {
            ...created(r),
            credential: r.host,
            displayId: "host",
            pair: r.pair,
            pairExpires: r.pairExpires,
            publicOrigin: publicURL,
          });
        }
        if (
          !["practice", "solo", "singles", "coop", "doubles"].includes(
            a.mode,
          ) ||
          !["easy", "medium", "hard"].includes(a.difficulty)
        )
          throw Error("Invalid mode");
        if (rooms.size >= 100) throw Error("Server room limit reached");
        const map = (
          MAPS.some((m) => m.id === a.map) ? a.map : "arena"
        ) as MapId;
        const ranked = (
          a.ranked === "1v1" || a.ranked === "2v2" ? a.ranked : null
        ) as RankedQueue | null;
        const r = ranked
          ? createLobby(ranked, map)
          : createRoom(
              a.mode as Mode,
              a.difficulty as Difficulty,
              map,
              cleanRules(a.rules),
            );
        return json(res, {
          ...created(r),
          credential: r.host,
          displayId: "host",
          pair: r.pair,
          pairExpires: r.pairExpires,
          publicOrigin: publicURL,
        });
      }
      if (path === "/api/leaderboard" && req.method === "GET")
        return json(res, { top: leaderboard(20) });
      const code = (u.searchParams.get("room") || "").toUpperCase();
      // Room codes are short, so guessing them is rate limited per visitor: too many
      // unknown codes in a minute blocks further lookups (checked before the lookup).
      const missKey = "miss:" + ip;
      const miss = rate.get(missKey);
      if (!authed && miss && Date.now() - miss.t <= 60000 && miss.n >= 20)
        return json(
          res,
          { error: "Too many wrong room codes; wait a minute" },
          429,
        );
      const r = rooms.get(code);
      if (!r) {
        if (!authed) {
          const m0 =
            miss && Date.now() - miss.t <= 60000
              ? miss
              : { t: Date.now(), n: 0 };
          m0.n++;
          rate.set(missKey, m0);
        }
        return json(res, { error: "Room not found or expired" }, 404);
      }
      if (path === "/api/join" && req.method === "POST") {
        const a = await body(req);
        if (attemptFor(r) && (a.role === "display" || (!a.credential &&
          [...r.sessions.values()].some(s => (s.role === "controller" || pokerSeatOf(r, s)) && s.expires > Date.now()))))
          return json(res, {error:"Daily Sportle is for one player"}, 409);

        if (a.role === "display" && r.sun) {
          // A code is short enough to guess at, so tries are limited as they are for phones.
          const key = "join:" + ip;
          let b = rate.get(key);
          if (!b || Date.now() - b.t > 60000) rate.set(key, (b = { t: Date.now(), n: 0 }));
          if (++b.n > 15) return json(res, { error: "Too many tries; wait a minute" }, 429);
          // Before anybody joins, the page says what they would be joining.
          if (a.look === true) return json(res, { party: { host: r.sun.name, campaign: campaignOf(r.sun.save), mission: r.sun.phase === "menu" ? "" : (missionOf(r.sun.mission)?.name ?? ""), open: r.sun.open } });
          const result = joinSunFriend(r, a.name, a.save);
          r.updated = Date.now();
          return json(res, { ...view(r, r.sessions.get(result.credential)), ...result, ...sunPlace() });
        }
        if (a.role === "display") {
          const credential = token();
          const s: Session = {
            role: "display",
            expires: Date.now() + 86400000,
            lastSeq: -1,
            lastInput: 0,
          };
          r.sessions.set(credential, s);
          r.updated = Date.now();
          // Each household display gets its own pairing QR for its own phones.
          return json(res, {
            ...view(r),
            credential,
            ...issuePair(r, s),
            displayId: s.displayId,
            publicOrigin: publicURL,
          });
        }
        let preferTeam: number | null = null,
          display = "";
        if (!a.credential) {
          // Rate limit unauthenticated pairing separately, including short-code joins.
          // Manual room-code joins are guessable, so they get a strict per-IP limit.
          // QR joins carry an unguessable pairing token and get a looser one.
          const manual = !a.pair;
          const key = (manual ? "join:" : "qrjoin:") + ip;
          let b = rate.get(key);
          if (!b || Date.now() - b.t > 60000) {
            b = { t: Date.now(), n: 0 };
            rate.set(key, b);
          }
          if (++b.n > (manual ? 15 : 240))
            return json(
              res,
              { error: "Pairing rate limit; wait a minute" },
              429,
            );
          ({ team: preferTeam, display } = checkPair(r, a.pair));
        }
        const name =
          typeof a.name === "string" ? a.name.trim().slice(0, 20) : "Player";
        if (r.poker) {
          const result = joinPokerSeat(
            r,
            name.slice(0, 16) || "Player",
            a.credential,
            (OUTFITS.some((o) => o.id === a.outfit) ? a.outfit : "classic") as Outfit,
            cleanGear(a.gear),
            currentAccount(req)?.id ?? null,
          );
          r.updated = Date.now();
          return json(res, { ...view(r, r.sessions.get(result.credential)), ...result });
        }
        if(r.pulse){
          const result=joinPulse(r,name||"Player",a,currentAccount(req)?.id)
          r.updated=Date.now()
          return json(res,{...view(r,r.sessions.get(result.credential)),...result})
        }
        if (r.sun) {
          const result = joinSun(r, display, a.hand, typeof a.credential === "string" ? a.credential : undefined, a.seat);
          r.updated = Date.now();
          return json(res, { ...view(r, r.sessions.get(result.credential)), ...result });
        }
        if (r.rowing) {
          const result = joinRowing(r, name.slice(0, 16) || "Paddler", display, a.credential, currentAccount(req)?.id);
          r.updated = Date.now();
          return json(res, { ...view(r), ...result });
        }
        if(r.hockey){
          const result=joinHockey(r,name||"Player",display,a.credential,currentAccount(req)?.id)
          r.updated=Date.now()
          return json(res,{...view(r),...result})
        }
        if (r.slice) {
          const result = joinSlicer(r, name || "Slicer", a.hand === "left" ? "left" : "right", a.credential, a.credential ? undefined : (currentAccount(req)?.id ?? null), a.stats);
          r.updated = Date.now();
          return json(res, { ...view(r, r.sessions.get(result.credential)), ...result });
        }
        if(r.fishing){
          const result=joinFishing(r,name||"Angler",a.credential)
          if(!a.credential)identify(result.player,currentAccount(req)?.id)
          r.updated=Date.now()
          return json(res,{...view(r,r.sessions.get(result.credential)),...result})
        }
        if (r.derby) {
          const result = joinDerbyPhone(r, name || "Batter", a.hand === "left" ? "left" : "right", a.credential);
          r.updated = Date.now();
          r.derby.event++;
          return json(res, { ...view(r), ...result });
        }
        if (r.golf) {
          const result = joinGolfer(
            r,
            name || "Golfer",
            a.hand === "left" ? "left" : "right",
            a.credential,
            display,
            (OUTFITS.some((o) => o.id === a.outfit) ? a.outfit : "classic") as Outfit,
            cleanGear(a.gear),
          );
          r.updated = Date.now();
          r.golf.event++;
          return json(res, { ...view(r), ...result });
        }
        if (r.box) {
          const result = joinBoxer(
            r,
            name || "Boxer",
            a.hand === "left" ? "left" : "right",
            a.credential,
            display,
            (OUTFITS.some((o) => o.id === a.outfit) ? a.outfit : "classic") as Outfit,
            cleanGear(a.gear),
            typeof a.glove === "string" ? a.glove.slice(0, 20) : "",
          );
          r.updated = Date.now();
          r.box.event++;
          return json(res, { ...view(r), ...result });
        }
        if (r.bomber) {
          const role = a.role === "pilot" || a.role === "gunner" || a.role === "nav" ? a.role : "auto";
          const result = joinBomber(r, name || "Crew", a.credential, display, role, OUTFITS.some((o) => o.id === a.outfit) ? a.outfit : "classic");
          r.updated = Date.now();
          r.bomber.event++;
          return json(res, { ...view(r), ...result });
        }
        if (r.jets) {
          const result = joinPilot(
            r,
            name || "Pilot",
            a.credential,
            display,
            (OUTFITS.some((o) => o.id === a.outfit) ? a.outfit : "classic") as Outfit,
            cleanGear(a.gear),
            Number.isInteger(a.color) ? ((a.color % FACTIONS.length) + FACTIONS.length) % FACTIONS.length : 0,
            (["swift", "talon", "bulwark"].includes(a.jet) ? a.jet : "talon") as JetType,
          );
          r.updated = Date.now();
          r.jets.event++;
          return json(res, { ...view(r), ...result });
        }
        if (r.glide) {
          const result = joinFlyer(
            r,
            name || "Flyer",
            a.credential,
            display,
            (OUTFITS.some((o) => o.id === a.outfit) ? a.outfit : "classic") as Outfit,
            cleanGear(a.gear),
            Number.isInteger(a.color) ? ((a.color % WINGS.length) + WINGS.length) % WINGS.length : 0,
          );
          r.updated = Date.now();
          r.glide.event++;
          return json(res, { ...view(r), ...result });
        }
        if (r.kart) {
          const result = joinRacer(
            r,
            name || "Driver",
            a.credential,
            display,
            (OUTFITS.some((o) => o.id === a.outfit) ? a.outfit : "classic") as Outfit,
            cleanGear(a.gear),
            (BODIES.some((b) => b.id === a.body) ? a.body : "classic") as BodyId,
            Number.isInteger(a.color) ? a.color : 0,
          );
          r.updated = Date.now();
          r.kart.event++;
          return json(res, { ...view(r), ...result });
        }
        if (r.bowl) {
          const result = joinBowler(
            r,
            name || "Player",
            a.hand === "left" ? "left" : "right",
            a.credential,
            display,
            (OUTFITS.some((o) => o.id === a.outfit) ? a.outfit : "classic") as Outfit,
            cleanGear(a.gear),
          );
          r.updated = Date.now();
          r.bowl.event++;
          return json(res, { ...view(r), ...result });
        }
        const result = joinController(
          r,
          name || "Player",
          a.hand === "left" ? "left" : "right",
          a.credential,
          preferTeam,
          display,
          (OUTFITS.some((o) => o.id === a.outfit)
            ? a.outfit
            : "classic") as Outfit,
          cleanGear(a.gear),
        );
        // Ranked identity: the phone's own random key (only a hash is kept on the server).
        if (r.state.ranked) setRank(r, result.player.id, rankId(a.rankKey));
        r.updated = Date.now();
        return json(res, { ...view(r), ...result });
      }
      const key = (req.headers.authorization || "").replace(/^Bearer /, "");
      const session = r.sessions.get(key);
      if (!session || session.expires < Date.now())
        return json(res, { error: "Session expired. Rejoin the room." }, 401);
      const sb = rate.get("s:" + key);
      const sbucket =
        sb && Date.now() - sb.t <= 60000 ? sb : { t: Date.now(), n: 0 };
      rate.set("s:" + key, sbucket);
      // ~30 Hz input + ~25 Hz state polling + control calls fit; 7200/min = 120 req/s.
      if (++sbucket.n > 7200)
        return json(res, { error: "Too many requests" }, 429);
      // Polling fallback for paths that cannot stream SSE (e.g. Cloudflare quick tunnels).
      if (path === "/api/state" && req.method === "GET") {
        r.updated = Date.now();
        return json(res, view(r, session));
      }
      if (path === "/api/events" && req.method === "GET") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        });
        // SUNBOUND's pages can take differences instead of the whole world every time.
        const pack = r.sun && u.searchParams.get("delta") === "1" ? new Pack() : undefined;
        res.write(`data: ${JSON.stringify(pack ? pack.next(view(r, session) as never) : view(r, session))}\n\n`);
        streams.set(res, { room: r, session, pack });
        req.on("close", () => streams.delete(res));
        res.on("error", () => streams.delete(res));
        return;
      }
      if (req.method !== "POST") return json(res, { error: "Not found" }, 404);
      const a = await body(req);
      r.updated = Date.now();
      const daily = attemptFor(r);
      if (daily) {
        if (path === "/api/daily/give-up" && session.role === "host") {
          completeDaily(r, true);
          return json(res, {ok:true});
        }
        if (/(?:options|rules|select|instant|settings|layout|force|demo|skip|bot|unbot|botstyle|order|team|lobby|retry|again|rematch|end|map|next)$/.test(path) && !["/api/derby/next", "/api/derby/skip", "/api/bomber/skip", "/api/poker/next"].includes(path))
          return json(res, {error:"Daily setup is fixed. Start a fresh attempt to retry."}, 409);
        if (path === "/api/start" && (daily.result || daily.gaveUp))
          return json(res, {error:"Start a fresh Daily attempt"}, 409);
      }
      if (r.sun) {
        const g = sunBody(r, session),
          host = session.role === "host",
          screen = session.role !== "controller";
        if (!g) return json(res, { error: "You are no longer in this party" }, 401);
        const lead = g === r.sun,
          act = String(a.do);
        if (path === "/api/pair" && screen) return json(res, { ...issuePair(r, session, null), seat: g.seat });
        if (path === "/api/sunbound/input") return json(res, { accepted: sunTake(r, g, screen, a) });
        if (path === "/api/sunbound/display" && screen) return json(res, { ...displayJoins(g), ...sunPlace() });
        if (path === "/api/background" && !screen) phoneLeaves(g);
        // Only the leader can stop the world: anyone else's pause is their own screen's business.
        else if (path === "/api/pause" || path === "/api/resume") lead && sunAct(g, { do: path === "/api/pause" ? "pause" : "resume" });
        else if (path === "/api/sunbound/act" && act === "leave" && screen && !lead) dropSunFriend(r, g.id);
        else if (path === "/api/sunbound/act" && act === "remove" && host) dropSunFriend(r, r.sun.party.find((p) => p.seat && p.seat === a.seat)?.id ?? "ren");
        else if (path === "/api/sunbound/act" && (host || (lead ? ["options", "retry", "skip", "tune"] : FRIEND_ACTS).includes(act))) sunAct(g, a);
        else return json(res, { error: "Unavailable action" }, 403);
        return json(res, { ok: true });
      }
      if (r.rowing) {
        const g = r.rowing,
          host = session.role === "host";
        const p = g.players.find((p) => p.id === (host ? "keys" : session.playerId));
        if (path === "/api/pair" && session.role !== "controller") return json(res, issuePair(r, session, null));
        if (path === "/api/rowing/input") return json(res, { accepted: !!p && rowingInput(g, p, a) });
        if (path === "/api/background" && p) rowAway(p);
        else if (path === "/api/rowing/keys" && host && !p) {
          const user = currentAccount(req);
          return json(res, { player: addPaddler(g, "keys", (user?.name || "Keyboard").slice(0, 16), "host", true, user?.id) });
        } else if (path === "/api/rowing/options" && host) rowOptions(g, a);
        else if ((path === "/api/start" || path === "/api/rematch") && host) startRowing(g);
        else if (path === "/api/end" && host) endRowing(g);
        else if ((path === "/api/pause" || path === "/api/resume") && (host || (p && p.display === "host"))) g.paused = path === "/api/pause";
        else return json(res, { error: "Unavailable action" }, 403);
        return json(res, { ok: true });
      }
      if(r.hockey){
        const g=r.hockey,host=session.role==="host"
        const p=g.players.find(p=>p.id===(host?"mouse":session.playerId))
        if(path==="/api/pair"&&session.role!=="controller")return json(res,issuePair(r,session,null))
        if(path==="/api/hockey/input")return json(res,{accepted:!!p&&hockeyInput(g,p,a)})
        if(path==="/api/background"&&p)disconnect(p)
        else if(path==="/api/hockey/mouse"&&host&&!p){
          const user=currentAccount(req)
          return json(res,{player:addHockey(g,"mouse",user?.name||"Mouse","host",false,user?.id)})
        }else if((path==="/api/start"||path==="/api/rematch")&&host)startHockey(g)
        else if((path==="/api/pause"||path==="/api/resume")&&(host||(p && hostMallet(g)===p)))g.paused=path==="/api/pause"
        else return json(res,{error:"Unavailable action"},403)
        return json(res,{ok:true})
      }
      if(r.pulse){
        const g=r.pulse,host=session.role==="host"
        const pad=pads(g).find(p=>p.id===(host?"desktop":session.playerId))
        if(path==="/api/pair"&&session.role!=="controller")return json(res,issuePair(r,session,null))
        if(path==="/api/pulse/calibrate"&&pad&&g.phase==="lobby"){
          if(g.syncAt&&Date.now()-g.syncAt<7400)return json(res,{ok:true})
          g.syncAt=Date.now()+1200
          return json(res,{ok:true})
        }
        if(path==="/api/pulse/input")return json(res,{accepted:pulseInput(g,pad,a)})
        if(path==="/api/background"&&pad)pad.connected=false
        else if(path==="/api/pulse/desktop"&&host&&!pad&&!g.dual){
          const player=currentAccount(req)
          return json(res,{pad:addPulse(g,"desktop",player?.name||"Desktop",0,player?.id)})
        }else if(path==="/api/start"&&host)startPulse(g)
        else if(path==="/api/pulse/finish"&&host&&(g.mode===2||g.mode===3))finishPulse(g)
        else if(path==="/api/pulse/next"&&host&&g.phase==="over"&&g.mode===0){
          g.song=(g.song+1)%6
          startPulse(g)
        }else return json(res,{error:"Unavailable action"},403)
        return json(res,{ok:true})
      }
      if (r.slice) {
        const g = r.slice,
          host = session.role === "host";
        if (path === "/api/pair" && session.role !== "controller") return json(res, issuePair(r, session, null));
        const p = g.players.find((q) => q.id === (host ? "mouse" : session.playerId));
        if (path === "/api/slice/input") return json(res, { accepted: !!p && (host || session.role === "controller") && sliceInput(g, p, a) });
        if (path === "/api/background" && p && !host) {
          p.connected = false;
          g.event++;
          return json(res, { ok: true });
        }
        // Pause and resume: the host screen or a phone in the room.
        if (path === "/api/pause" || path === "/api/resume") {
          if (!host && !p) return json(res, { error: "Join the game first" }, 403);
          return json(res, { ok: pauseSlice(g, path === "/api/pause") });
        }
        if (!host) return json(res, { error: "Host action only" }, 403);
        if (path === "/api/slice/mouse") {
          if (!p) addSlicer(g, "mouse", "Mouse", "right", "mouse");
          return json(res, { ok: true });
        }
        if (path === "/api/slice/kick") return json(res, { ok: removeSlicer(g, String(a.id || "")) });
        if (path === "/api/slice/options") return json(res, { ok: sliceOptions(g, a) });
        if (path === "/api/start") {
          startSlice(g);
          return json(res, { ok: true });
        }
        if (path === "/api/rematch") return json(res, { ok: sliceRematch(g) });
        return json(res, { error: "Unknown action" }, 404);
      }
      if(r.fishing){
        const g=r.fishing,host=session.role==="host"
        if(path==="/api/pair"&&session.role!=="controller")return json(res,issuePair(r,session,null))
        const p=g.players.find(q=>q.id===(host?"keyboard":session.playerId))
        if(path==="/api/fishing/input")return json(res,{accepted:rodInput(g,p,a)})
        if(path==="/api/background"&&p)p.connected=false
        else if(path==="/api/fishing/keyboard"&&host&&!p){
          const k=addRod(g,"keyboard","Keyboard")
          identify(k,currentAccount(req)?.id)
          k.ready=true
        }else if(path==="/api/start"&&host)startFishing(g)
        else if((host||p)&&(path==="/api/pause"||path==="/api/resume"))g.paused=path==="/api/pause"
        else return json(res,{error:"Unavailable action"},403)
        return json(res,{ok:true})
      }
      if (path === "/api/input")
        return json(res, { accepted: acceptInput(r, session, a) });
      if (path === "/api/move")
        return json(res, { accepted: acceptMove(r, session, a) });
      if (r.poker) {
        const p = r.poker;
        const mine = pokerSeatOf(r, session),
          screen = session.role !== "controller";
        // The person at this screen sits down with no phone (or, after a reload, sits down again).
        if (path === "/api/poker/seat" && screen) {
          if (!mine && daily && p.seats.some((s) => s && !s.bot)) return json(res, { error: "Daily Sportle is for one player" }, 409);
          if (!mine && session.role === "display") {
            // Anyone with the code can open a display, so its seats are limited as a typed code's are.
            const key = "join:" + ip;
            let b = rate.get(key);
            if (!b || Date.now() - b.t > 60000) rate.set(key, (b = { t: Date.now(), n: 0 }));
            if (++b.n > 15) return json(res, { error: "Too many tries; wait a minute" }, 429);
          }
          const seat = sitAtScreen(
            r,
            session,
            (typeof a.name === "string" && a.name.trim().slice(0, 16)) || "Player",
            (OUTFITS.some((o) => o.id === a.outfit) ? a.outfit : "classic") as Outfit,
            cleanGear(a.gear),
            currentAccount(req)?.id ?? null,
          );
          return json(res, { ok: true, seat: seat.seat });
        }
        // A phone says it's there with its input packets; a screen that plays, with this.
        if (path === "/api/poker/here" && mine) return json(res, { ok: pokerPresence(p, mine.id) });
        if (path === "/api/poker/next" && mine) {
          pokerNext(p, mine.id);
          return json(res, { ok: true });
        }
        if (path === "/api/poker/act") {
          if (!mine) return json(res, { error: "Take a seat first" }, 403);
          if (!Number.isFinite(a.t) || Math.abs(Date.now() - a.t) > 15000) return json(res, { accepted: false, error: "Stale action" });
          const err = pokerAct(p, mine.id, a);
          return json(res, { accepted: !err, error: err ?? undefined });
        }
        if (path === "/api/poker/pre" && mine) {
          pokerPre(p, mine.id, a);
          return json(res, { ok: true });
        }
        if (path === "/api/poker/sitout" && mine) {
          pokerSitOut(p, mine.id, a.on === true);
          return json(res, { ok: true });
        }
        if (path === "/api/poker/leave" && mine) {
          pokerLeave(p, mine.id);
          // A screen stays on as the table; it just has no seat (and no cards) any more.
          if (screen) session.playerId = undefined;
          else r.sessions.delete(key);
          return json(res, { ok: true });
        }
        if (path === "/api/background" && mine) {
          pokerBackground(p, mine.id);
          return json(res, { ok: true });
        }
        if (path === "/api/pair" && session.role !== "controller") return json(res, issuePair(r, session, null));
        if (session.role !== "host") return json(res, { error: "Host action only" }, 403);
        if (path === "/api/start") pokerStart(p);
        else if (path === "/api/rematch") pokerRematch(p);
        else if (path === "/api/pause" || path === "/api/resume") pausePoker(p, path === "/api/pause");
        else if (path === "/api/poker/options") pokerOptions(p, a);
        else if (path === "/api/poker/bot") pokerAddBot(p);
        else if (path === "/api/poker/unbot") pokerRemoveBot(p, String(a.id || ""));
        else if (path === "/api/poker/botstyle") pokerStyle(p, String(a.id || ""));
        else if (path === "/api/poker/end") pokerEnd(p);
        else if (path === "/api/poker/lobby") pokerLobby(p);
        else if (path === "/api/poker/force" && process.env.POKER_TEST === "1") forceNextHand(p, a);
        else return json(res, { error: "Unknown action" }, 404);
        return json(res, { ok: true });
      }
      if (r.derby) {
        const d = r.derby;
        const dp = d.phones.find((p) => p.id === session.playerId);
        if (path === "/api/derby/hand" && dp) {
          dp.hand = a.hand === "left" ? "left" : "right";
          derbySetHand(d, null, dp.hand);
          return json(res, { ok: true });
        }
        if (path === "/api/background" && dp) {
          derbyBackground(d, dp);
          return json(res, { ok: true });
        }
        if (path === "/api/pair" && session.role !== "controller")
          return json(res, issuePair(r, session, null));
        // Pause, skip practice and "next" (past a result): the TV, or a phone in the room.
        if (path === "/api/pause" || path === "/api/resume") {
          pauseDerby(d, path === "/api/pause");
          d.message = d.paused ? "Paused · press Resume to keep swinging" : "Back to the derby";
          d.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/derby/skip") {
          derbySkip(d);
          return json(res, { ok: true });
        }
        if (path === "/api/derby/next") return json(res, { ok: derbyAdvance(d) });
        if (session.role !== "host") return json(res, { error: "Host action only" }, 403);
        if (path === "/api/derby/swing") return json(res, { accepted: keyboardSwing(d, a) });
        if (path === "/api/derby/hello") {
          // The TV page (re)loaded: its swing ids restart; the signed-in account may have changed.
          derbyKeyboardReset(d);
          derbyOwner(d, currentAccount(req)?.id ?? null);
          d.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/start" || path === "/api/rematch") {
          derbyOwner(d, currentAccount(req)?.id ?? null);
          const smokeSeed = process.env.SPORTLE_TEST === "1"
            ? Number(process.env.SPORTLE_DERBY_TEST_SEED)
            : NaN;
          startDerby(d, Date.now(), daily?.challenge.seed ??
            (Number.isSafeInteger(smokeSeed) ? smokeSeed : undefined));
        } else if (path === "/api/derby/lobby") derbyLobby(d);
        else if (path === "/api/derby/options") derbyOptions(d, a);
        else if (path === "/api/derby/batterhand") derbySetHand(d, String(a.id || ""), a.hand === "left" ? "left" : "right");
        else return json(res, { error: "Unknown action" }, 404);
        return json(res, { ok: true });
      }
      if (r.golf) {
        const g = r.golf;
        const gp = g.players.find((p) => p.id === session.playerId && !p.bot);
        if (path === "/api/ready" && gp) {
          if (a.ready && !golfLive(gp)) throw Error("Turn on motion and finish setup first");
          gp.ready = !!a.ready;
          g.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/golf/hand" && gp) {
          if (g.phase !== "lobby" && g.phase !== "over") throw Error("Change hands between rounds");
          gp.hand = a.hand === "left" ? "left" : "right";
          g.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/background" && gp) {
          golfBackground(g, gp);
          return json(res, { ok: true });
        }
        if (path === "/api/pair" && session.role !== "controller")
          return json(res, issuePair(r, session, null));
        // Pause: the host screen, or the phone when it's the only golfer.
        if (path === "/api/pause" || path === "/api/resume") {
          if (session.role === "controller" && !(gp && golfHumans(g).length === 1))
            return json(res, { error: "Only the host can pause a round with several golfers" }, 403);
          if (g.phase !== "lobby" && g.phase !== "over") g.paused = path === "/api/pause";
          g.message = g.paused ? "Paused · press Resume to keep playing" : "Back to the course";
          g.event++;
          return json(res, { ok: true });
        }
        if (session.role !== "host") return json(res, { error: "Host action only" }, 403);
        if (path === "/api/start" || path === "/api/rematch") startGolf(g);
        else if (path === "/api/golf/lobby") golfLobby(g);
        else if (path === "/api/golf/options") golfOptions(g, a);
        else if (path === "/api/golf/bot") golfBotFor(g);
        else return json(res, { error: "Unknown action" }, 404);
        return json(res, { ok: true });
      }
      if (r.box) {
        const b = r.box;
        const mine = session.playerId ? gloveOf(b, session.playerId) : null;
        if (path === "/api/ready" && mine) {
          if (a.ready && !boxLive(mine.glove)) throw Error("Turn on motion and finish setup first");
          boxReady(b, mine.fighter, mine.glove, !!a.ready);
          return json(res, { ok: true });
        }
        if (path === "/api/box/hand" && mine) {
          if (b.phase !== "lobby" && b.phase !== "over") throw Error("Change hands between fights");
          setHand(mine.fighter, mine.glove, a.hand === "left" ? "left" : "right");
          b.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/background" && mine) {
          boxBackground(b, mine.glove);
          return json(res, { ok: true });
        }
        if (path === "/api/pair" && session.role !== "controller")
          return json(res, issuePair(r, session, null));
        // Pause: the host screen, or the phone in a one-fighter game.
        if (path === "/api/pause" || path === "/api/resume") {
          if (session.role === "controller" && !(mine && boxHumans(b).length === 1))
            return json(res, { error: "Only the host can pause a two-fighter bout" }, 403);
          if (b.phase !== "lobby" && b.phase !== "over") {
            if (path === "/api/pause") {
              b.paused = true;
              b.pauseReason = "host";
            } else if (b.pauseReason !== "away") {
              b.paused = false;
              b.pauseReason = "";
            }
          }
          b.message = b.paused ? (b.pauseReason === "away" ? "Waiting for a phone…" : "Paused") : "Box!";
          b.event++;
          return json(res, { ok: true });
        }
        if (session.role !== "host") return json(res, { error: "Host action only" }, 403);
        if (path === "/api/start") startBox(b);
        else if (path === "/api/box/lobby") boxLobby(b);
        else if (path === "/api/box/next") nextOpponent(b);
        else if (path === "/api/box/options") boxOptions(b, a);
        else if (path === "/api/box/bot") boxBotForNow(b, String(a.id || ""));
        else return json(res, { error: "Unknown action" }, 404);
        return json(res, { ok: true });
      }
      if (r.bomber) {
        const b = r.bomber;
        const seat = b.seats.find((q) => q.id === session.playerId && !q.kb);
        if (path === "/api/background" && seat) {
          bomberBackground(b, seat);
          return json(res, { ok: true });
        }
        if (path === "/api/bomber/role" && seat) return json(res, { ok: bomberRole(b, seat, a.role) });
        if (path === "/api/pair" && session.role !== "controller") return json(res, issuePair(r, session, null));
        // The TV keyboard flies the bomber while no pilot phone is aboard.
        if (path === "/api/bomber/key" && session.role !== "controller") return json(res, { accepted: bomberKeyboard(b, a) });
        // Pause: the host screen or the pilot's phone (its Pause/Menu button).
        if (path === "/api/pause" || path === "/api/resume") {
          if (session.role === "controller" && seat?.role !== "pilot") return json(res, { error: "Only the pilot or the host can pause" }, 403);
          pauseBomber(b, path === "/api/pause");
          return json(res, { ok: true });
        }
        // Skip the flyover or the bomb cam (anyone aboard, or the screen).
        if (path === "/api/bomber/skip") {
          if (b.phase === "intro") bomberSkip(b);
          else b.bombCam = 0;
          b.event++;
          return json(res, { ok: true });
        }
        if (session.role !== "host") return json(res, { error: "Host action only" }, 403);
        if (path === "/api/bomber/hello") {
          bomberKeyboardReset(b);
          bomberOwner(b, currentAccount(req)?.id ?? null, a.progress ?? null);
        } else if (path === "/api/bomber/select") {
          if (!bomberSelect(b, a.mission)) throw Error("That mission is still locked");
        } else if (path === "/api/bomber/instant") bomberInstant(b, a);
        else if (path === "/api/start") {
          if (!bomberStart(b)) throw Error("Pick a mission first");
        } else if (path === "/api/bomber/retry") bomberRetry(b, a.checkpoint === true);
        else if (path === "/api/bomber/map") bomberMap(b);
        else if (path === "/api/bomber/settings") bomberSettings(b, a);
        else if (path === "/api/bomber/demo") {
          // The scripted planner flies (the browser smoke check only; never on a real server).
          if (process.env.SPORTLE_TEST !== "1") return json(res, { error: "Test servers only" }, 403);
          bomberPlanner(b, a.on === true, Number(a.speed) || 1);
        } else return json(res, { error: "Unknown action" }, 404);
        return json(res, { ok: true });
      }
      if (r.jets) {
        const g = r.jets;
        const gp = g.jets.find((p) => p.id === session.playerId && !p.bot);
        if (path === "/api/ready" && gp) {
          if (!jetsLive(gp)) throw Error("Turn on motion and set the centre first");
          gp.ready = !!a.ready;
          g.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/background" && gp) {
          jetsBackground(g, gp);
          return json(res, { ok: true });
        }
        // A pilot picks a jet and paint between matches (phone, or the screen for its keyboard pilot).
        if (path === "/api/jets/jet") {
          const who = gp ?? (session.role !== "controller" ? g.jets.find((p) => p.id === a.id && p.kb && p.display === (session.displayId || "host")) : undefined);
          if (!who) return json(res, { error: "No such pilot" }, 404);
          if (g.phase !== "lobby" && g.phase !== "results") throw Error("Pick a jet between matches");
          jetsSetJet(g, who, a.jet, a.color);
          return json(res, { ok: true });
        }
        if (path === "/api/pair" && session.role !== "controller") return json(res, issuePair(r, session, null));
        // Keyboard pilots belong to the screen that added them (host or a household display).
        if (path === "/api/jets/key" && session.role !== "controller") {
          const kf = g.jets.find((p) => p.id === a.id && p.kb && p.display === (session.displayId || "host"));
          if (!kf) return json(res, { accepted: false });
          return json(res, { accepted: jetsKeys(g, kf, a) });
        }
        if (path === "/api/jets/keyboard" && session.role !== "controller") {
          if (a.remove === true) {
            const kf = g.jets.find((p) => p.id === a.id && p.kb && p.display === (session.displayId || "host"));
            if (kf && (g.phase === "lobby" || g.phase === "results")) jetsRemove(g, kf.id);
            return json(res, { ok: true });
          }
          const kf = jetsAddPilot(g, token().slice(0, 10), typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, 16) : "Keyboard", "classic", cleanGear({}), Number.isInteger(a.color) ? a.color : 1, (["swift", "talon", "bulwark"].includes(a.jet) ? a.jet : "talon") as JetType, session.displayId || "host", true);
          return json(res, { ok: true, id: kf.id });
        }
        // Pause: the host screen, or the phone of a lone pilot.
        if (path === "/api/pause" || path === "/api/resume") {
          if (session.role === "controller" && !(gp && jetsHumans(g).length === 1))
            return json(res, { error: "Only the host can pause a match with several pilots" }, 403);
          pauseAces(g, path === "/api/pause");
          return json(res, { ok: true });
        }
        if (path === "/api/jets/layout" && session.role !== "controller") {
          g.shared = !!a.shared;
          g.event++;
          return json(res, { ok: true });
        }
        if (session.role !== "host") return json(res, { error: "Host action only" }, 403);
        if (path === "/api/start") startAces(g);
        else if (path === "/api/jets/again") jetsAgain(g);
        else if (path === "/api/jets/lobby") jetsLobby(g);
        else if (path === "/api/jets/options") jetsOptions(g, a);
        else return json(res, { error: "Unknown action" }, 404);
        return json(res, { ok: true });
      }
      if (r.glide) {
        const g = r.glide;
        const gp = g.flyers.find((p) => p.id === session.playerId && !p.bot);
        if (path === "/api/ready" && gp) {
          if (!glideLive(gp)) throw Error("Turn on motion and set the centre first");
          gp.ready = !!a.ready;
          g.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/background" && gp) {
          glideBackground(g, gp);
          return json(res, { ok: true });
        }
        if (path === "/api/pair" && session.role !== "controller") return json(res, issuePair(r, session, null));
        // Keyboard flyers belong to the screen that added them (host or a household display).
        if (path === "/api/glide/key" && session.role !== "controller") {
          const kf = g.flyers.find((p) => p.id === a.id && p.kb && p.display === (session.displayId || "host"));
          if (!kf) return json(res, { accepted: false });
          return json(res, { accepted: glideKeys(g, kf, a) });
        }
        if (path === "/api/glide/keyboard" && session.role !== "controller") {
          if (a.remove === true) {
            const kf = g.flyers.find((p) => p.id === a.id && p.kb && p.display === (session.displayId || "host"));
            if (kf && (g.phase === "lobby" || g.phase === "results")) glideRemove(g, kf.id);
            return json(res, { ok: true });
          }
          const kf = glideAddFlyer(g, token().slice(0, 10), typeof a.name === "string" && a.name.trim() ? a.name.trim().slice(0, 16) : "Keyboard", "classic", cleanGear({}), Number.isInteger(a.color) ? a.color : 1, session.displayId || "host", true);
          return json(res, { ok: true, id: kf.id });
        }
        // Pause: the host screen, or the phone of a lone flyer.
        if (path === "/api/pause" || path === "/api/resume") {
          if (session.role === "controller" && !(gp && glideHumans(g).length === 1))
            return json(res, { error: "Only the host can pause a race with several flyers" }, 403);
          pauseGlide(g, path === "/api/pause");
          return json(res, { ok: true });
        }
        if (path === "/api/glide/layout" && session.role !== "controller") {
          g.shared = !!a.shared;
          g.event++;
          return json(res, { ok: true });
        }
        if (session.role !== "host") return json(res, { error: "Host action only" }, 403);
        if (path === "/api/start") startGlide(g);
        else if (path === "/api/glide/again") glideAgain(g);
        else if (path === "/api/glide/lobby") glideLobby(g);
        else if (path === "/api/glide/options") glideOptions(g, a);
        else return json(res, { error: "Unknown action" }, 404);
        return json(res, { ok: true });
      }
      if (r.kart) {
        const k = r.kart;
        const kp = k.racers.find((p) => p.id === session.playerId && !p.bot);
        if (path === "/api/ready" && kp) {
          if (!kartLive(kp)) throw Error("Turn on motion and set the centre first");
          kp.ready = !!a.ready;
          k.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/background" && kp) {
          kartBackground(k, kp);
          return json(res, { ok: true });
        }
        if (path === "/api/pair" && session.role !== "controller")
          return json(res, issuePair(r, session, null));
        // Pause: the host screen, or the phone in a one-driver race.
        if (path === "/api/pause" || path === "/api/resume") {
          if (session.role === "controller" && !(kp && kartHumans(k).length === 1))
            return json(res, { error: "Only the host can pause a race with several drivers" }, 403);
          if (k.phase === "countdown" || k.phase === "race") k.paused = path === "/api/pause";
          k.message = k.paused ? "Paused" : "Racing";
          k.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/kart/layout" && session.role !== "controller") {
          kartOptions(k, { shared: !!a.shared });
          return json(res, { ok: true });
        }
        if (session.role !== "host") return json(res, { error: "Host action only" }, 403);
        if (path === "/api/start") startKart(k);
        else if (path === "/api/kart/next") nextRace(k);
        else if (path === "/api/kart/lobby") toLobby(k);
        else if (path === "/api/kart/options") kartOptions(k, a);
        else if (path === "/api/kart/bot") botForNow(k, String(a.id || ""));
        else return json(res, { error: "Unknown action" }, 404);
        return json(res, { ok: true });
      }
      if (r.bowl) {
        const b = r.bowl;
        const bp = b.players.find((p) => p.id === session.playerId);
        if (path === "/api/ready" && bp) {
          if (!bp.sensors || !bp.calibrated || Date.now() - bp.lastSeen > 2000)
            throw Error("Turn on motion and aim at the screen first");
          bp.ready = !!a.ready;
          b.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/background" && bp) {
          bp.connected = false;
          b.event++;
          return json(res, { ok: true });
        }
        if (path === "/api/pair" && session.role !== "controller")
          return json(res, issuePair(r, session, null));
        if ((path === "/api/pause" || path === "/api/resume") && (session.role !== "controller" || bp)) {
          if (b.phase !== "lobby" && b.phase !== "over") b.paused = path === "/api/pause";
          b.message = b.paused ? "Paused · press Resume to keep bowling" : "Back to bowling";
          b.event++;
          return json(res, { ok: true });
        }
        if (session.role !== "host")
          return json(res, { error: "Host action only" }, 403);
        if (path === "/api/start" || path === "/api/rematch") startBowl(b);
        else if (path === "/api/bowl/order") reorder(b, a.ids);
        else if (path === "/api/bowl/options") setOptions(b, a);
        else if (path === "/api/bowl/skip") skipTurn(b);
        else if (path === "/api/bowl/bot") botForTurn(b);
        else return json(res, { error: "Unknown action" }, 404);
        return json(res, { ok: true });
      }
      const p = r.state.players.find((p) => p.id === session.playerId);
      if (path === "/api/ready" && p) {
        if (
          !p.input.sensors ||
          !p.input.calibrated ||
          Date.now() - p.lastSeen > 2000
        )
          throw Error("Enable sensors and calibrate first");
        p.ready = !!a.ready;
        return json(res, { ok: true });
      }
      if (path === "/api/background" && p) {
        p.connected = false;
        dropPause(
          r,
          p.name + " left the game screen · resumes when they're back",
        );
        return json(res, { ok: true });
      }
      if (path === "/api/side" && p) {
        chooseSide(r, p.id, a.side);
        return json(res, { ok: true });
      }
      if (path === "/api/swap" && session.role !== "controller") {
        swapSides(r, session.displayId || "host");
        return json(res, { ok: true });
      }
      if (path === "/api/pause" && (session.role !== "controller" || p)) {
        hostPause(r);
        return json(res, { ok: true });
      }
      if (path === "/api/resume" && (session.role !== "controller" || p)) {
        resume(r);
        return json(res, { ok: true });
      }
      if (path === "/api/pair" && session.role !== "controller") {
        const team = a.team === 0 || a.team === 1 ? a.team : null;
        return json(res, issuePair(r, session, team));
      }
      if (session.role !== "host")
        return json(res, { error: "Host action only" }, 403);
      if (path === "/api/ranked/search") {
        search(r);
        return json(res, { ok: true });
      }
      if (path === "/api/ranked/cancel") {
        cancel(r);
        return json(res, { ok: true });
      }
      if (r.state.ranked && (path === "/api/start" || path === "/api/rematch"))
        throw Error("Ranked matches start by themselves");
      if (path === "/api/rules") {
        setRules(r, a.rules, a.difficulty);
        return json(res, { ok: true });
      }
      if (path === "/api/team") {
        setTeam(r, String(a.playerId || ""), Number(a.team));
        return json(res, { ok: true });
      }
      if (path === "/api/rematch") {
        rematch(r);
        return json(res, { ok: true });
      }
      if (path === "/api/start") {
        begin(r);
        return json(res, { ok: true });
      }
      return json(res, { error: "Unknown action" }, 404);
    }
    if (req.method !== "GET" && req.method !== "HEAD")
      return json(res, { error: "Not found" }, 404);
    // Its own address holds one game. Sportle's other pages are at Sportle's.
    if (atSun(req) && publicURL && publicURL !== sunURL && !["/", "/phone", "/sunbound", "/sunbound/phone"].includes(path) && !/\.[a-z0-9]+$/i.test(path)) {
      res.writeHead(302, { Location: publicURL + path, "Cache-Control": "no-store" });
      return res.end();
    }
    let file =
      atSun(req) && (path === "/" || path === "/phone")
        ? resolve(root, "sunbound.html")
        : path === "/" && !u.searchParams.has("unlimited")
        ? resolve(root, "daily.html")
        : ["/", "/unlimited", "/pickleball", "/controller"].includes(path)
        ? resolve(root, "index.html")
        : path === "/bowling" || path === "/bowling/phone"
          ? resolve(root, "bowling.html")
        : path === "/kart" || path === "/kart/phone"
          ? resolve(root, "kart.html")
        : path === "/boxing" || path === "/boxing/phone"
          ? resolve(root, "boxing.html")
        : path === "/golf" || path === "/golf/phone"
          ? resolve(root, "golf.html")
        : path === "/pulse" || path === "/pulse/phone" ? resolve(root,"pulse.html")
        : path === "/fishing" || path === "/fishing/phone" ? resolve(root,"fishing.html")
        : path === "/hockey" || path === "/hockey/phone" ? resolve(root,"hockey.html")
        : path === "/rowing" || path === "/rowing/phone" ? resolve(root, "rowing.html")
        : path === "/sunbound" || path === "/sunbound/phone" ? resolve(root, "sunbound.html")
        : path === "/slice" || path === "/slice/phone"
          ? resolve(root, "slice.html")
        : path === "/derby" || path === "/derby/phone"
          ? resolve(root, "derby.html")
        : path === "/poker" || path === "/poker/phone"
          ? resolve(root, "poker.html")
        : path === "/glide" || path === "/glide/phone"
          ? resolve(root, "glide.html")
        : path === "/bomber" || path === "/bomber/phone"
          ? resolve(root, "bomber.html")
        : path === "/jets" || path === "/jets/phone"
          ? resolve(root, "jets.html")
        : resolve(root, "." + decodeURIComponent(path));
    if (path.startsWith("/shared/")) file = resolve(source, "..", "." + path);
    const allowed =
      file.startsWith(root + "/") ||
      file.startsWith(resolve(source, "../shared") + "/");
    if (!allowed) throw Error("Invalid path");
    if (!built && file.endsWith(".js")) file = file.slice(0, -3) + ".ts";
    const asset = AUDIO[file.slice(file.lastIndexOf(".") + 1)] ? null : await assets.get(file).catch(() => null);
    if (!asset && !existsSync(file)) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const content = asset?.body ?? (await readFile(file));
    const type =
      file.endsWith(".ts") || file.endsWith(".js")
        ? "text/javascript"
        : file.endsWith(".css")
          ? "text/css"
          : file.endsWith(".html")
            ? "text/html"
            : file.endsWith(".jpg")
            ? "image/jpeg"
            : AUDIO[file.slice(file.lastIndexOf(".") + 1)] ??
              "application/octet-stream";
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    );
    // Audio: byte ranges (Safari won't play audio without them) and a long cache.
    if (AUDIO[file.slice(file.lastIndexOf(".") + 1)]) {
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Cache-Control", "public, max-age=86400");
      const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ""));
      if (range) {
        const size = content.length;
        let start = range[1] ? Number(range[1]) : size - Number(range[2]);
        let end = range[1] && range[2] ? Number(range[2]) : size - 1;
        start = Math.max(0, start);
        end = Math.min(size - 1, end);
        if (start > end) {
          res.writeHead(416, { "Content-Range": `bytes */${size}` });
          return res.end();
        }
        res.writeHead(206, {
          "Content-Type": type,
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Content-Length": end - start + 1,
        });
        return res.end(req.method === "HEAD" ? undefined : content.subarray(start, end + 1));
      }
    }
    // An address with this build's fingerprint always means the same bytes: keep it for good.
    // Pages, and addresses from before a deploy, must ask every time (sound keeps its day above).
    if (!AUDIO[file.slice(file.lastIndexOf(".") + 1)])
      res.setHeader("Cache-Control", built && !file.endsWith(".html") && u.searchParams.get("v") === assets.version ? "public, max-age=31536000, immutable" : "no-cache");
    const sent = asset ? pick(asset, String(req.headers["accept-encoding"] || "")) : { body: content, encoding: null };
    if (asset) res.setHeader("Vary", "Accept-Encoding");
    if (sent.encoding) res.setHeader("Content-Encoding", sent.encoding);
    res.writeHead(200, { "Content-Type": type, "Content-Length": sent.body.length });
    res.end(req.method === "HEAD" ? undefined : sent.body);
  } catch (e) {
    json(
      res,
      { error: e instanceof Error ? e.message : "Request failed" },
      400,
    );
  }
});
/**
 * One room's bug must never take down the server (and every other room and the tunnel with it).
 * Pause that match with a visible message and log the error for diagnosis.
 */
function safely(r: Room, fn: () => void) {
  try {
    fn();
  } catch (e) {
    console.error(`[room ${r.code}] simulation error:`, e);
    if (r.poker && !r.poker.paused && r.poker.phase === "playing") {
      pausePoker(r.poker, true);
      r.poker.message = "Something went wrong at this table. Host: press Resume.";
    }
    if (r.bomber && !r.bomber.paused && (r.bomber.phase === "play" || r.bomber.phase === "intro")) {
      r.bomber.paused = true;
      r.bomber.message = "Something went wrong in this mission. Host: press Resume.";
      r.bomber.event++;
    }
    if (r.jets && !r.jets.paused && (r.jets.phase === "play" || r.jets.phase === "countdown" || r.jets.phase === "round")) {
      r.jets.paused = true;
      r.jets.message = "Something went wrong in this match. Host: press Resume.";
      r.jets.event++;
    }
    if (r.glide && !r.glide.paused && (r.glide.phase === "race" || r.glide.phase === "countdown")) {
      r.glide.paused = true;
      r.glide.message = "Something went wrong in this race. Host: press Resume.";
      r.glide.event++;
    }
    if (r.derby && !r.derby.paused) {
      r.derby.paused = true;
      r.derby.message = "Something went wrong in this round. Press Resume.";
      r.derby.event++;
    }
    if (r.golf && !r.golf.paused) {
      r.golf.paused = true;
      r.golf.message = "Something went wrong in this round. Host: press Resume.";
      r.golf.event++;
    }
    if (r.box && !r.box.paused) {
      r.box.paused = true;
      r.box.pauseReason = "host";
      r.box.message = "Something went wrong in this bout. Host: press Resume.";
      r.box.event++;
    }
    if (r.kart && !r.kart.paused) {
      r.kart.paused = true;
      r.kart.message = "Something went wrong in this race. Host: press Resume.";
      r.kart.event++;
    }
    if (r.bowl && !r.bowl.paused) {
      r.bowl.paused = true;
      r.bowl.message = "Something went wrong in this game. Host: press Resume.";
      r.bowl.event++;
    }
    if (r.slice && !r.slice.paused && r.slice.phase === "play") {
      r.slice.paused = true;
      r.slice.message = "Something went wrong in this round. Host: press Resume.";
      r.slice.event++;
    }
    if (r.hockey) r.hockey.paused = true;
    if (r.rowing) r.rowing.paused = true;
    if (r.sun) r.sun.paused = true;
    if (!r.sun && !r.rowing && !r.hockey && !r.pulse && !r.slice && !r.fishing && !r.bowl && !r.kart && !r.box && !r.golf && !r.derby && !r.poker && !r.glide && !r.jets && !r.bomber && !r.state.paused) {
      r.state.paused = true;
      r.state.pauseReason = "host";
      r.state.message =
        "Something went wrong in this match. Host: press Resume.";
      r.state.event++;
    }
  }
}
/** Rooms where somebody just pressed or cut: their displays hear of it at the next step, not the next beat. */
const hurry = new Set<Room>();
/**
 * One player's input, by whichever road it came. The pose of a phone goes straight on to its own
 * display, so the sword on the screen doesn't wait for the world's next picture.
 */
function sunTake(r: Room, g: Sun, screen: boolean, a: Record<string, unknown>) {
  const c = screen ? g.tv : g.phone,
    pressed = c.btn?.reduce((s, n) => s + n, 0) ?? 0,
    cut = c.slash;
  if (!sunInput(g, screen ? "tv" : "phone", a)) return false;
  if (c.slash !== cut || (c.btn?.reduce((s, n) => s + n, 0) ?? 0) !== pressed) hurry.add(r);
  if (!screen && a.q && c.q) {
    const note = `event: b\ndata: ${JSON.stringify([c.last, ...c.q.map((n) => Math.round(n * 1e4) / 1e4), ...c.off.map((n) => Math.round(n * 1e3) / 1e3)])}\n\n`;
    for (const [res, s] of streams) if (s.room === r && s.pack && s.session.role !== "controller" && res.writableLength < 2048 && !res.destroyed && sunBody(r, s.session) === g) res.write(note);
  }
  return true;
}
// SUNBOUND's input can come over one open line instead of a request each. Same checks, same rights.
listenWire(server, "/api/sunbound/live", (wire) => {
  let r: Room | undefined,
    session: Session | undefined,
    second = 0,
    n = 0;
  const late = setTimeout(() => session || wire.end(), 5000);
  return {
    hear(text) {
      try {
        const a = JSON.parse(text) as Record<string, unknown>,
          now = Date.now();
        if (!a || typeof a !== "object") return wire.end();
        if (now - second >= 1000) (second = now), (n = 0);
        if (++n > 300) return wire.end();
        if (!session) {
          r = rooms.get(String(a.room ?? "").toUpperCase());
          session = r?.sun ? r.sessions.get(String(a.key ?? "")) : undefined;
          if (!session || session.expires < now) return wire.end();
          return wire.say("ok");
        }
        if (!r?.sun || rooms.get(r.code) !== r || session.expires < now) return wire.end();
        const g = sunBody(r, session);
        if (!g) return wire.end();
        r.updated = now;
        sunTake(r, g, session.role !== "controller", a);
        if (Number.isSafeInteger(a.seq)) wire.say(String(a.seq));
      } catch {
        wire.end();
      }
    },
    gone: () => clearTimeout(late),
  };
});
/**
 * The moment the worlds stand at: steps are whole, so it trails the clock by up to one of them, a
 * different part of one each time. Stamped with the sending time instead, even movement looks uneven.
 */
let worldAt = Date.now();
let last = performance.now(),
  acc = 0,
  tick = 0, hockeyFrame=performance.now();
const interval = setInterval(() => {
  const now = performance.now();
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  while (acc >= 1 / 120) {
    for (const r of rooms.values())
      safely(r, () =>
        r.sun ? stepSun(r.sun) : r.rowing ? stepRowing(r.rowing) : r.hockey ? stepHockey(r.hockey) : r.pulse ? stepPulse(r.pulse) : r.slice ? stepSlice(r.slice) : r.fishing ? stepFishing(r.fishing) : r.bomber ? stepBomberLoop(r.bomber) : r.jets ? stepAces(r.jets) : r.glide ? stepGlide(r.glide) : r.poker ? stepPoker(r.poker) : r.derby ? stepDerby(r.derby) : r.golf ? stepGolf(r.golf) : r.box ? stepBox(r.box) : r.kart ? stepKart(r.kart) : r.bowl ? stepBowl(r.bowl) : step(r.state),
      );
    acc -= 1 / 120;
  }
  worldAt = performance.timeOrigin + now - acc * 1000;
  const sendHockey=now>=hockeyFrame;
  if(sendHockey)hockeyFrame=Math.max(now,hockeyFrame+1000/60);
  if (++tick % 4 === 0) {
    for (const r of rooms.values()) safely(r, () => { housekeeping(r); completeDaily(r); });
    for (const r of [...rooms.values()]) safely(r, () => rankedTick(r));
  }
  if(sendHockey||tick%4===0||hurry.size){
    for (const [res, { room, session, pack }] of streams) {
      // SUNBOUND's display also runs at 60 Hz (the blade); its phone only needs the slower status.
      if(room.hockey||(room.sun&&(pack||session.role!=="controller"))?!sendHockey&&!hurry.has(room):tick%4!==0)continue;
      if (!rooms.has(room.code) || session.expires < Date.now()) {
        res.end();
        streams.delete(res);
        continue;
      }
      // A slow line misses pictures, never the newest one: the next it gets has all that changed.
      if (res.writableLength > (pack ? 8192 : 65536)) continue;
      if (res.destroyed || res.writableEnded) {
        streams.delete(res);
        continue;
      }
      try {
        const shot = view(room, session),
          m = pack ? pack.next(shot as never) : shot;
        if (m) res.write(`data: ${JSON.stringify(m)}\n\n`);
      } catch {
        streams.delete(res);
      }
    }
    hurry.clear();
  }
  if (tick % 120 === 0)
    try {
      matchmake();
    } catch (e) {
      console.error("[ranked] matchmaking error:", e);
    }
  if (tick % 3600 === 0) saveRatings();
  if (tick % 240 === 0) saveAccounts();
  if (tick % 7200 === 0)
    for (const [k, v] of rate) if (Date.now() - v.t > 60000) rate.delete(k);
}, 8);
// Last line of defence: a stray error (a dropped phone mid-write, a bad request) is logged,
// never allowed to stop the process and end every game on the server.
process.on("uncaughtException", (e) => console.error("[server] uncaught:", e));
process.on("unhandledRejection", (e) =>
  console.error("[server] unhandled:", e),
);
server.on("clientError", (_e, socket) => socket.destroy());
loadRatings();
loadAccounts();
for (const sig of ["SIGTERM", "SIGINT"] as const)
  process.on(sig, () => {
    saveRatings();
    saveAccounts();
    process.exit(0);
  });
void assets.compress().catch((e) => console.error("[assets] not compressed:", e));
server.listen(port, host, () =>
  console.log(
    `Sportle listening on http://localhost:${port} • host: ${platform} • phone origin: ${publicURL || "not configured (set PUBLIC_ORIGIN to HTTPS deployment)"}`,
  ),
);
function stop() {
  clearInterval(interval);
  for (const res of streams.keys()) res.end();
  server.close();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
