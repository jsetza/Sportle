import {HockeyScene} from "./hockeyscene.ts";
import {TITLE as HOCKEY_TITLE} from "../shared/hockey.ts";
import { RowScene } from "./rowscene.ts";
import { SunScene } from "./sunboundscene.ts";
import { TITLE as ROWING_TITLE, RACE_COURSES as ROW_COURSES } from "../shared/rowing.ts";
// Sportle start screen (owner request): a short "Welcome to Sportle" intro, then a big
// game picker: a strip of games along the bottom (swipe, scroll, arrow keys or ‹ ›; Enter plays),
// with the chosen game's own 3D scene filling the screen above it.

import { PulseScene } from "./pulsescene.ts";
import type { Scene } from "./scene.ts";
import { BowlScene } from "./bowlscene.ts";
import { KartScene } from "./kartscene.ts";
import { BoxScene } from "./boxscene.ts";
import { RINGS } from "../shared/boxing.ts";
import { GolfScene } from "./golfscene.ts";
import { COURSES } from "../shared/golf.ts";
import { FishScene } from "./fishscene.ts";
import { SliceScene } from "./slicescene.ts";
import { ENVS as SLICE_ENVS } from "../shared/slice.ts";
import { DerbyScene } from "./derbyscene.ts";
import { PokerScene } from "./pokerscene.ts";
import { LANES } from "../shared/bowling.ts";
import { TRACKS } from "../shared/kart.ts";
import { GlideScene } from "./glidescene.ts";
import { COURSES as GLIDE_COURSES } from "../shared/glide.ts";
import { JetScene } from "./jetscene.ts";
import { MAPS as JET_MAPS, TIMES as JET_TIMES } from "../shared/jets.ts";
import { BomberScene } from "./bomberscene.ts";

const PICKLE_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><linearGradient id="hpFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a0d18"/><stop offset="1" stop-color="#b3213b"/></linearGradient></defs>
  <rect width="320" height="200" fill="url(#hpFloor)"/>
  <path d="M96 38 L224 38 L292 196 L28 196 Z" fill="#3f8fe0"/>
  <path d="M96 38 L224 38 L292 196 L28 196 Z M160 38 V196 M73 92 H247 M50 146 H270" fill="none" stroke="#fff" stroke-width="2.5" opacity=".9"/>
  <rect x="64" y="104" width="192" height="16" fill="none" stroke="#fff" stroke-width="2" opacity=".75"/>
  <path d="M64 108 H256 M64 114 H256" stroke="#fff" stroke-width="1" opacity=".35"/>
  <ellipse cx="0" cy="0" rx="9" ry="3" fill="#000" opacity=".35"><animateMotion dur="2.4s" repeatCount="indefinite" path="M120 176 L196 70 L120 176" keyTimes="0;.5;1" calcMode="linear"/></ellipse>
  <circle r="8" fill="#ebf538" stroke="#b8c21c" stroke-width="1.5"><animateMotion dur="2.4s" repeatCount="indefinite" path="M120 168 Q150 20 196 62 Q166 30 120 168" keyTimes="0;.5;1" keyPoints="0;.5;1" calcMode="linear"/></circle>
  <g transform="translate(104 170)"><g><animateTransform attributeName="transform" type="rotate" values="-35;20;-35" keyTimes="0;.12;1" dur="2.4s" repeatCount="indefinite"/>
    <rect x="-4" y="-2" width="8" height="26" rx="3" fill="#222"/><rect x="-16" y="-34" width="32" height="36" rx="12" fill="#54a8fa" stroke="#fff" stroke-width="2"/></g></g>
</svg>`;

const BOWL_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><linearGradient id="hbLane" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9a35f"/><stop offset="1" stop-color="#f2c98a"/></linearGradient></defs>
  <rect width="320" height="200" fill="#120c1f"/>
  <path d="M136 30 L184 30 L262 200 L58 200 Z" fill="url(#hbLane)"/>
  <path d="M128 30 L136 30 L58 200 L36 200 Z M184 30 L192 30 L284 200 L262 200 Z" fill="#2b2140"/>
  <path d="M148 30 L118 200 M160 30 V200 M172 30 L202 200" stroke="#a87436" stroke-width="1" opacity=".5"/>
  <g fill="#fff" stroke="#c9c2d6" stroke-width=".8">
    ${[
      [160, 46],
      [153, 40],
      [167, 40],
      [146, 34],
      [160, 34],
      [174, 34],
    ]
      .map(
        ([x, y], i) =>
          `<g transform="translate(${x} ${y})"><g><animateTransform attributeName="transform" type="rotate" values="0;0;${i % 2 ? 70 : -70};${i % 2 ? 70 : -70};0" keyTimes="0;.55;.62;.92;1" dur="2.6s" repeatCount="indefinite"/><path d="M0 -10 C3 -10 3 -6 2 -4 C5 0 4 4 0 4 C-4 4 -5 0 -2 -4 C-3 -6 -3 -10 0 -10 Z"/><path d="M-2 -6 H2" stroke="#dc2b45" stroke-width="1.2"/></g></g>`,
      )
      .join("")}
  </g>
  <g><animateTransform attributeName="transform" type="translate" values="160 186;160 186;158 54;158 54" keyTimes="0;.05;.58;1" dur="2.6s" repeatCount="indefinite"/>
    <g><animateTransform attributeName="transform" type="scale" values="1;1;.32;.32" keyTimes="0;.05;.58;1" dur="2.6s" repeatCount="indefinite"/>
      <circle r="17" fill="#7b4dff"/><circle r="17" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="2"/>
      <circle cx="-5" cy="-6" r="2.2" fill="#1b1030"/><circle cx="2" cy="-8" r="2.2" fill="#1b1030"/><circle cx="-1" cy="0" r="2.4" fill="#1b1030"/>
    </g></g>
</svg>`;

const KART_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><linearGradient id="hkSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2a5c"/><stop offset="1" stop-color="#3f8fe0"/></linearGradient></defs>
  <rect width="320" height="200" fill="url(#hkSky)"/>
  <path d="M0 120 Q80 96 160 112 T320 104 V200 H0 Z" fill="#2f7d3c"/>
  <path id="hkRoad" d="M-20 196 C60 150 120 168 170 140 S270 100 340 118" fill="none" stroke="#2c2c36" stroke-width="38"/>
  <path d="M-20 196 C60 150 120 168 170 140 S270 100 340 118" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="12 12" opacity=".8"><animate attributeName="stroke-dashoffset" values="0;-48" dur=".8s" repeatCount="indefinite"/></path>
  <g><animateMotion dur="3.2s" repeatCount="indefinite" rotate="auto" path="M-20 196 C60 150 120 168 170 140 S270 100 340 118"/>
    <g transform="translate(0 -8)"><rect x="-16" y="-7" width="32" height="14" rx="5" fill="#f2457f"/><circle cx="-10" cy="8" r="5" fill="#111"/><circle cx="11" cy="8" r="5" fill="#111"/><circle cx="-2" cy="-12" r="7" fill="#54a8fa"/><circle cx="-2" cy="-14" r="3.2" fill="#fff"/><path d="M-22 -2 h-10 M-22 3 h-14" stroke="#ff8a1f" stroke-width="3" stroke-linecap="round"><animate attributeName="opacity" values="1;.3;1" dur=".3s" repeatCount="indefinite"/></path></g></g>
  <g transform="translate(250 52)"><g><animateTransform attributeName="transform" type="rotate" values="-22;22;-22" dur="2.4s" repeatCount="indefinite"/>
    <rect x="-34" y="-18" width="68" height="36" rx="8" fill="#151524" stroke="#ebf538" stroke-width="3"/><circle cx="-24" cy="0" r="5" fill="#ff8a1f"/><circle cx="24" cy="0" r="5" fill="#54a8fa"/></g></g>
  <rect x="150" y="24" width="10" height="10" rx="2" fill="#ff8a1f" transform="rotate(20 155 29)"><animateTransform attributeName="transform" type="rotate" values="0 155 29;360 155 29" dur="2s" repeatCount="indefinite"/></rect>
