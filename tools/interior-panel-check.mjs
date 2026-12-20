#!/usr/bin/env node
/* tools/interior-panel-check.mjs — THE PANEL INDEX ANSWERS WHAT THE FULL SCAN DID.

   city/interiorlight.js hangs one painted-room panel behind every window
   (an instance of four pooled layers). Three callers ask for "the panels
   whose centre is in this box": a window that broke (cityInteriorBreak), a
   wall a blast opened (cityInteriorGlowClearBox), a storey being hidden or
   shown (cityInteriorGlowHideBox). Each used to read every panel in the city.
   They now read the 8 m cells the box covers (eachPanelIn).

   This loads the REAL three r187 and the REAL interiorlight.js twice, in two
   vm contexts: one with CONFIG.INTERIOR_PANEL_INDEX = false (the full scan,
   the code as it was) and one with the index. Both get the same 12,000
   panels and the same 960 seeded operations (some 2,500 box questions) (breaks, hides, shows, clears,
   mends, a reset and a second city). After EVERY operation the return value
   must match, and at checkpoints every instance matrix of every layer, every
   live count and the room audit must be identical.

   Plain node, no browser, deterministic, a few seconds:
     nice -n 10 node tools/interior-panel-check.mjs        exit 0 = ok */
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL " + m); } else console.log("ok   " + m); };

function world(indexed) {
  const noop = () => {};
  const ctx = vm.createContext({ console, performance, Math, Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, setTimeout });
  ctx.window = ctx; ctx.self = ctx;
  ctx.document = { createElement: () => ({ getContext: () => null, style: {} }), createElementNS: () => ({ style: {} }), addEventListener: noop };
  ctx.navigator = { userAgent: "node" };
  vm.runInContext(read("src/vendor/three.r187.js"), ctx, { filename: "three.r187.js" });
  const root = new ctx.THREE.Group();
  ctx.CBZ = {
    CONFIG: { INTERIOR_PANEL_INDEX: indexed },
    game: { mode: "city", state: "playing" },
    onUpdate: noop, onAlways: noop,
    city: { arena: { root } },
    scene: new ctx.THREE.Scene(),
  };
  vm.runInContext(read("src/city/interiorlight.js"), ctx, { filename: "src/city/interiorlight.js" });
  return { ctx, CBZ: ctx.CBZ, THREE: ctx.THREE, root };
}

