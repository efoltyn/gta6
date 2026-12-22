#!/usr/bin/env node
/* ============================================================
   tools/car-deck-layout-check.mjs — do the car's touch controls fit a phone?

   Owner, 2026-12-21, an iPhone held sideways in Frontier: "button layout on
   iPhone is HORRIBLE and takes up way too much screen, move buttons
   around". The car and the shotgun seat were the last touch contexts nailed
   to CSS offsets sized by screen WIDTH (an iPhone on its side is 852 px wide,
   so it got the iPad's sizes on a screen 393 px tall): the dial sat in the
   middle of the road and the TILT/SEAT/VIEW column climbed into the speed
   limit and the fuel line. Now both are rows of systems/touch_layout.js's
   deck table (kinds "drive" and "pax"). Plain node, no browser: runs the
   SAME file the page runs over the screens the owner plays on, with every
   combination of the optional controls, and asserts:

     - every control placed, inside the safe area, on no other control and
       on none of the HUD it must avoid (pause, radar, top-right, hotbar)
     - the road stays clear: nothing in the middle of a sideways phone
       (the band between the steering and the pedals, above the bottom 40%)
     - the deck covers less of a sideways phone than the old CSS did
     - the way out (the deck's exit row) is in the right-thumb half

       node tools/car-deck-layout-check.mjs
============================================================ */
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const L = require(path.join(ROOT, "src/systems/touch_layout.js"));

let pass = 0, fail = 0;
const fails = [];
function ok(c, msg) { if (c) pass++; else { fail++; fails.push(msg); } }

const SCREENS = [
  { name: "iPhone 16 Pro landscape", W: 874, H: 402, safe: { top: 0, right: 62, bottom: 21, left: 62 } },
  // Safari keeps its compact address bar on top when the phone is sideways
  // (the owner's own screenshots): 25 pt less glass
  { name: "iPhone 16 Pro Safari land", W: 874, H: 377, safe: { top: 0, right: 62, bottom: 21, left: 62 } },
  { name: "iPhone 16 landscape", W: 852, H: 393, safe: { top: 0, right: 59, bottom: 21, left: 59 } },
  { name: "iPhone SE landscape", W: 667, H: 375, safe: { top: 0, right: 0, bottom: 0, left: 0 } },
  { name: "iPhone 16 portrait", W: 393, H: 852, safe: { top: 59, right: 0, bottom: 34, left: 0 } },
  { name: "iPhone SE portrait", W: 375, H: 667, safe: { top: 20, right: 0, bottom: 0, left: 0 } },
  { name: "iPad landscape", W: 1180, H: 820, safe: { top: 24, right: 0, bottom: 20, left: 0 } },
  { name: "iPad portrait", W: 820, H: 1180, safe: { top: 24, right: 0, bottom: 20, left: 0 } },
];
const sideways = (s) => s.W > s.H && s.H < 480;

// the HUD a seat keeps (css/hud.css, css/mobile.css): pause, radar, the
// top-right money/wanted block, and the hotbar (css/inventory.css: n cells of
// up to 58 x 45 with 6 px gaps, centred, bottom:16 — no safe inset)
function hud(s, n) {
  const l = s.safe.left, t = s.safe.top, r = s.W - s.safe.right;
  const rad = s.H <= 480 ? 108 : 128;
  const cell = Math.max(34, Math.min(58, (s.W - 48) / n - 6)), bw = Math.round(n * cell + (n - 1) * 6);
  return [
    { x: l + 10, y: t + 8, w: 48, h: 48 },
    { x: l + 10, y: t + 64, w: rad, h: rad },
    { x: r - 150, y: t + 10, w: 140, h: 44 },
    { x: Math.round(s.W / 2 - bw / 2), y: s.H - 16 - Math.round(cell * 0.78), w: bw, h: Math.round(cell * 0.78) },
  ];
}
function margins(s) {
  return { top: s.safe.top + 12, right: s.safe.right + 12, bottom: s.safe.bottom + 12, left: s.safe.left + 12 };
}

// THE OLD CSS (css/mobile.css before this change; the @media (max-width:
// 820px) overrides never applied to a sideways iPhone): what a sideways
// phone used to cover, for the "less screen" assertion
function oldDriveArea(s) {
  const narrow = s.W <= 820;
  const gw = narrow ? 88 : 104, gh = narrow ? 124 : 140, bw = narrow ? 80 : 92, bh = narrow ? 84 : 96;
  const sw = narrow ? 88 : 104, dw = narrow ? 108 : 128;
  return gw * gh + bw * bh + 3 * 92 * 46 + dw * dw + 2 * sw * 72;
}