</svg>`;

/** Original card art for the hub and the TV page: two capsule boxers squaring up. */
const BOX_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><linearGradient id="hxBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a0d2e"/><stop offset="1" stop-color="#3a1458"/></linearGradient></defs>
  <rect width="320" height="200" fill="url(#hxBg)"/>
  <path d="M20 150 L300 150 L320 200 L0 200 Z" fill="#2c1a48"/>
  <path d="M30 96 H290 M26 116 H294 M22 136 H298" stroke="#ff3fbf" stroke-width="3" opacity=".85"/>
  <rect x="22" y="80" width="8" height="74" rx="2" fill="#54a8fa"/><rect x="290" y="80" width="8" height="74" rx="2" fill="#dc2b45"/>
  <g transform="translate(112 150)"><rect x="-20" y="-64" width="40" height="62" rx="20" fill="#54a8fa"/><rect x="-14" y="-82" width="28" height="26" rx="12" fill="#f4f1ea"/><rect x="-12" y="-74" width="24" height="6" rx="3" fill="#151524"/>
    <g><animateTransform attributeName="transform" type="translate" values="0 0;40 -4;0 0;0 0" keyTimes="0;.12;.3;1" dur="1.6s" repeatCount="indefinite"/><circle cx="26" cy="-52" r="13" fill="#ebf538"/><rect x="16" y="-46" width="12" height="7" rx="3" fill="#fff"/></g>
    <circle cx="20" cy="-36" r="12" fill="#ebf538"/></g>
  <g transform="translate(212 150)"><g><animateTransform attributeName="transform" type="rotate" values="0;0;-14;0;0" keyTimes="0;.1;.2;.4;1" dur="1.6s" repeatCount="indefinite"/>
    <rect x="-20" y="-64" width="40" height="62" rx="20" fill="#dc2b45"/><rect x="-14" y="-82" width="28" height="26" rx="12" fill="#f4f1ea"/><rect x="-12" y="-74" width="24" height="6" rx="3" fill="#151524"/>
    <circle cx="-24" cy="-48" r="13" fill="#9b6cff"/><circle cx="-20" cy="-30" r="12" fill="#9b6cff"/></g></g>
  <g fill="#ffd23c"><path d="M162 70 l5 10 11 2 -8 7 2 11 -10-5 -10 5 2-11 -8-7 11-2z"><animate attributeName="opacity" values="0;0;1;0;0" keyTimes="0;.1;.16;.35;1" dur="1.6s" repeatCount="indefinite"/></path></g>
</svg>`;

/** Original card art: a ball arcing from a tee over a fairway to a flag on the green. */
const GOLF_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><linearGradient id="hgSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5aa9ee"/><stop offset="1" stop-color="#bfe3ff"/></linearGradient></defs>
  <rect width="320" height="200" fill="url(#hgSky)"/>
  <path d="M0 118 Q70 96 150 112 T320 102 V200 H0 Z" fill="#3a8a35"/>
  <path d="M30 200 C90 160 170 150 230 128 L262 128 C210 160 150 176 120 200 Z" fill="#5fbf4a"/>
  <ellipse cx="246" cy="126" rx="30" ry="9" fill="#7fd65f"/>
  <ellipse cx="196" cy="150" rx="16" ry="5" fill="#f0e2b4"/>
  <rect x="250" y="84" width="3" height="42" fill="#fff"/>
  <path d="M253 85 L276 91 L253 98 Z" fill="#dc2b45"><animate attributeName="d" values="M253 85 L276 91 L253 98 Z;M253 85 L274 94 L253 98 Z;M253 85 L276 91 L253 98 Z" dur="1.1s" repeatCount="indefinite"/></path>
  <ellipse cx="246" cy="127" rx="3.5" ry="1.4" fill="#111"/>
  <path d="M58 182 Q150 20 246 126" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="3 7" opacity=".75"><animate attributeName="stroke-dashoffset" values="0;-40" dur="1.2s" repeatCount="indefinite"/></path>
  <circle r="6" fill="#fff" stroke="#c9c9c9" stroke-width="1"><animateMotion dur="2.6s" repeatCount="indefinite" path="M58 182 Q150 20 246 126" keyTimes="0;.75;1" keyPoints="0;1;1" calcMode="linear"/></circle>
  <g transform="translate(50 186)"><rect x="-9" y="-46" width="18" height="34" rx="9" fill="#54a8fa"/><rect x="-7" y="-58" width="14" height="13" rx="6" fill="#f4f1ea"/>
    <g transform="translate(0 -30)"><g><animateTransform attributeName="transform" type="rotate" values="150;150;-120;-120" keyTimes="0;.06;.12;1" dur="2.6s" repeatCount="indefinite"/><rect x="-1.5" y="0" width="3" height="34" fill="#cfd3da"/><rect x="-5" y="32" width="9" height="5" rx="2" fill="#555"/></g></g></g>
</svg>`;

const DERBY_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><linearGradient id="hdSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1030"/><stop offset="1" stop-color="#2a2f6e"/></linearGradient></defs>
  <rect width="320" height="200" fill="url(#hdSky)"/>
  <g fill="#fff8d8"><rect x="34" y="18" width="30" height="8" rx="2"/><rect x="256" y="18" width="30" height="8" rx="2"/></g>
  <g stroke="#59607c" stroke-width="3"><path d="M49 26 V96 M271 26 V96"/></g>
  <path d="M0 112 Q160 70 320 112 V200 H0 Z" fill="#2f8c3b"/>
  <path d="M0 112 Q160 70 320 112" fill="none" stroke="#2ef2ff" stroke-width="3"/>
  <path d="M160 200 L40 120 M160 200 L280 120" stroke="#fff" stroke-width="2" opacity=".8"/>
  <path d="M120 200 L160 168 L200 200 Z" fill="#b8784a"/>
  <circle cx="246" cy="58" r="16" fill="none" stroke="#2ef2ff" stroke-width="3"><animate attributeName="r" values="15;18;15" dur="1.2s" repeatCount="indefinite"/></circle>
  <path d="M150 186 Q200 10 246 58" fill="none" stroke="#ffe27a" stroke-width="2.5" stroke-dasharray="3 7" opacity=".8"><animate attributeName="stroke-dashoffset" values="0;-40" dur="1.2s" repeatCount="indefinite"/></path>
  <circle r="5" fill="#fff"><animateMotion dur="2.4s" repeatCount="indefinite" path="M150 186 Q200 10 246 58" keyTimes="0;.7;1" keyPoints="0;1;1" calcMode="linear"/></circle>
  <g transform="translate(140 196)"><rect x="-9" y="-46" width="18" height="34" rx="9" fill="#dc2b45"/><rect x="-7" y="-58" width="14" height="13" rx="6" fill="#f4f1ea"/>
    <g transform="translate(4 -34)"><g><animateTransform attributeName="transform" type="rotate" values="-60;-60;80;80" keyTimes="0;.05;.1;1" dur="2.4s" repeatCount="indefinite"/><rect x="-2" y="-40" width="4" height="40" rx="2" fill="#d9a066"/></g></g></g>
</svg>`;

