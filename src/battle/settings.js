"use strict";
/* src/battle/settings.js — NPC War: SETTINGS: URL params + saved setup (SET), revert switches, THE DEAD tunables.
   Split out of games/battle.html (docs/npcwar/ARCHITECTURE.md). Every
   src/battle file shares ONE script scope: top-level names here are visible
   to the other battle files. Anything that needs the loaded engine runs in
   CBZ.npcwar.onBoot(), in file order, once the armoury is in. */

const el = function (id) { return document.getElementById(id); };
/* THE STUDIO AS THE SIM SEES IT: cast a man, a boom, drop a body, a smoke
   trail, an aircraft, a collapse, join the caps bus. The sim files ask
   STUDIO, never CBZ.studio, so a host with no studio (Gang City,
   city/armyrealm.js) hands its own routes to the same names. */
const STUDIO = CBZ.studio;
const LOADS = CBZ.loadScreen;            // (core/loadscreen.js: from START, or a rematch's first paint, to the first smooth frames)

/* ============================================================ SETTINGS
   URL params override localStorage so a benchmark or a shared link can
   reproduce a battle exactly. */
const Q = new URLSearchParams(location.search);
const saved = (function () { try { return JSON.parse(localStorage.getItem("cbz-npcwar") || "{}"); } catch (e) { return {}; } })();
const SET = {
  map:   Q.get("map")  || saved.map  || "dunes",
  redN:  parseInt(Q.get("red")  || saved.redN  || 30, 10) || 30,
  blueN: parseInt(Q.get("blue") || saved.blueN || 30, 10) || 30,
  redU:  Q.get("ru") || saved.redU || "men",     // WHO fights: "men" or a bestiary species id
  blueU: Q.get("bu") || saved.blueU || "men",
  redW:  Q.get("rw") || saved.redW || "ak47",
  blueW: Q.get("bw") || saved.blueW || "ak47",
  redT:  Q.get("rt") || saved.redT || "elite",
  blueT: Q.get("bt") || saved.blueT || "elite",
  redS:  Q.get("rs") || saved.redS || "none",
  blueS: Q.get("bs") || saved.blueS || "none",
  bench: Q.get("bench") === "1",
  auto:  Q.get("auto") === "1",
  /* THE CALL: who you said would win, "red" | "blue" | null. Set on the war
     room, persisted in the blob by readMenu(); the end screen scores it
     against "cbz-npcwar-streak" ({streak, best, calls, right}). */
  call:  Q.get("call") || null,
};
if (SET.call !== "red" && SET.call !== "blue") SET.call = null;
/* THE MATCHUP BY URL (docs/npcwar/ARCHITECTURE.md, "Spawn a matchup").
   Side A and side B, named by what is on them, never by a colour:
     a / b       the roster: "bengal_tiger", "men", "men|dolphin",
                 "m1_abrams*1,men*1" (counted: the side's size is the sum)
     n           "1v1", "100v1", or one number for both sides
     arena       the ground (alias of map)
     aw at as    side A's weapon, training, air  (side B: bw bt bs, as always)
     af bf       the country or force a side of men fights for (its flag, its
                 rifle, its kit): a battle/core/countries.js id (usa, rus,
                 chn, gbr, irn, irgc, prk ...), or a city/flags.js nation
     bo          best of 1, 3, 5 or 7; sa / sb the rounds already won
     cam         the lens: "a" | "b" | a unit id | "a:3" (side A's 4th body)
     freeze      1 = the clock is stopped once the field is up (visual checks)
   The old names (ru bu red blue rw rt rs map) still work; these win. */