const OPTIONAL = { drive: ["tilt", "seat", "view", "lamps", "fire", "dial", "cluster"], pax: ["view", "dial", "cluster"] };
const BASE = { drive: ["steerL", "steerR", "brake", "gas", "exit"], pax: ["take", "exit"] };
let solved = 0, waits = 0;
const report = [];
for (const s of SCREENS) {
  for (const kind of ["drive", "pax"]) {
    const opt = OPTIONAL[kind];
    for (let mask = 0; mask < 1 << opt.length; mask++) {
      const present = {};
      for (const id of BASE[kind]) present[id] = 1;
      opt.forEach((id, i) => { if (mask & (1 << i)) present[id] = 1; });
      if (present.lamps && !L.lampsFit(s.W, s.H, !!present.seat)) { waits++; continue; }     // (the deck does not show it then)
      for (const [clW, bar] of [[96, 3], [144, 1], [144, 2], [144, 3], [188, 3], [144, 6], [144, 9]]) {
        const avoid = hud(s, bar);
        const out = L.deck({ W: s.W, H: s.H, safe: s.safe, present, avoid, kind, sizes: { cluster: { w: clW, h: 52 } } });
        const tag = `${s.name} ${kind} [${Object.keys(present).join(",")}] cluster ${clW} bar ${bar}`;
        ok(!!out, tag + ": solved");
        if (!out) continue;
        solved++;
        // the small pills sit over the steering, by the thumb, not on top of the dial in the middle of the road
        const small = ["tilt", "seat", "view"].map((id) => out.rects[id]).filter(Boolean);
        if (kind === "drive" && small.length && bar <= 3) { const up = out.rects.steerL.y - Math.max(...small.map((r) => r.y + r.h)); ok(up <= 14, tag + ": the pills hang " + up + " px over the steering"); }
        // the headlight switch comes at dusk: nothing under the player's thumbs may move when it does
        if (present.lamps) { const day = L.deck({ W: s.W, H: s.H, safe: s.safe, present: Object.assign({}, present, { lamps: 0 }), avoid, kind, sizes: { cluster: { w: clW, h: 52 } } }); const moved = day ? Object.keys(day.rects).filter((id) => { const a = day.rects[id], b = out.rects[id]; return !b || Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1; }) : ["all"]; ok(!moved.length, tag + ": LIGHTS moved " + moved); }
        const ids = Object.keys(out.rects);
        const dropped = out.dropped || [];
        ok(dropped.every((id) => id === "cluster"), tag + ": only the cluster may be let go, not " + dropped);
        if (dropped.length) ok(bar >= 9, tag + ": let go of the cluster with room for it");
        for (const id of Object.keys(present)) if (dropped.indexOf(id) < 0) ok(!!out.rects[id], tag + ": placed " + id);
        const m = margins(s);
        let area = 0;
        for (let i = 0; i < ids.length; i++) {
          const a = out.rects[ids[i]];
          ok(L.inside(a, s.W, s.H, m), tag + ": " + ids[i] + " inside the safe area " + JSON.stringify(a));
          for (let j = i + 1; j < ids.length; j++) ok(!L.overlaps(a, out.rects[ids[j]], 0), tag + ": " + ids[i] + " on " + ids[j]);
          for (const h of avoid) ok(!L.overlaps(a, h, 0), tag + ": " + ids[i] + " on the HUD " + JSON.stringify(h));
          if (ids[i] !== "exit") area += a.w * a.h;
        }
        // the road: a sideways phone keeps the middle clear above the bottom
        // 40% (a nine-item bar fills the bottom edge; then it only fits)
        if (sideways(s) && bar <= 6) {
          const road = { x: Math.round(s.W * 0.3), y: 0, w: Math.round(s.W * 0.4), h: Math.round(s.H * 0.6) };
          for (const id of ids) if (id !== "cluster") ok(!L.overlaps(out.rects[id], road, 0), tag + ": " + id + " on the road " + JSON.stringify(out.rects[id]));
        }
        // the way out is in the right-thumb half
        const ex = out.rects.exit;
        ok(ex.x + ex.w / 2 > s.W / 2, tag + ": the way out in the right half");
        if (kind === "drive" && mask === (1 << opt.length) - 1 && clW === 144 && bar === 3) {
          const pct = (100 * area) / (s.W * s.H);
          const before = (100 * oldDriveArea(s)) / (s.W * s.H);
          report.push(`  ${s.name.padEnd(24)} drive covers ${pct.toFixed(1)}% of the glass (old CSS ${before.toFixed(1)}%), scale ${out.s}, table ${out.table}`);
          if (sideways(s)) ok(pct < before, tag + `: covers less than the old CSS (${pct.toFixed(1)}% vs ${before.toFixed(1)}%)`);
        }
      }
    }
  }
}
console.log(report.join("\n"));
if (fail) { console.log(fails.slice(0, 25).join("\n")); if (fails.length > 25) console.log(`... ${fails.length - 25} more`); }
console.log(`CAR-DECK-LAYOUT: ${fail ? "FAIL" : "OK"} ${pass} passed, ${fail} failed (${solved} layouts)`);
console.log(`  (${waits} combinations where the headlight switch waits for the passenger to get out: iPhone SE sideways)`);
process.exit(fail ? 1 : 0);