const POKER_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><radialGradient id="hkFelt" cx=".5" cy=".55" r=".6"><stop offset="0" stop-color="#10715c"/><stop offset="1" stop-color="#073a30"/></radialGradient></defs>
  <rect width="320" height="200" fill="#140a1c"/>
  <path d="M0 40 H320" stroke="#ff3fbf" stroke-width="3" opacity=".7"/><path d="M0 46 H320" stroke="#2ef2ff" stroke-width="2" opacity=".5"/>
  <ellipse cx="160" cy="140" rx="150" ry="58" fill="#3a1824"/><ellipse cx="160" cy="138" rx="136" ry="48" fill="url(#hkFelt)"/>
  <g transform="translate(112 120)"><rect x="-15" y="-20" width="26" height="36" rx="3" fill="#fff"/><text x="-2" y="2" font-size="15" font-weight="900" text-anchor="middle" fill="#d5153d">A♥</text></g>
  <g transform="translate(146 118)"><rect x="-13" y="-20" width="26" height="36" rx="3" fill="#fff"/><text x="0" y="2" font-size="15" font-weight="900" text-anchor="middle" fill="#111">K♠</text></g>
  <g transform="translate(180 118)"><rect x="-13" y="-20" width="26" height="36" rx="3" fill="#fff"><animate attributeName="opacity" values="0;0;1;1" keyTimes="0;.3;.4;1" dur="3s" repeatCount="indefinite"/></rect><text x="0" y="2" font-size="15" font-weight="900" text-anchor="middle" fill="#d5153d"><animate attributeName="opacity" values="0;0;1;1" keyTimes="0;.3;.4;1" dur="3s" repeatCount="indefinite"/>Q♦</text></g>
  <g fill="#ffe066" stroke="#8a6a12"><ellipse cx="214" cy="146" rx="11" ry="4"/><ellipse cx="214" cy="141" rx="11" ry="4"/><ellipse cx="214" cy="136" rx="11" ry="4"/><ellipse cx="236" cy="148" rx="11" ry="4" fill="#ff3fbf"/></g>
  <g transform="translate(60 98)"><rect x="-10" y="-40" width="20" height="34" rx="10" fill="#54a8fa"/><rect x="-8" y="-52" width="16" height="13" rx="6" fill="#f4f1ea"/></g>
  <g transform="translate(262 98)"><rect x="-10" y="-40" width="20" height="34" rx="10" fill="#ffb347"/><rect x="-8" y="-52" width="16" height="13" rx="6" fill="#f4f1ea"/></g>
  <g transform="translate(160 182)"><rect x="-17" y="-30" width="34" height="56" rx="6" fill="#151524" stroke="#2ef2ff" stroke-width="2.5"/><rect x="-11" y="-22" width="10" height="15" rx="2" fill="#c11f5c"/><rect x="1" y="-22" width="10" height="15" rx="2" fill="#c11f5c"/></g>
</svg>`;

const GLIDE_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><linearGradient id="hgSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4aa3f0"/><stop offset="1" stop-color="#bfe6ff"/></linearGradient></defs>
  <rect width="320" height="200" fill="url(#hgSky)"/>
  <g fill="#fff" opacity=".85"><rect x="20" y="30" width="48" height="12"/><rect x="32" y="22" width="24" height="10"/><rect x="236" y="20" width="56" height="12"/><rect x="250" y="12" width="26" height="10"/></g>
  <g><rect x="14" y="132" width="84" height="14" fill="#4caf50"/><rect x="22" y="146" width="68" height="14" fill="#8d5a32"/><rect x="34" y="160" width="44" height="14" fill="#7b7b86"/><rect x="46" y="174" width="20" height="12" fill="#7b7b86"/>
    <rect x="30" y="110" width="8" height="22" fill="#7a4a24"/><rect x="20" y="94" width="28" height="18" fill="#2f8c3b"/></g>
  <g><rect x="214" y="150" width="96" height="14" fill="#4caf50"/><rect x="224" y="164" width="76" height="14" fill="#8d5a32"/><rect x="238" y="178" width="48" height="14" fill="#7b7b86"/>
    <rect x="270" y="128" width="8" height="22" fill="#7a4a24"/><rect x="260" y="112" width="28" height="18" fill="#2f8c3b"/></g>
  <g fill="#ebf538" stroke="#a88a00" stroke-width="1"><rect x="116" y="56" width="10" height="10"/><rect x="126" y="56" width="10" height="10"/><rect x="136" y="56" width="10" height="10"/><rect x="146" y="56" width="10" height="10"/><rect x="156" y="56" width="10" height="10"/><rect x="166" y="56" width="10" height="10"/><rect x="176" y="56" width="10" height="10"/></g>
  <g fill="none" stroke-width="7"><ellipse cx="150" cy="118" rx="14" ry="26" stroke="#ffc83c"/><ellipse cx="210" cy="96" rx="11" ry="20" stroke="#54a8fa"/></g>
  <path d="M60 150 Q120 120 150 118 T240 90" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 6" opacity=".8"><animate attributeName="stroke-dashoffset" values="0;-40" dur="1s" repeatCount="indefinite"/></path>
  <g><animateTransform attributeName="transform" type="translate" values="0 0;0 -6;0 0" dur="1.6s" repeatCount="indefinite"/>
    <g transform="translate(112 126) rotate(-12)"><rect x="-30" y="-3" width="60" height="6" fill="#ff8a1f"/><rect x="-6" y="-6" width="18" height="10" rx="3" fill="#dc2b45"/><rect x="10" y="-7" width="8" height="8" rx="2" fill="#f4f1ea"/><rect x="-16" y="-5" width="6" height="8" fill="#ff8a1f"/></g></g>
</svg>`;

