/* WHAT DOES A LIFE LOSE WHEN IT IS PUT DOWN AND PICKED UP AGAIN?
   One process lives, saves and writes down everything the game will say about
   itself. A second process opens that save and writes down the same. What
   differs, and does not differ by itself from one moment to the next in the
   first, was lost on the way.

     node tools/continue-audit.mjs live <dir> [origin] [frames] [--gang] [--do file.mjs]
     node tools/continue-audit.mjs back <dir> [frames] [--gang] [--do file.mjs]
     node tools/continue-audit.mjs diff <dir>                                       */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
const A = process.argv.slice(2), doAt = A.indexOf("--do"), act = doAt >= 0 ? A.splice(doAt, 2)[1] : null, gang = A.includes("--gang");
const [cmd, dir, a2, a3] = A.filter((x) => x !== "--gang");
const file = (n) => dir + "/" + n + ".json";
const SKIP = /^(THREE|scene|camera|renderer|playerChar|CONFIG|canvas|net|sqlitedb|prof|perf|playLog|quality|menu|bootMeter|settings|materials|tex|lab|studio|slice|CITY|models|fx)$/i;
const SAY = ["_state", "state", "serialize", "audit", "status"];
function plain(v, d, seen) {
  if (v == null || typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v === "number") return Math.round(v * 100) / 100;
  if (typeof v !== "object") return undefined;
  if (v.isObject3D || v.isMaterial || v.isBufferGeometry || v.isTexture || ArrayBuffer.isView(v) || v.nodeType) return undefined;
  if (v.isVector3) return [Math.round(v.x), Math.round(v.y), Math.round(v.z)];
  if (v.group && v.pos && ("hp" in v || "state" in v)) return "ped:" + (v.name || v.kind || "?") + (v.dead ? ":dead" : "");
  if (d <= 0 || seen.has(v)) return undefined;
  seen.add(v);
  let o;
  if (Array.isArray(v)) o = v.slice(0, 60).map((x) => plain(x, d - 1, seen));
  else if (v instanceof Map) { o = {}; let n = 0; for (const [k, x] of v) { if (n++ > 60) break; o[String(typeof k === "object" ? n : k)] = plain(x, d - 1, seen); } }
  else if (v instanceof Set) o = v.size;
  else { o = {}; let n = 0; for (const k in v) { if (n++ > 900) break; let x; try { x = plain(v[k], d - 1, seen); } catch (e) { continue; } if (x !== undefined) o[k] = x; } }
  seen.delete(v);
  return o;
}
function facts(C) {
  const out = {}, hold = [["", C], ["frontier.", C.frontier || {}]];
  for (const [pre, H] of hold) for (const k of Object.keys(H)) {
    if (SKIP.test(k)) continue; const m = H[k]; if (!m || typeof m !== "object" || m.isObject3D) continue;
    for (const s of SAY) if (typeof m[s] === "function" && m[s].length === 0) { try { const v = plain(m[s](), 6, new Set()); if (v !== undefined) out[pre + k + "." + s] = v; } catch (e) {} break; }
  }
  out.game = plain(Object.fromEntries(Object.entries(C.game).filter(([k]) => k !== "cityWorld")), 5, new Set());
  out.ledger = plain(C.game.cityWorld, 9, new Set());
  out.clock = { day: C.dayTime?.(), pace: C.paceTime?.() };
  const P = C.player.pos, near = (L) => (L || []).filter((p) => p && p.pos && Math.hypot(p.pos.x - P.x, p.pos.z - P.z) < 160);
  const set = (L) => { const o = {}; for (const k of L) o[k] = (o[k] || 0) + 1; return o; };
  out.people = set(near(C.cityPeds).filter((p) => p.name).map((p) => p.name + (p.dead ? " dead" : "") + (p.job ? " / " + p.job : "")));
  out.cars = set(near(C.cityCars).map((c) => (c.kind || c.type || c.model || "car") + "@" + Math.round(c.pos.x / 2) + "," + Math.round(c.pos.z / 2)));
  out.mobs = (C.mob?.list?.() || []).map((q) => { const id = q.id, A = C.mob._agents(), P = []; for (let i = 0; i < A.hi; i++) if (A.amob[i] >= 0 && C.mob._mobOf(i) === id) P.push(A.aside[i] + ":" + A.aord[i] + ":" + C.mob._dress(i)); return { name: q.name, cause: q.cause, stage: q.stage, size: q.size, total: q.total, who: P.sort().join(" ").slice(0, 4000), n: P.length, x: Math.round(q.centroid.x), z: Math.round(q.centroid.z) }; });
  return out;
}
// (a list of things with names is compared by name: one more in front of the others is not "all of them changed")
const ID = (x) => x && typeof x === "object" ? x.sid ?? x.id ?? x.uid ?? x.name : undefined;
function leaves(v, p, out) { if (Array.isArray(v) && v.length && v.every((x) => ID(x) != null) && new Set(v.map(ID)).size === v.length) v = Object.fromEntries(v.map((x) => [String(ID(x)), x])); if (v && typeof v === "object") { const K = Object.keys(v); if (!K.length) out[p] = "{}"; for (const k of K) leaves(v[k], p ? p + "/" + k : k, out); } else out[p] = v; return out; }
if (cmd === "diff") {
  const R = (n) => leaves(JSON.parse(fs.readFileSync(file(n))), "", {}), a = R("a"), a2 = R("a2"), b = R("b");
  const near = (x, y) => x === y || typeof x === "number" && typeof y === "number" && Math.abs(x - y) <= 0.03 * Math.max(1, Math.abs(x), Math.abs(y));
  const by = {};
  for (const k of new Set([...Object.keys(a2), ...Object.keys(b)])) {
    if (near(a2[k], b[k])) continue;
    if (!near(a[k], a2[k])) continue;                                   // it moves by itself
    const top = k.split("/").slice(0, 2).join("/"); (by[top] = by[top] || []).push([k, a2[k], b[k]]);
  }
  const n = +(process.env.N || 6);
  for (const k of Object.keys(by).sort()) { console.log("== " + k + "  " + by[k].length); for (const [p, x, y] of by[k].slice(0, n)) console.log("   " + p.slice(0, 110) + ": " + String(JSON.stringify(x)).slice(0, 70) + " -> " + String(JSON.stringify(y)).slice(0, 70)); }
  process.exit(0);
}
globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} bezierCurveTo() {} quadraticCurveTo() {} ellipse() {} addPath() {} };
fs.mkdirSync(dir, { recursive: true });
const { loadGame, startRun } = await import("./lib/city-node.mjs");
const G = loadGame({ device: "desktop", frontier: !gang }), C = G.CBZ, write = (n, v) => fs.writeFileSync(file(n), JSON.stringify(v));
const run = act ? (await import(pathToFileURL(path.resolve(act)))).default : null;
if (cmd === "live") {
  await startRun(G, { origin: a2 || "president" });
  await G.play(+(a3 || 600));
  if (run) await run(G, "live");
  write("a", facts(C)); await G.play(150); write("a2", facts(C));
  C.cityContinueSave ? C.cityContinueSave() : C.cityWorldCommit();
  const S = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); S[k] = localStorage.getItem(k); }
  write("store", S);
} else {
  const S = JSON.parse(fs.readFileSync(file("store"))); for (const k in S) localStorage.setItem(k, S[k]);
  C.game.cityWorld = null; C.game.mode = "city";
  const id = C.cityContinueOrigin(); C.game.cityOrigin = id; C.game.cityOriginPicked = false;
  await startRun(G, { origin: id }); await G.play(+(a2 || 20));
  write("b", facts(C));
  if (run) await run(G, "back");
}
G.print(cmd, C.game.state, C.game.cityOrigin, "errors", G.errors.length, G.errors.slice(0, 4).join("\n").slice(0, 900));
process.exit(0);