(function () {
  const g = function (k) { const v = Q.get(k); return v == null || v === "" ? null : v; };
  if (g("a")) SET.redU = g("a");
  if (g("b")) SET.blueU = g("b");
  if (g("arena")) SET.map = g("arena");
  if (g("aw")) SET.redW = g("aw");
  if (g("at")) SET.redT = g("at");
  if (g("as")) SET.redS = g("as");
  const n = g("n");
  if (n) {
    const m = /^(\d+)\s*v\s*(\d+)$/i.exec(n);
    if (m) { SET.redN = Math.max(1, parseInt(m[1], 10)); SET.blueN = Math.max(1, parseInt(m[2], 10)); }
    else if (/^\d+$/.test(n)) SET.redN = SET.blueN = Math.max(1, parseInt(n, 10));
  }
})();
// the countries two armies fight for by default: Russia on the first side,
// the United States on the second. A saved setup from before the real
// countries (the city's invented nations) starts from these.
const realSaved = function (id) { return id && CBZ.countries && CBZ.countries.has(id) ? id : null; };
SET.nationA = Q.get("af") || realSaved(saved.nationA) || "rus";
SET.nationB = Q.get("bf") || realSaved(saved.nationB) || "usa";
/* A COUNTRY BRINGS ITS RIFLE AND ITS TRAINING. A side whose weapon or
   training nobody named (a URL that names the country and not the gun, or
   a first visit) gets the country's: ?af=usa&bf=irgc is M4s at SOLDIER
   against AKs at TRAINED. A gun or training named in the URL wins, and the
   war room's last setup stands when the URL names no country. */
(function () {
  const C = CBZ.countries;
  if (!C) return;
  [["red", "nationA", "rw", "aw", "rt", "at", "af"], ["blue", "nationB", "bw", "bw", "bt", "bt", "bf"]].forEach(function (r) {
    const t = r[0], id = SET[r[1]];
    if (!C.has(id)) return;
    const fresh = !!Q.get(r[6]);
    if (!Q.get(r[2]) && !Q.get(r[3]) && (fresh || !saved[t + "W"])) SET[t + "W"] = C.rifle(id).gun;
    if (!Q.get(r[4]) && !Q.get(r[5]) && (fresh || !saved[t + "T"])) SET[t + "T"] = C.training(id);
  });
})();
SET.cam = Q.get("cam") || null;
/* HOW FAR APART THE SIDES FORM UP. Each map has its own distance
   (arenas/field.js), sized for watching two armies close. From inside one man's
   head that is a row of dots on a far ridge for as long as he lives (shot and
   judged 2026-12-22), so a page opened as a ride forms them up close, with a
   crest or a block of houses between, and they meet at the distance where you
   can see what the other man is doing. ?gap=N sets it outright. */
SET.gap = Math.max(0, Math.min(400, +Q.get("gap") || 0)) || (/^ride/.test(SET.cam || "") ? (Math.max(SET.redN, SET.blueN) >= 1.5 * Math.min(SET.redN, SET.blueN) ? 40 : 60) : 0);      // (a side that holds its line has them come over the crest under thirty metres off)
SET.freeze = Q.get("freeze") === "1";
/* THE CONVOY ORDER (src/battle/convoyhost.js, systems/convoy.js): ?ac=1 moves
   side A's vehicles as a column, riders aboard, along a route past the enemy
   to an objective beyond it; ?bc=1 side B. ?aco=<m> puts the objective that
   far to the right of the line of march (a route that passes the enemy
   instead of running into him), ?acp=<m> that far past him (350), ?acs=<m>
   where it forms up, that far short of him (700 on open ground). */
SET.convoyA = Q.get("ac") || null;
SET.convoyB = Q.get("bc") || null;
SET.convoyOff = parseFloat(Q.get("aco") || Q.get("bco") || "0") || 0;
SET.convoyPast = (Q.get("acp") || Q.get("bcp")) ? (parseFloat(Q.get("acp") || Q.get("bcp")) || 350) : null;
SET.convoyStart = (Q.get("acs") || Q.get("bcs")) ? (parseFloat(Q.get("acs") || Q.get("bcs")) || 0) : null;
// THE MATCH FORMAT (battle/core/series.js): best of N, rounds won so far
SET.bo = parseInt(Q.get("bo") || saved.bo || 1, 10) || 1;
let SERIES = CBZ.battleSeries.make(SET.bo, Q.get("sa"), Q.get("sb"));
if (SERIES.over) SERIES = CBZ.battleSeries.make(SET.bo, 0, 0);   // a decided series starts over
SET.bo = SERIES.bo;
/* THE BATTLE'S SEED. The sim is deterministic (state.js `lcg`, the animals'
   size draw), which is right, but with ONE fixed seed every round of a best
   of 5 between two AI armies was the same battle played five times, and one
   lion v one tiger was always the same two individuals. `?seed=N` names the
   battle; with none, the series round (sa + sb) is the seed, so round 1 is
   exactly what it always was and the rematches differ. tools/npcwar-arena.mjs
   runs a matchup over seeds through this. */