const JETS_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><linearGradient id="hjSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3f7a"/><stop offset=".6" stop-color="#e98a5a"/><stop offset="1" stop-color="#ffd08a"/></linearGradient></defs>
  <rect width="320" height="200" fill="url(#hjSky)"/>
  <circle cx="250" cy="120" r="22" fill="#ffe7a8" opacity=".9"/>
  <path d="M0 168 L40 150 L80 160 L120 140 L170 158 L220 146 L270 162 L320 150 V200 H0 Z" fill="#3b3550"/>
  <rect y="176" width="320" height="24" fill="#2b4f78"/>
  <g fill="none" stroke="#fff" stroke-width="2" opacity=".75"><path d="M30 120 Q90 112 138 92"/><path d="M34 128 Q94 118 140 100"/></g>
  <path d="M200 60 Q230 80 268 70" fill="none" stroke="#e0e0e0" stroke-width="5" opacity=".6"/>
  <g><animateTransform attributeName="transform" type="translate" values="0 0;0 -5;0 0" dur="1.4s" repeatCount="indefinite"/>
    <g transform="translate(160 86) rotate(-16)"><path d="M-34 0 L30 -3 L40 0 L30 3 Z" fill="#dfe3ea"/><path d="M-6 -2 L-20 -26 L-12 -26 L8 -2 Z" fill="#c9ced8"/><path d="M-6 2 L-20 22 L-12 22 L8 2 Z" fill="#aeb4c0"/><path d="M-30 -2 L-38 -14 L-32 -14 L-24 -2 Z" fill="#ebf538"/><ellipse cx="18" cy="-3" rx="8" ry="3" fill="#5ad1ff"/><circle cx="-38" cy="0" r="4" fill="#ff9a3c"/></g></g>
  <g transform="translate(92 50) rotate(10) scale(.55)"><path d="M-34 0 L30 -3 L40 0 L30 3 Z" fill="#dc2b45"/><path d="M-6 -2 L-20 -26 L-12 -26 L8 -2 Z" fill="#b8213a"/><path d="M-30 -2 L-38 -14 L-32 -14 L-24 -2 Z" fill="#ebf538"/></g>
  <g stroke="#ffe066" stroke-width="2"><path d="M200 82 L214 80"/><path d="M222 79 L236 77"/></g>
  <g transform="translate(64 150)"><path d="M-14 0 A14 10 0 0 1 14 0 Z" fill="#ebf538"/><path d="M-12 0 L0 14 L12 0" fill="none" stroke="#fff" stroke-width="1"/><rect x="-3" y="12" width="6" height="8" rx="3" fill="#54a8fa"/></g>
</svg>`;

const BOMBER_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <defs><linearGradient id="hbSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b5a3e"/><stop offset=".55" stop-color="#c9a46a"/><stop offset="1" stop-color="#ead7a8"/></linearGradient></defs>
  <rect width="320" height="200" fill="url(#hbSky)"/>
  <circle cx="66" cy="58" r="20" fill="#fff3c8" opacity=".85"/>
  <path d="M0 160 L50 146 L96 154 L150 138 L210 152 L262 140 L320 150 V200 H0 Z" fill="#5a6a3e"/>
  <path d="M0 176 L320 168 V200 H0 Z" fill="#3f4f2c"/>
  <g fill="#2c2a2c" opacity=".75"><circle cx="226" cy="62" r="7"/><circle cx="236" cy="58" r="5"/><circle cx="250" cy="74" r="6"/></g>
  <g><animateTransform attributeName="transform" type="translate" values="0 0;0 -4;0 0" dur="1.8s" repeatCount="indefinite"/>
    <g transform="translate(150 96) rotate(-6)"><path d="M-58 0 Q-50 -8 30 -8 Q52 -6 58 0 Q52 6 30 8 Q-50 8 -58 0 Z" fill="#8a9a6a"/><path d="M-8 -6 L-22 -50 L-6 -50 L14 -6 Z" fill="#7a8a5a"/><path d="M-8 6 L-22 46 L-6 46 L14 6 Z" fill="#6a7a4c"/><g fill="#4a4f40"><rect x="0" y="-40" width="14" height="7" rx="3"/><rect x="2" y="-26" width="14" height="7" rx="3"/><rect x="2" y="19" width="14" height="7" rx="3"/><rect x="0" y="33" width="14" height="7" rx="3"/></g><path d="M-50 -2 L-62 -20 L-54 -20 L-44 -2 Z" fill="#7a8a5a"/><ellipse cx="44" cy="0" rx="8" ry="4" fill="#9fd4ff" opacity=".85"/><path d="M-14 -46 L-4 -40 L-14 -34 Z" fill="#ebf538"/></g></g>
  <g transform="translate(160 128)"><rect x="-4" y="0" width="8" height="14" rx="4" fill="#3a3a30"/><path d="M0 16 L0 44" stroke="#fff" stroke-width="1.5" stroke-dasharray="3 4" opacity=".6"/></g>
  <g transform="translate(250 150)"><rect x="-16" y="-10" width="32" height="12" fill="#5a4a3a"/><path d="M-18 -10 L0 -20 L18 -10 Z" fill="#6a3a2a"/></g>
  <g transform="translate(70 150)"><path d="M-12 0 A12 9 0 0 1 12 0 Z" fill="#f4f1ea"/><path d="M-10 0 L0 12 L10 0" fill="none" stroke="#fff" stroke-width="1"/><rect x="-2.5" y="11" width="5" height="7" rx="2.5" fill="#ebf538"/></g>
</svg>`;

const SOON_ART = `<svg viewBox="0 0 320 200" aria-hidden="true">
  <rect width="320" height="200" fill="#14141f"/>
  <g fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3" stroke-dasharray="8 8">
    <rect x="60" y="50" width="80" height="100" rx="18"/><rect x="180" y="50" width="80" height="100" rx="18"/>
  </g>
  <text x="100" y="114" text-anchor="middle" font-size="40" font-weight="900" fill="#fff" fill-opacity=".45">?</text>
  <text x="220" y="114" text-anchor="middle" font-size="40" font-weight="900" fill="#fff" fill-opacity=".45">?</text>
</svg>`;

const PHONE_TV = `<svg viewBox="0 0 260 120" aria-hidden="true">
  <g class="hi-tv"><rect x="120" y="14" width="130" height="80" rx="8" fill="#151524" stroke="#fff" stroke-width="3"/>
    <path d="M150 104 H220" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
    <path d="M150 76 L170 34 H200 L220 76 Z" fill="#3f8fe0"/><circle class="hi-tvball" cx="185" cy="46" r="5" fill="#ebf538"/></g>
  <g class="hi-phone"><rect x="28" y="22" width="40" height="76" rx="8" fill="#151524" stroke="#ebf538" stroke-width="3"/><circle cx="48" cy="88" r="3" fill="#ebf538"/></g>
  <path class="hi-waves" d="M84 50 q8 10 0 20 M94 44 q12 16 0 32 M104 38 q16 22 0 44" fill="none" stroke="#ebf538" stroke-width="3" stroke-linecap="round"/>
</svg>`;

