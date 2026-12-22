#!/usr/bin/env node
/* tools/outfits-live.mjs: WHO WEARS WHAT, IN THE REAL CITY.

   Boots the whole page in Node (tools/lib/city-node.mjs), starts a life and asks
   the people who are really there, dressed by the game's own casting and not by a
   check's:
     boot     no script or frame threw
     homeless everybody who sleeps rough is one of the five, his coat on him
     crews    every member wears his crew's cut, both cuts are out there, and the
              bosses are dressed as bosses
     police   the brass is told from a patrolman within a sweep of the wardrobe
     club     at night two people in costume dance on the riser, by day nobody does
     scenes   tools/outfits-page.js runs through every one of its scenes
   It cannot judge looks. Slow (minutes to boot) and heavy: ONE at a time.
     node --max-old-space-size=4096 tools/outfits-live.mjs [scene,scene]     DEVICE=phone for a phone */
import { readFileSync } from "node:fs";
import timers from "node:timers";                      // (the page's own setTimeout is on the page's clock)
import { loadGame, startRun } from "./lib/city-node.mjs";
const t0 = Date.now(); let fails = 0;
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5) + "s ", ...a);
const ok = (c, n, i) => { if (!c) fails++; say((c ? "ok   " : "FAIL ") + n + (i != null ? "  (" + i + ")" : "")); };
const W = loadGame({ frontier: false, search: "seed=90210&mode=city", device: process.env.DEVICE || "desktop" }), C = W.CBZ, g = C.game; console.log = W.print;
const err = () => { const m = {}; for (const x of W.errors.concat(W.loadErrors.map(String))) if (!/no network|Failed to parse URL/.test(x)) { const k = String(x).split("\n").slice(0, 3).join(" ").slice(0, 260); m[k] = (m[k] || 0) + 1; } return m; };
let played = 0; C.onUpdate(0.001, (dt) => { played += dt; });
const sim = async (sec, stop) => { const from = played; while (played - from < sec) { await W.play(1); if (stop && stop()) break; } };
say("scripts ran"); await startRun(W); await W.play(12); C.renderer.render = () => {}; await sim(4);
ok(!Object.keys(err()).length && g.state === "playing", "boot: no script or frame threw", JSON.stringify(err()).slice(0, 600));
const tally = (list, f) => { const m = {}; for (const p of list) { const k = f(p); m[k] = (m[k] || 0) + 1; } return m; }, kit = (p) => (p.char && p.char._wornKit ? p.char._wornKit.userData.kind : "-"), P = C.player;

const rough = C.cityPeds.filter((p) => p.archetype === "vagrant" && !p.dead), withRig = rough.filter((p) => p.char);
ok(rough.length >= 6 && withRig.every((p) => p._castFit === "homeless" && p.char._wornKit && p.char._groomed), "homeless: every one of them", rough.length + " of them, " + withRig.length + " built: " + JSON.stringify(tally(withRig, kit)));
const folk = tally(C.cityPeds.filter((p) => p.char && !p.dead), (p) => p._castFit || "plain"); say("     the street: " + JSON.stringify(folk));

let crewsBad = 0; const lines = [];
for (const G of C.cityGangs || []) { const M = (G.members || []).filter((m) => !m.dead && m.char); if (!M.length) continue; const wrong = M.filter((m) => !(m.char._clothesKey || "").startsWith("crew|") && !(m._wornOutfit)); if (wrong.length) crewsBad++; lines.push(G.id + " " + M.length + " " + JSON.stringify(tally(M, (m) => (m.char._clothesKey || "flat").split("|")[1] + "/" + kit(m))) + (G.boss && G.boss.char ? " boss " + kit(G.boss) + " (" + G.boss.job + ")" : "")); }
for (const l of lines) say("     " + l);
// a corner is not one man fifteen times, and a man keeps his clothes when he is dressed again
{ const one = [], turned = []; for (const G of C.cityGangs || []) { const M = (G.members || []).filter((m) => !m.dead && m.char && m !== G.boss && !m._wornOutfit); if (M.length < 9) continue; if (new Set(M.map((m) => m.char._clothesKey + kit(m) + (m.char._hw && m.char._hw.active ? m.char._hw.active.key : ""))).size < 2) one.push(G.id); }
  for (const p of C.cityPeds) if (p.char && !p.dead && (p.gang || p.archetype === "vagrant") && !p._wornOutfit) { const was = p.char._clothesKey + kit(p); C.cityRedressPed(p); if (p.char._clothesKey + kit(p) !== was) turned.push(p._castFit); }
  ok(!one.length, "crews: both cuts are on the street", one.join(" ")); ok(!turned.length, "dressed again, the same clothes", turned.length + " changed " + JSON.stringify(tally(turned, (x) => x))); } ok(lines.length >= 3 && !crewsBad, "crews: every member in his crew's cut", lines.length + " crews, " + crewsBad + " with somebody out of it");

