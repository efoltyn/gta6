#!/usr/bin/env node
/* tools/far-homes-check.mjs — THE FAR CITY'S HOMES GO TO BED, AND ITS DOWNTOWN DOES NOT.

   A far window is painted by city/metro_fabric.js's facade shader and, once it is a
   pixel, carried by a dot whose own shader (core/lodlights.js) has to light it at
   exactly the same moment. This reads both programs as shipped, holds them to one
   formula, and runs that formula through a night for a street of windows.
     node tools/far-homes-check.mjs */
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), read = (f) => fs.readFileSync(path.join(root, f), "utf8");
let bad = 0, n = 0; const ok = (c, s) => { n++; if (!c) bad++; console.log((c ? "  ok    " : "  FAIL  ") + s); };
const M = read("src/city/metro_fabric.js"), L = read("src/core/lodlights.js"), R = read("src/city/metro.js");
const expr = (src, name) => { const m = src.match(new RegExp('"\\s*float litP = ([^;]*);')); if (!m) throw new Error("litP of " + name); return m[1].replace(/\s+/g, ""); };
const a = expr(M, "the facade").replace(/uMfLate/g, "LATE").replace(/uMfHome/g, "HOME").replace(/vHome/g, "home").replace(/fOFF/g, "off"), b = expr(L, "the dots").replace(/uLate/g, "LATE").replace(/uHome/g, "HOME");
console.log("    " + a); ok(a === b, "the window and its dot are lit by one formula");
ok(/vHome = mod\( floor\( vr \/ 32\.0 \), 2\.0 \)/.test(M) && /home = mod\( floor\( aWinB\.w \/ 2\.0 \), 2\.0 \)/.test(L) && /office \| \(\(\(bVar >> 5\) & 1\) << 1\)/.test(M), "and told by one bit whether somebody lives there");
ok(/U\.uHome\.value = MF && MF\.uMfHome \? MF\.uMfHome\.value/.test(L) && /U\.uMfHome\.value = CBZ\.household/.test(M), "from one number, written once a frame");
// the bit itself: the functions as shipped
const cut = (src, from, to) => { const i = src.indexOf(from), j = src.indexOf(to, i); if (i < 0 || j < 0) throw new Error(from); return src.slice(i, j + to.length); };
const w = { CBZ: { onUpdate() {}, dayCount: () => 3 }, console, Math }; w.window = w; const cx = vm.createContext(w);
vm.runInContext(cut(M, "  const WORKS = {", "WORKS[b.kind]; }") + "\n;globalThis.lives = livedIn;", cx); vm.runInContext(read("src/city/household.js"), cx);
const T = (t, k) => w.lives({ type: t, kind: k }), homes = [["house", "house-wood"], ["row", ""], ["apt", "apartment"], ["apt", undefined]], not = [["apt", "hotel"], ["apt", "factory"], ["office", "office"], ["tower", ""], ["tower", "prewar-tower"], ["civic", "school"], ["ware", ""], ["strip", ""], ["mall", ""]];
ok(homes.every((q) => T(...q)) && not.every((q) => !T(...q)), "houses, terraces and flats are homes; a hotel, an office, a tower, a school, a works and a shop are not");
ok(/v\.vbits = \(v\.vbits & 112\)/.test(M), "two alike side by side are told apart without losing it");
ok(/vbits: r\.isHouse \|\| r\.lived \? 32 : 0/.test(R) && /vbits: r\.lived \? 32 : 0/.test(R) && /lived: livedIn\(b, lot\)/.test(R), "the far stand-in of a real building says what its lot says");
// a house is one household: the whole of it is up or none, and the real house keeps it
const one = (src, u) => { const m = src.match(/"  litP = mix\( litP, ([^"]*), (vOne|one) \);"/); if (!m) throw new Error("the one-household line"); return m[1].replace(/\s+/g, "").replace(u, "HOME"); };
ok(one(M, "uMfHome") === one(L, "uHome") && /one = mod\( floor\( aWinB\.w \/ 4\.0 \), 2\.0 \)/.test(L) && /vOne = mod\( floor\( vr \/ 64\.0 \), 2\.0 \)/.test(M), "the window and its dot agree on it: " + one(M, "uMfHome"));
ok(127 * 256 + 255 <= 32767 && /maxP = \(office \? 0\.66 : one \? 0\.6 : 0\.52\)/.test(M), "it fits the packed value, and every cell it can light has its dot");
{ const H = w.CBZ.household; let agree = 0, all = 0, lit = {}; for (let k = 0; k < 255; k++) { const u = (k + 0.5) / 255; H.painted(k * 40, 77, u); for (const h of [19, 21, 23, 0, 1, 3, 5, 7]) { all++; if (H.up(k * 40, 77, h) === (u < H.share(h) / 0.6) && !(H.up(k * 40, 77, h) && H.asleep(k * 40, 77, h))) agree++; if (H.up(k * 40, 77, h)) lit[h] = (lit[h] | 0) + 1; } }
  console.log("    suburb houses of 255 with somebody up: " + [19, 23, 0, 1, 3, 7].map((h) => h + ":00 " + (lit[h] | 0)).join("   ")); ok(agree === all, "the house you walk up to has the household its painting had, at every hour"); }
// a night
const S = w.CBZ.household.share, row = []; let worst = 0, last = null; for (let h = 17; h < 32; h += 1 / 60) { const v = S(h % 24); if (last != null) worst = Math.max(worst, Math.abs(v - last)); last = v; }
for (const h of [18, 22, 23, 0, 1, 2, 4, 5.5, 6, 7]) row.push(h + ":00 " + Math.round(S(h) * 100) + "%"); console.log("    homes lit: " + row.join("   ").replace("5.5:00", "5:30"));
ok(Math.abs(S(18) - 0.52) < 0.001 && Math.abs(S(22) - 0.52) < 0.001 && Math.abs(S(2) - 0.12) < 0.001 && Math.abs(S(5.4) - 0.12) < 0.001 && S(7) > 0.3, "52 in a hundred until ten, 12 by two, up again from half past five");
ok(worst < 0.004, "never a jump: at most " + (worst * 100).toFixed(2) + " windows in a hundred a minute");
const f = new Function("LATE", "HOME", "off", "home", "const mix=(x,y,t)=>x+(y-x)*t; return " + a), LATE = 1;
ok(Math.abs(f(LATE, S(3), 1, 0) - 0.12) < 0.001 && Math.abs(f(LATE, S(3), 0, 0) - 0.32) < 0.001 && Math.abs(f(LATE, S(3), 0, 1) - 0.12) < 0.001 && Math.abs(f(0, S(20), 1, 1) - 0.66) < 0.001, "at three an office has the light it had (12), a hotel or a tower too (32), a home 12");
console.log(bad ? "\nFAIL " + bad + " of " + n : "\nALL " + n + " checks pass"); process.exit(bad ? 1 : 0);