interface Card {
  id: string;
  tag: "button" | "a" | "div";
  href?: string;
  name: string;
  line: string;
  who: string;
  art: string;
  cls: string;
}
const CARDS: Card[] = [
  { id: "play", tag: "button", name: "Pickleball", line: "Your phone is the paddle", who: "1–4 players · offline or online", art: PICKLE_ART, cls: "pickle" },
  { id: "playBowling", tag: "a", href: "/bowling", name: "Bowling", line: "Your phone is the ball", who: "1–6 players · take turns", art: BOWL_ART, cls: "bowl" },
  { id: "playKart", tag: "a", href: "/kart", name: "Kart", line: "Your phone is the wheel", who: "1–8 players · split screen", art: KART_ART, cls: "kart" },
  { id: "playBoxing", tag: "a", href: "/boxing", name: "Boxing", line: "Your phone is the glove", who: "1–2 players · or train", art: BOX_ART, cls: "box" },
  { id: "playGolf", tag: "a", href: "/golf", name: "Golf", line: "Your phone is the club", who: "1–4 players · take turns · or practise", art: GOLF_ART, cls: "golf" },
  { id: "playDerby", tag: "a", href: "/derby", name: "Home Run Derby", line: "Your phone is the bat", who: "1 player · or pass-and-play 2–4", art: DERBY_ART, cls: "derby" },
  { id: "playPoker", tag: "a", href: "/poker", name: "Poker", line: "Your phone is your hand", who: "2–8 players · bots · online · play chips only", art: POKER_ART, cls: "poker" },
  { id: "playGlide", tag: "a", href: "/glide", name: "Sky Glide", line: "Your phone is the yoke", who: "1–8 players · split screen · bots", art: GLIDE_ART, cls: "glide" },
  { id: "playJets", tag: "a", href: "/jets", name: "Sky Aces", line: "Your phone is the flight stick", who: "1–8 players · 16 jets · split screen · online", art: JETS_ART, cls: "jets" },
  { id: "playBomber", tag: "a", href: "/bomber", name: "Bomber Missions", line: "Fly a story through aviation history", who: "1–3 crew phones · 12 missions · pilot, gunner, navigator", art: BOMBER_ART, cls: "bomber" },
  { id:"playFishing", tag:"a", href:"/fishing", name:"Fishing", line:"Your phone is the rod",who:"1–4 players · tournaments · bots",cls:"fishing",art:`<svg viewBox="0 0 320 200"><circle cx="175" cy="96" r="84" fill="#ffbe59"/><path d="M0 140Q80 111 170 139T320 132V200H0" fill="#1da99e"/><g transform="rotate(-23 150 100)"><path d="M100 93L43 50L56 119L98 106Q179 165 257 93Q185 24 100 93" fill="#143556"/><path d="M115 103Q180 147 240 100" fill="#52edcb"/><circle cx="211" cy="83" r="8" fill="white"/></g></svg>` },
  { id:"playPulse", tag:"a", href:"/pulse", name:"Pulse", line:"Your phone is the rhythm",who:"1–4 players · solo · duet · online",cls:"pulse",art:`<svg viewBox="0 0 320 200" fill="none"><circle cx="171" cy="102" r="76" stroke="#9b65ff" stroke-width="25"/><circle cx="171" cy="102" r="50" stroke="#f5c87d" stroke-width="4"/><path d="M8 142C109 189 108 24 171 99S257 40 312 64" stroke="#70fddc" stroke-width="16" stroke-linecap="round"/><circle cx="173" cy="101" r="14" fill="white"/></svg>` },
  { id: "playSlice", tag: "a", href: "/slice", name: "Slice", line: "Your phone is the slicer", who: "1–4 players", art: `<svg viewBox="0 0 320 200"><defs><linearGradient id="slTrail" x1="0" x2="1"><stop offset="0" stop-color="#7ff7ff" stop-opacity="0"/><stop offset="0.6" stop-color="#7ff7ff"/><stop offset="1" stop-color="#ff7ad9"/></linearGradient></defs><circle cx="70" cy="40" r="3" fill="#fff8"/><circle cx="260" cy="30" r="2" fill="#fff8"/><circle cx="290" cy="160" r="3" fill="#fff6"/><g transform="translate(-14 -8) rotate(-14 150 104)"><path d="M150 52L196 80L188 104L112 104L104 80Z" fill="#9b6cff"/><path d="M150 52L170 82L150 104L130 82Z" fill="#c6a8ff"/><path d="M112 104L188 104L178 112L122 112Z" fill="#ffe07a"/></g><g transform="translate(14 12) rotate(16 150 112)"><path d="M122 112L178 112L188 120L150 158L112 120Z" fill="#6a3fd6"/><path d="M122 112L178 112L150 140Z" fill="#ffd36b"/><circle cx="150" cy="122" r="7" fill="#fff6c2"/></g><path d="M20 168Q150 112 300 52" stroke="url(#slTrail)" stroke-width="9" stroke-linecap="round" fill="none"/><path d="M20 168Q150 112 300 52" stroke="#fff" stroke-width="2.5" stroke-linecap="round" fill="none"/><circle cx="300" cy="52" r="8" fill="#fff"/><circle cx="214" cy="92" r="3" fill="#ff7ad9"/><circle cx="232" cy="74" r="2.5" fill="#7ff7ff"/><circle cx="196" cy="120" r="2.5" fill="#ffd36b"/></svg>`, cls: "slice" },
  { id:"playHockey",tag:"a",href:"/hockey",name:HOCKEY_TITLE,line:"Your phone is the mallet",who:"1–4 players · bots · online",cls:"hockey",art:`<svg viewBox="0 0 320 200" fill="none" stroke-width="5"><g transform="translate(160 100) rotate(-12) translate(-160 -100)"><rect x="32" y="30" width="256" height="140" rx="27" fill="#060b22" stroke="#677cff"/><path d="M160 30V170M32 77V123" stroke="#2cf6ff"/><circle cx="160" cy="100" r="32" fill="#111b40" stroke="#8b93ff"/><path d="M288 77V123" stroke="#ff429f"/><circle cx="82" cy="83" r="23" fill="#075276" stroke="#2cf6ff"/><circle cx="238" cy="117" r="23" fill="#831b64" stroke="#ff429f"/><circle cx="238" cy="117" r="14" stroke="#ff83cd"/><circle r="10" stroke="#87faff" fill="white"><animateMotion dur="2.8s" repeatCount="indefinite" path="M104 89 L163 155 L208 117 L160 46 Z"/></circle></g></svg>` },
  { id:"playRowing",tag:"a",href:"/rowing",name:ROWING_TITLE,line:"Your phone is the paddle",who:"1–8 paddlers · split screen · bots · online",cls:"rowing",art:`<svg viewBox="0 0 320 200" fill="none"><defs><linearGradient id="rwSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf8a"/><stop offset="1" stop-color="#ff9a76"/></linearGradient><linearGradient id="rwWater" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3fd2c4"/><stop offset="1" stop-color="#0b5d72"/></linearGradient></defs><rect width="320" height="200" fill="url(#rwSky)"/><circle cx="236" cy="62" r="26" fill="#fff3c4"/><path d="M0 96Q60 70 120 92T240 86T320 92V130H0Z" fill="#3f8f4a"/><path d="M0 112Q80 98 160 110T320 106V200H0Z" fill="url(#rwWater)"/><path d="M30 138q20-5 40 0M210 160q24-6 48 0M120 182q20-5 40 0" stroke="#bff7ee" stroke-width="4" stroke-linecap="round"/><g stroke-width="5"><path d="M74 112V72" stroke="#25b45a"/><path d="M74 72h-14" stroke="#25b45a"/><path d="M262 116V76" stroke="#25b45a"/></g><g transform="translate(160 146) rotate(-8)"><path d="M-64 6Q0 26 64 6Q0 -8 -64 6Z" fill="#ff5a4e" stroke="#7a1b16" stroke-width="3"/><circle cx="-2" cy="-14" r="11" fill="#ffd27a"/><path d="M-12 -24a11 9 0 0 1 22 0" fill="#ff5a4e"/><path d="M-6 2q-2-10 4-14h0q8 4 6 14" fill="#2b6fd6"/><g><path d="M-58 -30L50 22" stroke="#22303a" stroke-width="5" stroke-linecap="round"/><ellipse cx="-62" cy="-32" rx="13" ry="6" transform="rotate(26 -62 -32)" fill="#ffc94a"/><ellipse cx="54" cy="24" rx="13" ry="6" transform="rotate(26 54 24)" fill="#ffc94a"/><animateTransform attributeName="transform" type="rotate" values="-10 0 0;12 0 0;-10 0 0" dur="1.6s" repeatCount="indefinite"/></g><path d="M60 28q14 6 26 4M62 36q12 4 22 2" stroke="#e8fffb" stroke-width="3" stroke-linecap="round"/></g></svg>` },
  { id: "playSunbound", tag: "a", href: "/sunbound", name: "Sunbound", line: "Your phone is the katana", who: "Single player · story campaign", cls: "sunbound", art: `<svg viewBox="0 0 320 200" fill="none" aria-hidden="true"><defs><linearGradient id="sbSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6e3a26"/><stop offset="0.62" stop-color="#d98440"/><stop offset="1" stop-color="#f3bd74"/></linearGradient><linearGradient id="sbDune" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c46a27"/><stop offset="1" stop-color="#3a1710"/></linearGradient></defs><rect width="320" height="200" fill="url(#sbSky)"/><circle cx="206" cy="92" r="31" fill="#ffe9bf"/><circle cx="262" cy="104" r="12" fill="#ffd694"/><path d="M0 126Q60 108 128 122T320 112V200H0Z" fill="#b9602a"/><path d="M0 152Q92 96 176 138Q240 168 320 150V200H0Z" fill="url(#sbDune)"/><path d="M0 152Q92 96 176 138" stroke="#ffc97c" stroke-width="1.6"/><g fill="#170c0a"><path d="M84 73Q104 58 124 73L118 76H90Z"/><path d="M98 75H110L112 84L121 91L116 127L111 131H97L92 127L88 91L96 84Z"/><path d="M92 90Q66 100 52 124Q74 116 90 124Z"/></g><path d="M118 98L164 50" stroke="#170c0a" stroke-width="3.4" stroke-linecap="round"/><path d="M121 96L164 51" stroke="#ffcf7d" stroke-width="1" stroke-linecap="round"/></svg>` },
  { id: "playSoon", tag: "div", name: "More soon", line: "New games are on the way", who: "Coming later", art: SOON_ART, cls: "soon" },
];