// a child has no trade (births.js asks for a body of no age with an empty job, and got a street vendor)
{ let seed = 5; const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }, bad = [], kids = C.cityPeds.filter((p) => p.child && !p.dead), at = C.cityPeds[0].pos;
  for (let i = 0; i < 60; i++) { const age = [0, 0, 3, 8, 12, 16][i % 6], p = C.cityMakePed(at.x, at.z, rng, { gender: i % 2 ? "m" : "f", archetype: "resident", job: null, aggr: 0, armed: false, age }); if (!p || p.job || p.drugUser || !p.child || /vendor|biz|suit|gang/.test(p._castFit || "")) bad.push(p && [age, p.job, p.drugUser, p._castFit]); }
  const grown = Array.from({ length: 40 }, () => C.cityMakePed(at.x, at.z, rng, { archetype: "resident", aggr: 0.2, armed: false })).filter((p) => p.job).length;
  ok(!bad.length && grown === 40, "children: no trade, no habit; the grown ones still have theirs", "60 born, " + bad.length + " wrong " + JSON.stringify(bad.slice(0, 5)) + ", " + grown + " of 40 adults with a job"); say("     children about: " + JSON.stringify(tally(kids, (p) => String(p.job) + "/" + p._castFit))); }

// the brass stands at the precinct door: stand near it and let the wardrobe's walk go round
{ const st = C.cityPoliceStation && C.cityPoliceStation(); if (st) { P.pos.x = st.x + 30; P.pos.z = st.z + 30; } await sim(24); const cops = (C.cityCops || []).filter((c) => !c.dead && c.char && !c.swat); const m = tally(cops, (c) => (c.copRank || "patrol") + ":" + (c.char._clothesKey || "flat").split("|").slice(0, 2).join("|"));
  const off = cops.filter((c) => c.copRank && !(c.char._clothesKey || "").includes("|" + c.copRank)); ok(cops.length && off.length <= Math.max(1, cops.length * 0.2), "police: a rank can be seen", JSON.stringify(m)); }

{ const L = C.city.arena.lots.find((l) => l.building && l.kind === "club") || C.city.arena.lots.find((l) => l.building && /velvet/i.test(l.building.name || "")); const dancers = () => C.cityPeds.filter((p) => p.job === "dancer" && !p.dead && p.char);
  if (!L) ok(false, "club: there is one"); else { C.dayPhase(0.75); P.pos.x = L.cx + 14; P.pos.z = L.cz + 14; await sim(16, () => dancers().length >= 2); await sim(1); const d = dancers();
    ok(d.length >= 1 && d.every((p) => p._castFit === "stage"), "club: dancers on the riser at night", d.length + ": " + JSON.stringify(d.map((p) => [p.gender, p.char._clothesKey.split("|")[1], kit(p), p.char.pose, +(p.pos.y || 0).toFixed(2), +Math.hypot(p.pos.x - L.cx, p.pos.z - L.cz).toFixed(1)])));
    C.dayPhase(0.25); await sim(12); ok(!dancers().some((p) => p.char.pose === "dance" || p.char.pose === "danceB"), "club: by day nobody", String(dancers().length)); } }

const src = readFileSync(new URL("./outfits-page.js", import.meta.url), "utf8"), list = (process.argv[2] || "camp,campday,corner,crews,suit,suitwalk,sit,militants,law,trades,stage,street").split(",");
for (const s of list) { const before = Object.keys(err()).length; globalThis.window.__fc = s; let out = null, bad = null; Promise.resolve((0, eval)(src)).then((r) => { out = r; }, (e) => { bad = e; }); for (let i = 0; i < 900 && out == null && !bad; i++) { await W.play(1); await new Promise((r) => timers.setTimeout(r, 2)); }
  const J = out ? JSON.parse(out) : null; ok(J && !J.err && J.open && J.people.length && (s === "street" || J.seen === J.people.length + " of " + J.people.length) && !J.people.some((x) => x === "?" && s !== "street") && Object.keys(err()).length === before, "scene " + s, bad ? String(bad.stack || bad).slice(0, 300) : J ? (J.open ? "" : "no open place; ") + "seen " + J.seen + ", ground " + J.y + (J.lost ? ", lost " + JSON.stringify(J.lost) : "") + " " + (J.err || "") + J.people.join(" ").slice(0, 420) : "no answer"); }
ok(!Object.keys(err()).length, "nothing threw to the end", JSON.stringify(err()).slice(0, 900));
say(fails ? "OUTFITS-LIVE: " + fails + " failed" : "OUTFITS-LIVE: OK"); process.exit(fails ? 1 : 0);
