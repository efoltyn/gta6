#!/usr/bin/env node
/* tools/night-danger-city.mjs — A WALK THROUGH THE REAL CITY AT ONE IN THE MORNING, in plain node.
   (tools/lib/city-walk.mjs: every script of the page, the real world, no pixels.
   ONE at a time on this Mac. One town of it is built (src/core/slice.js), and one
   scene is played per run, so a stall loses little.)

     nice -n 10 node --max-old-space-size=4096 tools/night-danger-city.mjs robbery [slice]
     ... homeless   ... bench   ... all            (slice: a name of CBZ.SLICES, "whole", or x,z,r;
                                             default the dark industrial blocks east of downtown, phone profile: the smallest)
     ... frontier robbery

   The player walks the pavement round the darkest blocks with $1200 on him.
   Prints every step of whatever happens to him, where, and what the bodies did. */
import { walkCity } from "./lib/city-walk.mjs";
import { checkSlice } from "./lib/city-slice.mjs";
const args = process.argv.slice(2), frontier = args.includes("frontier"), SCENES = ["robbery", "homeless", "bench", "asks"];
const play = args.includes("all") ? SCENES : SCENES.filter((q) => args.includes(q)); if (!play.length) play.push("robbery");
const town = args.find((q) => !SCENES.includes(q) && q !== "all" && q !== "frontier") || "307,-626,120", slice = frontier || town === "whole" ? "" : "&slice=" + checkSlice(town);
let fails = 0; const ok = (c, m) => { if (!c) fails++; log((c ? "  ok    " : "  FAIL  ") + m); };
const W = await walkCity({ search: "mode=city&seed=90210" + (frontier ? "&frontier=1" : slice), hz: 20, device: process.env.DEVICE || "phone" }), log = W.say;
const C = W.CBZ, g = C.game, P = C.player;
C.CONFIG.CITY_HITMAN_CAMPAIGN = false;
if (g.state !== "playing") C.startRun();
for (let i = 0; i < 400 && g.state !== "playing"; i++) await W.settle(0.5);
await W.settle(4);
const NS = C.nightStreet, A = C.city.arena;
log((frontier ? "FRONTIER" : "GANG CITY") + ", ready in " + Math.round(W.wall() / 1000) + " s");
const errs = () => [...new Set(W.errors.filter((s) => /nightstreet|hunger\.js|propuse|ladder\.js|wetmirror/.test(s)).map((s) => s.split("\n").slice(0, 2).join(" ")))];
const said = []; const say0 = C.citySay; C.citySay = function (p, l) { said.push((p && p.name) + ": " + l); return say0.apply(this, arguments); };
if (C.speech && C.speech.say) { const s1 = C.speech.say; C.speech.say = function (p, l) { const line = (p && (p.name || (p.group ? "somebody" : "from a window"))) + ": " + l; if (said[said.length - 1] !== line) said.push(line); return s1.apply(this, arguments); }; }
C.dayCount(6); C.dayPhase(((1 - 6) / 24 + 1) % 1); await W.settle(0.5);          // (the lamps come on)
// the darkest lived-in corner: near doors, far from lamps
let at = null; const dark = [];
for (const l of (A.shopLots || []).filter((q) => Math.hypot(q.cx - P.pos.x, q.cz - P.pos.z) < 500)) for (let k = 0; k < 8; k++) {
  const x = l.cx + Math.sin(k * 0.785) * ((l.w || 24) / 2 + 6), z = l.cz + Math.cos(k * 0.785) * ((l.d || 24) / 2 + 6), q = C.alleyGapAt ? C.alleyGapAt(x, z) : { inside: false };
  if (q.inside) continue; const D = A.districtAt ? A.districtAt(x, z) : null, v = 1 - C.lightAt(x, z, A.groundHeightAt(x, z)) - Math.hypot(x - P.pos.x, z - P.pos.z) / 3000 + (D && /projects|industrial/.test(D.kind) ? 0.3 : 0); dark.push({ x, z, v });
}
dark.sort((a, b) => b.v - a.v); const spots = []; for (const q of dark) if (spots.length < 6 && spots.every((s) => Math.hypot(s.x - q.x, s.z - q.z) > 60)) spots.push(q); const corner = spots[0]; if (process.env.AT) { const [x, z] = process.env.AT.split(",").map(Number); spots.unshift({ x, z }); } at = spots[0];
log("  walking about " + Math.round(at.x) + ", " + Math.round(at.z) + ", lit " + C.lightAt(at.x, at.z).toFixed(2));
// they are waiting somewhere near: walk by twelve metres off, in their sight
const goBy = () => { const k = NS.pack(); let b = null; for (let i = 0; k && i < 24; i++) { const a = i * Math.PI / 12, x = k.x + Math.sin(a) * 12, z = k.z + Math.cos(a) * 12, y = A.groundHeightAt(x, z); if (C.alleyGapAt(x, z).inside || Math.abs(y - A.groundHeightAt(k.x, k.z)) > 1) continue; const v = C.lightAt(x, z, y) + (C.wallBetween(x, z, k.x, k.z, y + 1.4) ? 1 : 0); if (!b || v < b.v) b = { x, y, z, v }; } if (b) P.pos.set(b.x, b.y + 0.05, b.z); return !!b; };
const walk = async (secs, speed, each) => {
  let a = 0, last = "";
  for (let i = 0; i < secs * 20; i++) {
    if (P._walkHold !== true && !(P._phys && P._phys.down > 0)) { a += 0.02 / 20 * 12; const x = P.pos.x + Math.sin(a) * speed / 20, z = P.pos.z + Math.cos(a) * speed / 20, q = C.alleyGapAt ? C.alleyGapAt(x, z) : { inside: false }; if (!q.inside) P.pos.set(x, A.groundHeightAt(x, z) + 0.05, z); else a += 0.4; }
    P.speed = speed; P.dead = false; g.wanted = 0; g.invuln = 0;
    W.frame(1 / 20); if (i % 5 === 0) await W.tick();
    const s = NS.state(), n = JSON.stringify([s.pack && s.pack.state, s.beggar && s.beggar.said]);
    if (n !== last) { last = n; log("  " + (i / 20).toFixed(1).padStart(6) + " s  " + JSON.stringify(s.pack) + " beggar " + JSON.stringify(s.beggar) + " mark " + s.mark + " lit " + s.lit + " cop " + s.cop + " crowd " + s.crowd); }
    if (each && each(s)) return true;
  }
  return false;
};
log("  " + (C.cityPeds || []).length + " people, " + (C.cityCops || []).length + " officers, " + (C.cityPeds || []).filter((p) => p.vagrant).length + " homeless; a step takes " + (() => { const t = Date.now(); for (let i = 0; i < 10; i++) W.frame(1 / 20); return Math.round((Date.now() - t) / 10); })() + " ms");
P.pos.set(at.x, A.groundHeightAt(at.x, at.z) + 0.05, at.z); g.cash = 1200; P.hp = P.maxHp; await W.settle(1.5);
if (play.includes("robbery")) {
  // three packs come at a man who says nothing. What stops a beating is written down as it happens
  const V = C.vitals, body = () => "hp " + Math.round(P.hp) + "/" + P.maxHp + ", " + V.state(P) + ", moves at " + V.speedMul(P).toFixed(2) + " of his pace, " + (V.lame(P) < 1 ? "limping, " : "") + "$" + g.cash;
  let now = null; const news = []; if (C.voice && C.voice.react) { const r0 = C.voice.react; C.voice.react = function (a, ev, o) { const r = r0.apply(this, arguments); if (now && now.men.includes(a) && r && r.how && r.how !== "ignore") news.push(a.name + ": " + ev + " (" + ((o && o.by && (o.by.name || (o.by.isPlayer ? "the player" : "?"))) || "nobody") + (o && o.by && o.by.weapon ? ", " + o.by.weapon : "") + ") -> " + r.how); return r; }; }
  let scenes = 0, beaten = 0, empty = 0; NS.force();
  for (let round = 0, by = false; round < 6 && scenes < 3 && !(beaten && scenes > 1); round++) {
    let was = false; by = false; if (round) { log("  they are gone (" + NS.state().count.why + (NS.state().count.heard ? ": " + NS.state().count.heard : "") + "); the next ones"); NS.state().count.heard = ""; NS.reset(); P.hp = P.maxHp; if (V.reset) V.reset(P); g.cash = 1200; at = spots[round % spots.length]; P.pos.set(at.x, A.groundHeightAt(at.x, at.z) + 0.05, at.z); await W.settle(3); NS.force(); log("  now about " + Math.round(at.x) + ", " + Math.round(at.z) + ", lit " + C.lightAt(at.x, at.z).toFixed(2)); }
    P._walkHold = false; let ask = 0; const met = await walk(60, 1.5, (s) => { if (s.pack) was = true; else if (!was && ++ask % 60 === 0) NS.force(); if (!was && ask > 500) return true; if (s.pack && s.pack.state === "lurk" && !by) by = goBy(); return (s.pack && s.pack.state === "scene") || (was && !s.pack); }) && !!NS.pack() && NS.pack().state === "scene"; if (!met) { empty++; continue; }
    scenes++; const k = now = NS.pack(), y = P.pos.y, b0 = NS.state().count.beaten; log("    " + k.men.map((p) => p.name + " (" + p.archetype + ") " + Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z).toFixed(1) + " m" + (p.weapon ? ", " + p.weapon : "")).join("; "));
    ok(k.men.every((p) => Math.abs(p.pos.y - y) < 1.2), "standing on the same ground as he is");
    const about = {}; const see = () => { for (const p of C.cityPeds) if (p && !p._nightJob && !p.isPlayer && Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 35) { const w = p.dead ? "dead" : p.reportState ? "calls it in" : p.rage ? "fights " + (p.rage.isPlayer ? "him" : p.rage._nightJob ? "them" : p.rage.name) + (p.armed ? " (" + p.weapon + ")" : "") : p.state; (about[p.name] = about[p.name] || new Set()).add(w); } };
    log("    before: " + body()); let hit = false, f = 0, n = 0; news.length = 0;
    P._walkHold = true; await walk(60, 0, (s) => { see(); if (s.pack && s.pack.state === "beat" && !hit) { hit = true; log("    they start on him: " + body()); }
      if (hit && s.pack && s.pack.state === "beat" && f++ % 20 === 0 && n++ < 14) log("      " + (f / 20).toFixed(0) + " s: " + k.men.map((p) => p.name.split(" ")[0] + " " + p.state + (p.rage ? "" : " (no rage)") + (p._cbResp ? "/" + p._cbResp : "") + " " + Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z).toFixed(1) + " m, fear " + (p.fear || 0).toFixed(0) + (k.look && k.look.includes(p) ? ", watches the street" : p.controlled ? ", held" : "") + (p._windup ? ", winds up" : "") + (Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > 2.6 ? ", at " + p.pos.x.toFixed(1) + "," + p.pos.z.toFixed(1) + " to " + p.target.x.toFixed(1) + "," + p.target.z.toFixed(1) + " " + (p.speed || 0).toFixed(1) + " m/s" + (C.wallBetween(p.pos.x, p.pos.z, P.pos.x, P.pos.z, P.pos.y + 0.6) ? ", something between" : "") + (p._nav && p._nav.pts ? ", route " + p._nav.i + " of " + p._nav.pts.length + (p._nav.pts.partial ? " partial" : "") : "") + (p.pause > 0 ? ", pause " + p.pause.toFixed(1) : "") + (p.moveOrder ? ", ordered" : "") + (p._stuck ? ", stuck" : "") : "")).join("; ") + "; hp " + Math.round(P.hp));
      if (s.pack && s.pack.state === "take" && !k.noted) { k.noted = true; log("    down: " + body()); } return !s.pack; }); await W.settle(1.5);
    log("    after: " + body() + ", hour " + C.cityHour().toFixed(1) + ", they have $" + k.men.reduce((a, p) => a + (p.cash || 0), 0) + ", " + k.men.map((p) => Math.round(Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z)) + " m off").join(" and "));
    log("    people about: " + (Object.keys(about).length ? Object.entries(about).map(([n, w]) => n + " " + [...w].join(", ")).join("; ") : "nobody within 35 m")); if (news.length) log("    what they saw: " + news.slice(0, 6).join("; "));
    log("    said: " + JSON.stringify(said.slice(-5)) + "  " + JSON.stringify(NS.state().count)); if (NS.state().count.beaten > b0 && g.cash === 0 && !P.dead) beaten++; now = null;
  }
  P._walkHold = false; ok(scenes > 0, "somebody asks him for it: " + scenes + " times, " + empty + " packs never came to it"); ok(beaten > 0, "he said nothing: beaten, robbed, and alive (" + beaten + " of " + scenes + ")");
}
if (play.includes("asks")) {      // three questions frontier has about its own towns at night, printed along the way
  NS.reset(); g.cash = 0; const clock = (h) => C.dayPhase((((h - 6) / 24) % 1 + 1) % 1), go = async (x, z, s) => { P.pos.set(x, A.groundHeightAt(x, z) + 0.1, z); if (C.camera) C.camera.position.set(x + 4, P.pos.y + 3, z + 4); await W.settle(s); };
  const panels = (x, z, r) => { let live = 0, used = 0; const at = new Set(); A.root.traverse((o) => { if (!/^cityInteriorGlow_/.test(o.name || "")) return; const a = o.instanceMatrix.array; used += o.count; for (let i = 0; i < o.count; i++) { const k = i * 16; if (!a[k] && !a[k + 2] && !a[k + 5]) continue; if (Math.hypot(a[k + 12] - x, a[k + 14] - z) < r) { live++; at.add(a[k + 12].toFixed(1) + "," + a[k + 13].toFixed(1) + "," + a[k + 14].toFixed(1)); } } }); return live + " live in " + at.size + " places, " + used + " used"; };
  const fit = () => JSON.stringify((C.fitoutAudit ? C.fitoutAudit().live : []).map((q) => q.key + " " + q.dist + " m floors " + q.floors.join("+"))); clock(22);
  log("  painted rooms, going to and fro (22:00)"); for (let i = 0; i < 3; i++) { await go(2400, -2900, 14); for (let k = 0; k < 3; k++) { log("    Red Bluff, visit " + (i + 1) + ": " + panels(2400, -2900, 320) + "; fitted out " + fit()); await W.settle(2); } await go(0, -700, 14); log("    Juniper, visit " + (i + 1) + ": " + panels(0, -700, 320) + "; fitted out " + fit()); }
  for (const h of [21, 0]) { clock(h); await go(-110, 700, 12); const v = C.cityPeds.filter((p) => p && p.vagrant && !p.dead && Math.hypot(p.pos.x + 110, p.pos.z - 700) < 60); log("  the fire on Bottoms Road at " + h + ":00: " + v.length + " homeless within 60 m, " + v.filter((p) => Math.hypot(p.pos.x + 110, p.pos.z - 700) < 22).length + " within 22; people there " + C.cityPeds.filter((p) => p && !p.dead && Math.hypot(p.pos.x + 110, p.pos.z - 700) < 60).length); }
}
if (play.includes("homeless")) {
NS.reset(); NS.force(); g.cash = 0; P.hp = P.maxHp;
const near = () => C.cityPeds.filter((p) => p && p.vagrant && !p.dead && Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 75).map((p) => p.name + (p._nightMade ? " (made)" : "") + " " + Math.round(Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z)) + " m, lit " + C.lightAt(p.pos.x, p.pos.z, p.pos.y).toFixed(2));
const n0 = near().length; await walk(8, 0.6); log("  homeless within 75 m: " + n0 + " at first, then " + (near().join("; ") || "none"));
{ const v = C.cityPeds.filter((p) => p && p.vagrant && !p.dead && !p._bumHunt && !p._nightJob).sort((a, b) => Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z))[0]; if (v && !(NS.state().beggar)) for (let i = 0; i < 16; i++) { const x = v.pos.x + Math.sin(i * 0.39) * 11, z = v.pos.z + Math.cos(i * 0.39) * 11, y = A.groundHeightAt(x, z); if (C.alleyGapAt(x, z).inside || C.wallBetween(x, z, v.pos.x, v.pos.z, y + 1.4)) continue; P.pos.set(x, y + 0.05, z); break; } NS.force(); }
const b = await walk(45, 0.6, (s) => s.beggar && s.beggar.said);
log("  " + (b ? "a homeless man came over: " + said[said.length - 1] : "no homeless man near enough to come over"));
const corner = (C.cityPeds || []).filter((m) => m._nightCorner).length;
log("  on corners " + corner + ", officers wanted on foot " + C.CITY.ambientCops + ", tired " + Math.round(g.tired));
}
if (play.includes("bench")) { at = corner; P.pos.set(at.x, A.groundHeightAt(at.x, at.z) + 0.05, at.z); await W.settle(2);          // a night on a bench there, five times
let robbed = 0; for (let i = 0; i < 5; i++) { NS.reset(); g.cash = 800; g.tired = 80; C.dayPhase(((23 - 6) / 24)); NS.rough("bench"); await W.settle(2); if (g.cash < 800 || NS.pack()) robbed++; }
ok(robbed >= 3, robbed + " of 5 nights on a bench there cost him something");
if (NS.pack()) { const k = NS.pack(); log("    woken by " + k.men.map((p) => p.name + " (" + p.archetype + ") " + Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z).toFixed(1) + " m").join("; ")); }
}
const all = [...new Set(W.errors.map((e) => String(e).split("\n")[0].slice(0, 120)))]; log("  errors in the whole page: " + W.errors.length + (all.length ? ": " + all.slice(0, 6).join(" | ") : ""));
{ const st = [...new Set(W.errors.map((e) => String(e).split("\n").filter((l) => /\.js:\d+/.test(l)).slice(0, 4).map((l) => l.trim().replace(/.*\/src\//, "")).join("  <-  ")))].filter(Boolean); for (const q of st.slice(0, 5)) log("    at " + q); }
const E = errs(); ok(!E.length, "nothing threw" + (E.length ? ":\n        " + E.slice(0, 6).join("\n        ") : ""));
log(fails ? "FAIL " + fails : "ALL PASS"); process.exit(fails ? 1 : 0);