export interface Hub {
  show(): void;
  hide(): void;
  readonly open: boolean;
}

/**
 * Builds the start screen into `root`. `intro` plays the welcome animation first (skipped
 * after the first time in a browser tab). `onPickleball` runs when Pickleball is chosen.
 */
export function mountHub(root: HTMLElement, opts: {
    previewGame?: string;
    /** Attract mode: advance to the next action game every this many ms until someone touches the hub. */
    tour?: number;
    intro: boolean;
    startOpen: boolean;
    onPickleball: () => void;
    /** true: the arena behind the start screen is on show (keep it rendering); false: another game's scene covers it (pause it). */
    backdrop?: (main: boolean) => void;
  }): Hub {
  const word = ["S", "P", "O", "R", "T"].map((c, i) => `<b style="--i:${i}">${c}</b>`).join("") +
    ["L", "E"].map((c, i) => `<span style="--i:${i + 5}">${c}</span>`).join("");
  const el = document.createElement("div");
  el.id = "hub";
  el.className = "hub";
  el.innerHTML = `<div class="hubintro" id="hubIntro">
    <p class="hi-welcome">Welcome to</p>
    <h1 class="hi-word" aria-label="Sportle">${word}</h1>
    <p class="hi-sub">Motion games with just <b>your phone</b> and <b>a screen</b>.</p>
    <div class="hi-devices">${PHONE_TV}</div>
    <p class="hi-press">Press any key or tap to start</p>
  </div>
  <div class="hubpick" id="hubPick">
    <div class="hubstage" id="hubStage" aria-hidden="true"></div>
    <div class="hubfeature" id="hubFeature" aria-live="polite">
      <p class="hf-kicker">Sportle</p>
      <h2 class="hf-name" id="hubName"></h2>
      <p class="hf-line" id="hubLine"></p>
      <p class="hf-who" id="hubWho"></p>
      <button class="hf-go" id="hubGo">Play <span>▶</span></button>
      <span class="hf-tour" id="hubTour" aria-hidden="true"><i></i></span>
      <p class="hf-hint">← → to browse · Enter to play</p>
    </div>
    <div class="hubstrip">
      <button class="hubarrow prev" id="hubPrev" aria-label="Previous game">‹</button>
      <div class="hubrail" id="hubRail" role="list" aria-label="Sportle games">
        ${CARDS.map(
          (c, i) =>
            `<${c.tag} class="hubcard ${c.cls}" id="${c.id}" role="listitem" style="--k:${i}" aria-label="${c.name}"${c.href ? ` href="${c.href}"` : ""}${c.tag === "div" ? ' aria-disabled="true"' : ""}>
              <span class="hc-art">${c.art}</span>
              <strong class="hc-name">${c.name}</strong>
            </${c.tag}>`,
        ).join("")}
      </div>
      <button class="hubarrow next" id="hubNext" aria-label="Next game">›</button>
    </div>
  </div>`;
  root.appendChild(el);
  const rail = el.querySelector<HTMLElement>("#hubRail")!;
  const cards = Array.from(rail.querySelectorAll<HTMLElement>(".hubcard"));
  const stage = el.querySelector<HTMLElement>("#hubStage")!;
  const previewPaths: Record<string,string> = { pickleball:"", bowling:"/bowling", kart:"/kart", boxing:"/boxing", golf:"/golf", derby:"/derby", poker:"/poker", glide:"/glide", jets:"/jets", bomber:"/bomber", pulse:"/pulse", fishing:"/fishing", slice:"/slice",hockey:"/hockey",rowing:"/rowing",sunbound:"/sunbound" };
  const previewIndex = opts.previewGame ? CARDS.findIndex(c=>(c.href??"")===previewPaths[opts.previewGame!]) : 0;
  let active = Math.max(0, previewIndex);
  let isOpen = false;
  let introTimer = 0;

  // ——— Backdrop: the chosen game's own 3D scene fills the screen behind the picker ———
  // Pickleball (and "More soon") show the arena that already runs behind the start screen.
  // Bowling, Kart and Boxing scenes are built the first time they are picked, on their own canvas;
  // only the one on screen keeps rendering. Each pick of Kart shows the next track.
  type Preview = { wrap: HTMLElement; scene: Pick<Scene, "raf" | "render">; next?: () => void };
  const previews: Partial<Record<"bowl" | "kart" | "box" | "golf" | "derby" | "poker" | "glide" | "jets" | "pulse" | "fishing" | "slice" | "hockey" | "rowing" | "sunbound" | "bomber", Preview | null>> = {};
  let shown: "bowl" | "kart" | "box" | "golf" | "derby" | "poker" | "glide" | "jets" | "pulse" | "fishing" | "slice" | "hockey" | "rowing" | "sunbound" | "bomber" | null = null;
  let golfNo = -1;
  let ringNo = -1;
  let kartTrack = -1;
  let glideNo = -1;
  let jetNo = -1;
  let laneNo = -1;
  const pause = (p: Preview) => cancelAnimationFrame(p.scene.raf);
  const preview = (game: "bowl" | "kart" | "box" | "golf" | "derby" | "poker" | "glide" | "jets" | "pulse" | "fishing" | "slice" | "hockey" | "rowing" | "sunbound" | "bomber"): Preview | null => {
    if (previews[game] !== undefined) return previews[game]!;
    const wrap = document.createElement("div");
    wrap.className = "hubscene";
    const canvas = document.createElement("canvas");
    wrap.appendChild(canvas);
    stage.appendChild(wrap);
    try {
      if (game === "bomber") {
        const scene = new BomberScene(canvas);
        scene.preview = true;
        // Each pick shows the next mission's world with its era bomber.
        previews.bomber = { wrap, scene, next: () => scene.nextPreview() };
      } else if (game === "jets") {
        const scene = new JetScene(canvas);
        scene.preview = true;
        // Each pick shows the next map at its own time of day.
        const looks = ["sunset", "noon", "dawn"] as const;
        previews.jets = {
          wrap,
          scene,
          next: () => {
            jetNo = (jetNo + 1) % JET_MAPS.length;
            scene.setMap(JET_MAPS[jetNo].id, JET_TIMES.find((t) => t.id === looks[jetNo % looks.length])!.id);
          },
        };
      } else if (game === "glide") {
        const scene = new GlideScene(canvas);
        // Each pick flies the next course.
        previews.glide = { wrap, scene, next: () => scene.setCourse(GLIDE_COURSES[(glideNo = (glideNo + 1) % GLIDE_COURSES.length)].id) };
      } else if (game === "bowl") {
        const scene = new BowlScene(canvas);
        previews.bowl = { wrap, scene, next: () => scene.setLane(LANES[(laneNo = (laneNo + 1) % LANES.length)].id) };
      } else if (game === "poker") {
        previews.poker = { wrap, scene: new PokerScene(canvas) };
      } else if(game==="pulse"){ previews.pulse={wrap,scene:new PulseScene(canvas)};
      } else if(game==="hockey"){
        previews.hockey={wrap,scene:new HockeyScene(canvas)};
      } else if (game === "rowing") {
        const scene = new RowScene(canvas);
        let riverNo = -1;
        // Each pick paddles the next river.
        previews.rowing = { wrap, scene, next: () => (scene.preview = { course: ROW_COURSES[(riverNo = (riverNo + 1) % ROW_COURSES.length)].id, hour: -1, weather: -1 }) };
      } else if (game === "sunbound") {
        // The game's own menu scene: the samurai on the dune at sunset.
        const sun = new SunScene(canvas);
        sun.onLost = () => {};
        const scene = { raf: 0, render: () => void ((scene.raf = requestAnimationFrame(scene.render)), sun.frame()) };
        previews.sunbound = { wrap, scene };
      } else if (game === "slice") {
        const scene = new SliceScene(canvas);
        scene.preview = true;
        let envNo = -1;
        // Each pick shows the next lab with a self-playing round.
        previews.slice = { wrap, scene, next: () => scene.startDemo(SLICE_ENVS[(envNo = (envNo + 1) % SLICE_ENVS.length)].id) };
      } else if(game==="fishing"){ previews.fishing={wrap,scene:new FishScene(canvas)}; } else if (game === "derby") {
        previews.derby = { wrap, scene: new DerbyScene(canvas) };
      } else if (game === "golf") {
        const scene = new GolfScene(canvas);
        // Each pick shows the first hole of the next course.
        previews.golf = { wrap, scene, next: () => scene.setHole("course", COURSES[(golfNo = (golfNo + 1) % COURSES.length)].id, 0) };
      } else if (game === "box") {
        const scene = new BoxScene(canvas);
        previews.box = { wrap, scene, next: () => scene.setRing(RINGS[(ringNo = (ringNo + 1) % RINGS.length)].id) };
      } else {
        const scene = new KartScene(canvas);
        previews.kart = { wrap, scene, next: () => scene.setTrack(TRACKS[(kartTrack = (kartTrack + 1) % TRACKS.length)].id) };
      }
    } catch {
      // No WebGL for a second scene (old TV browser): keep the card art instead.
      wrap.remove();
      previews[game] = null;
    }
    return previews[game]!;
  };
  const backdrop = (k: number) => {
    const cls = CARDS[k].cls;
    const want = isOpen && (cls === "bowl" || cls === "kart" || cls === "box" || cls === "golf" || cls === "derby" || cls === "poker" || cls === "glide" || cls === "jets" || cls === "pulse" || cls === "fishing" || cls === "slice" || cls === "hockey" || cls === "rowing" || cls === "sunbound" || cls === "bomber") ? cls : null;
    if (want === shown && want) return;
    for (const g of ["bowl", "kart", "box", "golf", "derby", "poker", "glide", "jets", "pulse", "fishing", "slice", "hockey", "rowing", "sunbound", "bomber"] as const) {
      const p = previews[g];
      if (p && g !== want) {
        pause(p);
        p.wrap.classList.remove("on");
      }
    }
    shown = want;
    el.dataset.game = cls;
    opts.backdrop?.(!want);
    clearTimeout(buildTimer);
    if (!want) return;
    // Building a game's 3D scene is heavy (especially on a TV): wait until the player has
    // settled on this game, so flicking past cards doesn't build every scene on the way.
    buildTimer = window.setTimeout(() => {
      if (shown !== want) return;
      const p = preview(want);
      if (!p) {
        el.dataset.game = cls + " noscene";
        return;
      }
      p.next?.();
      pause(p);
      p.scene.render();
      p.wrap.classList.add("on");
    }, 450);
  };
  let buildTimer = 0;

  const setActive = (k: number) => {
    const changed = k !== active || !el.dataset.game;
    active = k;
    cards.forEach((c, i) => c.classList.toggle("active", i === k));
    const c = CARDS[k];
    el.querySelector("#hubName")!.textContent = c.name;
    el.querySelector("#hubLine")!.textContent = c.line;
    el.querySelector("#hubWho")!.textContent = c.who;
    el.querySelector<HTMLButtonElement>("#hubGo")!.hidden = c.tag === "div";
    if (changed) {
      const f = el.querySelector<HTMLElement>("#hubFeature")!;
      f.classList.remove("hf-in");
      void f.offsetWidth;
      f.classList.add("hf-in");
    }
    if (changed && el.classList.contains("pick")) backdrop(k);
  };
  const goTo = (k: number, smooth = true) => {
    k = Math.max(0, Math.min(cards.length - 1, k));
    const c = cards[k];
    // While the strip glides to the chosen card, the scroll position must not re-pick the cards
    // it passes on the way (that would flash the previous game's scene): the pick holds until
    // the strip arrives, or the player grabs the strip.
    target = k;
    targetUntil = performance.now() + 3000;
    rail.scrollTo({ left: c.offsetLeft + c.offsetWidth / 2 - rail.clientWidth / 2, behavior: smooth ? "smooth" : "auto" });
    setActive(k);
  };
  // After a swipe or scroll by hand, the card nearest the middle of the strip is the chosen one.
  let raf = 0;
  let target: number | null = null;
  let targetUntil = 0;
  const byHand = () => (target = null);
  rail.addEventListener("pointerdown", byHand);
  rail.addEventListener("touchstart", byHand, { passive: true });
  rail.addEventListener("scroll", () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const mid = rail.scrollLeft + rail.clientWidth / 2;
      let best = 0;
      cards.forEach((c, i) => {
        if (Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid) < Math.abs(cards[best].offsetLeft + cards[best].offsetWidth / 2 - mid)) best = i;
      });
      if (target !== null) {
        if (best === target || performance.now() > targetUntil) target = null;
        return;
      }
      if (best !== active) setActive(best);
    });
  });
  // A mouse wheel moves one game per notch.
  let wheelAt = 0;
  rail.addEventListener(
    "wheel",
    (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      const now = performance.now();
      if (now - wheelAt < 320) return;
      wheelAt = now;
      goTo(active + Math.sign(e.deltaY));
    },
    { passive: false },
  );
  const launch = (k: number) => {
    clearTimeout(buildTimer); // leaving for the game: no preview needed
    const c = cards[k];
    if (c.id === "play") opts.onPickleball();
    else if (c.id === "playBowling") location.href = "/bowling";
    else if (c.id === "playKart") location.href = "/kart";
    else if (c.id === "playBoxing") location.href = "/boxing";
    else if (c.id === "playGolf") location.href = "/golf";
    else if(c.id==="playPulse")location.href="/pulse";
    else if(c.id==="playFishing")location.href="/fishing";
    else if(c.id==="playHockey") location.href="/hockey";
    else if (c.id === "playRowing") location.href = "/rowing";
    else if (c.id === "playSunbound") location.href = "/sunbound";
    else if (c.id === "playSlice") location.href = "/slice";
    else if (c.id === "playDerby") location.href = "/derby";
    else if (c.id === "playPoker") location.href = "/poker";
    else if (c.id === "playGlide") location.href = "/glide";
    else if (c.id === "playJets") location.href = "/jets";
    else if (c.id === "playBomber") location.href = "/bomber";
  };
  cards.forEach((c, i) =>
    c.addEventListener("click", (e) => {
      // A side card comes to the middle first; the middle card plays.
      if (i !== active) {
        e.preventDefault();
        goTo(i);
        return;
      }
      if (c.tagName !== "A") launch(i);
    }),
  );
  el.querySelector<HTMLElement>("#hubPrev")!.onclick = () => goTo(active - 1);
  el.querySelector<HTMLElement>("#hubNext")!.onclick = () => goTo(active + 1);
  el.querySelector<HTMLElement>("#hubGo")!.onclick = () => launch(active);

  const toPicker = () => {
    clearTimeout(introTimer);
    if (!el.classList.contains("intro")) return;
    el.classList.remove("intro");
    el.classList.add("pick");
    try {
      sessionStorage.setItem("sportle-intro", "1");
    } catch {}
    requestAnimationFrame(() => goTo(active, false));
    backdrop(active);
    (cards[active] as HTMLElement).focus({ preventScroll: true });
  };
  el.querySelector<HTMLElement>("#hubIntro")!.addEventListener("pointerdown", toPicker);
  addEventListener("keydown", (e) => {
    if (!isOpen || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.closest("dialog")) return;
    if (el.classList.contains("intro")) {
      if (e.key.length === 1 || ["Enter", "Escape", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        toPicker();
      }
      return;
    }
    if (e.key === "ArrowLeft") goTo(active - 1);
    else if (e.key === "ArrowRight") goTo(active + 1);
    else if (e.key === "Enter" || e.key === " ") {
      if (t.closest(".topbar, .dh-top, .dc-card, .dc-pill")) return;
      launch(active);
    } else return;
    e.preventDefault();
  });
  addEventListener("resize", () => isOpen && el.classList.contains("pick") && goTo(active, false));

  const hub: Hub = {
    show() {
      isOpen = true;
      document.body.classList.add("hub-open");
      el.classList.remove("hidden");
      if (!el.classList.contains("intro")) {
        el.classList.add("pick");
        requestAnimationFrame(() => goTo(active, false));
        backdrop(active);
      }
    },
    hide() {
      isOpen = false;
      clearTimeout(introTimer);
      backdrop(active);
      document.body.classList.remove("hub-open");
      el.classList.add("hidden");
      el.classList.remove("intro");
    },
    get open() {
      return isOpen;
    },
  };
  setActive(active);
  if (opts.startOpen && opts.intro) {
    el.classList.add("intro");
    // The welcome plays for a few seconds, then the picker slides in (any key/tap skips).
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    introTimer = window.setTimeout(toPicker, reduce ? 1800 : 4200);
  }
  if (opts.startOpen) hub.show();
  else hub.hide();
  if (opts.tour) {
    // Attract mode: the action games take turns on screen. Any touch, click, key or wheel on the
    // page stops the tour and leaves the player in charge.
    const order = ["playJets", "playPulse", "playFishing", "playSlice", "playHockey", "playRowing", "playSunbound", "playKart", "playBoxing", "playGlide", "playBomber", "playDerby", "playGolf", "playBowling"]
      .map((id) => cards.findIndex((c) => c.id === id))
      .filter((i) => i >= 0);
    const bar = el.querySelector<HTMLElement>("#hubTour")!;
    el.style.setProperty("--tour", opts.tour + "ms");
    el.classList.add("touring");
    const restartBar = () => {
      bar.classList.remove("run");
      void bar.offsetWidth;
      bar.classList.add("run");
    };
    restartBar();
    const timer = setInterval(() => {
      if (!isOpen || document.hidden) return;
      const at = order.indexOf(active);
      goTo(order[(at + 1) % order.length]);
      restartBar();
    }, opts.tour);
    const stop = () => {
      clearInterval(timer);
      el.classList.remove("touring");
      for (const e of ["pointerdown", "keydown", "wheel"]) removeEventListener(e, stop, true);
    };
    for (const e of ["pointerdown", "keydown", "wheel"]) addEventListener(e, stop, { capture: true, passive: true });
  }
  return hub;
}