const BATTLE_SEED = (parseInt(Q.get("seed"), 10) || 0) + (Q.get("seed") ? 0 : (SERIES.a + SERIES.b));
/* A COUNTED ROSTER CARRIES ITS OWN SIZE: "m1_abrams*3,men*20" is 23 bodies
   whatever `n` said. */
if (CBZ.battleRoster.parse(SET.redU).counted) SET.redN = CBZ.battleRoster.size(SET.redU);
if (CBZ.battleRoster.parse(SET.blueU).counted) SET.blueN = CBZ.battleRoster.size(SET.blueU);
/* The quality counters cost a segment test and a lane scan on every trigger
   pull, which is worth paying when a tool is watching and worth nothing when
   a person is. On for ?auto=1 and ?bench=1 (both are tools), on for ?probe=1,
   off otherwise. */
// (a REMATCH is ?auto=1 too, and it is a person playing: scoring.js marks it play=1)
const PROBE = Q.get("probe") === "1" || (Q.get("probe") !== "0" && (SET.auto || SET.bench) && Q.get("play") !== "1");
const SEP_OLD = Q.get("sep") === "old";      // the revert switch — see separateOld()
const FIRE_OLD = Q.get("fire") === "old";    // ditto, for fire discipline
const STEER_OLD = Q.get("steer") === "old";  // ditto, for wall-aware goal projection
const SHARE_OLD = Q.get("share") === "old";  // ditto, for squad target sharing
const SUPPORTS = [
  { id: "none", label: "NO AIR" },
  { id: "bomber", label: "ONE BOMBER" },
  { id: "bomber2", label: "TWO BOMBERS" },
  { id: "nuke", label: "NUKE RUN" },
];
if (SET.redN < 1) SET.redN = 1;
if (SET.blueN < 1) SET.blueN = 1;

/* ============================================================ THE DEAD
   THE CORPSE SOLVER IS SIZED FOR A SPECTATOR, NOT FOR A PLAYER.

   systems/quadruped_ragdoll.js's three budget numbers were chosen for the
   city, where the camera is a person standing in the fight: it can only ever
   be near a handful of deaths at once, so eight solving bodies and a 78 m
   range gate are generous. This page is the opposite shape — you FLY over an
   army, whole ranks of animals go down in the same second, and every body the
   solver refuses falls back to the canned tumble. Declared before need() so
   the flags are already in place when the pack file runs, and every one of
   them is a `?cfg_*` away from the shipped default (microboot applies those).

   NOTE these are ceilings, not allocations: the pool grows only as bodies
   actually arrive, and MAX_ACTIVE still freezes the OLDEST settling corpse
   rather than refusing a fresh one. */
CBZ.CONFIG = CBZ.CONFIG || {};
if (CBZ.CONFIG.QUAD_RAGDOLL_RANGE == null) CBZ.CONFIG.QUAD_RAGDOLL_RANGE = 190;
if (CBZ.CONFIG.QUAD_RAGDOLL_ACTIVE == null) CBZ.CONFIG.QUAD_RAGDOLL_ACTIVE = 26;
if (CBZ.CONFIG.QUAD_RAGDOLL_POOL == null) CBZ.CONFIG.QUAD_RAGDOLL_POOL = 96;
// ...and the sim clock owns them. A battle at quarter speed with corpses
// folding at wall speed is the page arguing with itself; SPACE must freeze
// the dead as dead as it freezes the living. See the step call in frame().
CBZ.quadRagdollDriven = true;
/* ...and the same three decisions for the MEN, whose solver (city/ragdoll.js)
   has the identical shape. RAGDOLL_ANY_MODE is the one that matters: that file
   refused every mode but "city" — never because 13 points and a ground clamp
   care what mode is running, only because the city was the one thing with peds
   the day it shipped. This page has armies of them. */