// a seeded stream both worlds replay
function rngOf(seed) { let a = seed | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* A CITY OF WINDOWS: towers on a street grid (negative coordinates too),
   four faces each, a window every 2.6 m on every storey; the same generator
   also returns the window record cityInteriorBreak takes for each. */
function city(seed, count) {
  const r = rngOf(seed), wins = [];
  while (wins.length < count) {
    const ox = Math.round((r() - 0.5) * 1400), oz = Math.round((r() - 0.5) * 1400);
    const hw = 6 + Math.floor(r() * 10), hd = 6 + Math.floor(r() * 10), storeys = 2 + Math.floor(r() * 14);
    for (let s = 0; s < storeys && wins.length < count; s++) {
      const fy0 = s * 3.2, y = fy0 + 1.7;
      for (let f = 0; f < 4 && wins.length < count; f++) {
        const horiz = f < 2, out = f % 2 ? 1 : -1, span = horiz ? hw : hd;
        for (let u = -span + 1.5; u <= span - 1.5 && wins.length < count; u += 2.6) {
          const fixed = (horiz ? oz : ox) + out * (horiz ? hd : hw);
          const uc = (horiz ? ox : oz) + u;
          wins.push({
            x: horiz ? uc : fixed, y, z: horiz ? fixed : uc, w: 1.6, h: 1.8,
            n: { x: horiz ? 0 : out, z: horiz ? out : 0 },
            o: { lit: r() < 0.5, warm: r() },
            rec: { horiz, out, fixed, u0: uc - 0.8, u1: uc + 0.8, y0: y - 0.9, y1: y + 0.9, fy0, fy1: fy0 + 3.2 },
          });
        }
      }
    }
  }
  return wins;
}

const A = world(false), B = world(true);
ok(A.CBZ.CONFIG.INTERIOR_PANEL_INDEX === false && B.CBZ.CONFIG.INTERIOR_PANEL_INDEX === true, "two worlds: the full scan (index off) and the index");

function register(W, wins) {
  const recs = [];
  for (const w of wins) {
    W.CBZ.cityInteriorGlow(W.root, w.x, w.y, w.z, w.w, w.h, w.n, w.o);
    recs.push(Object.assign({}, w.rec));          // each world breaks its OWN window records
  }
  return recs;
}
function layersOf(W) {
  const out = {};
  W.root.traverse((m) => { if (m.isInstancedMesh && /^cityInteriorGlow_/.test(m.name)) out[m.name] = m; });
  return out;
}
function same(tag) {
  const la = layersOf(A), lb = layersOf(B), names = Object.keys(la).sort();
  if (names.join() !== Object.keys(lb).sort().join()) return tag + ": layer sets differ";
  let total = 0;
  for (const n of names) {
    const a = la[n], b = lb[n];
    if (a.count !== b.count) return tag + ": " + n + " count " + a.count + " vs " + b.count;
    const fa = a.instanceMatrix.array, fb = b.instanceMatrix.array, len = a.count * 16;
    for (let i = 0; i < len; i++) if (fa[i] !== fb[i]) return tag + ": " + n + " instance " + ((i / 16) | 0) + " element " + (i % 16) + " " + fa[i] + " vs " + fb[i];
    total += a.count;
  }
  const ra = JSON.stringify(A.CBZ.cityInteriorRoomsAudit()), rb = JSON.stringify(B.CBZ.cityInteriorRoomsAudit());
  if (ra !== rb) return tag + ": room audit " + ra + " vs " + rb;
  return { total, audit: ra };
}

function run(seed, wins, nOps, tag) {
  const ra = register(A, wins), rb = register(B, wins);
  const first = same(tag + " after registering");
  ok(typeof first === "object", `${tag}: ${wins.length} panels registered identically (${typeof first === "object" ? first.total + " instances" : first})`);
  const r = rngOf(seed);
  const hides = [];
  let mism = null, done = 0, broke = 0, hid = 0, shown = 0, cleared = 0, mended = 0, checkpoints = 0;
  const cmp = (a, b, what) => { if (mism) return; const sa = JSON.stringify(a === undefined ? null : a), sb = JSON.stringify(b === undefined ? null : b); if (sa !== sb) mism = `op ${done} ${what}: ${sa} vs ${sb}`; };
  for (let op = 0; op < nOps && !mism; op++, done++) {
    const t = r();
    if (t < 0.5) {                                    // a window breaks (a blast: neighbours in a row)
      let i = Math.floor(r() * wins.length);
      const burst = 1 + Math.floor(r() * 8);
      for (let q = 0; q < burst && i < wins.length && !mism; q++, i++) {
        const a = A.CBZ.cityInteriorBreak(ra[i], A.root), b = B.CBZ.cityInteriorBreak(rb[i], B.root);
        cmp(a ? [a.idx, a.u0, a.u1, a.y0, a.wins, a.hidden] : null, b ? [b.idx, b.u0, b.u1, b.y0, b.wins, b.hidden] : null, "break room");
        cmp(ra[i].panels, rb[i].panels, "break panels");
        broke++;
      }
    } else if (t < 0.68) {                            // the fit-out hides a storey
      const w = wins[Math.floor(r() * wins.length)], hx = 4 + r() * 14, hz = 4 + r() * 14;
      const box = [w.x - hx, w.x + hx, w.rec.fy0 - 0.2, w.rec.fy1 + 0.2, w.z - hz, w.z + hz];
      cmp(A.CBZ.cityInteriorGlowHideBox(...box, true), B.CBZ.cityInteriorGlowHideBox(...box, true), "hide");
      hides.push(box); hid++;
    } else if (t < 0.82 && hides.length) {            // and shows it again
      const box = hides.splice(Math.floor(r() * hides.length), 1)[0];
      cmp(A.CBZ.cityInteriorGlowHideBox(...box, false), B.CBZ.cityInteriorGlowHideBox(...box, false), "show");
      shown++;
    } else if (t < 0.93) {                            // a blast opens a bay (some boxes on a cell edge, some huge)
      const w = wins[Math.floor(r() * wins.length)];
      const big = r() < 0.04, hx = big ? 900 : 0.5 + r() * 6, hz = big ? 900 : 0.5 + r() * 6;
      const cx = r() < 0.3 ? Math.round(w.x / 8) * 8 : w.x, cz = r() < 0.3 ? Math.round(w.z / 8) * 8 : w.z;
      const box = [cx - hx, cx + hx, w.y - 2 - r() * 4, w.y + 2 + r() * 4, cz - hz, cz + hz];
      cmp(A.CBZ.cityInteriorGlowClearBox(...box), B.CBZ.cityInteriorGlowClearBox(...box), "clear");
      cleared++;
    } else if (t < 0.985) {                           // one window re-glazed
      const i = Math.floor(r() * wins.length);
      A.CBZ.cityInteriorMend(ra[i]); B.CBZ.cityInteriorMend(rb[i]); mended++;
    } else {                                          // every window re-glazed
      A.CBZ.cityInteriorMend(); B.CBZ.cityInteriorMend(); mended++;
      for (const w of ra) w.room = null;
      for (const w of rb) w.room = null;
    }
    if (!mism && op % 80 === 79) { const s = same(`${tag} op ${op}`); if (typeof s !== "object") mism = s; else checkpoints++; }
  }
  const last = mism ? mism : same(tag + " at the end");
  ok(!mism && typeof last === "object", `${tag}: ${done} operations (${broke} breaks, ${hid} hides, ${shown} shows, ${cleared} clears, ${mended} mends) answer the same and leave every matrix the same${mism || typeof last !== "object" ? " -> " + (mism || last) : ` (${checkpoints + 1} full comparisons, rooms ${last.audit})`}`);
}

run(20261220, city(11, 12000), 640, "city one");
const wa = A.CBZ.cityInteriorPanelWork, wb = B.CBZ.cityInteriorPanelWork;
ok(wa.queries === wb.queries && wa.queries > 0, `both worlds asked ${wa.queries} box questions`);
ok(wb.read * 20 < wa.read, `panels read: full scan ${wa.read}, index ${wb.read} (${(wa.read / Math.max(1, wb.read)).toFixed(0)}x fewer; ${wb.full} of the index's questions fell back to a full read)`);
ok(wb.full > 0 && wb.full < wb.queries * 0.1, "the oversized boxes (and only those) took the full read on the indexed world");

// a new run: everything dropped, a different city registered over the same pools
A.CBZ.cityInteriorGlowReset(); B.CBZ.cityInteriorGlowReset();
run(777, city(29, 6000), 320, "city two (after a reset)");

console.log(`\n${checks - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