if (CBZ.CONFIG.RAGDOLL_ANY_MODE == null) CBZ.CONFIG.RAGDOLL_ANY_MODE = true;
if (CBZ.CONFIG.RAGDOLL_RANGE == null) CBZ.CONFIG.RAGDOLL_RANGE = 190;
if (CBZ.CONFIG.RAGDOLL_ACTIVE == null) CBZ.CONFIG.RAGDOLL_ACTIVE = 30;
if (CBZ.CONFIG.RAGDOLL_POOL == null) CBZ.CONFIG.RAGDOLL_POOL = 120;
CBZ.ragdollDriven = true;
/* HOW LONG A BODY STAYS. `corpses` used to be a hard FIFO of 260 that dropped
   the oldest outright — a carcass in plain sight popped out of existence the
   moment the 261st man fell, which on a 300-a-side battle is constantly and
   is exactly the "and then they disappear" in the report. ?corpses=N sets the
   budget; the eviction itself is now a sink-and-fade nobody can catch. */
const CORPSE_MAX = Math.max(4, parseInt(Q.get("corpses") || "420", 10) || 420);

/* ?death=old — THE REVERT SWITCH FOR THE WHOLE BEAST-DEATH WAVE, in the same
   shape as sep/fire/steer/share above, and for the same reason: a fix nobody
   can turn off has not been measured. It restores, verbatim and all at once:
     • the canned `rotation.z` topple — the nose-to-sky pose in the report;
     • the hard corpse FIFO that deleted a body where it lay;
     • bites that land at centre-to-centre range and draw no blood.
   One switch, because the three shipped as one wave and a before/after has to
   be able to photograph the whole of it against itself. */
const DEATH_OLD = Q.get("death") === "old";
const BLOOD_Q = Q.get("blood");        // "1" force it on, "0" force it off
if (DEATH_OLD) {
  CBZ.CONFIG.WILDLIFE_RAGDOLL = false;
  CBZ.CONFIG.CREATURE_BITE_BLOOD = false;
  CBZ.CONFIG.CREATURE_JAW_CONTACT = false;
  CBZ.CONFIG.RAGDOLL_ANY_MODE = false;      // ...and the men fall like planks again
}

/* ?mass=old — THE SAME SHAPE OF SWITCH FOR THE OTHER WAVE THIS PAGE CARRIES.
   Before it, every melee number in the game was read off the ATTACKER and
   handed to the target untouched, so a civilian's fist took the same bite out
   of a 190 kg silverback as out of another man — which is the whole reason a
   hundred unarmed men could arithmetic a gorilla to death without it mattering
   what a gorilla is. systems/bodymass.js makes the pair a ratio; man on man is
   1.0 by construction, so a battle of riflemen is byte-identical either way and
   this switch photographs exactly the mismatch and nothing else. */
const MASS_OLD = Q.get("mass") === "old";
if (MASS_OLD) CBZ.CONFIG.BODY_MASS = false;

/* ?swim=old — THE SAME SHAPE OF SWITCH FOR THE WATER WAVE, and for the same
   reason: a fix nobody can turn off has not been measured. It restores, all at
   once, the ocean this page WOULD have had if the sea had only ever been a
   height:
     • NO SWIM RIG — every aquatic body a rigid mesh sliding through the water
       with its jaw welded shut, which is literally what the `beasts` pack
       shipped before the rig moved out of the hunting engine;
     • NO DEPTH — every body pinned to the surface plane, so a shark and a bait
       ball fight in two dimensions and "dive" is a word;
     • NO UNDERWATER CAMERA — the lens stops at the waterline and the fog above
       it never changes, so a shot from below does not exist.
   One switch, because the three shipped as one wave and a before/after has to
   be able to photograph the whole of it against itself. */
const SWIM_OLD = Q.get("swim") === "old";
