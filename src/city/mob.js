/* ============================================================
   city/mob.js — THE CROWD THAT MOVES: rallies, marches, police lines,
   breaches. The one mass crowd for every political crowd in the game.

   OWNER: "Just make it cool and real: crowds of people, real mobs."

   WHAT EXISTED AND WHAT THIS GROWS. president_public.js already had a gate
   protest: up to 22 posted rigs standing in rows with signs, a four-man
   police line, a chant over one head and a run when soldiers came. It could
   not grow past a ~50 body budget and it could not move. city/streetlife.js is
   the street population (the same store, no politics). This file is
   what the gate protest becomes when it grows up: president_public.js now
   hands its protest bodies to a mob from here, and the address
   (city/address.js) and the transfer of power (city/transfer.js) raise
   theirs the same way. One crowd system, three callers.

   THE MODEL, LAYER BY LAYER
     SOULS     a mob has a SIZE (how many people the country put on the
               street: the number the news reports). Its AGENTS are the
               people simulated here, capped per device; the soul count
               beyond the cap exists only as that number.
     AGENTS    struct-of-arrays bodies: position, velocity, heading, gait
               phase, role (leader / flag / sign / fist / thrower / climber /
               fighter), dress (by ideological group), action. Stepped at a
               fixed 15 Hz: seek a formation slot behind the head, slow with
               local density (the fundamental diagram: packed people shuffle),
               push apart from neighbours (a 1 m hash grid), and stop at a
               police line, which turns the push into PRESSURE.
     STAGES    rally (a dense knot at the muster point, chanting) -> march
               (a column along the route, leaders at the front) -> confront
               (the head meets a line: the front packs, throwers throw,
               climbers go up the barricade, fighters fight) -> breach (the
               line breaks; they pour to the door and inside) -> disperse
               (gas, a Guard line, or simply going home).
     POLICE    a line is a segment with officers in two ranks behind shields.
               Its strength is its bodies (shields x1.4, Guard x2.2, army
               x3). Pressure is the front rank's push minus what the line
               holds; when it passes the break point the line breaks and the
               officers fall back to the door. A line may ADVANCE (the Guard
               clearing a building) and fire tear gas.
     GAS       a canister arcs into the crowd and becomes a pale cloud
               (crashfx's pooled smoke, opts.shade); everyone in it runs out
               of it, the rigs through the shared brain (cityBrain.perform
               "flee"), and the front's push drains away.
     GATHER    nobody is born in a crowd, and nobody is born furious. form()
               with `arrive` starts with the first few dozen, who walk in from
               the streets behind the crowd (a spot nobody can see, never a
               place in the knot), and the rest come over the minutes it says;
               m.size is how many are here NOW, m.total how many are coming.
     TEMPER    m.anger moves by itself, a little every second, toward what the
               people came with (temper(id, {top, rise}): the caller's reasons)
               plus what has been done to them here (m.jolt: gas, a shot, an
               insult; it fades). You can see and hear where it stands (MOOD):
               calm -> loud (fists up between the chants, the chants closer
               together) -> angry (packed up against the barrier, things
               thrown at the men behind it) -> furious. It falls the same way.
     BAR       a barrier with men behind it that is not a shield line: the
               Mansion's racks and gate (bar(id, {men, depth, ...})). A crowd
               furious for HOT_FOR seconds goes at it. The bodies in the front
               and the weight behind them push; the men who are really standing
               there (and a shield line, if one was sent) hold. When the push
               is the stronger the crowd gains ground, metre by metre (m.give);
               when all of it is gone, that is the breach. Fewer men, sooner;
               more men, never.
     BODIES    EVERYBODY IN IT IS SOMEBODY (owner, 27 Dec 2026: "no more
               fake people"). The front rows were whole people and the rest
               copies painted by the card, thousands of them. Now whoever is
               near enough to be drawn at all, to any player in the room, has
               a whole body: cityPostNpc civilians and citySpawnCop officers
               with the whole peds.js brain, walked to their place through the
               move-order seam, so they collide, react to gunfire, can be shot,
               cuffed and talked to. Their signs and flags are
               president_public.js's props. Further off than anybody can see
               a crowd is rows of numbers, and is not drawn.
     STORE     every agent is a ROW of entities/crowdstore.js (CBZ.crowds):
               its position, heading and velocity ARE the store's arrays, so
               a bomb, a burst of fire or a car hits the marchers through the
               one damage path, and the dead and hurt are the store's to lie
               there and crawl away. This file keeps only what a crowd
               member does in a mob (role, action, formation slot).
     BUDGET    people: desktop 700, tablet 380, phone 220, and the street
               round them gives way (city/streetlife.js bodies()). The country
               sends forty thousand: the news says so, the size of the crowd at
               a gate is what this machine carries as people. The step is
               banded by distance. A mob over 300 m from the player keeps
               moving (the march still reaches the Capitol) but skips the
               contact solve.

   THE CROWD LIVES (2026-10-22, owner: "they behave very stupidly"): in a
   standing knot each person has a place of their own, friends who came with
   them (a clique the shared brain reads), a temper and a few traits; they
   shuffle, a few drift between groups, people at the fringe come and go
   (out of sight), a few leaders on bullhorns face the crowd and call the
   chant, and the chant is ONE rhythm. They react: a car's lane clears
   (crowdstore carPass -> S.dodgeT; a slow car nosing in gets its hood
   banged); a gun out scatters whoever sees it; gunfire anywhere near is a
   stampede (the brave get low first); hit one and his friends and the
   hot-headed fight you through the city brain while the rest ring it,
   filming and shouting; panic spreads by sight (neighbours bolting).

   PUBLIC: CBZ.mob = { form(spec), march(id, route), line(id, spec), gas(x,z,r),
     react(kind, id?), chant(id, text), disperse(id, flee, from?), panic(x, z),
     alarm(x, z, r) (r >= 40 = gunfire/blast: a stampede), shots(x, z),
     openFire(id, secs) (the line shoots into the crowd),
     temper(id, {top, rise}), bar(id, spec), provoke(id, dAnger, dPush),
     stage(id), get(id), list(), near(x,z,r), budget(), audit() }
     + _step(dt) (tests). Bus: CBZ.presidency.emit("mob", {id, phase, size,
     place, headline, holler}).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.mob || !CBZ.crowds) return;
  const ST = CBZ.crowds, S = ST.S;
  const g = CBZ.game || (CBZ.game = {});
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  // ---------------------------------------------------------------- budgets
  const DEVICE = CBZ.deviceClass || "desktop";
  // agents: how many people there are, each of them whole
  const BUDGETS = { desktop: { agents: 700 }, tablet: { agents: 380 }, phone: { agents: 220 } };
  const BUD = Object.assign({}, BUDGETS[DEVICE] || BUDGETS.desktop);
  if (CFG.MOB_AGENTS > 0) BUD.agents = CFG.MOB_AGENTS | 0;
  /* HOW HARD THEY PUSH is by how many the country sent, up to as many as a crowd here ever walked: a gate does not hold
     longer because fewer of them are drawn. */
  const WEIGHT = { desktop: 9400, tablet: 3900, phone: 1650 }[DEVICE] || 7000;
  function weightOf(m) { return Math.sqrt(Math.max(1, Math.min(m.size, WEIGHT) / Math.max(30, m.agents.length))); }
  const CAP = ST.cap();           // rows of the one store (the arrays below are indexed by row)
  const SIM_DT = 1 / 15, MAX_STEPS = 3;
  const COARSE = 300;            // m: a whole mob this far off skips the contact solve
  const SEP = 0.55;              // m: two people closer than this push apart
  const CELL = 1.0;              // m: the contact hash
  const SPD = { walk: 1.25, march: 1.15, run: 3.4, flee: 4.6, police: 1.6 };
  const RUN_AT = 2.4;            // m/s: past this a body runs (the run clip)
  const PER = 0.5947;            // m: a packed half-disc of k people (1.8 to the square metre) has the radius PER * sqrt(k)
  // how a crowd is, in the words anybody at the window would use, and the
  // anger each begins at (it has to fall MOOD_BACK below that to be over)
  const MOOD = ["calm", "loud", "angry", "furious"], MOOD_AT = [0, 0.4, 0.56, 0.72], MOOD_BACK = 0.05;
  const HOT_FOR = 20;            // s furious before they go at the barrier
  const COOL = 0.0025, JOLT_FADE = 0.0016;     // anger lost a second when there is less to be angry about; a provocation forgotten a second
  // gait phase per metre (rad/m), replaced by the real rig's measured stride
  // once the crowd is baked (crowdgpu clip radPerM)
  const GAIT = { walk: 4.4, run: 2.3, cough: 3.6, held: 4.4, read: false };
  // the walk of this one (entities/crowdgpu.js walkOf); with a sign, a flag or a torch over it they all go as the thing lets them
  const HIS = { index: 1, radPerM: 4.4, like: "easy" };
  function walkOf(i) {
    const r = arole[i], G = CBZ.crowdGPU, w = r !== ROLE.sign && r !== ROLE.flag && r !== ROLE.torch && alook[i] >= 0 && G && G.walkOf ? G.walkOf(alook[i], afile[i] ? "march" : undefined) : null;
    if (w) return w; HIS.index = r === ROLE.sign ? "signWalk" : r === ROLE.flag || r === ROLE.torch ? "flagWalk" : "walk"; HIS.radPerM = r === ROLE.sign || r === ROLE.flag || r === ROLE.torch ? GAIT.held : GAIT.walk; return HIS;
  }

  // ---------------------------------------------------------------- helpers
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  const imul = Math.imul;
  function h01(a, b, s) {
    let h = (imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ imul((b | 0) + 0x632be5ab, 0xc2b2ae35) ^ ((s | 0) * 0x27d4eb2f)) >>> 0;
    h ^= h >>> 15; h = imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
    return (h >>> 0) / 4294967296;
  }
  let _seed = 0x5eed1 >>> 0;
  function rng() { _seed = (Math.imul(_seed, 1664525) + 1013904223) >>> 0; return _seed / 4294967296; }
  function floorAt(x, z) { if (CBZ.floorAt) { try { const y = CBZ.floorAt(x, z); if (isFinite(y)) return y; } catch (e) {} } return 0; }
  function player() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function now() { return CBZ.now || Date.now(); }
  function emit(evt, d) { const p = CBZ.presidency; if (p && p.emit) { try { p.emit(evt, d); } catch (e) {} } }
  function say(ped, text, color, secs) { if (ped && !ped.dead && text && CBZ.citySay) { try { CBZ.citySay(ped, text, color || "#f0e6d0", secs || 2.4); } catch (e) {} } }
  function PP() { return CBZ.presidentPublic && CBZ.presidentPublic.props ? CBZ.presidentPublic.props : null; }
  function arenaRoot() { const A = CBZ.city && CBZ.city.arena; return (A && A.root) || CBZ.scene || null; }
  function inCity() { return !g.mode || g.mode === "city"; }
  // SECURED GROUND IS A WALL (city/perimeter.js): a crowd stands on the public
  // side of a fence, behind the barricades, until it has broken a police line
  // to get through. Spawn, goal and every step are clamped; officers are not.
  const _KO = { x: 0, z: 0, moved: false };
  function walled(m) { return !!CBZ.perimeter && !m.breached && !m.overrun && m.stage !== "breach" && m.stage !== "inside"; }
  // Promoted marchers can pursue someone on their own motor at 30–120 Hz.
  // Give that motor and contact resolution the same rule as the 15 Hz crowd.
  function boundary(ped) {
    const i = ped._mobAgent, m = i != null && aside[i] === 0 && MOBS[amob[i]];
    return m && m.id === ped._mob && !ped._stormer && !ped.dead && walled(m) ? CBZ.perimeter : null;
  }
  function holdAtBoundary(ped) {
    const wall = boundary(ped);
    if (!wall) return;
    const p = ped.pos, q = wall.clampOut(p.x, p.z, _KO);
    if (!q.moved) return;
    const v = ped._mv;
    if (v) {
      if ((q.x-p.x)*v.vx < 0) v.vx = 0;
      if ((q.z-p.z)*v.vz < 0) v.vz = 0;
      v.ex = q.x; v.ez = q.z; v.speed = Math.hypot(v.vx, v.vz);
    }
    p.x = q.x; p.z = q.z;
  }
  function keepOut(m, x, z) {
    if (walled(m)) return CBZ.perimeter.clampOut(x, z, _KO);
    _KO.x = x; _KO.z = z; _KO.moved = false; return _KO;
  }
  // a spot inside a building, a wall or a parked thing tall enough to matter
  // (a crowd stands in the street, never in the shop across it)
  const _bq = [];
  function blockedAt(x, z) {
    if (!CBZ.queryCollidersNear) return false;
    let L = null;
    try { L = CBZ.queryCollidersNear(x, z, 0.4, _bq); } catch (e) { L = null; }
    if (!L || !L.length) return false;
    const fy = floorAt(x, z);
    for (let k = 0; k < L.length; k++) {
      const c = L[k];
      if (!c || c.minX == null || c.yaw != null || c.pushProp) continue;
      if (x < c.minX - 0.25 || x > c.maxX + 0.25 || z < c.minZ - 0.25 || z > c.maxZ + 0.25) continue;
      if (c.y1 != null && c.y1 < fy + 1.0) continue;          // a kerb, a step
      if (c.y0 != null && c.y0 > fy + 1.6) continue;          // an awning overhead
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- agents (SoA)
  // position, heading and velocity are the store's own arrays (one record per
  // person); the rest is what this person is doing in this mob
  const ax = S.x, az = S.z, ay = S.y, ahd = S.yaw, avx = S.vx, avz = S.vz;
  const aph = new Float32Array(CAP), asp = new Float32Array(CAP);
  const aox = new Float32Array(CAP), aoz = new Float32Array(CAP);     // formation slot: lateral, back
  const arx = new Float32Array(CAP), arz = new Float32Array(CAP);     // rally slot: offset from the muster point (a packed disk behind it)
  const atx = new Float32Array(CAP), atz = new Float32Array(CAP);     // this step's desired point
  const amob = new Int16Array(CAP).fill(-1);                           // mob slot, -1 free
  const aside = new Uint8Array(CAP);                                   // 0 crowd, 1 police
  const arole = new Uint8Array(CAP);
  const aact = new Uint8Array(CAP);
  const atim = new Float32Array(CAP);
  const acd = new Float32Array(CAP);                                   // a thrower's / fighter's next go
  const aclimb = new Float32Array(CAP);                                // metres up a barricade
  const aflx = new Float32Array(CAP).fill(NaN), aflz = new Float32Array(CAP).fill(NaN), afly = new Float32Array(CAP);   // where the floor was last asked, and its height
  const asign = new Uint8Array(CAP);                                   // slogan index in the mob
  const arig = new Int16Array(CAP).fill(-1);
  const askin = new Int32Array(CAP), ashirt = new Int32Array(CAP), apants = new Int32Array(CAP), ahair = new Int32Array(CAP);
  const ashoes = new Int32Array(CAP), asleeve = new Int32Array(CAP), abody = new Uint8Array(CAP), alook = S.look;
  // WHO THEY ARE IN THE CROWD (owner: "they behave very stupidly"): a place
  // of their own in the knot (b*: the rally slot is that plus a shuffle), the
  // friends they came with (afr: a little knot of neighbours, the clique the
  // shared brain reads when one of them is hit), a temper (who answers a fist
  // with fists), and traits: brave (gets low instead of running at the first
  // shot), mover (drifts between groups), edge (comes and goes at the fringe),
  // films (the phone comes out when something happens)
  const brx = new Float32Array(CAP), brz = new Float32Array(CAP);
  const ashuf = new Float32Array(CAP);                                 // mob clock of the next shuffle
  const afr = new Int32Array(CAP);                                     // friends: who came together
  const yieldUntil = new Float32Array(CAP);                           // signed by the chosen side of a passing runner
  const atmp = new Float32Array(CAP);                                  // temper 0..1
  const atrait = new Uint8Array(CAP);
  const aout = new Uint8Array(CAP);                                    // an officer who was pulled out of his line: 1 on the ground, 2 up and on his way back
  const agun = new Uint8Array(CAP), aammo = new Int16Array(CAP);       // the gun one of the crowd has (index in GUNS), taken from an officer
  const GUNS = ["", "Pistol", "SMG", "Rifle", "Shotgun"];
  const acu = new Float32Array(CAP), acb = new Float32Array(CAP).fill(-1);      // in a fight of two crowds: how far along the front he is, how far behind it (-1: not in it)
  const afile = new Uint8Array(CAP);                                   // he is in uniform and has a place in a rank (RANKS)
  const agone = new Uint8Array(CAP);                                  // he has had enough and is on his way home (scare)
  const ahat = new Uint8Array(CAP), ahatc = new Int32Array(CAP);      // what is on his head (0 nothing, 1 a cap, 2 a knitted one), its colour
  const awho = new Int32Array(CAP).fill(-1), ahs = new Uint8Array(CAP), aonce = new Float64Array(CAP);      // whom he helps, how far he is with it (HELP); when the thing he does once began
  const TR_BRAVE = 1, TR_MOVER = 2, TR_EDGE = 4, TR_FILM = 8;
  const ROLE = { plain: 0, leader: 1, flag: 2, sign: 3, fist: 4, thrower: 5, climber: 6, fighter: 7, officer: 8, torch: 9 };
  // a thing in his hand that he drops, never puts away
  /* WHAT FLAG. Half of those who carry one have the nation's in one hand; the others a big one in their own colour on a pole:
     that is what two crowds are told apart by from the other end of the street. "#rrggbb": such a one. */
  function flagOf(i, m) {
    if (m && m.flags && m.flags.length) return h01(i, m.seed, 157) < m.nation ? m.flag : m.flags[(h01(i, m.seed, 158) * m.flags.length) | 0];
    if (!m || h01(i, m.seed, 157) < 0.5) return m ? m.flag : null;
    if (m.cloth === undefined) { const G = m.groups && m.groups[0], h = hexOf(G && G.color, hexOf(m.color, 0x6e2b33)); m.cloth = "#" + washed(h, 0.06, 0.68).toString(16).padStart(6, "0"); }
    return m.cloth;
  }
  const holds = function (r) { return r === ROLE.sign || r === ROLE.flag || r === ROLE.torch; };
  // wait: startled, about to run (a shot heard, the run reaching them);
  // cover: down low where they are (the brave at the first shots); ring:
  // round a fight, watching / filming / shouting; leave: walking off the fringe
  const ACT = { none: 0, throw: 1, climb: 2, fight: 3, flee: 4, down: 5, inside: 6, cheer: 7, push: 8, wait: 9, cover: 10, ring: 11, leave: 12, help: 13, pin: 14, pull: 15 };
  /* THE SAME CROWD ON EVERY MACHINE OF A ROOM (net/netcrowd.js). The host's crowd is told in a few
     words: what form() was given and its seed, and from then on what happens to it (they march,
     a line goes up, gas, somebody falls). Everybody's own machine walks its people: person k has
     the same place, clothes and temper everywhere (aord: his number). A crowd that is somebody
     else's (m.far) decides nothing by itself: its stage, its temper, the ground it won and who
     goes down are told (TOLD); the whole bodies are the host's, drawn here in their rows' place. */
  const NET = CBZ.mobNet = { say: null, mine: null, near: [] };
  let TOLD = 0;
  const aord = new Int32Array(CAP).fill(-1), abod = new Array(CAP).fill(null);
  function tell() { if (NET.say && !TOLD) NET.say(Array.prototype.slice.call(arguments)); }
  function rowOf(m, ord) { for (let k = 0; k < m.agents.length; k++) { const i = m.agents[k]; if (aord[i] === ord && amob[i] === m.slot) return i; } return -1; }
  // how far the nearest player is, squared: mine, or one of the others
  function near2(x, z) { const P = player(); let d = P ? (x - P.x) * (x - P.x) + (z - P.z) * (z - P.z) : 1e12; for (let k = 0; k < NET.near.length; k++) { const q = NET.near[k], e = (x - q.x) * (x - q.x) + (z - q.z) * (z - q.z); if (e < d) d = e; } return d; }
  let agentsN = 0;                                                      // live agents across every mob
  function room() { return Math.max(0, Math.min(BUD.agents - agentsN, ST.room())); }
  // a new person in mob m: a row of the mob's store group
  function alloc(m, x, z, face, a) {
    if (agentsN >= BUD.agents || !m.G) return -1;
    const i = m.G.add(x, floorAt(x, z), z, face || 0, -1, "idle", 0, 0, { aff: a || 0 });
    if (i < 0) return -1;
    if (PREP && PREP.i === i) cancelPrep();
    agentsN++;
    S.hide[i] = m.far ? 1 : 0;        // (1: a body stands for him, mine or, in a crowd of another machine's, the one it sends)
    afile[i] = 0; roadRole[i] = 0; yieldUntil[i] = 0; aph[i] = 0; asp[i] = 0; aact[i] = 0; atim[i] = 0; aclimb[i] = 0; acd[i] = 0; arig[i] = -1; agone[i] = 0; acb[i] = -1; aord[i] = -1; abod[i] = null; aout[i] = 0; agun[i] = 0; aammo[i] = 0;
    return i;
  }
  // the mob lets go of a person: the living go home (the row is freed), the
  // hurt and the dead are already the store's
  function release(i) {
    const mi = amob[i];
    if (mi < 0) return;
    if (PREP && PREP.i === i) cancelPrep();
    if (arig[i] >= 0) dropRig(i);
    amob[i] = -1; aact[i] = 0; atim[i] = 0; aclimb[i] = 0; abod[i] = null;
    agentsN--;
    const m = MOBS[mi];
    if (ST.life(i) === ST.ALIVE && S.grp[i] >= 0 && m && m.G) m.G.remove(i);
  }
  function dropOfficerWeapon(i, x, y, z, ped) {
    if (!CBZ.cityDropWeapon) return;
    if (ped && (ped._mobGunDropped || ped._deathDropped || ped._dropPending)) return;
    const L = lineOf(i);
    const weap = (ped && ped.weapon) || ((L && (L.kind === "army" || L.kind === "guard")) ? "Rifle" : ((i & 3) === 0 ? "SMG" : "Pistol"));
    const ammo = ped?.ammo ?? (weap === "Rifle" ? 30 : weap === "SMG" ? 45 : 24);
    try { CBZ.cityDropWeapon(x, z, weap, ammo, { y: y, body: ped || null }); } catch (e) {}
    if (ped) ped._mobGunDropped = true;
  }
  // the store says this person was hit (a bomb, a round, a car, the crush):
  // out of the mob, there and then (the lists are tidied after the step)
  // o: whose doing it was, when somebody's: {by: "police" | "army" | an actor, byPlayer}
  function onLife(i, life, cause, o) {
    const mi = amob[i];
    if (mi < 0) return;
    if (PREP && PREP.i === i) cancelPrep();
    const m = MOBS[mi];
    const wasCop = aside[i] === 1, wasInst = arig[i] < 0;
    const rp = !wasInst ? rigPed(i) : null;
    // (rigFollow already handled a whole body, then detached it and called noteDead: the same officer does not pay again)
    if (wasCop && m && aact[i] !== ACT.down) copLost(i, m, life === ST.DEAD, rp);
    if (m && !wasCop && o && cause === "car crash") {
      if (o.byPlayer) rammed(m);
      carDanger(m, ax[i], az[i], !!o.byPlayer);
    }
    if (arig[i] >= 0) dropRig(i);
    amob[i] = -1; aact[i] = 0; agentsN--; abod[i] = null;
    if (m) {
      if (aord[i] >= 0) { m.lost.push(aord[i]); if (!m.far) tell("fell", m.id, aord[i], life === ST.DEAD ? 1 : 0, cause || "", o && o.fromX, o && o.fromZ, o && o.delay || 0); }
      m._culled = true;
      if (wasCop) { /* counted by copLost */ }
      else if (life !== ST.DEAD) { m.hurt = (m.hurt | 0) + 1; if (wasInst && m.hurtL.length < 60) m.hurtL.push(i, ST.clock()); }
      else { m.dead = (m.dead | 0) + 1; if (agun[i]) m.gunDead = (m.gunDead | 0) + 1; if (o && (o.byPlayer || o.by === "police" || o.by === "army" || states(o.by))) { m.slain = (m.slain | 0) + 1; m.slainBy = tellBy(o.byPlayer ? "the President" : o.by, cause, null); } }
    }
  }
  // who it was, in words, for whoever asks afterwards (the summary, a page script)
  function tellBy(by, cause, ped) { return (typeof by === "string" ? by : (by && (by.name || "?")) + " (" + ((by && (by._protRole || by.job || by.kind)) || "?") + ")") + ", " + (cause || "?") + (ped ? ", " + (ped.name || "somebody") + (ped.armed || ped.weapon ? " had a " + (ped.weapon || "gun") : " had nothing in his hands") : ""); }
  // is this somebody the state sent (a guard, an officer, a soldier), or the President himself?
  function states(p) { return !!(p && typeof p === "object" && !p._mob && (p.isPlayer || p.kind === "cop" || p._protUnit || p._protRole || p.organization === "state" || p.organization === "military")); }
  function cull(m) {
    m._culled = false; const gone = manned(m) ? m.agents.filter(function (j) { return amob[j] !== m.slot && aside[j] === 0; }) : null;
    m.agents = m.agents.filter(function (j) { return amob[j] === m.slot; });
    if (gone) for (const j of gone) closeUp(m, brx[j], brz[j]);
    for (let k = 0; k < LINES.length; k++) if (LINES[k].mob === m.id) LINES[k].officers = LINES[k].officers.filter(function (j) { return amob[j] === m.slot && aside[j] === 1; });
  }

  /* THIRTY THOUSAND IS MORE THAN THE TWO HUNDRED WHO ARE DRAWN. Whoever falls or goes home leaves a place: the one behind him
     steps into it, the next one into his, and at the back somebody comes up the street who was not there before, for as long
     as there are any. (Nobody came: 30,000 at a gate were 99 after three minutes, and ten officers held them for good.) */
  function manned(m) { return !m.far && (!!m.bar || !!m.clash) && m.stage !== "disperse" && !m.breached; }
  function closeUp(m, x, z) {
    const fx = Math.sin(m.face), fz = Math.cos(m.face);
    for (let n = 0; n < 8; n++) {
      let best = -1, bs = 1e9;
      for (let k = 0; k < m.agents.length; k++) {
        const j = m.agents[k]; if (amob[j] !== m.slot || aside[j] !== 0 || agone[j] || arole[j] === ROLE.leader || S.life[j] !== ST.ALIVE) continue;
        const dx = brx[j] - x, dz = brz[j] - z, back = -(dx * fx + dz * fz), side = Math.abs(dx * fz - dz * fx); if (back < 0.5 || back > 7 || side > 1.4 + back * 0.3) continue;
        const s = back + side * 1.5; if (s < bs) { bs = s; best = j; }
      }
      if (best < 0) break;
      const bx = brx[best], bz = brz[best]; brx[best] = arx[best] = x; brz[best] = arz[best] = z; x = bx; z = bz;
    }
    (m.open || (m.open = [])).push(x, z);
  }
  function refill(m, dt) {
    if (!m.open || !m.open.length || !manned(m) || m.scareT > 0 || m.arrS && m.size < m.total || (m.refT = (m.refT || 0) - dt) > 0) return;
    m.refT = 0.7; let here = 0; for (let k = 0; k < m.agents.length; k++) if (aside[m.agents[k]] === 0 && !agone[m.agents[k]]) here++;
    const want = Math.min(capOf(m), m.total - m.born + here) - here; if (want <= 0) { m.open.length = 0; return; }
    let n = Math.min(want, 5, m.open.length >> 1); if (room() < n && ST.make) ST.make(n * 4, m.G);
    const q = inlet(m); if (!q) return; const qx = q.x, qz = q.z;
    for (; n > 0; n--) {
      const k = Math.max(m.born, m.cap), from = { x: qx + (h01(k, m.seed, 24) - 0.5) * 2.6, z: qz + (h01(k, m.seed, 25) - 0.5) * 2.6 }; if (!wholeUnseen(from.x, from.z)) { m.born = k + 1; continue; }
      const z = m.open.pop(), x = m.open.pop(); if (!person(m, k, from, { x: x, z: z })) { m.open.push(x, z); return; }
      m.born = k + 1; m.fresh = (m.fresh | 0) + 1; tell("join", m.id, k, R1(from.x), R1(from.z), R1(x), R1(z));
    }
  }

  // ---------------------------------------------------------------- dress
  const aher = [];                                // whose people he is of (entities/heritage.js): his face and the cut of his hair
  const FOLK = (u, v) => (CBZ.townFolk ? CBZ.townFolk(u, v) : { skin: 0xba8b6f, hair: 0x2a2018 });       // (entities/heritage.js)
  const PANTS = [0x2a3446, 0x3b3f47, 0x1f2226, 0x4a4036, 0x5a6270, 0x2d3a52, 0x334463, 0x6d6654, 0x23262c, 0x3a4a63, 0x514a42, 0x1b1d22];
  /* WHAT PEOPLE REALLY HAVE ON IN THE STREET: dark and washed out, grey, navy, black, olive, brown, now and then something
     light, seldom a colour. Eight plain ones with a pure red, a blue and a mustard among them made a crowd of toys. */
  const TOPS = [0x23272e, 0x2c3340, 0x1a1c20, 0x3a4048, 0x4a4f57, 0x2f3b52, 0x263043, 0x43505e, 0x5b6068, 0x737a80, 0x8b8f90, 0x3d4436, 0x4c5140, 0x5a4a3c, 0x6b5b49, 0x3b2f2a, 0x55332f, 0x4b2430, 0x2a3d39, 0x34505a, 0x6f7f8c, 0x9a978d, 0xb9b4a6, 0xd6d2c6, 0xe4e2da, 0x5d6b7a, 0x47394b, 0x7a4a3a, 0x8a6f3d, 0x2b4a6b, 0x7d8a72, 0xa58d74];
  const CAPS = [0x1c2130, 0x15171a, 0x2f3440, 0x5a1f22, 0x4a5038, 0x6b6456, 0xc9c5b8, 0x23384f];
  function washed(hex, k, dark) {                       // a colour that has been worn: toward its own grey by k, and darker
    let r = hex >> 16 & 255, g = hex >> 8 & 255, b = hex & 255; const y = r * 0.3 + g * 0.59 + b * 0.11;
    r = (r + (y - r) * k) * dark; g = (g + (y - g) * k) * dark; b = (b + (y - b) * k) * dark; return (r & 255) << 16 | (g & 255) << 8 | b & 255;
  }
  const PARTY = { red: 0xb3262c, blue: 0x1f4fa8, gold: 0xd4a531, green: 0x2e7d4f, black: 0x1a1a1a, white: 0xe8e6e0 };
  function hexOf(c, fb) {
    if (typeof c === "number" && isFinite(c)) return c | 0;
    if (typeof c === "string") {
      if (PARTY[c]) return PARTY[c];
      const m = /^#?([0-9a-f]{6})$/i.exec(c);
      if (m) return parseInt(m[1], 16);
    }
    return fb;
  }
  // a mob's look is its people's: each group brings a colour (its party's,
  // or its own) worn as a cap, a shirt or both, at the group's share
  function dressAgent(i, mob, k) {
    const G = mob.groups && mob.groups.length ? mob.groups : [{ color: mob.color, share: 1 }];
    let r = h01(k, mob.seed, 11), gi = 0, acc = 0;
    let tot = 0; for (let j = 0; j < G.length; j++) tot += Math.max(0.01, +G[j].share || 1);
    for (let j = 0; j < G.length; j++) { acc += Math.max(0.01, +G[j].share || 1) / tot; if (r <= acc) { gi = j; break; } gi = j; }
    const grp = G[gi];
    const col = hexOf(grp.color, hexOf(mob.color, 0x6e2b33));
    const who = FOLK(h01(k, mob.seed, 12), h01(k, mob.seed, 13)); askin[i] = who.skin; ahair[i] = who.hair; aher[i] = who.heritage || null;
    apants[i] = PANTS[(h01(k, mob.seed, 14) * PANTS.length) | 0];
    const w = h01(k, mob.seed, 15);
    // (their colour in three washes: nobody bought them all in one shop)
    const v3 = (h01(k, mob.seed, 34) * 3) | 0, own = washed(col, [0.12, 0.3, 0.42][v3], [0.82, 0.62, 0.95][v3]);
    ashirt[i] = w < (grp.shirt != null ? grp.shirt : 0.35) * 0.62 ? own : TOPS[(h01(k, mob.seed, 16) * TOPS.length) | 0];
    // the group's colour is worn, never dyed into the hair: a cap-share roll
    // that missed the shirt puts the colour on the shirt instead
    // (and a hat: his group's colour or any; the same one on his whole body when he has one, makeRig)
    const hr = h01(k, mob.seed, 35), hc = h01(k, mob.seed, 36); // (his own come in his caps: that is what tells them from the others across a street)
    let hat = hr < (mob.support ? 0.42 : 0.17) ? 1 : hr < (mob.support ? 0.46 : 0.23) ? 2 : 0, hatHex = hc < (grp.cap != null ? grp.cap : mob.support ? 0.85 : 0.3) ? own : CAPS[(h01(k, mob.seed, 37) * CAPS.length) | 0];
    // those of the others who came for a fight wear black, and it is seen from a long way off
    if (grp.hat) { hat = hr < 0.55 ? grp.hat : hr < 0.62 ? 2 : 0; if (hat === grp.hat && grp.hatc != null) hatHex = washed(grp.hatc, 0, [1, 0.94, 0.88][v3]); }
    if (!mob.support && !mob.cause && (arole[i] === ROLE.thrower || arole[i] === ROLE.fighter || arole[i] === ROLE.climber)) { ashirt[i] = 0x15161a; apants[i] = 0x1b1c21; if (hr < 0.5) { hat = 2; hatHex = 0x121316; } }
    abody[i] = h01(k, mob.seed, 33) < 0.38 ? 1 : 0;
    // IN UNIFORM: the same shirt, the same trousers and the same thing on every head, long sleeves, boots
    const kit = uniformed(mob, k) ? mob.kit : null;
    if (kit) { ashirt[i] = kit.shirt; apants[i] = kit.pants; hat = kit.hat || 0; hatHex = kit.hatc || 0; if (h01(k, mob.seed, 46) < 0.2) abody[i] = 0; }
    ashoes[i] = h01(k, mob.seed, 18) < 0.3 ? 0xd8d8d8 : 0x2b2b2b;
    asleeve[i] = !kit && h01(k, mob.seed, 19) < 0.4 ? askin[i] : ashirt[i]; if (kit) ashoes[i] = 0x141416;
    ahat[i] = hat; ahatc[i] = hatHex; const G2 = CBZ.crowdGPU; S.gear[i] = hat && G2 ? G2.gearCode({ hatKind: hat, hat: hatHex }) : 0;
    S.scale[i] = (abody[i] ? 0.945 : 0.955) + 0.1 * h01(k, mob.seed, 38); S.girth[i] = 0.95 + 0.17 * Math.pow(h01(k, mob.seed, 39), 1.6);
    lookOf(i);
    S.aff[i] = mob.affIx && mob.affIx[gi] != null ? mob.affIx[gi] : 0;
    mob.groupCount[gi] = (mob.groupCount[gi] | 0) + 1;
    return gi;
  }
  function dressOfficer(i, kind) {
    { const who = FOLK(h01(i, 7, 21), 0.5); askin[i] = who.skin; aher[i] = who.heritage || null; }
    if (kind === "army" || kind === "guard") { ashirt[i] = 0x4b5236; apants[i] = 0x434a31; ahair[i] = 0x3b4229; }
    else { ashirt[i] = 0x1b2436; apants[i] = 0x161c28; ahair[i] = 0x10141c; }
    ahat[i] = 0; S.gear[i] = 0; S.scale[i] = 0.97 + 0.06 * h01(i, 7, 38); S.girth[i] = 1.04; abody[i] = 0; ashoes[i] = 0x141414; asleeve[i] = ashirt[i];
    lookOf(i);
    S.aff[i] = ST.aff(kind === "police" ? { id: "police", name: "police officers", inst: "police" } : { id: "army", name: "soldiers", inst: "army" });
  }
  // who a group of the crowd is, politically: city/politics.js's own ideology
  // ids (address.js hands them over), else matched by name
  function affOfGroup(gr, mob) {
    const P = CBZ.politics, L = (P && P.GROUPS) || [];
    let ideo = null;
    for (let k = 0; k < L.length && !ideo; k++) {
      if (gr.id === L[k].id || (gr.name && String(gr.name).toLowerCase() === String(L[k].name).toLowerCase())) ideo = L[k].id;
    }
    if (ideo) return ST.aff({ id: ideo, name: L.filter(function (q) { return q.id === ideo; })[0].name, ideology: ideo });
    const nm = gr.name || (mob.support ? "supporters" : "protesters");
    return ST.aff({ id: "crowd:" + nm, name: nm, ideology: gr.ideology || null });
  }
  // the person's look in the real crowd (entities/crowdgpu.js): the same
  // colours the full rig is painted with when this agent is promoted
  function lookOf(i) {
    const G = CBZ.crowdGPU;
    S.look[i] = G ? G.look({ civilian: !aside[i] && !(afile[i] & 2), hatted: !!ahat[i], build: abody[i] ? "f" : "m", skin: askin[i], shirt: ashirt[i], pants: apants[i], hair: ahair[i], shoes: ashoes[i], sleeve: asleeve[i], heritage: aher[i] }) : -1;
  }

  // ---------------------------------------------------------------- mobs
  const MOBS = [];               // live mob records (index = slot id)
  let SEQ = 0;
  const LINES = [];
  const GAS = [];
  const STATS = { formed: 0, peakAgents: 0, peakRigs: 0, breaches: 0, gasFired: 0, thrown: 0, linesBroken: 0, stepMs: 0, drawMs: 0, drawn: 0, realized: 0, struck: 0 };
  function mobById(id) { for (let i = 0; i < MOBS.length; i++) if (MOBS[i] && MOBS[i].id === id) return MOBS[i]; return null; }
  function liveAgents() { return agentsN; }

  const CHANT_OF = {
    "STOP THE STEAL": "Stop the steal! Stop the steal!", "NO CURFEW": "No curfew! No curfew!", "SOLDIERS OUT": "Soldiers out!",
    "RESIGN": "Resign! Resign!", "NO DICTATOR": "No dictator!", "RESPECT THE VOTE": "Respect the vote!", "COUNT EVERY VOTE": "Count every vote!",
    "WE THE PEOPLE": "We the people!", "NO KINGS": "No kings! No kings!", "FOUR MORE YEARS": "Four more years!", "ENOUGH": "Enough! Enough!",
    "WHOSE HOUSE": "Whose house? Our house!", "TAKE IT BACK": "Take it back!", "HEAR US": "Hear us!",
    "LAW AND ORDER": "Law and order!", "NOT MY PRESIDENT": "Not my president!",
  };
  // a board said out loud: sentence case, a name kept a name ("VOSS OUT" -> "Voss out!")
  function chantFor(slogan) {
    const s = String(slogan || "").toUpperCase();
    if (CHANT_OF[s]) return CHANT_OF[s];
    if (!s) return "";
    let sn = "";
    try { const c = CBZ.presidency && CBZ.presidency.current ? CBZ.presidency.current() : null; const p = String((c && c.name) || "").trim().split(/\s+/); sn = (p[p.length - 1] || "").toUpperCase(); } catch (e) { sn = ""; }
    return s.split(" ").map(function (w, i) {
      return i === 0 || (sn && w === sn) || w === "I" ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase();
    }).join(" ") + "!";
  }

  /* form(spec) -> id
       at {x,z}            where they muster
       size                souls: how many people came (the news number)
       aspect              the knot this many times wider along its front than deep (1)
       face                the way the knot faces while it rallies (rad)
       side                "supporters" | "opposition" (whose crowd it is)
       groups [{name, share, color, cap, shirt}]   who came, and how they dress
       slogans [..]        short real words for the signs (and the chants)
       chants [..]         spoken lines (default: from the slogans)
       flag                a flags.js id to carry (default: the nation's)
       violent 0..1        how many throw, climb and fight
       route [{x,z}]       a march, once march() is called (or spec.march)
       hold                stand where they are until told otherwise
       arrive {secs, first}   they come over this many seconds, on foot, the
                           first few dozen first (without it they are there:
                           a crowd that stood before the picture came up)
       temper {top, rise}  what their anger climbs to by itself, and how fast
       bar                 the barrier they stand at (bar() below)
       full                how many it can come to (swell() below): what is drawn of it
                           grows with it, instead of a device's whole budget
                           standing there from the first minute
       kind                "rally" | "protest" | "march" | "riot" (the news word)
       place               a name for the news                                  */
  function form(spec) {
    spec = spec || {};
    if (!spec.at || !isFinite(spec.at.x) || !isFinite(spec.at.z)) return null;
    if (!spec.far && CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return null;      // (the room's crowds are its host's)
    let slot = MOBS.indexOf(null);
    if (slot < 0) { if (MOBS.length >= 6) return null; slot = MOBS.length; MOBS.push(null); }
    const size = Math.max(4, Math.round(+spec.size || 60));
    const m = {
      id: "mob" + (++SEQ), slot: slot, kind: spec.kind || "rally", side: spec.side || "supporters", place: spec.place || null,
      size: size, at: { x: spec.at.x, z: spec.at.z }, face: isFinite(spec.face) ? spec.face : 0,
      head: { x: spec.at.x, z: spec.at.z }, dir: { x: Math.sin(spec.face || 0), z: Math.cos(spec.face || 0) },
      route: null, ri: 0, stage: "rally", stageT: 0, t: 0, speed: SPD.march,
      groups: Array.isArray(spec.groups) ? spec.groups.slice(0, 8) : [], groupCount: [],
      color: spec.color || null, slogans: (spec.slogans || ["HEAR US"]).slice(0, 6).map(function (s) { return String(s).toUpperCase().slice(0, 22); }),
      chants: null, flag: spec.flag || null, violent: clamp(+spec.violent || 0, 0, 1), anger: clamp(spec.anger != null ? +spec.anger : 0.4, 0, 1),
      seed: spec.seed | 0 || (h01(SEQ, size, 3) * 1e9) | 0, agents: [], pressure: 0, frontContacts: 0, quiet: !!spec.quiet, line: null, inside: 0, door: spec.door || null,
      insideAt: spec.insideAt || null, hold: !!spec.hold, chantT: 2 + rng() * 2, voiceT: 0.5, chantPulse: 0, chantT0: 0,
      alarm: 0, alarmX: spec.at.x, alarmZ: spec.at.z, fleeFrom: null, stampT: -1e9, fight: null, fightT: -1e9, fightAg: null, hoodT: 0, sayT: 0,
      coarse: false, centroid: { x: spec.at.x, z: spec.at.z }, gone: false, events: [], width: spec.width || 16,
      support: spec.side !== "opposition",
      total: size, first: 0, born: 0, arrS: 0, arrT: 0, arrAcc: 0, inletN: 0, rad: 1, knotR: 1, kc: { x: 0, z: 0 },
      shoveT: -1e9, hurtL: [], clash: null, foeN: 0, foeL: [], heart: 1, men0: 0, lull: 0, hush: 0, back: 0, backTo: 0, gassed: 0, full: Math.max(size, Math.round(+spec.full || 0)),
      top: null, rise: 0.002, jolt: 0, hotT: 0, mood: 0, press: 0, bar: null, give: 0, coolT: 0, push: 0, holdF: 0,
    };
    m.lost = []; m.bodies = null; m.spec = spec;
    // WHO THEY ARE (city/causes.js): their name, how they dress, what they carry and what they yell. Without it: his supporters, or protesters
    m.cause = spec.cause || null; m.name = spec.name || null; m.low = spec.low || null; m.wants = spec.wants || null; m.kit = spec.kit || null; m.flags = spec.flags || null; m.nation = spec.nation != null ? +spec.nation : 0.5; m.yell = spec.yell || null; m.cheer = spec.cheer || null; m.warm = !!spec.warm; m.board = m.support;
    if (spec.far) { m.far = !spec.far.mine; m.id = spec.far.id; m.seed = spec.far.seed; m.bodies = new Map(); }
    if (spec.arrive && spec.arrive.secs > 0) { m.arrS = +spec.arrive.secs; m.first = Math.min(size, Math.max(4, spec.arrive.first | 0 || 40)); m.size = m.first; }
    m.aspect = clamp(+spec.aspect || 1, 0.5, 3); m.itch = spec.itch > 0 ? +spec.itch : 0.0044;
    m.part = clamp(+spec.share || 1, 0.12, 1); m.throng = !!spec.throng; m.bow = spec.bow || null;
    if (spec.temper) temper(m, spec.temper);
    if (spec.bar) m.bar = barOf(spec.bar);
    m.mood = moodIx(m.anger, 0);
    m.chants = (spec.chants && spec.chants.length ? spec.chants : m.slogans.map(chantFor)).filter(Boolean);
    MOBS[slot] = m;
    // THE CROWD IS A GROUP OF THE ONE STORE (entities/crowdstore.js): drawn,
    // hit, counted and mourned there; this file walks the living
    m.G = ST.group({
      name: m.id, kind: m.kind, place: m.place, who: m.support ? "supporters" : "protesters", side: m.side,
      // (1.6: whoever lies on the ground keeps his row, and another one comes up in his place)
      parent: arenaRoot(), mode: "city", cap: Math.round(BUD.agents * 1.6), whole: true, own: true, cutDt: 0.1,
      onLife: onLife, promote: function (r, why) { return realize(r, why); }, onPanic: function (x, z, r) { if (!m.gone) alarmAt(m, x, z, r); },
      knock: true,
      dodge: true,                       // a car coming: this file walks them out of its lane (S.dodgeT)
      // a crowd forming nearer the player asks for rows (crowdstore make):
      // people at the back of this one go home, out of sight (the souls the
      // news counts stay)
      onYield: function (n) { return yieldRows(m, n); },
      // (somebody else's crowd: who falls is told, but for the one I hit myself, and that I tell)
      fate: m.far ? function (r, to, cause, o) { if (TOLD) return true; if (NET.mine && aord[r] >= 0 && NET.mine(m.id, aord[r], to === ST.DEAD ? 1 : 0, cause, o)) return true; return false; } : null,
    });
    if (!m.G) { MOBS[slot] = null; return null; }
    m.affIx = (m.groups.length ? m.groups : [{ name: null }]).map(function (gr) { return affOfGroup(gr, m); });
    // the people who came, as many as the budget simulates: a new crowd may
    // take simulated bodies from crowds farther from the player (their souls,
    // the number the news counts, do not change)
    m.cap = capOf(m);
    m.nLead = Math.max(2, Math.min(12, Math.round(m.cap * 0.004)));
    if (m.kit && m.kit.ranks) formUp(m);
    if (spec.far) { take(m, spec.far.now); const n = Math.min(spec.far.now[7], room()), lost = new Set(spec.far.lost || []); while (m.born < n) { const k = m.born++; if (!lost.has(k) && !person(m, k, null)) break; } m.born = spec.far.now[7]; settle(m); }
    else if (!m.arrS) {
      if (room() < m.cap && ST.make) ST.make(m.cap, m.G);
      if (room() < m.cap) reclaim(m.cap, m);
      const n = Math.min(m.cap, room());
      while (m.born < n && person(m, m.born++, null)) { /* they stand there */ }
    }
    tell("form", m.id);
    STATS.formed++;
    STATS.peakAgents = Math.max(STATS.peakAgents, liveAgents());
    if (spec.route) march(m.id, spec.route, !!spec.marchNow);
    note(m, "form");
    return m.id;
  }
  /* AT THE FENCE, BESIDE THE RACKS. The strip in front of the gate is the officers'; left and right of it nothing keeps anybody
     from the bars, and that is what is seen from the drive and the steps: `bow` {half, d}: past `half` metres from the middle
     their front stands `d` metres further on. */
  function bowOf(m, lx) { const B = m.bow; return B ? B.d * clamp((Math.abs(lx) - B.half) / 3, 0, 1) : 0; }
  function capOf(m) { return Math.min(m.total, Math.floor(BUD.agents * 0.9 * shareOf(m) * Math.sqrt(Math.min(1, m.total / m.full)))); }
  /* MORE OF THEM COME. A crowd that nobody answers is told of, and grows: they walk in from behind as the first ones did
     (arrive), and stand further out. Never past what form() was told it can come to. */
  function swell(id, total, secs) {
    const m = mobById(id); if (!m || m.stage === "disperse" || m.breached) return false; total = Math.min(m.full, Math.round(+total || 0)); if (total <= m.total) return false;
    m.first = m.size; m.total = total; m.arrT = 0; m.arrS = secs > 0 ? +secs : 60; m.cap = rivalsOf(m).length ? capOf(m) : Math.max(m.cap, capOf(m)); return true;
  }
  /* TWO CROWDS IN ONE STREET SHARE WHAT IS DRAWN by how many of them there are: a
     second crowd used to take every body from the first (3000 against 3000 stood
     there as 240 against 2160). */
  function rivalsOf(m, r) { return MOBS.filter(function (o) { return o && o !== m && !o.gone && o.support !== m.support && o.stage !== "disperse" && Math.hypot(o.at.x - m.at.x, o.at.z - m.at.z) < (r || 260); }); }
  // (asked at every step while more of them come: rivalsOf's own rule, and no list made of it)
  function shareOf(m) { let t = m.total, n = 0; for (let i = 0; i < MOBS.length; i++) { const o = MOBS[i]; if (o && o !== m && !o.gone && o.support !== m.support && o.stage !== "disperse" && Math.hypot(o.at.x - m.at.x, o.at.z - m.at.z) < 260) { t += o.total; n++; } } return n ? clamp(m.total / t, 0.12, 0.88) : m.part; }
  /* WHERE A SECOND CROWD STANDS: down the street from the first, on either hand
     (`along`: the way the street runs), near enough to see their faces and far
     enough not to be among them, where there is room for so many. */
  function beside(id, size, along) {
    const m = mobById(id); if (!m || !along) return null;
    const share = size / Math.max(1, size + m.total), sa = Math.sqrt(m.aspect), ra = PER * Math.sqrt(Math.min(m.total, BUD.agents * 0.9 * (1 - share))) * sa, rb = PER * Math.sqrt(Math.min(size, BUD.agents * 0.9 * share));
    let best = null;
    for (const s of [1, -1]) {
      const d = ra + 24, x = m.at.x + m.kc.x + along.x * s * d, z = m.at.z + m.kc.z + along.z * s * d; let free = 0;
      for (let k = 0; k < 40; k++) { const a = h01(k, 1, 97) * 6.283, r = Math.sqrt(h01(k, 2, 97)) * rb, px = x + along.x * s * rb * 0.6 + Math.cos(a) * r, pz = z + along.z * s * rb * 0.6 + Math.sin(a) * r, q = CBZ.perimeter ? CBZ.perimeter.clampOut(px, pz, _KO) : null; if (!(q && q.moved) && !blockedAt(px, pz)) free++; }
      if (!best || free > best.free) best = { x: x, z: z, face: Math.atan2(-along.x * s, -along.z * s), free: free, side: s };
    }
    return best;
  }
  /* TWO OF THEM FACE TO FACE before a gate (at: the middle of its front row, out: away from the gate, along: down the street):
     one on either hand, looking at each other over `gap` metres of empty road, and whoever stands in the gate has one on his
     left and one on his right. As wide as the street is, no wider: {a, b: {x, z, face}, aspect}. */
  function faceOff(at, out, along, na, nb, gap) {
    const cap = BUD.agents * 0.9, t = Math.max(1, na + nb), r = PER * Math.sqrt(cap * Math.max(na, nb) / t); let best = null;
    for (const asp of [1, 0.78, 0.6]) {
      const wide = r * Math.sqrt(asp), deep = r / Math.sqrt(asp), x = at.x + out.x * (wide + 0.4), z = at.z + out.z * (wide + 0.4); let free = 0, n = 0;
      for (const s of [1, -1]) for (let k = 0; k < 30; k++) {
        const a = h01(k, 1, 97) * Math.PI, q = Math.sqrt(h01(k, 2, 97)), d = gap / 2 + Math.sin(a) * q * deep, w = Math.cos(a) * q * wide, px = x + along.x * s * d + out.x * w, pz = z + along.z * s * d + out.z * w; n++;
        const o = CBZ.perimeter ? CBZ.perimeter.clampOut(px, pz, _KO) : null; if (!(o && o.moved) && !blockedAt(px, pz)) free++;
      }
      const v = free / n; if (!best || v > best.v + 0.04) best = { v: v, x: x, z: z, aspect: asp };
    }
    const side = function (s) { return { x: best.x + along.x * s * gap / 2, z: best.z + along.z * s * gap / 2, face: Math.atan2(-along.x * s, -along.z * s) }; };
    return { a: side(1), b: side(-1), aspect: best.aspect, free: best.v };
  }
  /* THEY TURN ROUND. The same crowd, on its feet, takes up another place and looks at something else (the gate, once nobody
     stands between them and it): everybody walks to where he stood in it before, seen from the new front. */
  function turnTo(id, o) {
    const m = mobById(id); if (!m || !o || !o.at || m.stage === "disperse" || m.breached) return false;
    const c0 = Math.cos(m.face), s0 = Math.sin(m.face), sa0 = Math.sqrt(m.aspect), f1 = isFinite(o.face) ? +o.face : m.face; if (o.aspect > 0) m.aspect = clamp(+o.aspect, 0.5, 3);
    const c1 = Math.cos(f1), s1 = Math.sin(f1), sa1 = Math.sqrt(m.aspect), kw = sa1 / sa0; m.bow = o.bow || null;
    for (const i of m.agents) { if (aside[i] !== 0) continue; const lx = (brx[i] * c0 - brz[i] * s0) * kw, lz = (brx[i] * s0 + brz[i] * c0) / kw + bowOf(m, lx); brx[i] = arx[i] = lx * c1 + lz * s1; brz[i] = arz[i] = -lx * s1 + lz * c1; }
    m.face = f1; m.dir.x = s1; m.dir.z = c1; m.at.x = m.head.x = +o.at.x; m.at.z = m.head.z = +o.at.z; m.knotR = m.rad * sa1; m.kc.x = -s1 * m.rad / sa1 * 0.42; m.kc.z = -c1 * m.rad / sa1 * 0.42; m.lineup = null;
    if (o.bar !== undefined) { m.bar = o.bar ? barOf(o.bar) : null; m.give = 0; }
    tell("turn", m.id, { at: { x: m.at.x, z: m.at.z }, face: f1, aspect: m.aspect, bow: m.bow, bar: m.bar ? { width: m.bar.width, depth: m.bar.depth, iron: m.bar.iron, gap: m.bar.gap } : null });
    return true;
  }
  /* THE k-TH PERSON OF A CROWD, and the place that is his. A packed half-disc
     (~1.8 people to the square metre, `aspect` times wider than deep) whose
     straight edge is the muster line: the first to come have the front and the
     middle, whoever comes later stands behind them, so a crowd is the right
     shape at every size it passes through. Nobody's place is in a building or
     on secured ground; a spot that is, is tried again.
     `from` {x,z}: where he walks in from (null: he is in his place already).
     False when the store has no more rows. */
  /* RANKS. The ones in uniform stand as they were drilled: the front of the crowd is theirs, in files a step apart and rows a
     long step deep, a gap after every eighth file, every one of them squared to the front, none of them wandering about or
     holding up a phone, and they come up the street in step. Whoever came with them in his own clothes stands behind. */
  const FILE = 0.92, ROW = 1.12, SQUAD = 8, LANE = 1.15;
  function formUp(m) {
    m.nUni = Math.max(m.nLead, Math.round(m.cap * m.kit.part)); const n = m.nUni - m.nLead;
    m.files = Math.max(4, Math.min(n, Math.round(1.8 * PER * Math.sqrt(m.cap * m.aspect) / (FILE + LANE / SQUAD)))); m.rows = Math.ceil(n / m.files); m.deep = n > 0 ? m.rows * ROW + 1.1 : 0;
  }
  function uniformed(m, k) { return !!m.kit && (k < m.nLead || (m.nUni != null && k < m.cap ? k < m.nUni : h01(k, m.seed, 47) < m.kit.part)); }
  function person(m, k, from, spot) {      // (spot: the place somebody else has left him, instead of his own)
    const row = m.nUni != null && k >= m.nLead && k < m.nUni, back = m.nUni != null && !row && k >= m.nLead;
    const fx = Math.sin(m.face), fz = Math.cos(m.face), sa = Math.sqrt(m.aspect);
    const r = spot ? 0 : PER * Math.sqrt(k + 1); if (r > m.rad) { m.rad = r; m.knotR = r * sa; m.kc.x = -fx * r / sa * 0.42; m.kc.z = -fz * r / sa * 0.42; }
    let lx = 0, lz = 0, ox = 0, oz = 0, q = null, ok = false;
    if (spot) { ox = spot.x; oz = spot.z; q = keepOut(m, m.at.x + ox, m.at.z + oz); ok = true; }
    for (let t = 0; t < 4 && !ok; t++) {
      if (k < m.nLead) {
        // THE LEADERS: a few on bullhorns just in front of the crowd, facing it
        lx = ((k + 0.5) / m.nLead - 0.5) * PER * Math.sqrt(m.cap) * sa * 1.1 + (h01(k, m.seed, 9 + t) - 0.5) * 1.2;
        lz = -0.6 + h01(k, m.seed, 10 + t) * 0.4;
      } else if (row) {
        // (from the middle of each row outward, so the rows are whole while they fill)
        const q = k - m.nLead, r = Math.floor(q / m.files), c = q % m.files, f = Math.floor(m.files / 2) + (c & 1 ? -(c + 1 >> 1) : c >> 1), across = function (n) { return n * FILE + Math.floor(n / SQUAD) * LANE; };
        lx = across(f) - across(m.files - 1) / 2; lz = -1.5 - r * ROW - (t ? t * m.rows * ROW : 0); if (t > 1) break;
      } else {
        const b = back ? k - m.nUni : k, a = h01(k, m.seed, 2 + t * 40) * Math.PI, rr = PER * Math.sqrt(b * (0.72 + h01(k, m.seed, 3 + t * 40) * 0.56) + 2);
        lx = Math.cos(a) * rr * sa; lz = -Math.sin(a) * rr / sa - 0.3 + bowOf(m, lx) - (back ? m.deep : 0);
      }
      ox = lx * fz + lz * fx; oz = -lx * fx + lz * fz;
      q = keepOut(m, m.at.x + ox, m.at.z + oz);   // never spawn inside a secured fence (perimeter.js)
      ok = !blockedAt(q.x, q.z);
      if (ok && q.moved) { ox = q.x - m.at.x; oz = q.z - m.at.z; }
    }
    if (!ok) return true;                         // no room for this one: he stayed at home
    const px = from ? from.x : q.x, pz = from ? from.z : q.z;
    const i = alloc(m, px, pz, m.face); if (i < 0) return false;
    aord[i] = k; afile[i] = row ? 3 : uniformed(m, k) ? 2 : 0; brx[i] = ox; brz[i] = oz; arx[i] = ox; arz[i] = oz;
    amob[i] = m.slot; aside[i] = 0; aact[i] = 0; atim[i] = 0; acd[i] = h01(k, m.seed, 1) * 4; arig[i] = -1; aclimb[i] = 0;
    avx[i] = 0; avz[i] = 0; aph[i] = row ? 0 : h01(k, m.seed, 4) * 6.28; asp[i] = 0;
    ahd[i] = from ? Math.atan2(m.at.x + ox - px, m.at.z + oz - pz) : k < m.nLead ? m.face + Math.PI : m.face;
    S.dodgeT[i] = 0;
    // the column slot used when they march: leaders in the first rows
    const cols = Math.max(4, Math.round(m.width / 0.95));
    const rank = k;
    aox[i] = ((rank % cols) - (cols - 1) / 2) * (m.width / cols) + (h01(k, m.seed, 5) - 0.5) * 0.4;
    aoz[i] = Math.floor(rank / cols) * 0.95 + (h01(k, m.seed, 6) - 0.5) * 0.4;
    const rl = h01(k, m.seed, 7);
    let role = ROLE.plain;
    if (k < m.nLead) role = ROLE.leader;
    // (their flags are carried in the first row, one to a squad, and every fourth row behind it)
    else if (row) { const q = k - m.nLead, r = Math.floor(q / m.files), c = q % m.files; role = r % 4 === 0 && c % 5 === 1 ? ROLE.flag : r > 0 && rl < 0.07 ? ROLE.sign : rl < 0.7 ? ROLE.fist : rl < 0.7 + 0.2 * m.violent ? ROLE.fighter : ROLE.plain; }
    else if (rl < (m.support ? 0.12 : 0.07)) role = ROLE.flag;
    else if (rl < 0.21) role = ROLE.sign;
    else if (rl < 0.62) role = ROLE.fist;
    else if (rl < 0.62 + 0.10 * m.violent) role = ROLE.thrower;
    else if (rl < 0.62 + 0.16 * m.violent) role = ROLE.climber;
    else if (rl < 0.62 + 0.26 * m.violent) role = ROLE.fighter;
    arole[i] = role;
    asign[i] = (h01(k, m.seed, 8) * m.slogans.length) | 0;
    // friends: neighbours in a 2.6 m cell of the knot came together
    afr[i] = ((Math.floor(lx / 2.6) + 512) << 10) | ((Math.floor(lz / 2.6) + 512) & 1023);
    atmp[i] = role === ROLE.fighter ? 0.85 + h01(k, m.seed, 44) * 0.15 : h01(k, m.seed, 44);
    let tr = 0;
    if (h01(k, m.seed, 40) < 0.06) tr |= TR_BRAVE;
    if ((role === ROLE.plain || role === ROLE.fist) && h01(k, m.seed, 41) < 0.03) tr |= TR_MOVER;
    if (k >= m.nLead && h01(k, m.seed, 42) < 0.3) tr |= TR_EDGE;       // (he goes when he is at the edge: shuffle)
    if (h01(k, m.seed, 43) < 0.24) tr |= TR_FILM;
    atrait[i] = row ? tr & TR_BRAVE : tr;
    ashuf[i] = row ? 1e9 : m.t + 3 + h01(k, m.seed, 45) * 14;
    dressAgent(i, m, k);
    m.agents.push(i);
    if (m.bodies && m.bodies.has(k)) wear(i, m, m.bodies.get(k));
    return true;
  }
  /* WHERE THEY COME FROM. The streets on the far side of the crowd from what
     it faces: open ground, a straight walk to the crowd with nothing solid in
     it, and out of your sight (round a corner, behind you, or so far that
     nothing of a person is drawn). Nowhere like that this moment: they are
     still on their way, and the next ask looks somewhere else. */
  const _in = { x: 0, y: 0, z: 0 };
  // a whole man out of sight, not only the middle of him: a shoulder past a corner is somebody who was not there a moment ago
  const _wu = { x: 0, y: 0, z: 0 };
  function wholeUnseen(x, z) {
    if (!CBZ.leave || !CBZ.leave.unseen) return true;
    const P = player(), y = floorAt(x, z); let sx = 1, sz = 0;
    if (P) { const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz) || 1; sx = dz / d; sz = -dx / d; }
    for (let k = -1; k <= 1; k++) { _wu.x = x + sx * k * 0.7; _wu.y = y; _wu.z = z + sz * k * 0.7; if (!CBZ.leave.unseen(_wu)) return false; }
    return true;
  }
  function inlet(m) {
    for (let t = 0; t < 10; t++) {
      const n = m.inletN++;
      const a = m.face + Math.PI + (h01(n, m.seed, 21) - 0.5) * 2.9, d = m.knotR * 0.7 + 22 + h01(n, m.seed, 22) * 105;
      const x = m.at.x + m.kc.x + Math.sin(a) * d, z = m.at.z + m.kc.z + Math.cos(a) * d;
      const q = keepOut(m, x, z);
      if (q.moved || blockedAt(x, z)) continue;
      _in.x = x; _in.y = floorAt(x, z); _in.z = z;
      if (!wholeUnseen(x, z)) continue;
      let clear = true;
      for (let f = 6; f < d - 4 && clear; f += 6) clear = !blockedAt(x - Math.sin(a) * f, z - Math.cos(a) * f);
      if (clear) return _in;
    }
    return null;
  }
  function arrive(m, dt) {
    if (!m.arrS || (m.size >= m.total && m.born >= m.cap)) return;
    if (m.stage === "disperse" || m.breached) return;
    m.arrT += dt;
    const x = Math.min(1, m.arrT / m.arrS), was = m.size;
    // the souls (the number the news counts) come in on a slow start and a slow end
    m.size = Math.round(m.first + (m.total - m.first) * x * x * (3 - 2 * x));
    for (const n of GROW) if (was < n && m.size >= n) note(m, "grow");
    m.arrAcc += dt;
    if (m.arrAcc < 0.5) return;
    m.arrAcc = 0;
    // whoever stands opposite makes room for them among those who are drawn: two crowds of a size are drawn as two of a size
    if (rivalsOf(m).length) { const O = rivalsOf(m)[0], over = O.agents.length - capOf(O); if (over > 0) { O.cap = capOf(O); yieldRows(O, Math.min(40, over)); } }
    let n = Math.min(48, Math.round(m.cap * m.size / m.total) - m.born);
    if (n <= 0) return;
    if (room() < n && ST.make) ST.make(Math.min(m.cap - m.born, n * 8), m.G);
    if (room() < n) reclaim(n, m);
    while (n > 0) {
      const inRank = m.nUni != null && m.born >= m.nLead && m.born < m.nUni;
      const g = inRank ? Math.min(n, 12, m.nUni - m.born) : Math.min(n, 1 + Math.floor(h01(m.born, m.seed, 23) * 6));      // people come in twos, threes and sixes (in uniform: a squad at a time, two by two)
      const q = m.coarse ? null : inlet(m);
      if (!q && !m.coarse) return;
      const qx = q ? q.x : 0, qz = q ? q.z : 0;
      for (let j = 0; j < g; j++, n--) {
        let from = null;
        if (q && inRank) {
          const tx = m.at.x - qx, tz = m.at.z - qz, tl = Math.hypot(tx, tz) || 1, b = (j >> 1) * 1.15, s = (j & 1 ? 0.5 : -0.5) * FILE; from = { x: qx - tx / tl * b + tz / tl * s, z: qz - tz / tl * b - tx / tl * s };
          if (blockedAt(from.x, from.z) || !wholeUnseen(from.x, from.z)) from = { x: qx, z: qz };
        } else if (q) {
          from = { x: qx + (h01(m.born, m.seed, 24) - 0.5) * 2.6, z: qz + (h01(m.born, m.seed, 25) - 0.5) * 2.6 };
          if (!wholeUnseen(from.x, from.z)) continue;           // (two steps to the side of a corner is round it)
        }
        if (!person(m, m.born, from)) return;
        m.born++;
      }
    }
  }
  const GROW = [200, 1500, 20000];               // hundreds, thousands, tens of thousands: many()'s own words

  // ---------------------------------------------------------------- temper
  function moodIx(a, was) {
    let k = 0;
    for (let j = 1; j < MOOD.length; j++) if (a >= MOOD_AT[j] - (was >= j ? MOOD_BACK : 0)) k = j;
    return k;
  }
  function temper(m, o) {
    if (o.top != null && isFinite(o.top)) m.top = clamp(+o.top, 0, 1);
    if (o.rise > 0) m.rise = +o.rise;
    if (o.wait > 0) m.waitT = m.t + o.wait;              // (they have just heard something: this many seconds of shouting before anybody runs at anybody)
    if (o.itch > 0) m.itch = +o.itch;                    // (how fast the sight of the others across the road works them up, a second)
  }
  function tickTemper(m, dt) {
    m.jolt = m.jolt > 0 ? Math.max(0, m.jolt - JOLT_FADE * dt) : Math.min(0, m.jolt + JOLT_FADE * dt);
    if (m.top != null && m.stage !== "disperse") {
      const want = clamp(m.top + m.jolt, 0, 1);
      // a dozen people stand and grumble; it takes a crowd to work a crowd up
      const many_ = 0.35 + 0.65 * Math.min(1, m.agents.length / 250);
      m.anger = m.anger < want ? Math.min(want, m.anger + m.rise * many_ * (m.siege ? 2.2 : 1) * dt) : Math.max(want, m.anger - COOL * dt);
    }
    if (m.scareT > 0) {
      m.scareT -= dt; m.hotT = 0;
      if (m.scareT <= 0) { m.fleeFrom = null; if (m.stage !== "disperse") note(m, "return"); }
    }
    if (m.leavers > 0) goHome(m, 40);
    m.hotT = m.anger >= MOOD_AT[3] && !(m.scareT > 0) ? m.hotT + dt : Math.max(0, m.hotT - dt * 2);
    const k = moodIx(m.anger, m.mood);
    if (k !== m.mood) { const up = k > m.mood; m.mood = k; note(m, "mood", { mood: MOOD[k], up: up }); }
    // people who only shout get out of a car's way; angry people let it wait
    if (m.G) m.G.dodge = m.mood < 2;
    // angry people pack up against what is in front of them, and ease off again
    const w = m.bar && m.mood >= 2 && m.stage !== "disperse" && !(m.scareT > 0) ? 1 : 0;
    m.press += clamp(w - m.press, -dt * 0.12, dt * 0.12);
  }

  // ---------------------------------------------------------------- the barrier
  /* bar(id, spec): what stands between a crowd and where it wants to go, when
     that is not one of line()'s shield lines but a gate with men on it.
       men()     how many are standing there now, fit to hold (asked live)
       guards()  those men (what is thrown is thrown AT somebody)
       width     metres of it people can get at
       depth     metres of ground from the racks to the gate itself
       iron      what the barrier holds by itself, in men
       gap {x, z, out {x,z}, half}   the opening in the wall behind it: the one
                 place anybody gets in by once it is lost                    */
  function barOf(b) { return { men: b.men || null, guards: b.guards || null, brace: b.brace || null, width: +b.width || 24, depth: +b.depth || 6, iron: b.iron != null ? +b.iron : 3, rock: typeof b.rock === "function" ? b.rock : null, gap: b.gap || null }; }
  const MAN = 2.2;               // what one man in a line holds, against 1 for a person pushing with all he has at the front
  const GROUND = 0.08;           // m/s of ground at twice the push the line can hold (nine men and nobody coming: about a minute)
  // so many of them at a front `width` metres long, this angry
  function shoveOf(m, width, contacts, anger) {
    const abreast = Math.min(width / 0.6, contacts / 5 * weightOf(m));
    const depth = 1 + 0.25 * Math.log2(1 + m.size / Math.max(1, abreast));      // the rows behind lean on the rows in front
    return abreast * depth * clamp((anger - 0.45) / 0.5, 0, 1) * 0.5;
  }
  function pushOf(m) {
    // (the two hundred who stand here for thirty thousand pushed hardly harder than those who stand for four hundred: numbers did not count)
    const force = shoveOf(m, m.bar.width, m.frontContacts, m.anger) * clamp(1 + 0.2 * Math.log2(m.size / 3400), 0.8, 2);
    if (!m.throng || m.support) return force;
    // The front has to stay in contact. Only then can successive ranks
    // join a shove. The peak reaches the line as the visible wave arrives.
    const backing = clamp((m.size - 350) / 1100, 0, 1);
    const surge = m.t - m.shoveT;
    const wave = surge > 0 && surge < 1.3 ? Math.sin(Math.PI * surge / 1.3) : 0;
    return force * (1 + backing * (0.22 + 0.52 * wave) * m.press);
  }
  // the officers of a line who are standing in it (one still running up the road holds nothing)
  function thereOf(L) {
    let n = 0;
    for (let k = 0; k < L.officers.length; k++) {
      if (inLine(L, L.officers[k])) n++;
    }
    return n;
  }
  function inLine(L, i) {
    if (amob[i] < 0 || aout[i] || S.kd[i] === 1) return false;
    const dx = ax[i] - (L.cx + L.tx * aox[i] - L.nx * aoz[i]), dz = az[i] - (L.cz + L.tz * aox[i] - L.nz * aoz[i]);
    return dx * dx + dz * dz < 9 && !lying(rigPed(i));
  }
  // what the ones standing in it hold, in men
  function menOf(L) { return thereOf(L) * (L.shields ? 1.6 : 1) * (L.kind === "army" ? 1.5 : L.kind === "guard" ? 1.25 : 1); }
  function holdOf(m) {
    const B = m.bar, L = m.line && !m.line.broken ? m.line : null;
    let men = B.men ? B.men() : 0;
    if (L) men += menOf(L);
    const iron = B.brace ? B.brace() : B.iron;
    return Math.max(1, (men * (1 - 0.22 * (m.fatigue || 0)) + iron) * MAN);
  }
  /* THEY STOP. Somebody speaks to them, or the front rows have a lungful of gas: for so many seconds nobody goes at the
     barrier, and it is seen. Who listens is quiet and stands where he is; who was gassed stands `back` metres further off.
     What they gave way of the ground is the guards' again. (Before: gas emptied six metres of the front for as many
     seconds, a speech changed a number, and the racks went over at the same moment either way.) */
  function lull(id, secs, o) {
    const m = mobById(id); if (!m || m.breached || m.stage === "disperse" || !(secs > 0)) return false; o = o || {};
    m.lull = Math.max(m.lull, +secs); m.hush = Math.max(m.hush, +o.hush || 0); m.backTo = +o.back || 0; m.hotT = 0; m.coolT = 0; if (m.bar && m.stage === "confront") { setStage(m, "rally"); note(m, "back"); } return true;
  }
  function tickBar(m, dt) {
    const B = m.bar;
    if (m.breached || m.stage === "disperse") return;
    if (m.hush > 0) m.hush -= dt;
    if (m.throng && !m.support && !m.far) {
      const loaded = m.stage === "confront" && m.frontContacts * weightOf(m) > 36 && !(m.lull > 0) &&
        m.anger >= 0.72 && m.push > m.holdF * 0.68 && !(m.clash && m.clash.on);
      m.fatigue = clamp((m.fatigue || 0) + dt * (loaded ? 1 / 105 : -1 / 24), 0, 1);
    }
    { const b = m.lull > 0 ? m.backTo : 0; m.back += clamp(b - m.back, -dt * 0.25, dt * 0.9); }
    if (m.far) { if (m.lull > 0) m.lull -= dt; if (B.rock) B.rock(m.stage === "confront" || m.press > 0.4 ? m.press : 0, m.t); return; }
    if (m.lull > 0) { m.lull -= dt; m.hotT = 0; m.push = 0; m.give = Math.max(0, m.give - 0.05 * dt); m.pressure = m.give / B.depth * 10; return; }
    // (with the others at their throats down the avenue nobody has a hand free for a gate)
    if (m.clash && (m.clash.on || m.siege)) { m.push = 0; m.hotT = Math.min(m.hotT, HOT_FOR * 0.5); m.give = Math.max(0, m.give - 0.04 * dt); return; }
    if (m.stage === "rally" && m.hotT >= HOT_FOR) { m.coolT = 0; setStage(m, "confront", { line: m.line && !m.line.broken ? m.line.kind : "gate" }); }
    let push = 0; const hold = holdOf(m);
    if (m.stage === "confront") {
      push = pushOf(m);
      // it goes out of them: they are a crowd at a barrier again
      m.coolT = m.anger < MOOD_AT[2] - MOOD_BACK ? m.coolT + dt : 0;
      if (m.coolT > 8) { m.coolT = 0; setStage(m, "rally"); note(m, "back"); }
    }
    m.push = push; m.holdF = hold;
    if (m.press > 0.3 && m.t - m.shoveT > 3.2 + 2.6 * h01(stepN, 1, 140)) { m.shoveT = m.t + 2.2; }
    if (B.rock) B.rock(m.stage === "confront" || m.press > 0.4 ? m.press : 0, m.t);
    const r = Math.min(1.1, (push - hold) / hold), g0 = m.give;      // (men on their feet are walked back a step at a time, whoever leans on them)
    m.give = clamp(m.give + (r > 0 ? r * GROUND : Math.max(-1, r) * 0.12) * dt, 0, B.depth);
    m.pressure = m.give / B.depth * 10;
    const L = m.line && !m.line.broken ? m.line : null;
    if (L && m.give !== g0 && !(L.advance > 0)) { const d = m.give - g0; L.cx -= L.nx * d; L.cz -= L.nz * d; }      // shoved back a step at a time
    if (m.stage === "confront" && m.give < B.depth && push > 0) struggle(m, push / hold, L, dt, null);
    if (m.give >= B.depth) {
      if (L && !L.broken) breakLine(L, "pushed through");
      else {
        setStage(m, "breach", { why: "pushed through" });
        STATS.breaches++;
        if (CBZ.cityPanicRaise) { try { CBZ.cityPanicRaise(m.at.x, m.at.z, 1.4); } catch (e) {} }
      }
    }
  }
  // how far the front stands forward of the muster line now
  function advOf(m) { return m.bar ? m.press * 0.8 + groundOf(m) - m.back : 0; }
  // of that, the ground that was the guards' (the racks go over in the first metre: then it is chest to shield)
  function groundOf(m) { return m.give + 0.9 * Math.min(1, m.give / 1.2); }

  // THE BUDGET IS SHARED BY DISTANCE: bodies come off the crowds farthest from
  // the player first, never below a knot of MIN_KEEP, officers last
  const MIN_KEEP = 40;
  function reclaim(want, except) {
    const P = player();
    const others = MOBS.filter(function (o) { return o && o !== except && !o.gone; });
    others.sort(function (a, b) {
      const da = P ? Math.hypot(P.x - a.centroid.x, P.z - a.centroid.z) : 0, db = P ? Math.hypot(P.x - b.centroid.x, P.z - b.centroid.z) : 0;
      return db - da;
    });
    for (let k = 0; k < others.length && room() < want; k++) {
      const o = others[k];
      let crowd = 0;
      for (let j = 0; j < o.agents.length; j++) if (aside[o.agents[j]] === 0) crowd++;
      for (let j = o.agents.length - 1; j >= 0 && room() < want && crowd > MIN_KEEP; j--) {
        const i = o.agents[j];
        if (aside[i] !== 0 || !unseenRow(i)) continue;   // a row on screen is not reclaimed
        release(i); crowd--;
      }
      o.agents = o.agents.filter(function (j) { return amob[j] === o.slot; });
    }
  }
  function yieldRows(o, n) {
    if (o.gone) return 0;
    let crowd = 0, freed = 0;
    for (let j = 0; j < o.agents.length; j++) if (aside[o.agents[j]] === 0) crowd++;
    for (let j = o.agents.length - 1; j >= 0 && freed < n && crowd > MIN_KEEP; j--) {
      const i = o.agents[j];
      if (aside[i] !== 0 || !unseenRow(i)) continue;
      release(i); crowd--; freed++;
    }
    if (freed) o.agents = o.agents.filter(function (j) { return amob[j] === o.slot; });
    return freed;
  }
  // what the news calls it: a number people can picture, and the place
  function many(m) { return m.size >= 20000 ? "Tens of thousands" : m.size >= 1500 ? "Thousands" : m.size >= 200 ? "Hundreds" : "A crowd"; }
  function at_(m) { return m.place ? " at " + m.place : ""; }
  // who they are, at the head of a sentence and in the middle of one
  function crowdName(m) { return m.name || (m.support ? "The President's supporters" : "Protesters"); }
  function crowdLow(m) { return m.low || (m.support ? "the President's supporters" : "protesters"); }
  function both(m, foe, low) { const a = m.name || !foe || !foe.name ? m : foe, b = a === m ? foe : m; return (low ? crowdLow(a) : crowdName(a)) + " and " + (b ? crowdLow(b) : m.support ? "protesters" : "the President's supporters"); }
  // "Communists want higher taxes on the rich. Monarchists want a king."
  function wanting(m, foe) { return CBZ.causes ? CBZ.causes.wanted([m, foe]) : ""; }
  function headline(m, phase, extra) {
    const foe = extra && extra.foe ? mobById(extra.foe) : null;
    const who = m.name || (m.kind === "riot" || m.stage === "breach" ? "Rioters" : m.support ? "Supporters" : "Protesters");
    switch (phase) {
      case "grow": if (m.quiet || !(m.total > m.first)) return null; return { h: m.name ? many(m) + " of " + m.low + " are" + at_(m) : many(m) + (m.support ? " rally" : " protest") + at_(m), sub: wanting(m) };
      case "form": return m.quiet ? null : m.total > m.size ? { h: (m.name || (m.support ? "Supporters" : "Protesters")) + " gather" + at_(m), sub: wanting(m) } : { h: m.name ? many(m) + " of " + m.low + " are" + at_(m) : many(m) + (m.support ? " rally" : " protest") + at_(m), sub: wanting(m), holler: [{ kind: "citizen", text: m.support ? "I've never seen so many flags in one place." : "We're not going anywhere." }] };
      case "march": return { h: many(m) + " march" + (m.place ? " on " + m.place : ""), holler: [{ kind: "citizen", text: "The whole street's marching. " + (m.slogans[0] ? m.slogans[0].charAt(0) + m.slogans[0].slice(1).toLowerCase() + "." : "") }] };
      case "confront": return { h: who + " face off with police" + at_(m), breaking: m.size >= 200 };
      case "gas": return m._gasSaid ? null : (m._gasSaid = true, { h: (m.name ? "Police tear-gas " + m.low : "Police fire tear gas") + at_(m), holler: [{ kind: "citizen", text: "They're using tear gas. I can't breathe." }] });
      case "facing": return { h: both(m, foe) + " face off" + at_(m), sub: wanting(m, foe) || (foe && foe.size >= 200 && m.size >= 200 ? "Hundreds on each side, and police are on the way" : ""), breaking: false };
      case "clash": return { h: both(m, foe) + " fight" + at_(m), breaking: true, holler: [{ kind: "citizen", text: "Everybody's just hitting each other now. This is crazy." }] };
      case "apart": return { h: "Police get between " + both(m, foe, true) + at_(m) };
      case "press": return m.siege && foe && foe.siege ? null : { h: crowdName(m) + " push against the police line" + at_(m), sub: "Officers are standing between them and " + (foe ? crowdLow(foe) : "the other crowd") };
      case "officers": return extra.down === 1 ? { h: who + " attack police officers" + at_(m), breaking: true, holler: [{ kind: "citizen", text: "They just dragged a cop out of the line! They're kicking him!" }] } : { h: "At least five police officers hurt" + (m.place ? " outside " + m.place : ""), breaking: true };
      case "armed": return { h: who + " take guns from police officers" + at_(m), breaking: true, holler: [{ kind: "citizen", text: "Somebody's got a cop's gun! Everybody get back!" }] };
      case "linegone": return extra.apart ? { h: "Police lose control as " + both(m, foe, true) + " break through" + at_(m), breaking: true, holler: [{ kind: "citizen", text: "The cops are running! There's nobody between them now!" }] } : extra.why === "overrun" ? { h: who + " overrun the riot police" + at_(m), breaking: true, holler: [{ kind: "press", text: "The police line is gone" + at_(m) + "." }] } : null;
      case "routed": return { h: m.name && foe && foe.name ? foe.name + " drive " + m.low + " away" + (m.place ? " from " + m.place : "") + (extra && extra.down > 12 ? ", dozens hurt" : "") : crowdName(m) + " are driven back" + at_(m) + (extra && extra.down > 12 ? ", dozens hurt" : ""), breaking: true };
      case "breach": return { h: who + " break through police lines" + at_(m), breaking: true, holler: [{ kind: "press", text: "Police lines have broken" + at_(m) + "." }, { kind: "citizen", text: "They just broke right through the police. Oh my God." }] };
      case "door": return { h: who + " force their way into " + (m.place || "the building"), breaking: true, holler: [{ kind: "citizen", text: "They're inside the building! Where are the police?" }] };
      case "disperse": return extra && extra.flee && !m.fleeFrom ? { h: "Police clear the crowd" + at_(m) } : null;
      case "scatter": return { h: "People run as shots are fired" + at_(m), breaking: m.size >= 200, holler: [{ kind: "citizen", text: "They're shooting at us!" }] };
      case "return": return { h: "Protesters return" + (m.place ? " to " + m.place : ""), holler: [{ kind: "citizen", text: "After that? No, I'm not going home." }] };
      case "stampede": return { h: "Gunfire sends the crowd running" + at_(m), breaking: m.size >= 200, holler: [{ kind: "citizen", text: "Everybody started running and people were getting trampled." }] };
      default: return null;
    }
  }
  function note(m, phase, extra) {
    m.events.push({ phase: phase, t: m.t });
    const d = Object.assign({ id: m.id, phase: phase, size: m.size, kind: m.kind, side: m.side, place: m.place, at: { x: m.centroid.x, z: m.centroid.z } }, extra || {});
    const H = headline(m, phase, extra);
    if (m.far) return;
    if (m.cause) { d.cause = m.cause; d.name = m.name; }
    if (H) { d.headline = H.h; if (H.sub) d.sub = H.sub; d.breaking = !!H.breaking; d.cat = "NATION"; if (H.holler) d.holler = H.holler; }
    emit("mob", d);
  }
  // route: [{x,z}, ...] — the head walks it; agents follow in column
  function march(id, route, start) {
    const m = mobById(id); if (!m || !Array.isArray(route) || !route.length) return false;
    m.route = route.map(function (p) { return { x: +p.x, z: +p.z, door: !!p.door, inside: !!p.inside }; });
    m.ri = 0;
    tell("march", m.id, m.route, start !== false);
    if (start !== false) { m.stage = "march"; m.stageT = 0; m.hold = false; note(m, "march"); }
    return true;
  }
  function setStage(m, st, extra) { if (m.stage === st || m.far && !TOLD) return; if (st === "breach") m.breached = true; m.stage = st; m.stageT = 0; note(m, st, extra);
    // (the gate is behind them now: ten shields stood on before a hole in the fence and shot at whoever went by)
    if (st === "breach") for (const L of LINES) if (L.mob === m.id && !L.apart && !L.broken) breakLine(L, "overrun");
  }

  // ---------------------------------------------------------------- police lines
  /* line(id, spec): a police line between the mob and what it wants.
       at {x,z}  centre of the line;  face  the way the officers look (rad,
       toward the crowd);  width  m;  n officers;  kind police|guard|army;
       shields;  gas (canisters it may fire);  retreat {x,z}  where a broken
       line falls back to;  advance  m/s toward the crowd (a clearing line) */
  function line(id, spec) {
    const m = mobById(id); if (!m || !spec || !spec.at) return null;
    const kind = spec.kind || "police";
    const f = isFinite(spec.face) ? spec.face : 0, nx = Math.sin(f), nz = Math.cos(f);
    const w = spec.width || 14;
    const L = {
      id: spec.id || "line" + (++SEQ), mob: m.id, no: m.lineN = (m.lineN | 0) + 1, made: 0, kind: kind, cx: spec.at.x, cz: spec.at.z, nx: nx, nz: nz, tx: nz, tz: -nx, half: w / 2,
      officers: [], strength: 0, broken: false, shields: spec.shields !== false, gas: spec.gas != null ? spec.gas | 0 : (kind === "police" ? 4 : 10),
      gasCD: 6, retreat: spec.retreat || null, advance: +spec.advance || 0, hostile: spec.hostile !== false, held: 0, t: 0,
      rigs: [], breakAt: spec.breakAt || 0, fireT: 0,
    };
    L.far = m.far; const n = clamp(spec.n | 0 || 12, 2, 60);
    if (room() < n) reclaim(n, null);
    const stg = spec.spawnAt && isFinite(spec.spawnAt.x) && isFinite(spec.spawnAt.z) ? spec.spawnAt : null;
    for (let k = 0; k < n; k++) {
      const rank = k % 2, j = (k >> 1), per = Math.ceil(n / 2);
      const ox = (j - (per - 1) / 2) * (w / Math.max(1, per)), oz = rank * 1.1;
      const sx = stg ? stg.x + L.tx * (ox * 0.28) - nx * oz : L.cx + L.tx * ox - nx * oz;
      const sz = stg ? stg.z + L.tz * (ox * 0.28) - nz * oz : L.cz + L.tz * ox - nz * oz;
      const i = alloc(m, sx, sz, f); if (i < 0) break;
      amob[i] = m.slot; aside[i] = 1; arole[i] = ROLE.officer; aact[i] = 0; atim[i] = 0; arig[i] = -1; aclimb[i] = 0;
      aox[i] = ox; aoz[i] = oz;
      ahd[i] = f; aph[i] = 0; asp[i] = 0; avx[i] = 0; avz[i] = 0;
      dressOfficer(i, kind); aord[i] = 10000 + L.no * 200 + L.made++;
      L.officers.push(i);
      m.agents.push(i);
    }
    const mult = (L.shields ? 1.4 : 1) * (kind === "army" ? 3 : kind === "guard" ? 2.2 : 1);
    L.strength = L.officers.length * mult;
    L.breakAt = L.breakAt || (6 + L.strength * 1.6);
    LINES.push(L);
    if (spec.apart) L.apart = true;              // (it stands between two crowds: it is nobody's gate, and it looks both ways)
    else if (!m.line || L.hostile) m.line = L;
    L.peak = L.officers.length;
    tell("line", m.id, Object.assign({}, spec, { id: L.id, n: L.officers.length }));
    note(m, "line", { line: kind, officers: L.officers.length });
    return L.id;
  }
  // which way he looks: at them; in a line between two crowds the second rank has its back to the first
  function faceIn(L, i) { return Math.atan2(L.nx, L.nz) + (L.apart && aoz[i] > 0.5 ? Math.PI : 0); }
  function lineById(id) { for (let i = 0; i < LINES.length; i++) if (LINES[i].id === id) return LINES[i]; return null; }
  // signed distance of a point in front of the line (positive = on the crowd's side)
  function lineSide(L, x, z) { return (x - L.cx) * L.nx + (z - L.cz) * L.nz; }
  function lineAlong(L, x, z) { return (x - L.cx) * L.tx + (z - L.cz) * L.tz; }
  // told to come away: they walk back to where they came from, and it is nobody's defeat
  function withdraw(L) {
    if (!L || L.broken) return false; L.broken = L.away = true; L.advance = 0; L.fireT = 0; const m = mobById(L.mob); tell("away", L.mob, L.id);
    if (L.apart && m && m.clash) { m.clash.wall = null; m.clash.a.siege = m.clash.b.siege = false; } return true;
  }
  function breakLine(L, why) {
    if (L.broken || L.far && !TOLD) return;
    L.broken = true; if (L.apart || why === "overrun") tell("linegone", L.mob, L.id, why);
    STATS.linesBroken++;
    const m = mobById(L.mob);
    for (let k = 0; k < L.officers.length; k++) { const i = L.officers[k]; aact[i] = ACT.flee; atim[i] = 6 + h01(i, 3, 5) * 4; }
    if (m) note(m, "linegone", { apart: !!L.apart, why: why || "pressure", foe: m.clash ? foeOf(m).id : null });
    // nobody stands between the two of them any more: they are at each other, and it is nobody's gate that fell
    if (L.apart) { if (m && m.clash) { m.clash.wall = null; m.clash.t = WARM + 1; m.clash.a.siege = m.clash.b.siege = false; } return; }
    // the shields are gone, and the men at the gate behind them are still there
    if (m && (m.stage === "breach" || m.bar && m.give < m.bar.depth && why === "overrun")) return;
    if (m) {
      m.pressure = 0;
      setStage(m, "breach", { line: L.kind, why: why || "pressure" });
      STATS.breaches++;
      if (CBZ.cityPanicRaise) { try { CBZ.cityPanicRaise(L.cx, L.cz, 1.4); } catch (e) {} }
    }
  }

  /* ---------------------------------------------------------------- THE POLICE, AND ENOUGH PEOPLE
     (owner: "the police are supposed to keep the rioters apart and from storming the White House, but make it so they
     actually can overwhelm them if they have enough manpower, and loot weapons too if they take down cops")
     A line of officers does its work: it keeps two crowds off each other and a crowd off a gate, and whoever comes at it a few
     at a time is put on the ground. What it cannot do is hold any number of people. ONE RULE for every line and for the men at
     the gate: r, what pushes at them against what they can hold (holdOf). Under HOLDS nobody gets at them. Over it they are
     pulled out of the line one after the other, the faster the worse the odds, and each one gone is one fewer holding: slowly
     at first and then all at once, unless more of them come up (reinforce) or something turns the crowd round.
     HOW IT GOES, near enough to see: two or three of the crowd run in on one officer (pull), he is off his feet, his shield
     flies, they stand over him and kick; the gun out of his holster lies in the street, somebody picks it up, somebody else has
     his shield (loot), and what they have taken they use (tickArms): on the line, on the gate, and in the house. Further off the
     same things happen to rows (fellRow). An officer who gets up again has had enough and goes back behind the line. */
  const HOLDS = 0.7, DRAG = 1 / 9, FEW = 0.34;
  const TAKES = [];                            // {m, foe, L, i, q, men, ph, t}: an officer who is being pulled out of his line
  const able = (p) => !!(p && !p.dead && p.pos && !p.restraint && !lying(p));
  const flat2 = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
  function standing(L) { let n = 0; for (let k = 0; k < L.officers.length; k++) { const i = L.officers[k]; if (amob[i] >= 0 && !aout[i] && !lying(rigPed(i))) n++; } return n; }
  function struggle(m, r, L, dt, foe) {
    m.odds = r; if (m.far || m.lull > 0) return;
    const rate = r > HOLDS ? Math.min(0.2, (r - HOLDS) / 0.6 * DRAG) + Math.min(0.06, (m.armRows | 0) * 0.02) : 0;
    m.dragT = rate ? Math.min(1.6, (m.dragT || 0.4) + rate * dt) : Math.max(0.4, (m.dragT || 0.4) - dt * 0.03);
    if (m.dragT >= 1 && takeOne(m, L, foe)) m.dragT -= 1;
    // and they do not only stand there: a baton, a shield in the face
    m.clubT = (m.clubT || 0) + (L ? thereOf(L) : m.bar && m.bar.men ? m.bar.men() : 0) * 0.015 * clamp(1.5 - r, 0.2, 1) * dt;
    if (m.clubT >= 1) { m.clubT -= 1; clubbed(foe && h01(stepN, 1, 170) < 0.5 ? foe : m, L); }
    if (L && (L.lost | 0) > 1 && r > 0.85 && standing(L) <= Math.max(1, L.peak * FEW)) breakLine(L, "overrun");
  }
  // which of them they get: one at the front of it, and near you one who has somebody of theirs right before him
  function takeOne(m, L, foe) {
    if (TAKES.length >= 3) return false;
    const taken = (q) => TAKES.some(function (J) { return J.q === q; }); let best = null, bs = 1e9;
    const see = function (i, q, front) {
      if (q && (!able(q) || taken(q))) return;
      let s = front + 3 * h01(i >= 0 ? i : (q._dormId | 0) + bs * 7 | 0, stepN, 171); if (q) { const n = menNear(m, foe, q, 9, 1); s += n.length ? n[0].d : 30; }
      if (s < bs) { bs = s; best = { i: i, q: q }; }
    };
    if (L) for (let k = 0; k < L.officers.length; k++) { const i = L.officers[k]; if (inLine(L, i)) see(i, rigPed(i), L.apart ? 0 : aoz[i] * 2); }
    if (!best && m.bar && m.bar.guards) { const G = m.bar.guards() || []; for (let k = 0; k < G.length; k++) if (G[k] && G[k]._protRole !== "captain") see(-1, G[k], 0); }
    if (!best) return false;
    if (!best.q) { fellRow(m, foe, L, best.i); return true; }
    const men = menNear(m, foe, best.q, 11, 2 + (h01(stepN, 2, 172) < 0.6 ? 1 : 0));
    if (!men.length) return false;                       // (nobody can get to him just now)
    const J = { m: m, foe: foe, L: L, i: best.i, q: best.q, men: men.map(function (e) { return e.p; }), ph: 0, t: 0, n: 0, hitT: 0 };
    for (const p of J.men) { p._take = J; if (p._pubProp) dropHeldProp(p, null); if (p._mobPose) { p._mobPose = null; if (p.char && CBZ.setCharPose) CBZ.setCharPose(p.char, "stand"); } }
    TAKES.push(J); return true;
  }
  // people of theirs with a whole body and nothing better to do, the nearest first
  function menNear(m, foe, q, r, n) {
    const out = [];
    for (let k = 0; k < RIGS.length; k++) {
      const R = RIGS[k], p = R && R.ped; if (!p || R.cop || (amob[R.i] !== m.slot && !(foe && amob[R.i] === foe.slot)) || !free(R.i, p)) continue;
      const d = flat2(p, q); if (d < r) out.push({ p: p, i: R.i, d: d + (arole[R.i] === ROLE.leader || arole[R.i] === ROLE.flag ? 6 : 0) + (p.armed ? 4 : 0) });
    }
    out.sort(function (a, b) { return a.d - b.d; }); if (out.length > n) out.length = n; return out;
  }
  function free(i, p) { return able(p) && !p._take && !p._stormer && !p.rage && !p._pickingUp && !(p.poseCower > 0) && p.state !== "flee" && p.state !== "fight" && p.state !== "loot" && !agone[i] && aact[i] !== ACT.flee && aact[i] !== ACT.cover && aact[i] !== ACT.wait && aact[i] !== ACT.leave; }
  function tickTakes(dt) {
    for (let k = TAKES.length - 1; k >= 0; k--) {
      const J = TAKES[k], q = J.q, V = CBZ.verbs; J.t += dt;
      J.men = J.men.filter(function (p) { const on = p._take === J && able(p) && p.state !== "flee" && !p._stormer; if (!on && p._take === J) p._take = null; return on; });
      const n = J.men.length; let over = !q || q.dead || !q.pos || J.m.gone;
      if (!over && J.ph === 0) {
        // they go for him, from this side and from that
        if (!n || J.t > 7 || lying(q)) over = true;
        else {
          let at = 0; const p0 = J.men[0], a0 = J.a0 != null ? J.a0 : (J.a0 = Math.atan2(p0.pos.x - q.pos.x, p0.pos.z - q.pos.z));
          for (let j = 0; j < n; j++) { const p = J.men[j], a = a0 + (j ? (j & 1 ? 0.95 : -0.95) : 0), d = flat2(p, q); if (d < 1.45) at++; walkTo(p, q.pos.x + Math.sin(a) * 0.8, q.pos.z + Math.cos(a) * 0.8, d > 1.1 ? 3.5 : 0, q); }
          if (at >= Math.min(2, n) || (at && J.t > 2)) { J.ph = 1; J.t = 0; try { if (V && V.strike) V.strike(J.men[0], q, { kind: "shove", light: true }); } catch (e) {} }
        }
      } else if (!over && J.ph === 1) {
        if (J.t > 0.4) {
          const p = J.men[0] || null, dx = p ? p.pos.x - q.pos.x : Math.sin(J.a0), dz = p ? p.pos.z - q.pos.z : Math.cos(J.a0), l = Math.hypot(dx, dz) || 1;
          J.ph = 2; J.t = 0; J.end = 2.4 + 3 * h01(stepN, k, 173); J.hitT = 0.9;
          takeDown(J.m, J.L, J.i, q, p, dx / l, dz / l); looters(J, q);
        }
      } else if (!over) {
        // on the ground: they stand over him
        if (!lying(q) || J.t > J.end) over = true;
        else if ((J.hitT -= dt) <= 0 && n) {
          const j = J.n++ % n, p = J.men[j]; J.hitT = 0.45 + 0.5 * h01(stepN, j, 174);
          const land = function () { beat(q, p, 7 + 7 * h01(stepN, j, 175)); };
          try { if (j === 0 && V && V.groundStrike) V.groundStrike(p, q, { onLand: land }); else if (V && V.groundKick && !V.groundKick(p, q, { kind: h01(stepN, j, 176) < 0.5 ? "stomp" : "soccer", onLand: land })) walkTo(p, q.pos.x + Math.sin(J.a0 + j) * 0.9, q.pos.z + Math.cos(J.a0 + j) * 0.9, 1.8, q); } catch (e) {}
        }
        for (let j = 1; j < n; j++) { const p = J.men[j]; if (!p.moveOrder || now() - p.moveOrder.t > 300) walkTo(p, p.pos.x, p.pos.z, 0, q); }
        if (n && J.men[0]) J.men[0].moveOrder = null;
      }
      if (over) { for (const p of J.men) { p._take = null; p.moveOrder = null; if (V && V.dismount) { try { V.dismount(p); } catch (e) {} } } TAKES.splice(k, 1); }
    }
  }
  function walkTo(p, x, z, v, at) { p.moveOrder = { x: x, z: z, speed: v, stop: 0.2, face: at ? Math.atan2(at.pos.x - p.pos.x, at.pos.z - p.pos.z) : undefined, t: now() }; }
  // a fist, a boot (nobody's but theirs: city/police.js books the player for an officer who is hurt with no name to it)
  function beat(q, p, d) {
    if (!q || q.dead) return; const o = { fromX: p.pos.x, fromZ: p.pos.z, attacker: p, byPlayer: false, cause: "beaten", melee: true };
    try { if (q.kind === "cop") { if (CBZ.cityHurtCop) CBZ.cityHurtCop(q, d, o); } else if (CBZ.cityHurtPed) CBZ.cityHurtPed(q, d, o); } catch (e) {}
    if (CBZ.cityNpcOffense) { try { CBZ.cityNpcOffense(p, 60, "attacked-officer"); } catch (e) {} }
  }
  // one of them is down: a whole body (q), or a row
  function takeDown(m, L, i, q, p, dx, dz) {
    if (i >= 0) aout[i] = 1;
    if (q._mobShield) dropHeldProp(q, { dir: { x: dx, z: dz } });
    const dur = 7 + 8 * h01(stepN, i + 2, 177);
    try { if (CBZ.verbs && CBZ.verbs.knockdown) CBZ.verbs.knockdown(q, { dir: { x: dx, z: dz }, dur: dur, power: 1.2 }); } catch (e) {}
    q.ko = Math.max(q.ko || 0, dur); q.rage = null; q.npcTarget = null;
    const w = q.weapon || q._beltGun; if (w && !q.weapon) q.weapon = w;
    if (w && !/^(baton|none)$/i.test(w)) dropOfficerWeapon(i, q.pos.x + dx * 0.55 + dz * 0.25, q.pos.y || 0, q.pos.z + dz * 0.55 - dx * 0.25, q);
    q.weapon = null; q._beltGun = null; q.armed = false; q._noGun = true; if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(q); } catch (e) {} }
    if (i < 0 && CBZ.protection && CBZ.protection.outOfIt) { try { CBZ.protection.outOfIt(q); } catch (e) {} }
    copDown(m, L, i);
  }
  // an officer further off than anybody can see
  function fellRow(m, foe, L, i) {
    const dead = h01(i, stepN, 178) < 0.1, by = rowNear(m, foe, ax[i], az[i], 6), fx = by >= 0 ? ax[by] : ax[i] + 1, fz = by >= 0 ? az[by] : az[i];
    aout[i] = 1; copDown(m, L, i); tell("drag", m.id, aord[i]);
    // what he had is in somebody else's hand
    if (by >= 0) { agun[by] = L && (L.kind === "army" || L.kind === "guard") ? 3 : (i & 3) === 0 ? 2 : 1; aammo[by] = agun[by] === 1 ? 15 : 30; m.taken = (m.taken | 0) + 1; }
    if (dead) { aout[i] = 2; ST.kill(i, "violence", { fromX: fx, fromZ: fz, by: "crowd" }); return; }
    const T = ST.clock(); ST.knock(i, { fromX: fx, fromZ: fz, lie: 5 + 7 * h01(i, stepN, 179) });
    if (by >= 0 && S.kd[i]) { aact[by] = ACT.pin; awho[by] = i; atim[by] = 2.5 + 3 * h01(i, stepN, 180); ahs[by] = 0; S.nextT[i] = Math.max(S.nextT[i], T + atim[by] + 1.5); }
  }
  function rowNear(m, foe, x, z, r) {
    let b = -1, bd = r * r;
    for (const q of foe ? [m, foe] : [m]) for (let k = 0; k < q.agents.length; k++) { const i = q.agents[k]; if (amob[i] !== q.slot || aside[i] || arig[i] >= 0 || agun[i] || S.kd[i] || S.life[i] !== ST.ALIVE || (aact[i] !== 0 && aact[i] !== ACT.fight && aact[i] !== ACT.push)) continue; const d = (ax[i] - x) * (ax[i] - x) + (az[i] - z) * (az[i] - z); if (d < bd) { bd = d; b = i; } }
    return b;
  }
  // it goes through them: they can do this
  // the front man is gone: the one behind him steps up with his shield. (The second rank stood where it was, out of anybody's reach, and the crowd had nobody left to get at.)
  function rankUp(L, i) {
    const g0 = { x: aox[i], z: aoz[i] }; if (L.apart || g0.z > 0.5) return g0; let best = -1, bd = 4;
    for (let k = 0; k < L.officers.length; k++) { const j = L.officers[k], d = Math.abs(aox[j] - g0.x); if (j !== i && aoz[j] > 0.5 && !aout[j] && amob[j] >= 0 && d < bd) { bd = d; best = j; } }
    if (best < 0) return g0; const g1 = { x: aox[best], z: aoz[best] }; aox[best] = g0.x; aoz[best] = g0.z; return g1;
  }
  function copDown(m, L, i) {
    m.copsDown = (m.copsDown | 0) + 1; if (L) { L.lost = (L.lost | 0) + 1; if (i >= 0) (L.gaps || (L.gaps = [])).push(rankUp(L, i)); }
    if (m.top != null) m.jolt = clamp(m.jolt + 0.02, -0.6, 0.5); m.anger = clamp(m.anger + 0.01, 0, 1); m.heart = clamp(m.heart + 0.03, 0, 1.4);
    if (m.copsDown === 1 || m.copsDown === 5) note(m, "officers", { down: m.copsDown });
  }
  // killed, or hurt so badly that he is out of it, whoever did it (onLife, rigFollow)
  function copLost(i, m, dead, ped) {
    const was = aout[i]; aout[i] = 2;
    if (dead) { m.copsDead = (m.copsDead | 0) + 1; if (!was && !m.far) dropOfficerWeapon(i, ped ? ped.pos.x : ax[i], ped ? ped.pos.y || 0 : ay[i], ped ? ped.pos.z : az[i], ped); }
    if (!was) { copDown(m, lineOf(i), i); if (m.stage === "confront") m.pressure += 1.2; }
  }
  // one of theirs who came too near: whole, he gets a shield or a baton and goes down; a row falls over
  function clubbed(m, L) {
    let done = false; const V = CBZ.verbs, G = L ? null : m.bar && m.bar.guards ? m.bar.guards() || [] : null, N = G ? G.length : RIGS.length, k0 = (h01(stepN, 3, 181) * N) | 0;
    for (let k = 0; k < N && !done; k++) {
      const R = G ? null : RIGS[(k + k0) % N], c = G ? G[(k + k0) % N] : R && R.cop && lineOf(R.i) === L ? R.ped : null; if (!able(c)) continue;
      const near = menNear(m, null, c, 2.6, 1)[0]; if (!near) continue; const p = near.p, dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z, l = Math.hypot(dx, dz) || 1;
      done = true; let hit = false; const down = function () { if (hit || !able(p)) return; hit = true; if (V && V.knockdown) V.knockdown(p, { dir: { x: dx / l, z: dz / l }, dur: 2 + 3 * h01(near.i, stepN, 182) }); };
      try { if (!(V && V.strike && V.strike(c, p, { kind: c._mobShield ? "shieldFace" : "cross", heavy: true, onLand: down }))) down(); } catch (e) { down(); }
    }
    if (!done) { const x = L ? L.cx : m.at.x, z = L ? L.cz : m.at.z, i = rowNear(m, null, x, z, 30); if (i >= 0) done = ST.knock(i, { fromX: x, fromZ: z, lie: 1 + 3 * h01(i, stepN, 183) }); }
    if (!done) return; m.clubs = (m.clubs | 0) + 1;
    // (and when that is all that ever happens, it goes out of them)
    if (m.odds < HOLDS && m.top != null) m.jolt = Math.max(-0.4, m.jolt - 0.006);
  }

  /* ---- WHAT THEY TAKE OFF HIM */
  function looters(J, q) {
    const L = menNear(J.m, J.foe, q, 8, 2).map(function (e) { return e.p; }), one = J.men.length > 1 ? J.men.pop() : L.shift(), d = q._gunDrop;
    if (one && one._take === J) one._take = null;
    if (one && d) sendFor(one, d.x, d.z);
    const two = L[0] || null; if (two && two !== one) { two._shieldT = J.m.t + 9; two._shieldAt = { x: q.pos.x, y: q.pos.y || 0, z: q.pos.z }; }
  }
  // the street's own way to a gun on the ground (city/peds.js: "loot")
  function sendFor(p, x, z) { if (p._pubProp) dropHeldProp(p, null); p.moveOrder = null; p.rage = null; p.path = null; p.state = "loot"; p._lootT = CLOCK; if (p.target && p.target.set) p.target.set(x, p.pos.y || 0, z); }
  const SHOUTS = ["I got his gun!", "He's got a gun! We've got guns!", "Take his gun! Take it!", "Now it's our turn!"];
  let armT = 0;
  /* A GUN ON THE ROAD IS SECURED. The nearest officer of a line steps out to it, as soon as nobody of theirs is on it, and has it. (It lay
     there, and one after another they came for the same pistol, and were shot for it.) */
  function secure() {
    const D = CBZ.cityDrops; if (!D || !D.length || !CBZ.cityPedTakeDrop || !LINES.length) return;
    const theirs = function (d) { let n = 0; for (const m of MOBS) if (m && !m.far && !m.support) n += pressAt(m, d.x, d.z, 2.6, 3); return n; };
    for (let k = 0; k < RIGS.length; k++) {
      const c = RIGS[k] && RIGS[k].cop && RIGS[k].ped, d = c && c._fetch; if (!d) continue;
      if (D.indexOf(d) < 0 || d._taking || !able(c) || theirs(d) > 2) { c._fetch = null; continue; }
      if (Math.hypot(c.pos.x - d.x, c.pos.z - d.z) < 1.2) { c._fetch = null; CBZ.cityPedTakeDrop(c, D.indexOf(d), function () { c._noGun = false; }); }
    }
    for (let j = 0; j < D.length; j++) {
      const d = D[j]; if (!d || d._taking || d._claimedBy || !(d.ammo > 0)) continue; let best = null, bd = 7;
      for (let k = 0; k < RIGS.length; k++) {
        const R = RIGS[k], c = R && R.cop && R.ped, L = c && lineOf(R.i); if (!c || !c._post || !L || L.broken || !able(c)) continue; if (c._fetch === d) { best = null; break; }
        const q = Math.hypot(c.pos.x - d.x, c.pos.z - d.z); if (!c._fetch && !c._post.foe && q < bd) { bd = q; best = c; }
      }
      if (best && theirs(d) < 2) best._fetch = d;
    }
  }
  /* Twice a second: who has a gun now, who goes for one that lies there, and who uses his. An officer sees a man with a gun in
     his hand and answers it (city/police.js, city/protection.js handsOnly): from then on it is a gunfight. */
  function tickArms(dt) {
    if ((armT -= dt) > 0) return; armT = 0.5; secure();
    for (let mi = 0; mi < MOBS.length; mi++) {
      const m = MOBS[mi]; if (!m || m.far) continue; let guns = 0, sheets = 0, rows = 0, going = 0;
      const hot = m.mood >= 2 && m.stage !== "disperse" && !(m.lull > 0) && (m.stage === "confront" || m.breached || m.siege || !!(m.clash && m.clash.on));
      for (let k = 0; k < RIGS.length; k++) {
        const R = RIGS[k], p = R && R.ped, i = R ? R.i : -1; if (!p || R.cop || p.dead || amob[i] !== m.slot) continue;
        if (p._mobShield) sheets++;
        if (p.state === "loot") { if (p._lootT != null && CLOCK - p._lootT > 7) { p.state = "walk"; p._lootT = null; } else going++; }
        if (p.armed && p.weapon && (p.ammo | 0) > 0) {
          guns++; if (!agun[i]) gotGun(m, i, p); aammo[i] = Math.min(32000, p.ammo | 0);
          if (!p._stormer && !p._take && able(p)) shoots(m, i, p, hot);
          if (p._gunOn || CBZ.now - (p._firedT || -1e9) < 2500) answered(p);
        } else { agun[i] = 0; if (p._shieldAt) forShield(m, p); }
      }
      // whatever else lies about: a gun nobody has picked up yet
      if (hot && going < 3 && CBZ.cityDrops && CBZ.cityNearestDrop) for (let k = 0; k < CBZ.cityDrops.length && going < 3; k++) {
        const d = CBZ.cityDrops[k]; if (!d || d._taking || d._claimedBy || !(d.ammo > 0)) continue;
        // (the last one who had it lies on top of it: for a while nobody wants to be the next. One pistol had fifty of them shot in three minutes)
        if (d.body && d.body._mob && d.body.dead && d.t < 20) continue;
        const e = menNear(m, null, { pos: d }, 9, 1)[0]; if (!e || e.p.armed || atmp[e.i] < 0.25 || keepOut(m, d.x, d.z).moved || pressAt(m, d.x, d.z, 6, 4) < 4) continue;      // (in the press, not alone under the eyes of ten officers: one after another they went out for the same pistol)
        sendFor(e.p, d.x, d.z); going++;
      }
      if (m.taken) for (let k = 0; k < m.agents.length; k++) { const i = m.agents[k]; if (arig[i] < 0 && agun[i] && amob[i] === m.slot) rows++; }
      m.arms = guns + rows; m.armRows = rows; m.sheets = sheets;
    }
  }
  function gotGun(m, i, p) {
    let w = GUNS.indexOf(p.weapon); if (w < 0) { w = GUNS.length; GUNS.push(p.weapon); } agun[i] = w; m.taken = (m.taken | 0) + 1; p._lootT = null;
    if (m.bar && !m.clash && arx[i] * Math.sin(m.face) + arz[i] * Math.cos(m.face) > -7) { const s = 6 + 4 * h01(i, 7, 186); arx[i] -= Math.sin(m.face) * s; arz[i] -= Math.cos(m.face) * s; }      // (he takes it back in among them)
    if (CBZ.cityNpcOffense) { try { CBZ.cityNpcOffense(p, 90, "took an officer's gun"); } catch (e) {} }
    if (!m.armSaid) { m.armSaid = true; say(p, SHOUTS[(h01(i, stepN, 184) * SHOUTS.length) | 0], "#ffd6c8", 2.2); note(m, "armed"); }
  }
  function forShield(m, p) {
    const RS = CBZ.riotShield, A = p._shieldAt; if (!RS || !RS.nearestLying || m.t > p._shieldT || p._mobShield || !able(p) || p.rage) { p._shieldAt = null; return; }
    const S1 = RS.nearestLying(A.x, A.y, A.z, 4.5); if (!S1) return; const o = S1.obj.position, d = Math.hypot(o.x - p.pos.x, o.z - p.pos.z);
    if (d > 1.1) { p._goShield = { x: o.x, z: o.z }; return; }
    if (p._pubProp) dropHeldProp(p, null);
    const H = RS.take(p, S1.obj, { up: true }); p._mobShield = H && H.obj; p._shieldAt = p._goShield = null; if (H) m.took = (m.took | 0) + 1;
  }
  /* AND THE POLICE ANSWER HIM. An officer in a line has a post and looks for nobody: a man emptied a pistol into them from a metre and
     a half, for most of a minute, and fourteen of them looked straight ahead. The two nearest who still have a gun and see him do. */
  function answered(p) {
    // (one of them at first: there are people all round him. If he goes on, a second)
    const T = CBZ.now || 0, LW = CBZ.cityLaw; if (!(T - p._ansT < 9000)) p._ansT0 = T; p._ansT = T; const most = T - p._ansT0 > 5000 ? 2 : 1; let on = 0; const C = [];
    for (let k = 0; k < RIGS.length; k++) {
      const R = RIGS[k], c = R && R.cop && R.ped, L = c && lineOf(R.i); if (!c || !c._post || c._noGun || !L || L.broken || !able(c)) continue;
      if (c._post.foe === p && T < c._post.foeT) { on++; continue; } if (c._post.foe) continue;
      const d = Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z); if (d < 24) C.push({ c: c, d: d });
    }
    C.sort(function (a, b) { return a.d - b.d; });
    for (let k = 0; k < C.length && k < 6 && on < most; k++) { const c = C[k].c; if (LW && LW.sight && !LW.sight(c, p, 26, true)) continue; c._post.foe = p; c._post.foeT = T + 4000; on++; }
  }
  // how many of them are round this spot (no more counted than asked for)
  function pressAt(m, x, z, r, most) {
    let n = 0; for (let k = 0; k < RIGS.length && n < most; k++) { const R = RIGS[k], p = R && R.ped; if (p && !R.cop && !p.dead && amob[R.i] === m.slot && !lying(p) && p.state !== "flee" && (p.pos.x - x) * (p.pos.x - x) + (p.pos.z - z) * (p.pos.z - z) < r * r) n++; }
    return n;
  }
  // he empties it at them, in bursts, and is one of the crowd again in between. Only with others round him: alone in front of the shields he runs back to them
  function shoots(m, i, p, hot) {
    if (m.bar && !m.breached && pressAt(m, p.pos.x, p.pos.z, 5, 4) < 4) {      // (himself, and three)
      if (p._gunOn != null) { if (p.rage === p._gunOn) p.rage = null; p._gunOn = null; if (p.state === "fight") p.state = "walk"; }
      p._gunT = CLOCK + 2; const q = p.rage ? null : nearestSecurityRig(p.pos.x, p.pos.z, 14); if (q && able(p) && aact[i] !== ACT.flee) runFrom(i, p, q.pos.x, q.pos.z, 2.5); return;
    }
    if (p._gunOn != null) {
      const q = p.rage; if (hot && q && q === p._gunOn && !q.dead && !lying(q) && CLOCK - p._gunT < 2.5) return;
      if (p.rage === p._gunOn) { p.rage = null; if (p.state === "fight") p.state = "walk"; } p._gunOn = null; p._gunT = CLOCK + 3 + 5 * h01(i, stepN, 185); return;
    }
    if (!hot || p.rage || p._gunT > CLOCK || !free(i, p)) return;
    const q = nearestSecurityRig(p.pos.x, p.pos.z, 40); if (!q) return;
    p.rage = q; p.state = "fight"; p._gunOn = q; p._gunT = CLOCK; if (p.target && p.target.set) p.target.set(q.pos.x, 0, q.pos.z);
  }
  // officers who are out of it: on their feet again they go back behind the line, and are gone when nobody sees it
  function tickOut(m) {
    if (!m.copsDown) return;
    for (let k = 0; k < m.agents.length; k++) {
      const i = m.agents[k]; if (!aside[i] || !aout[i] || amob[i] !== m.slot) continue; const p = rigPed(i);
      if (aout[i] === 1) { if (p ? !lying(p) && !p.dead : !S.kd[i]) aout[i] = 2; continue; }
      const L = lineOf(i), R = L && L.retreat; if (R && Math.hypot(ax[i] - R.x, az[i] - R.z) > 9) continue;
      if (S.life[i] === ST.ALIVE && unseenRow(i)) { m.lost.push(aord[i]); tell("out", m.id, aord[i]); release(i); m._culled = true; }
    }
  }

  // ---------------------------------------------------------------- gas + projectiles
  const SHOTS = [];        // {x,y,z,vx,vy,vz,kind,alive,t}
  function lob(x0, y0, z0, x1, z1, kind, flight, up) {
    if (SHOTS.length >= 32) SHOTS.shift();
    const T = flight || 1.1;
    const s = { x: x0, y: y0, z: z0, vx: (x1 - x0) / T, vz: (z1 - z0) / T, vy: 0, t: 0, T: T, kind: kind, alive: true };
    const y1 = floorAt(x1, z1) + (up > 1 ? up + 0.7 : 0.2);
    s.vy = (y1 - y0 + 4.9 * T * T) / T;
    SHOTS.push(s);
    if (kind === "gas") tell("gas", x0, y0, z0, x1, z1, T);
    if (kind === "gas") STATS.gasFired++; else STATS.thrown++;
    return s;
  }
  function gas(x, z, r) {
    const c = { x: x, z: z, r: r || 6, t: 0, ttl: 20, puffT: 0, air: CBZ.smokeBodies ? CBZ.smokeBodies.gas({ x: x, y: floorAt(x, z), z: z, r: r || 6, ttl: 20 }) : null };      // (air: a body of smoke one walks into)
    GAS.push(c);
    if (GAS.length > 8) GAS.shift();
    // every rig inside runs out of it, through the shared brain
    const B = CBZ.cityBrain;
    for (let mi = 0; mi < MOBS.length; mi++) for (let k = 0, M = MOBS[mi], A = M ? M.agents : []; k < A.length; k++) {
      const i = A[k];
      if (amob[i] < 0 || aside[i] !== 0) continue;
      const dx = ax[i] - x, dz = az[i] - z;
      if (dx * dx + dz * dz > (c.r + 2) * (c.r + 2)) continue;
      aact[i] = ACT.flee; atim[i] = 4 + h01(i, 9, 2) * 4;
      const ped = rigPed(i);
      if (ped && B && B.perform && !abod[i]) { try { B.perform(ped, "flee", { x: x, z: z, armed: false }); } catch (e) {} }
    }
    const m = nearestMob(x, z, 60);
    if (m) { m.pressure *= 0.85; m.anger = clamp(m.anger - 0.04, 0, 1); note(m, "gas", { at: { x: x, z: z } }); }
    return c;
  }
  function tickShots(dt) {
    for (let k = SHOTS.length - 1; k >= 0; k--) {
      const s = SHOTS[k];
      if (!s.alive) { SHOTS.splice(k, 1); continue; }
      s.t += dt; if (s.t < 0) continue;                    // (it is in his hand yet)
      if (s.kind === "gas" && (s.pf = (s.pf || 0) - dt) <= 0 && CBZ.cityCrashSmoke) { s.pf = 0.09; try { CBZ.cityCrashSmoke(s.x, s.y, s.z, { count: 1, scale: 0.55, low: true }); } catch (e) {} }
      s.x += s.vx * dt; s.z += s.vz * dt; s.vy -= 9.8 * dt; s.y += s.vy * dt;
      if (s.t >= s.T) {
        s.alive = false;
        if (s.kind === "gas") gas(s.x, s.z, 6.5);
        else landed(s);
      }
    }
  }
  function tickGas(dt) {
    for (let k = GAS.length - 1; k >= 0; k--) {
      const c = GAS[k];
      c.t += dt; c.puffT -= dt;
      if (c.t > c.ttl) { GAS.splice(k, 1); continue; }
      if (!c.air && c.puffT <= 0 && CBZ.cityCrashSmoke) {
        c.puffT = (DEVICE === "phone" ? 0.55 : 0.28) * (c.t > c.ttl - 5 ? 2.2 : 1);
        const P = player();
        if (!P || Math.hypot(P.x - c.x, P.z - c.z) < 220) {
          try { CBZ.cityCrashSmoke(c.x, floorAt(c.x, c.z) + 0.05, c.z, { count: 1, scale: 1.1 + Math.min(0.9, c.t * 0.12), low: true }); } catch (e) {}
        }
      }
    }
  }
  function inGas(x, z) {
    for (let k = 0; k < GAS.length; k++) { const c = GAS[k], dx = x - c.x, dz = z - c.z, r = c.r * (0.7 + Math.min(0.6, c.t * 0.08)); if (dx * dx + dz * dz < r * r) return c; }
    return null;
  }

  // ---------------------------------------------------------------- the step
  // the contact hash: per mob, a grid over the mob's own bounds
  let GH = new Int32Array(4096), GN = new Int32Array(CAP);
  // All neighbors see the same positions for a solve, including the ones
  // whose turn happens to come last in the array.
  const contactX = new Float32Array(CAP), contactZ = new Float32Array(CAP);
  function nearestMob(x, z, r) {
    let best = null, bd = (r || 1e9) * (r || 1e9);
    for (let i = 0; i < MOBS.length; i++) { const m = MOBS[i]; if (!m || m.gone) continue; const dx = m.centroid.x - x, dz = m.centroid.z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = m; } }
    return best;
  }
  function headAdvance(m, dt) {
    if (!m.route || m.stage === "rally" || m.stage === "disperse") return;
    if (m.ri >= m.route.length) return;
    const tgt = m.route[m.ri];
    const dx = tgt.x - m.head.x, dz = tgt.z - m.head.z, d = Math.hypot(dx, dz);
    // a crowd's head waits for its body: the column never stretches thin
    let lag = 0, cnt = 0;
    const px = m.dir.z, pz = -m.dir.x;
    for (let k = 0; k < m.agents.length && cnt < 24; k += 3) {
      const i = m.agents[k]; if (aside[i] !== 0 || aoz[i] > 3 || aact[i] === ACT.flee) continue;
      lag += Math.hypot(ax[i] - (m.head.x - m.dir.x * aoz[i] + px * aox[i]), az[i] - (m.head.z - m.dir.z * aoz[i] + pz * aox[i])); cnt++;
    }
    lag = cnt ? lag / cnt : 0;
    let v = m.speed * (lag > 5 ? 0.35 : lag > 3 ? 0.7 : 1);
    // a standing line stops the head at its front
    const L = m.line;
    if (L && !L.broken) {
      const s = lineSide(L, m.head.x, m.head.z);
      if (s < 1.6 && Math.abs(lineAlong(L, m.head.x, m.head.z)) < L.half + 3) {
        v = 0;
        if (m.stage === "march") setStage(m, "confront", { line: L.kind });
      }
    }
    if (d < 0.6) {
      if (tgt.door && m.stage === "breach") { forceDoor(m, tgt); }
      m.ri++;
      if (m.ri >= m.route.length && m.stage === "march") setStage(m, "arrived");
      return;
    }
    if (d > 0.01) {
      const ux = dx / d, uz = dz / d;
      m.dir.x += (ux - m.dir.x) * Math.min(1, dt * 1.5); m.dir.z += (uz - m.dir.z) * Math.min(1, dt * 1.5);
      const dl = Math.hypot(m.dir.x, m.dir.z) || 1; m.dir.x /= dl; m.dir.z /= dl;
      const stepv = Math.min(d, v * dt);
      m.head.x += ux * stepv; m.head.z += uz * stepv;
    }
  }
  const BROKEN = [];
  function mendDoors() { for (let i = 0; i < BROKEN.length; i++) { BROKEN[i].stay = false; BROKEN[i].hold = 1; } BROKEN.length = 0; }
  function forceDoor(m, at) {
    tell("door", m ? m.id : 0, at.x, at.z);
    // the shell doors near the breach point give
    if (CBZ.cityDoorsGet) {
      try {
        const D = CBZ.cityDoorsGet() || [];
        for (let k = 0; k < D.length; k++) { const dr = D[k]; if (dr && isFinite(dr.wx) && Math.hypot(dr.wx - at.x, dr.wz - at.z) < 9) {
          // BROKEN DOWN, SO IT STAYS OPEN. A hold of ten minutes was only until the next body
          // came through (city/buildings.js gives every passage 1.8 s): the door shut itself
          // again behind the first of them, and two men who had the President by the arms
          // stood in front of it. It is mended when somebody asks (mendDoors).
          dr.open = true; dr.hold = 600; if (!dr.stay) { dr.stay = true; BROKEN.push(dr); }
        } }
      } catch (e) {}
    }
    const U = CBZ.cityUnitDoors;
    if (U && U.at && U.setOpen) {
      try { const d = U.at(at.x, at.z, 6); if (d) { d.forced = true; U.setOpen(d, true, null); } } catch (e) {}
    }
    if (m && !m.doorForced) { m.doorForced = true; note(m, "door", { at: { x: at.x, z: at.z } }); }
  }
  /* THE BREACH IS A PLACE. The wall is still a wall: whoever is outside it goes
     to the opening the men were standing in, lines up, squeezes through it,
     and only then runs for where the crowd is going. */
  // and out again the way they came: nobody goes home through the wall
  function outOfGap(m, i, v) {
    const G = m.bar.gap, ox = G.out.x, oz = G.out.z, dx = ax[i] - G.x, dz = az[i] - G.z, out = dx * ox + dz * oz;
    if (out > 1.2) return v;
    const lat = dx * oz - dz * ox, to = (h01(i, 5, 7) - 0.5) * 2 * Math.max(0.5, G.half - 0.7);
    const d = Math.abs(lat) > G.half - 0.4 && out > -9 ? -2.6 : 4;
    atx[i] = G.x + ox * d + oz * to; atz[i] = G.z + oz * d - ox * to;
    return Math.max(v, m.flee ? SPD.flee : SPD.walk * 1.5);
  }
  // Sample the width of the opening twice a second, once for the entire
  // crowd. A packed passage or somebody on the ground diverts followers
  // toward an adjacent opening. Commit near the threshold to avoid weaving.
  function gateTraffic(m, dt) {
    if (!m.throng || !m.breached || !m.bar?.gap || m.stage === "disperse") return;
    m.scanIn = (m.scanIn || 0) - dt;
    if (m.scanIn > 0) return;
    m.scanIn = 0.5;
    const G = m.bar.gap, ox = G.out.x, oz = G.out.z, half = Math.max(0.5, G.half - 0.7);
    const flow = m.flow || (m.flow = new Float32Array(7));
    for (let j = 0; j < 7; j++) flow[j] *= 0.45;
    for (let k = 0; k < m.agents.length; k++) {
      const i = m.agents[k], dx = ax[i] - G.x, dz = az[i] - G.z;
      const d = dx * ox + dz * oz;
      if (d < -2 || d > 6) continue;
      const across = dx * oz - dz * ox;
      if (Math.abs(across) > half + 0.6) continue;
      const j = clamp(Math.floor((across / half + 1) * 3.5), 0, 6);
      flow[j] += S.kd[i] ? 4 : aside[i] || asp[i] < 0.35 ? 2 : 0.5;
    }
  }
  function throughGap(m, i, v) {
    const G = m.bar.gap, ox = G.out.x, oz = G.out.z, dx = ax[i] - G.x, dz = az[i] - G.z, out = dx * ox + dz * oz;
    if (out < -0.8) return v;
    const lat = dx * oz - dz * ox, half = Math.max(0.5, G.half - 0.7);
    let to = (h01(i, 5, 7) - 0.5) * 2 * half;
    if (m.throng) {
      // A breach is first visible to the leading rows. Less committed
      // spectators hold back, while friends enter from the same side.
      const eager = atmp[i] > 0.72 || (atrait[i] & TR_BRAVE) || arole[i] === ROLE.fighter;
      const wait = Math.max(0, out - 2) * 0.09 + (eager ? 0 : 0.4 + 3.6 * h01(afr[i], m.seed, 207));
      if (out > 1.2 && m.stage === "breach" && m.stageT < wait) {
        atx[i] = ax[i]; atz[i] = az[i]; return 0;
      }
      const preferred = clamp(lat * 0.56 + half * (h01(afr[i], m.seed, 206) - 0.5) * 0.75 + to * 0.19, -half, half);
      to = preferred;
      if (m.flow && out > 3) {
        const lane = Math.min(6, Math.floor((preferred / half + 1) * 3.5));
        const alt = lane + (h01(i, m.seed, 204) < 0.5 ? -1 : 1);
        if (alt >= 0 && alt <= 6 && m.flow[lane] > m.flow[alt] + 4) to = clamp(to + (alt - lane) * half / 3.5, -half, half);
      } else if (out <= 3) to = clamp(lat, -half, half);
    }
    const d = Math.abs(lat) > G.half - 0.4 && out < 14 ? 2.6 : -4;
    atx[i] = G.x + ox * d + oz * to; atz[i] = G.z + oz * d - ox * to;
    return Math.max(v, runs(i) * 0.85);
  }
  /* THE GROUND THEY HAVE WON, between the opening in the wall and the house: they
     run to the doors (near them, not into them: only the ones with a whole body
     go in, by the door, city/president_storm.js), a few deep, and stand on
     ground that is free. yard(id, {x0, x1, z0, z1, doors: [{x, z, ox, oz}]}): one
     look at what stands there, a cell a metre, kept as long as they do. */
  function yardOf(o) {
    const nx = Math.ceil(o.x1 - o.x0), nz = Math.ceil(o.z1 - o.z0); if (!(nx > 0 && nz > 0 && nx * nz < 90000)) return null;
    const occ = new Uint8Array(nx * nz), C = CBZ.colliders || [];
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      if (!c || c.maxX < o.x0 || c.minX > o.x1 || c.maxZ < o.z0 || c.minZ > o.z1 || (c.y1 != null && c.y1 < 0.45) || (c.y0 != null && c.y0 > 1.6)) continue;
      const a0 = Math.max(0, Math.floor(c.minX - o.x0)), a1 = Math.min(nx - 1, Math.floor(c.maxX - o.x0)), b0 = Math.max(0, Math.floor(c.minZ - o.z0)), b1 = Math.min(nz - 1, Math.floor(c.maxZ - o.z0));
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) occ[b * nx + a] = 1;
    }
    return { x0: o.x0, z0: o.z0, nx: nx, nz: nz, occ: occ, doors: o.doors || [] };
  }
  function yardHit(Y, x, z) { const a = Math.floor(x - Y.x0), b = Math.floor(z - Y.z0); return a >= 0 && b >= 0 && a < Y.nx && b < Y.nz && Y.occ[b * Y.nx + a] === 1; }
  function yardSpot(m, i) {
    const Y = m.yard, n = Math.max(1, m.agents.length), D = Y.doors[Y.doors.length > 1 && h01(i, 3, 7) < (Y.doors[1].w != null ? Y.doors[1].w : 0.4) ? 1 : 0], R = 7 + Math.sqrt(n) * 0.62;
    /* THEY DO NOT COME TO A STOP IN A ROW: each has a place he makes for, and a few seconds after he is there another (some look
       for a way in, some have only run along), and they stream past and round whoever stands in the way */
    const go = Math.floor((m.stageT + h01(i, 2, 152) * 30) / (5 + 9 * h01(i, 3, 152))) * 17;
    for (let t = go; t < go + 4; t++) {
      const a = (h01(i, 4 + t, 7) - 0.5) * 2.5, r = 3.4 + Math.sqrt(h01(i, 9 + t, 7)) * R, c = Math.cos(a), s = Math.sin(a);
      atx[i] = D.x + (D.ox * c - D.oz * s) * r; atz[i] = D.z + (D.oz * c + D.ox * s) * r;
      if (!yardHit(Y, atx[i], atz[i])) break;
    }
    const wx = atx[i] - ax[i], wz = atz[i] - az[i];
    return wx * wx + wz * wz > 20 ? runs(i) * (m.stageT < 25 ? 0.95 : 0.6) : SPD.walk;
  }
  /* TWO CROWDS THAT WANT THE OPPOSITE (owner, 2026-12-22: "rival crowds can
     massively fight"). They see each other down the street and turn to it, shout
     across, things fly; each one's anger feeds on the other's. When one of them has
     had enough of it they go for each other: the front ranks run in, and where the
     two meet there is a front, a line that lies where the two are equally strong
     and moves when they are not. Along it people hit each other, near you with
     whole bodies (the street's own fists, city/peds.js), further off as the crowd
     is drawn. Every so often somebody goes down. A crowd that is losing (too many
     of its own on the ground, too many of the others, pushed back) loses its nerve
     and runs, and the other one has the street.
       a, b   the two; n: from a to b; x, z: the middle of the front             */
  const CLASH = [];
  const FACE_GAP = 40, WARM = 14, HITS = 0.011;       // m between them; s of shouting first; people down a second for each one hitting
  function foeOf(m) { const c = m.clash; return c ? (c.a === m ? c.b : c.a) : null; }
  function freeToFight(m) { return m && !m.gone && !m.breached && m.stage !== "disperse" && m.stage !== "breach" && m.stage !== "inside" && !m.coarse && m.agents.length > 20; }
  function gapOf(a, b) { return Math.hypot(a.centroid.x - b.centroid.x, a.centroid.z - b.centroid.z) - a.knotR - b.knotR; }
  let clashScan = 0;
  function tickClashes(dt) {
    if ((clashScan -= dt) <= 0) {
      clashScan = 1;
      for (let i = 0; i < MOBS.length; i++) for (let j = i + 1; j < MOBS.length; j++) {
        const a = MOBS[i], b = MOBS[j];
        if (!freeToFight(a) || !freeToFight(b) || a.support === b.support || a.clash || b.clash || gapOf(a, b) > FACE_GAP) continue;
        const c = { a: a, b: b, t: 0, on: false, x: 0, z: 0, nx: 0, nz: 1, half: 8, lossA: 0, lossB: 0, thrA: 1, thrB: 2, down: 0 };
        a.clash = b.clash = c; CLASH.push(c); front(c);
        for (const m of [a, b]) { m.foeN = 0; m.heart = m.was ? m.was.heart : 0.35 + 0.65 * m.anger; m.men0 = m.was ? m.was.men0 : m.agents.length; }
        if (a.was && b.was) { c.on = a.was.on; c.t = a.was.ct; } a.was = b.was = null;
        note(a, "facing", { foe: b.id });
      }
    }
    for (let k = CLASH.length - 1; k >= 0; k--) {
      const c = CLASH[k], a = c.a, b = c.b;
      if (!freeToFight(a) || !freeToFight(b) || (!c.on && !(a.scareT > 0) && !(b.scareT > 0) && gapOf(a, b) > FACE_GAP + 25)) { endClash(c, null); CLASH.splice(k, 1); continue; }
      c.t += dt;
      const W = wallOf(c);
      if (W) { standBetween(c, W, dt); continue; }
      if (c.wall) { c.wall = null; a.siege = b.siege = false; }
      for (const m of [a, b]) { if (m.anger < 0.86) { if (m.top != null) m.jolt = Math.min(0.4, m.jolt + (m.itch + JOLT_FADE) * dt); else m.anger = Math.min(0.86, m.anger + 0.004 * dt); } }
      if (!c.on) {
        c.thrA -= dt; c.thrB -= dt;
        if (c.thrA <= 0) { c.thrA = 0.35 + h01(stepN, 1, 3) * 1.1; throwAcross(a, b); } if (c.thrB <= 0) { c.thrB = 0.35 + h01(stepN, 2, 3) * 1.1; throwAcross(b, a); }
        // (not while the second of them is still coming up the street: the first thirty of eleven thousand went for the other crowd by themselves, and it
        // was over before anybody saw it. Two crowds, then the fight; and what each has to lose is counted from there: of two crowds of a size either can win)
        if (!a.far && c.t > WARM && a.t > (a.waitT || 0) && b.t > (b.waitT || 0) && (a.mood >= 2 || b.mood >= 2) && a.size > a.total * 0.7 && b.size > b.total * 0.7 && !(a.scareT > 0) && !(b.scareT > 0)) {
          c.on = true; c.t = 0; front(c); for (const m of [a, b]) { m.men0 = m.agents.length; m.heart = Math.max(m.heart, 0.35 + 0.65 * m.anger) * (0.86 + 0.28 * h01(m.seed, 7, 99)); } note(a.support ? b : a, "clash", { foe: (a.support ? a : b).id });
          if (CBZ.cityPanicRaise) { try { CBZ.cityPanicRaise(c.x, c.z, 1.2); } catch (e) {} }
        }
        continue;
      }
      if ((c.rankT -= dt) <= 0) { c.rankT = 5; ranks(a, c); ranks(b, c); }
      // who is stronger along the front now: the people in it and how much they mean it, and how many stand behind them
      c.na = a.foeN; c.nb = b.foeN;
      const pa = a.foeN * (0.6 + 0.5 * a.anger) * (1 + Math.min(0.8, a.agents.length / Math.max(60, b.agents.length) * 0.25)), pb = b.foeN * (0.6 + 0.5 * b.anger) * (1 + Math.min(0.8, b.agents.length / Math.max(60, a.agents.length) * 0.25)), sum = pa + pb;
      if (sum > 4) { const v = clamp((pa - pb) / sum, -1, 1); c.x += c.nx * v * 0.7 * dt; c.z += c.nz * v * 0.7 * dt; c.v = v; }
      c.lossA += b.foeN * HITS * (0.6 + 0.6 * b.anger) * dt; c.lossB += a.foeN * HITS * (0.6 + 0.6 * a.anger) * dt;
      while (c.lossA >= 1) { c.lossA--; felled(a, c); } while (c.lossB >= 1) { c.lossB--; felled(b, c); }
      // pushed back, and looking at a street full of the others with nobody behind you
      const odds = b.total / Math.max(1, a.total);
      a.heart -= dt * (0.0012 + 0.012 * Math.max(0, -(c.v || 0) - 0.12) + 0.003 * clamp(odds - 1.6, 0, 3)); b.heart -= dt * (0.0012 + 0.012 * Math.max(0, (c.v || 0) - 0.12) + 0.003 * clamp(1 / odds - 1.6, 0, 3));
      if (c.t > 6 && !a.far) { const lost = a.heart < 0.15 ? a : b.heart < 0.15 ? b : c.t > 150 ? (a.heart < b.heart ? a : b) : null; if (lost) { endClash(c, lost); CLASH.splice(k, 1); continue; } }
      rigFights(c);
    }
    for (let i = 0; i < MOBS.length; i++) if (MOBS[i]) { MOBS[i].foeN = 0; MOBS[i].foeL.length = 0; }        // (counted again by this step's bodies)
  }
  function front(c) {
    const a = c.a, b = c.b, dx = b.centroid.x - a.centroid.x, dz = b.centroid.z - a.centroid.z, d = Math.hypot(dx, dz) || 1;
    c.nx = dx / d; c.nz = dz / d; const s = clamp((d + a.knotR - b.knotR) / 2, 1, d - 1); c.x = a.centroid.x + c.nx * s; c.z = a.centroid.z + c.nz * s;
    let wide = 60;
    for (const m of [a, b]) { const s1 = m === a ? 1 : -1, nx = c.nx * s1, nz = c.nz * s1; let w = 3; for (let k = 0; k < m.agents.length; k += 2) { const i = m.agents[k]; if (aside[i] === 0) w = Math.max(w, Math.abs((arx[i] - m.kc.x) * nz - (arz[i] - m.kc.z) * nx)); } wide = Math.min(wide, w); }
    c.half = clamp(wide * 1.05, 5, 34);
    c.rankT = 0;
  }
  /* WHO STANDS WHERE IN IT. A crowd is round and a front is straight: whoever is
     nearest the others goes into the first rank until it is full, then the second
     one, each on the side he comes from. Told again every few seconds, so the man
     behind steps into the place of the one who went down. */
  const RANK = 0.78, _rk = [];
  function ranks(m, c) {
    const s = c.a === m ? 1 : -1, nx = c.nx * s, nz = c.nz * s, per = Math.max(4, Math.floor(c.half * 2 / RANK)), L = _rk; L.length = 0;
    let lead = -1e9;
    for (let k = 0; k < m.agents.length; k++) { const i = m.agents[k]; if (aside[i] !== 0) continue; acb[i] = -1; if (agone[i] || aact[i] === ACT.flee || aact[i] === ACT.leave) continue; const v = c.on && c.t > 3 ? (ax[i] - c.x) * nx + (az[i] - c.z) * nz : (arx[i] - m.kc.x) * nx + (arz[i] - m.kc.z) * nz; acu[i] = v; if (v > lead) lead = v; L.push(i); }
    // (of a crowd that has a gate to stand at, only the near side has come for them)
    const all = L.length, foe = m === c.a ? c.b : c.a; L.sort(function (p, q) { return acu[q] - acu[p]; });
    const n = m.bar ? Math.min(all, Math.max(per * 4, Math.min(all * 0.5, foe.agents.length * 1.6))) : all;
    // (only the first rows are close to a line: behind them it is a crowd again, looser and narrower the further back, with a ragged edge)
    for (let r = 0, at = 0; at < n; r++) {
      const w = Math.max(4, Math.round(per * Math.max(0.35, (r < 3 ? 1 : 1.04 - 0.028 * r) + (h01(r, m.seed, 99) - 0.5) * 0.22))), loose = Math.min(1, r / 9), row = L.slice(at, Math.min(n, at + w)); at += w; row.sort(function (p, q) { return (ax[p] * nz - az[p] * nx) - (ax[q] * nz - az[q] * nx); });
      for (let k = 0; k < row.length; k++) { acu[row[k]] = (k - (row.length - 1) / 2) * RANK + (h01(row[k], 3, 98) - 0.5) * (0.3 + 1.5 * loose); acb[row[k]] = r * (0.82 + 0.1 * loose) + h01(row[k], 4, 98) * (0.25 + 1.6 * loose); }
    }
  }
  // the officers between the two of them: a line, once six of them stand in it, and then for as long as anybody does
  function wallOf(c) {
    for (let k = 0; k < LINES.length; k++) {
      const L = LINES[k]; if (!L.apart || L.broken || (L.mob !== c.a.id && L.mob !== c.b.id) || Math.hypot(L.cx - c.x, L.cz - c.z) > c.half + 18) continue;
      const n = thereOf(L); if (n >= 6) L.formed = true; if (L.formed && n) return L;
    }
    return null;
  }
  function keptApart(c) { return !!wallOf(c); }
  /* THEY STAND BETWEEN THEM, two ranks back to back. Whether that is the end of it is a matter of numbers: officers enough for the
     two crowds, and it goes out of them, a minute at a time; too few, and they only take longer to get hot, come up to the shields
     from either side and lean on them. From there it is struggle()'s, like at any line. */
  function standBetween(c, W, dt) {
    const a = c.a, b = c.b, wide = Math.min(c.half * 2, W.half * 2.4), hold = Math.max(1, menOf(W) * MAN); c.wall = W;      // (they come round the ends of it too)
    if (c.on) { c.on = false; note(a.support ? b : a, "apart", { foe: (a.support ? a : b).id }); for (const m of [a, b]) for (let i = 0; i < m.agents.length; i++) if (aact[m.agents[i]] === ACT.fight) aact[m.agents[i]] = 0; }
    c.t = Math.min(c.t, WARM * 0.4);
    // (they are pulled off each other one after the other: a hundred private fist fights went on for good, with the officers standing in the middle of them)
    if ((c.partT = (c.partT || 0) - dt) <= 0) { c.partT = 0.5; pulledOff(c, 0.35); }
    // (thousands of them are a longer front than the few dozen who stand for them here)
    const shove = function (m, n, anger) { return shoveOf(m, wide, n, anger) * clamp(1 + 0.42 * Math.log2(m.size / 1200), 0.8, 2.4); };
    let could = 0; for (const m of [a, b]) could += shove(m, m.agents.length, Math.max(m.anger, 0.72));
    const many_ = c.many = could / hold;
    for (const m of [a, b]) {
      m.heart = Math.max(m.heart, 0.5);
      // (a wall of shields that is enough takes it out of them; one they can see over only slows it down)
      const k = clamp((many_ - 0.2) / 0.55, 0, 1.8), d = many_ > 0.42 ? m.itch * k + JOLT_FADE + (m.siege ? 0.0022 : 0) : -0.004;
      if (m.top != null) m.jolt = clamp(m.jolt + d * dt, -0.2, 0.45); else m.anger = clamp(m.anger + d * dt, 0.35, 0.9);
      const go = m.mood >= 2 && !(m.scareT > 0) && !(m.lull > 0) && m.t > (m.waitT || 0) && m.stage !== "disperse";
      if (go !== !!m.siege) { m.siege = go; c.rankT = 0; if (go && !m.pressed) { m.pressed = true; note(m, "press", { foe: (m === a ? b : a).id }); } }
    }
    if (!a.siege && !b.siege) return;
    if ((c.rankT -= dt) <= 0) { c.rankT = 5; for (const m of [a, b]) if (m.siege) ranks(m, c); }
    let push = 0; for (const m of [a, b]) if (m.siege) push += shove(m, m.wallN || 0, m.anger);
    const own = W.mob === a.id ? a : b; struggle(own, push / hold, W, dt, own === a ? b : a);
  }
  /* between(id, {n, spawnAt}): officers go in between this crowd and the other
     one, along the front if they are at it already, half way if not. */
  function between(id, o) {
    const m = mobById(id), c = m && m.clash; if (!c) return null;
    if (LINES.some(function (L) { return L.apart && !L.broken && (L.mob === c.a.id || L.mob === c.b.id); })) return null;
    const own = c.a;
    if (!c.on) front(c);
    const s = own === c.a ? -1 : 1, lid = line(own.id, { at: { x: c.x, z: c.z }, face: Math.atan2(c.nx * s, c.nz * s), width: Math.min(30, c.half * 1.7), n: (o && o.n) || 14, kind: "police", shields: true, gas: 0, spawnAt: o && o.spawnAt, retreat: o && o.spawnAt, apart: true });
    return lid;
  }
  // how far from the middle of the line between them this crowd's front row stands (the line has two ranks: the second is on the others' side)
  const faceAt = (W, m) => W.mob === m.id ? 0.9 : 2.0;
  function clashSpot(m, i) {
    const c = m.clash, s = c.a === m ? 1 : -1, nx = c.nx * s, nz = c.nz * s, back = acb[i]; if (back < 0) return null;
    /* THE FRONT IS NOT A LINE OF POSTS: every few metres of it a handful goes in together, gets a few steps into the others,
       and falls back when it meets enough of them (the wave of that stretch); behind them they close up after it */
    const part = Math.floor((acu[i] + 200) / 4.5), w = Math.sin(m.t * (0.9 + 0.5 * h01(part, m.seed, 131)) + h01(part, m.seed, 132) * 6.28), lunge = back < 4.5 ? (w > 0.2 ? (w - 0.2) * 2.6 : w * 1.1) * (1 - back / 5.5) : 0;
    const surge = back < 2.6 ? Math.sin(m.t * 1.9 + acu[i] * 0.7) * 0.35 : 0, W = c.on ? null : c.wall;
    // (with officers in the middle of it they are up against the shields, packed, and nobody gets any further)
    const d = W ? faceAt(W, m) + 0.05 + back * 0.85 - surge * 0.4 : 0.45 + back - surge - lunge, ox = W ? W.cx : c.x, oz = W ? W.cz : c.z;
    atx[i] = ox - nx * d + nz * acu[i]; atz[i] = oz - nz * d - nx * acu[i];
    const ex = atx[i] - ax[i], ez = atz[i] - az[i];
    return ex * ex + ez * ez > 9 ? (back < 8 ? 3.8 : 2.2) : SPD.walk * 1.2;
  }
  // at the front: his fists are up, and he faces whoever is there
  function inClash(m, i) {
    const c = m.clash, s = c.a === m ? 1 : -1, d = ((c.x - ax[i]) * c.nx + (c.z - az[i]) * c.nz) * s;
    if (d > 1.9 || d < -2.6 || Math.abs((ax[i] - c.x) * c.nz - (az[i] - c.z) * c.nx) > c.half + 3) return;
    m.foeN++; if (m.foeL.length < 80) m.foeL.push(i);
    if (arig[i] < 0 && h01(i, stepN, 133) < 0.0016 && ST.knock) { if (ST.knock(i, { fromX: ax[i] + c.nx * s, fromZ: az[i] + c.nz * s, lie: 0.3 + 2 * h01(i, stepN, 134) }) && h01(i, stepN, 150) < 0.8) onto(m, i); return; }      // (one goes down, and gets up again)
    if (aact[i] === 0 || aact[i] === ACT.push) { if (h01(i, stepN, 91) < 0.12) { aact[i] = ACT.fight; atim[i] = 0.9 + h01(i, stepN, 92) * 0.8; } }
    ahd[i] = Math.atan2(c.nx * s, c.nz * s);
  }
  /* ON THE GROUND. As often as not one of the others is on top of him: on his knees over him with both fists, till somebody of
     his own has him off (or he has had enough of it). Three people, each a row of the store: pin (the one on top), who lies
     there, and pull (his friend). */
  function onto(m, v) {
    const o = foeOf(m), T = ST.clock(); if (!o) return; const near = function (q, x, z, r, no) { let b = -1, bd = r * r; for (let k = 0; k < q.foeL.length; k++) { const i = q.foeL[k]; if (i === no || amob[i] !== q.slot || arig[i] >= 0 || S.kd[i] || (aact[i] !== 0 && aact[i] !== ACT.fight)) continue; const d = (ax[i] - x) * (ax[i] - x) + (az[i] - z) * (az[i] - z); if (d < bd) { bd = d; b = i; } } return b; };
    const a = near(o, ax[v], az[v], 3, -1); if (a < 0) return;
    aact[a] = ACT.pin; awho[a] = v; atim[a] = 3 + 4 * h01(v, stepN, 151); ahs[a] = 0; S.nextT[v] = T + atim[a] + 1.5;
    const h = h01(v, stepN, 152) < 0.8 ? near(m, ax[v], az[v], 6, v) : -1; if (h >= 0) { aact[h] = ACT.pull; awho[h] = a; atim[h] = 2 + 2.5 * h01(h, stepN, 153); ahs[h] = 0; }
  }
  // the pace he has in it (0: he is on the spot; -1: it is over)
  function over(i) { aact[i] = 0; awho[i] = -1; ahs[i] = 0; return -1; }
  function grapple(i, dt) {
    const v = awho[i], T = ST.clock();
    if (v < 0 || S.life[v] !== ST.ALIVE || arig[i] >= 0) return over(i);
    if (aact[i] === ACT.pin) {
      if (!S.kd[v] || S.kd[v] === 2 || atim[i] <= 0) { if (S.kd[v] === 1) S.nextT[v] = Math.min(S.nextT[v], T + 0.8); return over(i); }
      // over his hips: he lies with his head the way he fell
      const back = S.clip[v] === CL.fallBack ? -1 : 1, hx = Math.sin(S.yaw[v]) * back, hz = Math.cos(S.yaw[v]) * back, px = S.x[v] + hx * 0.55, pz = S.z[v] + hz * 0.55, d = Math.hypot(px - ax[i], pz - az[i]);
      atx[i] = px; atz[i] = pz; if (d > 0.35 && !ahs[i]) return 3.2;
      if (!ahs[i]) { ahs[i] = 1; aonce[i] = T; } atx[i] = ax[i]; atz[i] = az[i]; ahd[i] = Math.atan2(hx, hz); return 0;
    }
    // the friend: both hands on the one who kneels there, and he goes over sideways
    if (aact[v] !== ACT.pin || !ahs[v]) { if (aact[v] !== ACT.pin || atim[i] < -4) return over(i); }
    const dx = ax[v] - ax[i], dz = az[v] - az[i], d = Math.hypot(dx, dz) || 1; ahd[i] = Math.atan2(dx, dz);
    if (d > 0.85) { atx[i] = ax[v] - dx / d * 0.7; atz[i] = az[v] - dz / d * 0.7; return 3.6; }
    atx[i] = ax[i]; atz[i] = az[i];
    if (!ahs[i]) { ahs[i] = 1; atim[i] = 0.7 + h01(i, stepN, 154); }
    if (atim[i] <= 0) { const w = awho[v]; aact[v] = 0; awho[v] = -1; ahs[v] = 0; ST.knock(v, { fromX: ax[i], fromZ: az[i], lie: 0.2 + h01(v, stepN, 155) }); if (w >= 0 && S.kd[w] === 1) S.nextT[w] = Math.min(S.nextT[w], T + 0.6); return over(i); }
    return 0;
  }
  function felled(m, c) {
    m.heart -= 0.9 / Math.max(30, Math.min(m.men0, 420)); c.down++; m.felled = (m.felled | 0) + 1;
    if (!m.foeL.length) return;
    const i = m.foeL[(h01(stepN, c.down, 93) * m.foeL.length) | 0]; if (amob[i] !== m.slot || aact[i] === ACT.flee) return;
    if (arig[i] >= 0) return;                                  // (a whole body falls when somebody hits it down)
    const s = c.a === m ? 1 : -1; ST.hurt(i, "violence", { fromX: ax[i] + c.nx * s, fromZ: az[i] + c.nz * s, by: "crowd" });
  }
  // near you they are people: each looks for one of the others within reach and goes for him
  function rigFights(c) {
    if (stepN % 5) return;
    for (let k = 0; k < RIGS.length; k++) {
      const R = RIGS[k], p = R && R.ped; if (!p || R.cop || p.dead || p.ko > 0) continue;
      const m = MOBS[amob[R.i]]; if (!m || m.clash !== c || p.state === "flee" || aact[R.i] === ACT.flee || roadRole[R.i]) continue;
      if (p.rage && (p.rage.dead || p.rage.ko > 0 || !p._clash || Math.hypot(p.rage.pos.x - p.pos.x, p.rage.pos.z - p.pos.z) > 7)) { if (p._clash) { p.rage = null; p._clash = false; if (p.state === "fight") p.state = "walk"; } }
      if (p.rage) continue;
      let best = null, bd = 4.5;
      for (let j = 0; j < RIGS.length; j++) { const Q = RIGS[j], q = Q && Q.ped; if (!q || Q.cop || q.dead || q.ko > 0) continue; const o = MOBS[amob[Q.i]]; if (!o || o === m || o.clash !== c) continue; const d = Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) + (q.rage && q.rage !== p ? 1.2 : 0); if (d < bd) { bd = d; best = q; } }
      if (best) { if (p._pubProp || p._mobShield) dropHeldProp(p, null); p.rage = best; p.state = "fight"; p._clash = true; if (p.target && p.target.set) p.target.set(best.pos.x, 0, best.pos.z); }
    }
  }
  function throwAcross(m, o) {
    const c = m.clash, s = c.a === m ? 1 : -1; let i = -1, bd = 1e9; if (m.anger < 0.48) return;          // (for the time being they only yell)
    for (let t = 0; t < 14; t++) { const j = m.agents[(h01(stepN, t, 94) * m.agents.length) | 0]; if (j == null || aside[j] !== 0 || aact[j] !== 0) continue; const d = (c.x - ax[j]) * c.nx * s + (c.z - az[j]) * c.nz * s; if (d < bd) { bd = d; i = j; } }
    const q = o.agents[(h01(stepN, 5, 95) * o.agents.length) | 0]; if (i < 0 || q == null || Math.hypot(ax[q] - ax[i], az[q] - az[i]) > 34) return;
    aact[i] = ACT.throw; atim[i] = 0.8; aonce[i] = ST.clock(); lob(ax[i], ay[i] + 1.9, az[i], ax[q], az[q], h01(stepN, 6, 95) < 0.6 ? "bottle" : "rock", 1.2).t = -LET_GO;
  }
  function foeNear(m, i) { const o = foeOf(m); if (!o || !o.agents.length) return -1; let b = -1, bd = 30 * 30; for (let t = 0; t < 12; t++) { const j = o.agents[(h01(i, stepN + t, 138) * o.agents.length) | 0]; if (amob[j] !== o.slot) continue; const d = (ax[j] - ax[i]) * (ax[j] - ax[i]) + (az[j] - az[i]) * (az[j] - az[i]); if (d < bd) { bd = d; b = j; } } return b; }
  // who has one of the others by the collar lets go of him: so many of them at a time (share), or all
  function pulledOff(c, share) {
    for (let k = 0; k < RIGS.length; k++) {
      const R = RIGS[k], p = R && R.ped; if (!p || R.cop || p._take || p._gunOn) continue; const s = amob[R.i]; if (s !== c.a.slot && s !== c.b.slot) continue;
      if (!p._clash && !(p.rage && p.rage._mob && p.rage._mob !== p._mob && p.rage.kind !== "cop") || share < 1 && h01(R.i, stepN, 186) > share) continue;
      p._clash = false; p.rage = null; if (p.state === "fight" || p.state === "confront") p.state = "walk";
    }
  }
  // lost: the crowd that runs (null: something else ended it)
  function endClash(c, lost) {
    for (const m of [c.a, c.b]) { m.clash = null; m.siege = false; if (m.foeL) m.foeL.length = 0; }
    pulledOff(c, 1);
    for (const L of LINES) if (L.apart && !L.broken && (L.mob === c.a.id || L.mob === c.b.id)) withdraw(L);      // (there is nobody left to keep apart)
    if (!lost) return;
    const won = lost === c.a ? c.b : c.a;
    note(lost, "routed", { by: won.id, down: c.down }); won.jolt = clamp(won.jolt * 0.5 + 0.08, -0.6, 0.5);      // (it has gone out of them a little, and they have the street)
    won.won = (won.won | 0) + 1;
    for (let k = 0; k < won.agents.length; k++) { const i = won.agents[k]; if (aside[i] === 0 && aact[i] === 0 && h01(i, stepN, 96) < 0.5) { aact[i] = ACT.cheer; atim[i] = 2 + h01(i, k, 3) * 2; } }
    disperse(lost.id, true, { x: c.x, z: c.z });
  }
  /* WHERE IT HAPPENED (city/law.js cityDreadAt: every blast and wreck of the last minutes, one memory for the whole city). Asked
     twice a second at five places of a crowd, not by each of them. Nobody goes back and stands among the dead: whoever's place
     is in there stands at its edge while it lasts; a line of officers goes down behind its shields when it is fresh, and holds. */
  const _dr = { x: 0, z: 0, r: 0, age: 0, kind: "" };
  function dreads(m, dt) {
    if (!CBZ.cityDreadAt || (m.dreadT = (m.dreadT || 0) - dt) > 0) return; m.dreadT = 0.5; const D = m.dread || (m.dread = []); D.length = 0; const R = m.knotR * 0.6;
    for (const q of [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]]) { const x = m.at.x + m.kc.x + q[0], z = m.at.z + m.kc.z + q[1]; if (!CBZ.cityDreadAt(x, z, _dr) || _dr.kind === "wreck") continue; if (!D.some(function (k) { return Math.abs(k.x - _dr.x) < 2 && Math.abs(k.z - _dr.z) < 2; })) D.push({ x: _dr.x, z: _dr.z, r: Math.min(24, _dr.r * 0.5), age: _dr.age }); }
    for (const L of LINES) if (L.mob === m.id && !L.broken) for (const q of D) if (q.age < 1.2 && L.duckAt !== q.x) {
      L.duckAt = q.x; for (const o of L.officers) if (amob[o] === m.slot && aact[o] === 0) { const d = Math.hypot(ax[o] - q.x, az[o] - q.z); if (d > 60) continue; const secs = 1.2 + 2.2 * h01(o, 5, 161) + (60 - d) * 0.02, p = arig[o] >= 0 ? rigPed(o) : null; if (p) p.poseCower = Math.max(p.poseCower || 0, secs); else { aact[o] = ACT.cover; atim[o] = secs; } }
    }
  }
  function shun(m, i) {
    const D = m.dread; if (!D || !D.length) return;
    for (const q of D) { const dx = atx[i] - q.x, dz = atz[i] - q.z, d = Math.hypot(dx, dz); if (d > q.r) continue; const a = d > 0.5 ? Math.atan2(dx, dz) : h01(i, 6, 161) * 6.283, r = q.r + 0.5 + 9 * h01(i, 7, 161) * (1 - d / q.r); atx[i] = q.x + Math.sin(a) * r; atz[i] = q.z + Math.cos(a) * r; }
  }
  // the goal, then the perimeter: a goal on secured ground becomes the nearest
  // point outside it, and a crowd going home walks AWAY from the fence
  function desired(m, i) {
    const v = goal(m, i);
    if (aside[i] === 0 && m.breached && m.bar && m.bar.gap) return m.stage === "disperse" ? outOfGap(m, i, v) : throughGap(m, i, v);
    if (aside[i] === 0 && walled(m)) {
      const out = (m.stage === "disperse" || agone[i]) && CBZ.perimeter.outward ? CBZ.perimeter.outward(atx[i], atz[i]) : null;
      if (out) { atx[i] = ax[i] + out.x * 30; atz[i] = az[i] + out.z * 30; }
      const q = CBZ.perimeter.clampOut(atx[i], atz[i], _KO);
      atx[i] = q.x; atz[i] = q.z;
    }
    return v;
  }
  function goal(m, i) {
    if (aside[i] === 1) {
      // an officer: his slot on the line, or the way back
      const L = lineOf(i);
      if (!L) { atx[i] = ax[i]; atz[i] = az[i]; return SPD.police; }
      if ((L.broken || aout[i]) && L.retreat) { atx[i] = L.retreat.x + (h01(i, 1, 9) - 0.5) * 6; atz[i] = L.retreat.z + (h01(i, 2, 9) - 0.5) * 6; return SPD.run; }
      atx[i] = L.cx + L.tx * aox[i] - L.nx * aoz[i]; atz[i] = L.cz + L.tz * aox[i] - L.nz * aoz[i];
      if (L.advance > 0) return Math.max(SPD.police, L.advance * 1.5);
      const wx = atx[i] - ax[i], wz = atz[i] - az[i];
      return wx * wx + wz * wz > 64 ? 2.9 : SPD.police;          // called out: they come at a run and form up at a walk
    }
    if (m.stage === "disperse" || agone[i]) {
      // home is away from the centre, and away from whatever broke it up
      let dx = ax[i] - m.centroid.x, dz = az[i] - m.centroid.z, d = Math.hypot(dx, dz) || 1;
      dx /= d; dz /= d;
      if (m.fleeFrom) {
        let ex = ax[i] - m.fleeFrom.x, ez = az[i] - m.fleeFrom.z; const e = Math.hypot(ex, ez) || 1;
        dx = dx * 0.4 + ex / e * 0.6; dz = dz * 0.4 + ez / e * 0.6; d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      }
      atx[i] = ax[i] + dx * 30; atz[i] = az[i] + dz * 30;
      return m.flee && m.stage === "disperse" ? SPD.flee : SPD.walk * 1.2;
    }
    if (aact[i] === ACT.ring && m.fight) {
      // round the fight: their own side of it, a few metres off, looking in
      let dx = ax[i] - m.fight.x, dz = az[i] - m.fight.z; const d = Math.hypot(dx, dz) || 1;
      if (m.him && m.him.guard && m.him.dir != null) {
        // between him and them, shoulder to shoulder, and the rest of them round his back
        const w = m.him.dir + (h01(i, 7, 3) < 0.75 ? (h01(i, 8, 3) - 0.5) * 2.4 : Math.PI + (h01(i, 8, 3) - 0.5) * 3), q = 1.5 + h01(i, 9, 3) * 1.3;
        atx[i] = m.fight.x + Math.sin(w) * q; atz[i] = m.fight.z + Math.cos(w) * q;
        return d > 5 ? SPD.run : SPD.walk * 1.4;
      }
      const r = (m.him ? 1.5 + h01(i, 7, 3) * 3.6 : 2.8 + h01(i, 7, 3) * 3.2) + (m.ram && m.ram.out ? 1.6 : 0);      // (there is a car in the middle of it)
      atx[i] = m.fight.x + dx / d * r; atz[i] = m.fight.z + dz / d * r;
      return SPD.walk;
    }
    if (m.clash && (m.clash.on || m.siege) && aact[i] !== ACT.leave) { const v = clashSpot(m, i); if (v != null) return v; }
    if (m.stage === "rally" || (m.bar && m.stage === "confront") || (m.hold && m.stage !== "breach")) {
      // a knot behind the muster point, facing what they came for; angry, it
      // packs up against what is in front of it and leans, in waves
      let gx = arx[i], gz = arz[i];
      if (m.press > 0 || m.give > 0 || m.back > 0) {
        const fx = Math.sin(m.face), fz = Math.cos(m.face), dep = gx * fx + gz * fz;      // (dep: how far back he stands, negative)
        /* PACKED AND PUSHED: they close up to half the room each had, and what goes through them is not each one's own swaying: a
           wave from the back to the front, five metres a second, and every few seconds a real shove that lifts the front rows
           half a metre and lets them down again */
        const w = Math.sin(m.t * 1.5 + dep * 0.42) * 0.24, u = m.t - m.shoveT + dep / 5, sv = u > 0 && u < 1.3 ? Math.sin(Math.PI * u / 1.3) * 0.75 : 0;
        const f = advOf(m) - dep * 0.34 * m.press + (dep > -14 ? (w + sv * h01(Math.floor(gx * 0.22 + 50), Math.floor(m.shoveT * 7), 139)) * m.press : 0);
        gx += fx * f; gz += fz * f;
      }
      // two crowds that only shout yet: now and then one of the hot ones runs out before his own, throws, and runs back
      if (m.clash && !m.clash.on && aside[i] === 0 && (arole[i] === ROLE.thrower || arole[i] === ROLE.fighter || arole[i] === ROLE.climber || h01(i, m.seed, 135) < 0.03) && h01(i, m.seed, 136) < 0.6) {
        const c = m.clash, s = c.a === m ? 1 : -1, lead = (ax[i] - m.centroid.x) * c.nx * s + (az[i] - m.centroid.z) * c.nz * s, k = Math.sin(m.t * 0.55 + h01(i, m.seed, 137) * 6.28);
        if (lead > 1.2 && k > 0.55) { const f = (k - 0.55) / 0.45 * Math.min(9, m.knotR * 0.5 + 4); atx[i] = m.at.x + gx + c.nx * s * f; atz[i] = m.at.z + gz + c.nz * s * f; if (k > 0.96 && acd[i] <= 0 && aact[i] === 0) { acd[i] = 5; const q = foeNear(m, i); if (q >= 0) { aact[i] = ACT.throw; atim[i] = 0.8; throwAt(i, m, { x: ax[q], z: az[q] }); } } return 4.2; }
      }
      atx[i] = m.at.x + gx; atz[i] = m.at.z + gz; shun(m, i);
      const wx = atx[i] - ax[i], wz = atz[i] - az[i];
      // (still coming down the street: a walk with somewhere to be; angry people who ran from a shot come back at a run)
      return wx * wx + wz * wz <= 225 ? SPD.walk : m.mood >= 2 && m.t - Math.max(m.thinT != null ? m.thinT : -1e9, m.flinchT != null ? m.flinchT : -1e9) < 75 ? 3.1 + 0.9 * h01(i, 6, 173) : 1.75;
    }
    if (m.yard && (m.stage === "breach" || m.stage === "inside")) return yardSpot(m, i);
    if (m.stage === "inside" && m.insideAt) {
      const a = h01(i, 3, 7) * 6.283, r = 2 + h01(i, 4, 7) * (m.insideAt.r || 10);
      atx[i] = m.insideAt.x + Math.cos(a) * r; atz[i] = m.insideAt.z + Math.sin(a) * r;
      return SPD.walk * 1.3;
    }
    // the column behind the head
    const px = m.dir.z, pz = -m.dir.x;
    // at a line they do not stop at the head: they lean into the shields, so
    // the whole column wants to be a couple of metres further than it can be
    const back = aoz[i] * (m.stage === "confront" ? 0.62 : 1) - (m.stage === "confront" ? 2.6 : 0);
    atx[i] = m.head.x - m.dir.x * back + px * aox[i];
    atz[i] = m.head.z - m.dir.z * back + pz * aox[i];
    return m.stage === "breach" ? runs(i) * 0.8 : (m.stage === "confront" ? SPD.walk : m.speed);
  }
  const LINE_OF = new Int16Array(CAP).fill(-1);
  function lineOf(i) { const k = LINE_OF[i]; return k >= 0 && k < LINES.length ? LINES[k] : null; }
  function indexLines() {
    LINE_OF.fill(-1);
    for (let k = 0; k < LINES.length; k++) { const L = LINES[k]; for (let j = 0; j < L.officers.length; j++) LINE_OF[L.officers[j]] = k; }
  }

  let stepN = 0;
  function simStep(dt) {
    stepN++;
    indexLines();
    for (let mi = 0; mi < MOBS.length; mi++) {
      const m = MOBS[mi];
      if (!m) continue;
      if (m._culled) cull(m);
      m.t += dt; m.stageT += dt;
      // the knot's centre (cheap: a stride through its agents)
      let cx = 0, cz = 0, cn = 0;
      for (let k = 0; k < m.agents.length; k += 4) { const i = m.agents[k]; if (aside[i] === 0) { cx += ax[i]; cz += az[i]; cn++; } }
      if (cn) { m.centroid.x = cx / cn; m.centroid.z = cz / cn; }
      m.coarse = near2(m.centroid.x, m.centroid.z) > COARSE * COARSE;
      if (m.alarm > 0) m.alarm = Math.max(0, m.alarm - dt * 0.05);
      if (m.fight) {
        const ag = m.fightAg;
        if (m.t - m.fightT > 14 || !ag || ag.dead || !ag.pos) m.fight = null;
        else { m.fight.x += (ag.pos.x - m.fight.x) * Math.min(1, dt * 0.8); m.fight.z += (ag.pos.z - m.fight.z) * Math.min(1, dt * 0.8); }
      }
      if (m.arrS) arrive(m, dt);
      if (m.open) refill(m, dt);
      tickTemper(m, dt);
      dreads(m, dt); headAdvance(m, dt);
      tickLines(m, dt);
      if (m.bar) tickBar(m, dt); else if (m.hush > 0) m.hush -= dt;
      if (m.stage === "breach" && m.route && m.ri >= m.route.length && m.insideAt) setStage(m, "inside");
      // the crowd goes home: each one leaves the world only where nobody sees
      // him (systems/leave.js); the mob ends when the last is gone
      if (m.stage === "disperse" && m.stageT > (m.flee ? 30 : 45) && thinUnseen(m, 400)) { endMob(m); continue; }
      if (m.hurtL.length && stepN % 7 === 0) seekHelp(m);
      if (stepN % 9 === 0) tickOut(m);
      gateTraffic(m, dt);
      stepAgents(m, dt);
    }
    // lines whose mob is gone go with it
    tickClashes(dt); tickTakes(dt); tickArms(dt);
    for (let k = LINES.length - 1; k >= 0; k--) if (!mobById(LINES[k].mob)) LINES.splice(k, 1);
    tickShots(dt);
    tickGas(dt);
  }
  /* A LINE THAT OPENS FIRE. Each officer picks someone in front of the line
     and fires a short burst; every round is a ray through the one crowd store
     (it hits whoever is in the way, not who was aimed at). The dead are
     counted against the line's institution: "Police open fire on protesters". */
  /* THE MEN THEY SHOOT AT ARE REAL: an officer picks his mark from the
     crowd's full rigs in front of the line first (the front rows are rigs
     by now), and any round that meets a still-instanced body on the way is
     promoted on the spot by the store (ST.shoot -> realize), so every hit
     lands on a body that shows it. A promoted officer fires too, from his
     own hands, aimed at his man. */
  const _fd = { x: 0, y: 0, z: 0 }, _marks = [];
  function lineMarks(L, m) {
    _marks.length = 0;
    for (let k = 0; k < RIGS.length; k++) {
      const R = RIGS[k]; if (!R || R.cop || !R.ped || R.ped.dead || amob[R.i] !== m.slot) continue;
      const s = lineSide(L, R.ped.pos.x, R.ped.pos.z);
      if (s > 0.5 && s < 45 && Math.abs(lineAlong(L, R.ped.pos.x, R.ped.pos.z)) < L.half + 20) _marks.push(R.i);
    }
    return _marks;
  }
  function lineFire(L, m, dt) {
    const inst = L.kind === "police" ? "police" : "army";
    const P = player();
    const near = P && Math.hypot(P.x - L.cx, P.z - L.cz) < 180;
    const marks = lineMarks(L, m);
    for (let k = 0; k < L.officers.length; k++) {
      const o = L.officers[k];
      if (amob[o] !== m.slot) continue;
      const shooter = arig[o] >= 0 ? rigPed(o) : null;
      if (shooter && (shooter.dead || lying(shooter))) continue;
      // the gun is up and on somebody for all the time they fire, not for the moment of each shot
      if (shooter && shooter._lineMark && CBZ.actorAimAt) { try { CBZ.actorAimAt(shooter, shooter._lineMark, dt); } catch (e) {} }
      acd[o] -= dt;
      if (acd[o] > 0 || L.aimT > 0) { if (shooter && !shooter._lineMark && m.agents.length) { const j = m.agents[(h01(o, 3, 160) * Math.min(m.agents.length, 200)) | 0]; shooter._lineMark = { pos: { x: ax[j], y: ay[j], z: az[j] } }; } continue; }
      acd[o] = 0.18 + h01(o, stepN, 41) * 0.5;
      // a real man in front of him first; else someone on the crowd's side
      let tgt = -1;
      if (marks.length) tgt = marks[(h01(o, stepN, 45) * marks.length) | 0];
      for (let t = 0; t < 6 && tgt < 0; t++) {
        const j = m.agents[(h01(o, stepN + t, 42) * m.agents.length) | 0];
        if (j == null || aside[j] !== 0 || amob[j] !== m.slot) continue;
        const s = lineSide(L, ax[j], az[j]);
        if (s > 0.5 && s < 45 && Math.abs(lineAlong(L, ax[j], az[j])) < L.half + 20) tgt = j;
      }
      if (tgt < 0) continue;
      const tped = arig[tgt] >= 0 ? rigPed(tgt) : null;
      const ox = shooter ? shooter.pos.x : ax[o], oy = (shooter ? shooter.pos.y || 0 : ay[o]) + 1.45, oz = shooter ? shooter.pos.z : az[o];
      const tx = tped ? tped.pos.x : ax[tgt], ty = (tped ? tped.pos.y || 0 : ay[tgt]) + 1.2, tz = tped ? tped.pos.z : az[tgt];
      let dx = tx - ox + (h01(o, stepN, 43) - 0.5) * 1.2, dz = tz - oz + (h01(o, stepN, 44) - 0.5) * 1.2;
      let dy = ty - oy;
      const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      if (shooter) { const q = shooter._lineMark || (shooter._lineMark = { pos: { x: 0, y: 0, z: 0 } }); q.pos.x = tx; q.pos.y = ty - 1.2; q.pos.z = tz; if (CBZ.actorAimAt) { try { CBZ.actorAimAt(shooter, q, dt); } catch (e) {} } }
      // whoever is in the way takes it (an instanced body is made real by the store)
      const h = ST.ray(ox + dx * 0.8, oy + dy * 0.8, oz + dz * 0.8, dx, dy, dz, tped ? Math.max(0.5, l - 1.0) : 70);
      let hitAt = null;
      if (h) { ST.shoot(h.row, { head: h.head, cause: "gunfire", by: inst, ordered: L.ordered, fromX: ox, fromZ: oz, attacker: shooter, point: { x: h.x, y: h.y, z: h.z } }); hitAt = h; }
      else if (tped && !tped.dead && h01(o, stepN, 46) < 0.72) {
        // the round finds the man he aimed at: on his body, this step
        _fd.x = tx; _fd.y = (tped.pos.y || 0) + 0.95 + h01(o, stepN, 47) * 0.6; _fd.z = tz;
        const head = h01(o, stepN, 48) < 0.12;
        if (head) _fd.y = (tped.pos.y || 0) + 1.62;
        ST.roundOnPed(tped, { head: head, cause: "gunfire", by: inst, ordered: L.ordered, fromX: ox, fromZ: oz, attacker: shooter, point: { x: _fd.x, y: _fd.y, z: _fd.z }, cal: 1 });
        hitAt = { x: _fd.x, y: _fd.y, z: _fd.z };
      }
      if (near) {
        _fd.x = hitAt ? hitAt.x : ox + dx * 60; _fd.y = hitAt ? hitAt.y : oy + dy * 60; _fd.z = hitAt ? hitAt.z : oz + dz * 60;
        if (CBZ.tracer) { try { CBZ.tracer({ x: ox, y: oy, z: oz }, _fd, { hit: hitAt ? true : false, weapon: "rifle", shooter: shooter || null }); } catch (e) {} }
        if (CBZ.gunVoice && (k & 1) === 0) { try { CBZ.gunVoice("rifle", Math.hypot(P.x - ox, P.z - oz), ox, oz); } catch (e) {} }
      }
    }
    if (CBZ.cityGunshot && ((stepN & 7) === 0)) { try { CBZ.cityGunshot(L.cx, L.cz, null, 90); } catch (e) {} }
  }
  /* CLEARING A STREET. The line walks into the crowd as fast as what it holds
     beats what they push with: calm people back away from shields and go home,
     angry ones make it slow and ugly, and a furious avenue stops it dead (the
     men are not marched through sixty thousand people by an order). The ground
     in front of the racks comes back first. Nine metres of road taken, or no
     fight left in them, and they break; twelve seconds without a step, and the
     line stands where it is (L.stalled: the man who gave the order is told). */
  function clearing(L, m, dt) {
    if (m.stage === "disperse" || L.stalled) return;
    if (thereOf(L) < L.officers.length * 0.6) return;                   // (they form up first)
    const f = clamp(1 - pushOf(m) / Math.max(1, holdOf(m)), 0, 1) * (0.35 + 0.65 * (1 - m.anger));
    const d = L.advance * f * dt;
    if (m.give > 0) m.give = Math.max(0, m.give - d);
    L.cx += L.nx * d; L.cz += L.nz * d; L.took = (L.took || 0) + d;
    // whoever stood there stands further back now
    const gap = lineSide(L, m.at.x, m.at.z);
    if (gap < 1.4) { m.at.x += L.nx * (1.4 - gap); m.at.z += L.nz * (1.4 - gap); }
    m.anger = clamp(m.anger - dt * 0.01 * f, 0, 1);
    L.slowT = f < 0.12 ? (L.slowT || 0) + dt : 0;
    if (L.slowT > 12) { L.stalled = true; L.advance = 0; note(m, "stalled"); return; }
    if (L.took > 9 || (m.anger < 0.16 && L.took > 2)) { L.advance = 0; m.cleared = true; disperse(m.id, m.mood >= 1); }
  }
  function tickLines(m, dt) {
    for (let k = 0; k < LINES.length; k++) {
      const L = LINES[k];
      if (L.mob !== m.id) continue;
      L.t += dt;
      if (L.far || L.broken) {
        // a broken line is off the field once it reaches its fallback
        continue;
      }
      if (L.advance > 0 && m.bar) { clearing(L, m, dt); }
      else if (L.advance > 0) {
        // a clearing line walks into the crowd, gas going in ahead of it
        L.cx += L.nx * L.advance * dt; L.cz += L.nz * L.advance * dt;
        m.anger = clamp(m.anger - dt * 0.012 * (L.kind === "army" ? 2 : 1), 0, 1);
        if (m.stage !== "disperse" && (m.anger < 0.12 || L.t > 70)) disperse(m.id, true);
      }
      if (L.fireT > 0) { L.fireT -= dt; if (L.aimT > 0) L.aimT -= dt; lineFire(L, m, dt); if (L.fireT <= 0) for (const o of L.officers) { const p = arig[o] >= 0 ? rigPed(o) : null; if (p) p._lineMark = null; } }
      if (L.hostile && L.gas > 0 && m.stage !== "disperse") {
        L.gasCD -= dt;
        const hot = (m.bar ? m.give > 1.5 : m.pressure > L.breakAt * 0.45) || L.advance > 0 || m.stage === "breach";
        if (L.gasCD <= 0 && hot) {
          L.gasCD = L.advance > 0 ? 5 : 9;
          L.gas--;
          const d = 6 + rng() * 6, lat = (rng() - 0.5) * L.half * 1.4;
          lob(L.cx - L.nx * 0.5, floorAt(L.cx, L.cz) + 1.6, L.cz - L.nz * 0.5, L.cx + L.nx * d + L.tx * lat, L.cz + L.nz * d + L.tz * lat, "gas", 1.0);
        }
      }
      // the front's push against what the line holds
      if (m.line === L && !m.bar && (m.stage === "confront" || m.stage === "march")) {
        // each body pressed against the shields pushes; the souls behind the
        // simulated ones push through them (the crowd beyond the cap is real
        // weight, it just is not drawn one by one). Tuned so a few thousand
        // angry people take a 16-officer shield line in about a minute, and a
        // few hundred do not take it at all.
        const mult = m.size > m.agents.length ? Math.min(2.5, 1 + Math.log(m.size / Math.max(1, m.agents.length)) * 0.5) : 1;
        const angerPush = m.anger >= 0.62 ? (m.anger - 0.5) * 1.4 : 0;
        const push = (m.frontContacts * 0.05 * (0.4 + m.anger) + angerPush) * mult;
        const up = clamp(standing(L) / Math.max(1, L.peak), 0.1, 1), hold = L.strength * 0.06 * up;      // (whoever has been pulled out of it holds nothing)
        m.pressure = Math.max(0, m.pressure + (push - hold) * dt);
        // a crowd pressed against a line gets angrier the longer it is held there
        if (m.stage === "confront" && m.frontContacts > 4) m.anger = clamp(m.anger + dt * 0.006, 0, 1);
        if (m.stage === "confront") struggle(m, push / Math.max(0.01, hold), L, dt, null);
        if (m.pressure >= L.breakAt) breakLine(L, "pressure");
      }
    }
  }
  /* THEY DO NOT LEAVE THEM LYING. In every crowd that was shot at or bombed there were people who ran, and people who turned
     round for somebody: they kneel by him, and as often as not two hands go under his arms and he is pulled away from where it
     came from, backwards, his heels along the ground. A hurt man of the store (S.kd holds him still) and one who is whole:
     ahs 0 on his way to him, 1 on his knees by him, 2 pulling, 3 there, and he stays with him. */
  function seekHelp(m) {
    const L = m.hurtL; for (let k = L.length - 2; k >= 0; k -= 2) {
      const v = L[k], age = ST.clock() - L[k + 1]; if (age > 25 || S.life[v] !== ST.HURT || S.grp[v] !== (m.G ? m.G.ix : -1)) { L.splice(k, 2); continue; }
      if (age < 1.4 || h01(v, stepN, 141) > 0.22) continue;
      let b = -1, bd = 15 * 15; for (let j = 0; j < m.agents.length; j++) { const i = m.agents[j]; if (arig[i] >= 0 || aside[i] !== 0 || S.kd[i] || amob[i] !== m.slot || aact[i] === ACT.help || aact[i] === ACT.cover) continue; const dx = ax[i] - S.x[v], dz = az[i] - S.z[v], d = dx * dx + dz * dz; if (d < bd) { bd = d; b = i; } }
      if (b < 0) continue; L.splice(k, 2); aact[b] = ACT.help; awho[b] = v; ahs[b] = 0; atim[b] = 14; S.panicT[b] = 0;
    }
  }
  function letBe(i) { const v = awho[i]; awho[i] = -1; ahs[i] = 0; aact[i] = 0; if (v >= 0 && S.life[v] === ST.HURT) { S.vx[v] = S.vz[v] = 0; S.nextT[v] = Math.min(S.nextT[v], ST.clock() + 3); } }
  const _fl = { x: 0, z: 0 }, _from = { x: 0, z: 0 };
  // where what frightens him is (read at once, never kept): his own fright first, then the crowd's
  function fromAt(x, z) { _from.x = x; _from.z = z; return _from; }
  function scareAt(i, m) { return S.panicT[i] > 0 ? fromAt(S.fleeX[i], S.fleeZ[i]) : m.fleeFrom || fromAt(m.alarmX, m.alarmZ); }
  function helping(i, m, dt) {
    const v = awho[i]; if (v < 0 || S.life[v] !== ST.HURT || !m.G || S.grp[v] !== m.G.ix) { letBe(i); return 0; }
    const T = ST.clock(), f = m.fleeFrom || (m.alarm > 0 ? fromAt(m.alarmX, m.alarmZ) : null); let ux = ax[i] - S.x[v], uz = az[i] - S.z[v], d = Math.hypot(ux, uz) || 1; ux /= d; uz /= d;
    if (ahs[i] === 0) {
      if (atim[i] <= 0) { letBe(i); return 0; }
      S.kd[v] = 1; S.nextT[v] = Math.max(S.nextT[v], T + 2);                       // (he sees somebody coming, and stays where he is)
      atx[i] = S.x[v] + ux * 0.7; atz[i] = S.z[v] + uz * 0.7;
      if (d < 1.0) { ahs[i] = 1; aonce[i] = T; atim[i] = 2 + 2.5 * h01(i, stepN, 142); S.vx[v] = S.vz[v] = 0; ahd[i] = Math.atan2(-ux, -uz); }
      return 3.4;
    }
    S.kd[v] = 1; S.nextT[v] = T + 2;
    if (ahs[i] === 1 || ahs[i] === 3) {
      atx[i] = ax[i]; atz[i] = az[i]; avx[i] = avz[i] = 0;
      if (atim[i] <= 0) { if (ahs[i] === 1 && f && h01(i, v, 143) < 0.6) { ahs[i] = 2; atim[i] = 9 + 5 * h01(i, v, 144); aph[i] = 0; } else letBe(i); }
      return 0.01;
    }
    // pulling: away from where it came from, he looks at him, the other lies on his back with his head to him
    _fl.x = f ? ax[i] - f.x : ux; _fl.z = f ? az[i] - f.z : uz; const l = Math.hypot(_fl.x, _fl.z) || 1, sp = 0.75, tx = _fl.x / l, tz = _fl.z / l;
    ax[i] += tx * sp * dt; az[i] += tz * sp * dt; avx[i] = tx * sp; avz[i] = tz * sp; asp[i] = sp; const want = Math.atan2(-tx, -tz); ahd[i] += Math.atan2(Math.sin(want - ahd[i]), Math.cos(want - ahd[i])) * Math.min(1, dt * 5); S.posT[i] = T;
    const hx = Math.sin(ahd[i]), hz = Math.cos(ahd[i]), wx = ax[i] + hx * 1.95, wz = az[i] + hz * 1.95, q = Math.min(1, dt * 4);
    S.x[v] += (wx - S.x[v]) * q; S.z[v] += (wz - S.z[v]) * q; S.vx[v] = avx[i]; S.vz[v] = avz[i]; S.posT[v] = T; S.yaw[v] += Math.atan2(Math.sin(ahd[i] - S.yaw[v]), Math.cos(ahd[i] - S.yaw[v])) * q;
    if (S.clip[v] !== CL.fallBack) { S.clip[v] = CL.fallBack; S.pnow[v] = 2; S.actT[v] = T - 9; S.rate[v] = 1; }
    if (atim[i] <= 0) { ahs[i] = 3; aonce[i] = T; atim[i] = 9 + 8 * h01(i, v, 145); avx[i] = avz[i] = 0; S.vx[v] = S.vz[v] = 0; }
    return -1;                                                                      // (he has been moved)
  }
  /* WHERE HE RUNS: away from it, and where a fence is in the way along the fence. Whoever stood between a bomb and the gate ran
     against the racks and stood there in a row till it was over. */
  function along(m, i, fx, fz) {
    if (walled(m)) {
      const x = ax[i] + fx * 5, z = az[i] + fz * 5, q = keepOut(m, x, z);
      if (q.moved) {
        let nx = q.x - x, nz = q.z - z; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const into = fx * nx + fz * nz; let tx = fx - nx * into, tz = fz - nz * into; const k = Math.hypot(tx, tz);
        if (k < 0.3) { const s = h01(i, 4, 151) < 0.5 ? 1 : -1; tx = -nz * s; tz = nx * s; } else { tx /= k; tz /= k; }
        fx = tx * 0.96 + nx * 0.28; fz = tz * 0.96 + nz * 0.28;
      }
    }
    atx[i] = ax[i] + fx * 12; atz[i] = az[i] + fz * 12;
  }
  // how fast he runs: not everybody is twenty
  function runs(i) { return 3.2 + 2.1 * h01(i, 1, 114); }
  // Sample once per crowd step. The velocity is the body's actual motion
  // (a held stick against a wall should not clear a path through the crowd).
  function runnerApproach(m, P, dt) {
    const p = CBZ.player;
    if (!P || p.dead || p.driving) { m._runner = null; return null; }
    const r = m._runner || (m._runner = {px:P.x, pz:P.z});
    const x = p.velX ?? p.moveX ?? (P.x - r.px) / dt, z = p.velZ ?? p.moveZ ?? (P.z - r.pz) / dt;
    r.px = P.x; r.pz = P.z;
    const s2 = x*x + z*z;
    if (!(s2 > .16 && s2 < 225)) return null;
    r.speed = Math.sqrt(s2); r.x = x/r.speed; r.z = z/r.speed;
    return r;
  }
  function laneLoad(x, z, r, i) {
    const gx = Math.floor((x-r.minX)/r.cs), gz = Math.floor((z-r.minZ)/r.cs);
    if (gx < 0 || gz < 0 || gx >= r.gw || gz >= r.gd) return 0;
    let n = 0;
    for (let j = GH[gx + gz*r.gw]; j >= 0 && n < 5; j = GN[j]) if (j !== i) n++;
    return n;
  }
  // A few people hear footsteps early, especially when the next row has
  // already turned. Keep each choice for the pass, never move the rally slot.
  function passRunner(i,m,P,r) {
    if (aside[i] || (aact[i] && aact[i] !== ACT.cheer && aact[i] !== ACT.push) ||
        S.panicT[i] > 0 || aclimb[i] > 0 || Math.abs(ay[i] - (P.y || 0)) > 1.4) return false;
    const dx = ax[i]-P.x, dz = az[i]-P.z, ahead = dx*r.x + dz*r.z, across = dx*r.z - dz*r.x;
    if (Math.abs(across)>1.65 || ahead > 5.5) return false;
    const held = Math.abs(yieldUntil[i]) > m.t, hot = atmp[i];
    if (ahead < (held ? -1.85 : -.2)) return false;
    const behind = dx*Math.sin(ahd[i]) + dz*Math.cos(ahd[i]) > 0;
    const lead = .38 + .23*h01(i,m.seed,209) - .13*hot + (behind ? 0 : .18) + .12*(m.alarm || 0);
    if (ahead > .56 + r.speed*lead) {
      // Just outside earshot: a neighbour a row back may already be moving.
      if (!r.grid || ahead > .56 + r.speed*(lead+.15)) return false;
      const x = Math.floor((ax[i]-r.x*.84-r.minX)/r.cs), z = Math.floor((az[i]-r.z*.84-r.minZ)/r.cs);
      if (x < 0 || z < 0 || x >= r.gw || z >= r.gd) return false;
      let j = GH[x+z*r.gw], guard = 0;
      while (j >= 0 && (j===i || Math.abs(yieldUntil[j])<=m.t) && ++guard<8) j = GN[j];
      if (j < 0 || guard>=8) return false;
    }
    let side = held ? Math.sign(yieldUntil[i]) : Math.sign(across);
    if (!held && Math.abs(across)<.16) {
      const left = r.grid ? laneLoad(ax[i]-.82*r.z,az[i]+.82*r.x,r,i) : 0;
      const right = r.grid ? laneLoad(ax[i]+.82*r.z,az[i]-.82*r.x,r,i) : 0;
      if (left !== right) side = left < right ? -1 : 1;
      else if (Math.abs(across)<.09) side = h01(i,m.seed,210)<.5 ? -1 : 1;
    }
    if (ahead >= -.2) yieldUntil[i] = side*(m.t+.43+.15*hot);
    r.face = Math.atan2(-dx,-dz);
    const room = 1.04 - .24*hot + .10*(m.alarm || 0) - across*side;
    r.step = ahead < -.2 ? 0 : side*Math.min(1.95,Math.max(0,room)*3.7);
    return true;
  }
  function stepAgents(m, dt) {
    const A = m.agents, n = A.length;
    const P = player();
    const coarse = m.coarse;
    // ---- the contact hash over this mob's bounds
    let minX = 1e9, minZ = 1e9, maxX = -1e9, maxZ = -1e9;
    for (let k = 0; k < n; k++) { const i = A[k]; if (ax[i] < minX) minX = ax[i]; if (ax[i] > maxX) maxX = ax[i]; if (az[i] < minZ) minZ = az[i]; if (az[i] > maxZ) maxZ = az[i]; }
    let cs = CELL, gw = Math.ceil((maxX - minX) / cs) + 1, gd = Math.ceil((maxZ - minZ) / cs) + 1;
    while (gw * gd > 65536) { cs *= 2; gw = Math.ceil((maxX - minX) / cs) + 1; gd = Math.ceil((maxZ - minZ) / cs) + 1; }
    const useGrid = !coarse && n > 1;
    if (useGrid) {
      if (GH.length < gw * gd) GH = new Int32Array(gw * gd);
      GH.fill(-1, 0, gw * gd);
      for (let k = 0; k < n; k++) {
        const i = A[k]; if (aact[i] === ACT.inside) continue;
        const c = ((((ax[i] - minX) / cs) | 0) + (((az[i] - minZ) / cs) | 0) * gw);
        contactX[i] = ax[i]; contactZ[i] = az[i];
        GN[i] = GH[c]; GH[c] = i;
      }
    }
    const approach = runnerApproach(m,P,dt);
    if (approach) {
      approach.grid = useGrid; approach.minX = minX; approach.minZ = minZ;
      approach.cs = cs; approach.gw = gw; approach.gd = gd;
    }
    m.frontContacts = 0; m.wallN = 0;
    const L = m.line && !m.line.broken ? m.line : null, W = m.siege && m.clash ? m.clash.wall : null;
    for (let k = 0; k < n; k++) {
      const i = A[k]; if (amob[i] !== m.slot) continue;
      if (abod[i]) { const p = abod[i].group.position; ax[i] = p.x; az[i] = p.z; ay[i] = p.y; ahd[i] = abod[i].group.rotation.y; asp[i] = 0; continue; }      // (his whole body is the host's word)
        if (S.kd[i]) { if (arig[i] < 0) { aact[i] = 0; avx[i] = S.vx[i]; avz[i] = S.vz[i]; asp[i] = 0; aclimb[i] = 0; continue; } S.kd[i] = 0; }      // (off his feet: crowdstore.js has him till he stands)
      // THE STEP IS BANDED BY DISTANCE (every step inside 60 m, every 2nd to
      // 120, every 4th to 200, every 8th past it); a body standing at its slot
      // past 30 m sleeps on the slowest band. The GPU walks everyone between.
      let ddt = dt, close = true;
      if (P && arig[i] < 0) {
        const d2 = near2(ax[i], az[i]);
        close = d2 < 36;
        let band = d2 > 40000 ? 7 : d2 > 14400 ? 3 : d2 > 3600 ? 1 : 0;
        if (band < 7 && d2 > 900 && asp[i] < 0.05 && aact[i] === 0 && S.panicT[i] <= 0 && S.dodgeT[i] <= 0 && m.t < ashuf[i]) {
          const qx = atx[i] - ax[i], qz = atz[i] - az[i];
          if (qx * qx + qz * qz < 0.09 && (m.stage === "rally" || m.hold) && !(m.press > 0)) band = 7;
        }
        if (band) { if (((i + stepN) & band) !== 0) continue; ddt = dt * (band + 1); }
      }
      atim[i] -= ddt; if (acd[i] > 0) acd[i] -= ddt;
      let vmax = desired(m, i);
      // a blast, a burst of fire, a car into them (crowdstore.js): RUN
      // ...when he has understood it (crowdstore reactT): till then he stands and looks, or is down on his heels
      if (S.panicT[i] > 0 && aact[i] !== ACT.flee && aact[i] !== ACT.help) {
        const left = S.reactT[i] - ST.clock();
        if (left <= 0 && aact[i] !== ACT.cover) { aact[i] = ACT.flee; atim[i] = S.panicT[i]; }
        else if (left > 0.12 && aact[i] !== ACT.wait && aact[i] !== ACT.cover) { const c = h01(i, stepN, 112) < 0.4; aact[i] = c ? ACT.cover : ACT.wait; atim[i] = left + (c ? h01(i, stepN, 113) * 2.2 : 0); }
      }
      // actions with their own clocks
      if (aact[i] === ACT.flee) {
        if (atim[i] <= 0) aact[i] = 0;
        else {
          const pan = S.panicT[i] > 0;
          const c = pan ? null : inGas(ax[i], az[i]);
          const fx = pan ? ax[i] - S.fleeX[i] : c ? ax[i] - c.x : ax[i] - m.centroid.x, fz = pan ? az[i] - S.fleeZ[i] : c ? az[i] - c.z : az[i] - m.centroid.z, fd = Math.hypot(fx, fz) || 1;
          along(m, i, fx / fd, fz / fd); vmax = pan ? runs(i) : c || GAS.length ? 1.7 + 0.9 * h01(i, 2, 114) : runs(i);
        }
      } else if (aside[i] === 0 && GAS.length && inGas(ax[i], az[i])) { aact[i] = ACT.flee; atim[i] = 3 + h01(i, stepN, 3) * 3; }
      if (aact[i] === ACT.help) { const v = arig[i] >= 0 ? (letBe(i), 0) : helping(i, m, ddt); if (v < 0) continue; if (v > 0) vmax = v; }
      if (aact[i] === ACT.pin || aact[i] === ACT.pull) { const v = grapple(i, ddt); if (v >= 0) vmax = v || 0.01; }
      if (aact[i] === ACT.throw && atim[i] <= 0) aact[i] = 0;
      if (aact[i] === ACT.fight && atim[i] <= 0) aact[i] = 0;
      if (aact[i] === ACT.cheer && atim[i] <= 0) aact[i] = 0;
      if (aact[i] === ACT.ring && (atim[i] <= 0 || !m.fight)) aact[i] = 0;
      // STARTLED: the shot heard, the run reaching them; then they go
      if (aact[i] === ACT.wait || aact[i] === ACT.cover) {
        if (aside[i] === 1) { if (atim[i] <= 0) aact[i] = 0; }
        else if (atim[i] <= 0) {
          const f = scareAt(i, m);
          aact[i] = 0;
          ST.flee(i, f.x, f.z, (8 + h01(i, stepN, 53) * 7) * (m.scareT > 0 ? SCARE[m.mood].run : 1));
          aact[i] = ACT.flee; atim[i] = S.panicT[i];
          const fx = ax[i] - f.x, fz = az[i] - f.z, fd = Math.hypot(fx, fz) || 1;
          atx[i] = ax[i] + fx / fd * 12; atz[i] = az[i] + fz / fd * 12; vmax = runs(i);
        } else { atx[i] = ax[i]; atz[i] = az[i]; vmax = 0.5; }
      }
      const holdish = aside[i] === 0 && (m.stage === "rally" || m.hold || (m.bar && m.stage === "confront")) && m.stage !== "breach" && m.stage !== "disperse";
      // THE CROWD LIVES: a shuffle on the spot, a mover off to other friends,
      // someone at the fringe leaving (and someone else coming)
      if (holdish && aact[i] === 0 && m.t >= ashuf[i]) shuffle(i, m);
      if (aact[i] === ACT.leave) leaving(i, m);
      // A CAR COMING (crowdstore carPass): out of its lane, the near side,
      // and their place in the knot goes with them (the crowd parts round it)
      let dodging = false;
      if (S.dodgeT[i] > 0 && aact[i] !== ACT.flee) {
        S.dodgeT[i] -= ddt;
        dodging = true;
        atx[i] = ax[i] + S.dodgeX[i] * 2.5; atz[i] = az[i] + S.dodgeZ[i] * 2.5;
        vmax = Math.max(vmax, 2.2);
      }
      // a sign or a flag is carried, never run with (the run drops it): the
      // holder steps briskly instead
      if (holds(arole[i]) && aact[i] !== ACT.flee && vmax > RUN_AT - 0.2) vmax = RUN_AT - 0.2;
      // the rig walks itself; its body IS this agent
      const watching = approach && close && !dodging && passRunner(i,m,P,approach);
      if (arig[i] >= 0) { rigFollow(i, m, vmax, watching ? approach : null); continue; }
      const ox0 = ax[i], oz0 = az[i];
      // ---- seek (arrive), slowed by how packed it is round them
      let dx = atx[i] - ax[i], dz = atz[i] - az[i];
      const d = Math.hypot(dx, dz);
      let vx = 0, vz = 0;
      if (d > 0.08) {
        const v = Math.min(vmax, d * 1.1);
        vx = dx / d * v; vz = dz / d * v;
      }
      if (watching && approach.step) {
        vx = .18*vx + approach.z*approach.step;
        vz = .18*vz - approach.x*approach.step;
      }
      if (useGrid && aact[i] !== ACT.inside) {
        // density + separation in one pass over the 3x3 cells
        const gx = ((ax[i] - minX) / cs) | 0, gz = ((az[i] - minZ) / cs) | 0;
        let near = 0, sx = 0, sz = 0, nf = 0;
        for (let oz = -1; oz <= 1; oz++) {
          const rz = gz + oz; if (rz < 0 || rz >= gd) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const rx = gx + ox; if (rx < 0 || rx >= gw) continue;
            let j = GH[rx + rz * gw], guard = 0;
            while (j >= 0 && guard++ < 24) {
              if (j !== i) {
                const qx = ox0 - contactX[j], qz = oz0 - contactZ[j], q2 = qx * qx + qz * qz;
                if (q2 < 2.25) { near++; if (aact[j] === ACT.flee) nf++; }
                if (q2 < SEP * SEP) {
                  if (q2 > 1e-6) {
                    const q = Math.sqrt(q2), o = (SEP - q) / q;
                    sx += qx * o; sz += qz * o;
                  } else {
                    const a = h01(Math.min(i,j),Math.max(i,j),211)*6.283185, dir = i < j ? SEP : -SEP;
                    sx += Math.sin(a)*dir; sz += Math.cos(a)*dir;
                  }
                }
              }
              j = GN[j];
            }
          }
        }
        // the fundamental diagram: at ~4 people per square metre nobody walks
        const rho = near / 7.07;
        const slow = clamp(1 - rho / 4.2, 0.12, 1);
        vx *= slow; vz *= slow;
        const mag2 = sx*sx + sz*sz;
        if (mag2 > 1e-8) {
          const share = Math.min(.42, 1.6 * ddt / Math.sqrt(mag2));
          ax[i] += sx * share; az[i] += sz * share;
        }
        if (aside[i] === 0 && near > 9 && m.stage === "confront" && !m.bar) aact[i] = aact[i] || ACT.push;
        // PANIC IS SEEN: the people running past you are the news. A neighbour
        // bolting starts you with a chance that grows with how scared the
        // crowd is and how many are running round you (systems/voice.js's
        // sight contagion, crowd-sized)
        if (nf && aside[i] === 0 && m.alarm > 0.05 && (aact[i] === 0 || aact[i] === ACT.push || aact[i] === ACT.cheer || aact[i] === ACT.ring) &&
            h01(i, stepN, 61) < m.alarm * 0.16 * nf * (ddt / dt)) {
          const f = m.fleeFrom || fromAt(m.alarmX, m.alarmZ);
          ST.flee(i, f.x, f.z, 3 + m.alarm * 7 + h01(i, stepN, 62) * 3);
        }
      }
      // smooth the velocity (people do not turn on a pin)
      avx[i] += (vx - avx[i]) * Math.min(1, ddt * 4); avz[i] += (vz - avz[i]) * Math.min(1, ddt * 4);
      let nx = ax[i] + avx[i] * ddt, nz = az[i] + avz[i] * ddt;
      // A passing shoulder slides sideways, along the lane chosen on approach.
      // At rest only clear an overlap. Resolve before the fence and police line
      // so a runner cannot push someone through a barrier.
      let stepped = false;
      if (P && !aside[i] && !CBZ.player.dead && !CBZ.player.driving &&
          Math.abs(nx-P.x)<.82 && Math.abs(nz-P.z)<.82 && Math.abs(ay[i]-(P.y||0))<1.6) {
        const px = nx-P.x, pz = nz-P.z, d2 = px*px+pz*pz;
        if (d2 < .82*.82) {
          const d = Math.sqrt(d2);
          if (watching && approach.step) {
            const side = Math.sign(approach.step), cross = (px*approach.z-pz*approach.x)*side;
            const shift = side*Math.max(0,.72-cross)*.73;
            nx += approach.z*shift; nz -= approach.x*shift;
          } else if (d<.68) {
            const dist = (.68-d)*.75;
            nx += (d>.001 ? px/d : Math.sin(ahd[i]))*dist;
            nz += (d>.001 ? pz/d : Math.cos(ahd[i]))*dist;
          }
          const mx = nx-ox0, mz = nz-oz0, maxStep = Math.max(3.45,vmax)*ddt;
          if (mx*mx+mz*mz > maxStep*maxStep) {
            const k = maxStep/Math.hypot(mx,mz); nx = ox0+mx*k; nz = oz0+mz*k;
          }
          stepped = true;
        }
      }
      // ---- the line: nobody walks through standing officers
      if (L && aside[i] === 0) {
        const s = (nx - L.cx) * L.nx + (nz - L.cz) * L.nz, along = Math.abs((nx - L.cx) * L.tx + (nz - L.cz) * L.tz);
        // the officers' side of the line is theirs; only the people pressed up
        // against it (not a crowd already deep behind it) are held back
        if (along < L.half + 0.6 && s < 0.9 && s > -2.5) {
          if (aclimb[i] > 0.6 && arole[i] === ROLE.climber) { /* over the barricade: the climber is on top of it */ }
          else { nx += L.nx * (0.9 - s); nz += L.nz * (0.9 - s); }
          if (!m.bar) {
            if (aact[i] !== ACT.flee) m.frontContacts += ddt / dt;      // a sleeping body counts for the steps it slept
            frontActs(i, m, L, ddt);
          }
        }
      }
      if (W && aside[i] === 0) { const s = atWall(W, m, i, nx, nz, ddt / dt); if (s < 0) { const f = W.mob === m.id ? -s : s; nx += W.nx * f; nz += W.nz * f; } }
      if (m.clash && m.clash.on && aside[i] === 0) inClash(m, i);
      if (m.bar && aside[i] === 0 ? m.press > 0.5 : !L && aside[i] === 0 && m.stage === "confront") {
        const fx = Math.sin(m.face), fz = Math.cos(m.face);
        const sf = (nx - m.at.x) * fx + (nz - m.at.z) * fz - advOf(m);
        if (sf > -3.5 && sf < 2.5) {
          if (aact[i] !== ACT.flee) m.frontContacts += ddt / dt;
          frontActs(i, m, null, ddt);
        }
      }
      if (aside[i] === 0 && walled(m)) {
        const q = CBZ.perimeter.clampOut(nx, nz, _KO);
        if (q.moved) { nx = q.x; nz = q.z; avx[i] *= 0.3; avz[i] *= 0.3; }
      }
      // (running over racks, kerbs and one another: now and then one goes down and is up again)
      if (m.breached && aside[i] === 0 && asp[i] > 2.4 && m.stage !== "disperse" && h01(i, stepN, 153) < 0.0011 * (ddt / dt)) { ax[i] = nx; az[i] = nz; ST.knock(i, { lie: 0.2 + 1.2 * h01(i, stepN, 154) }); continue; }
      if (m.breached && aside[i] === 0 && m.bar && m.bar.gap) {
        // nobody walks through the wall beside it
        const G = m.bar.gap, s0 = (ox0 - G.x) * G.out.x + (oz0 - G.z) * G.out.z, s1 = (nx - G.x) * G.out.x + (nz - G.z) * G.out.z;
        if ((s0 > 0) !== (s1 > 0) && Math.abs((nx - G.x) * G.out.z - (nz - G.z) * G.out.x) > G.half) { nx = ox0; nz = oz0; avx[i] = 0; avz[i] = 0; }
        // nor through the house, the fountain, a hedge: along it
        if (m.yard && yardHit(m.yard, nx, nz) && !yardHit(m.yard, ox0, oz0)) {
          const side = h01(i, 6, 7) < 0.5 ? -1 : 1, st = Math.hypot(nx - ox0, nz - oz0);
          if (!yardHit(m.yard, nx, oz0) && Math.abs(nx - ox0) > st * 0.3) nz = oz0;
          else if (!yardHit(m.yard, ox0, nz) && Math.abs(nz - oz0) > st * 0.3) nx = ox0;
          else if (Math.abs(avz[i]) > Math.abs(avx[i])) { nz = oz0; nx = ox0 + side * st; if (yardHit(m.yard, nx, nz)) nx = ox0; }
          else { nx = ox0; nz = oz0 + side * st; if (yardHit(m.yard, nx, nz)) nz = oz0; }
        }
      }
      ax[i] = nx; az[i] = nz;
      if (dodging && holdish) { const mx = nx - ox0, mz = nz - oz0; brx[i] += mx; brz[i] += mz; arx[i] += mx; arz[i] += mz; }
      const sp = stepped || watching ? Math.hypot(nx-ox0,nz-oz0)/ddt : Math.hypot(avx[i], avz[i]);
      asp[i] = sp;
      if (watching || (close && Math.abs(yieldUntil[i]) > m.t && !aact[i])) {
        const look = watching ? approach.face : sp>.15 ? Math.atan2(avx[i],avz[i]) : faceOf(i,m);
        const turn = look - ahd[i];
        ahd[i] += clamp(Math.atan2(Math.sin(turn),Math.cos(turn)), -5*ddt, 5*ddt);
      } else if (sp > 0.15) ahd[i] = Math.atan2(avx[i], avz[i]);
      else if (aact[i] === ACT.ring && m.fight) ahd[i] = Math.atan2(m.fight.x - ax[i], m.fight.z - az[i]) + (m.him && m.him.guard ? Math.PI : 0);
      else if ((aact[i] === ACT.wait || aact[i] === ACT.cover) && (S.panicT[i] > 0 || m.fleeFrom || m.alarm > 0)) { const f = scareAt(i, m); ahd[i] += (((Math.atan2(f.x - ax[i], f.z - az[i]) - ahd[i] + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, ddt * (3 + 3 * h01(i, 9, 118))); }
      else if (m.stage === "rally" || m.hold || (m.bar && m.stage === "confront")) { const want = faceOf(i, m); ahd[i] += (((want - ahd[i] + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, ddt * 2); }
      else if (L && aside[i] === 0) ahd[i] = Math.atan2(-L.nx, -L.nz);
      aph[i] += ddt * (sp > 0.15 ? sp * (sp > RUN_AT ? GAIT.run : aact[i] === ACT.flee && GAS.length && S.panicT[i] <= 0 ? GAIT.cough : walkOf(i).radPerM) : 0);     // the baked stride: feet do not skate
      S.posT[i] = ST.clock();
      if (aclimb[i] > 0 && (arole[i] !== ROLE.climber || !L || (m.bar && m.give > 0.15) || (m.clash && m.clash.on))) aclimb[i] = Math.max(0, aclimb[i] - ddt * 1.2);
      if (aact[i] === ACT.climb && !(aclimb[i] > 0)) aact[i] = 0;
      // (a cover-taker crouches on his own feet: the coverHead clip; only the
      // old seated stand-in sat 0.45 below its chair)
      if (!coarse || (stepN & 7) === 0 || aact[i] === ACT.cover) {
        // the floor under a body that has not moved is the floor it had (a
        // packed knot shuffles in place: thousands of floor queries a second
        // for the same few centimetres), asked again every 32 steps anyway
        const fdx = ax[i] - aflx[i], fdz = az[i] - aflz[i];
        if (!(fdx * fdx + fdz * fdz <= 4e-4) || ((stepN + i) & 31) === 0) { afly[i] = floorAt(ax[i], az[i]); aflx[i] = ax[i]; aflz[i] = az[i]; }
        ay[i] = afly[i] + aclimb[i] - (aact[i] === ACT.cover && CL.coverHead == null ? 0.45 : 0);
      }
      if (aside[i] === 1) { const Lo = lineOf(i); if (Lo && !Lo.broken && !aout[i]) ahd[i] = faceIn(Lo, i); }
    }
    if (m._culled) cull(m);
  }
  // up against the line between the two crowds: how far he would be inside it (below 0), and he counts as one of those who push
  function atWall(W, m, i, x, z, w) {
    if (Math.abs(lineAlong(W, x, z)) > W.half + 0.8) return 0;
    const s = lineSide(W, x, z) * (W.mob === m.id ? 1 : -1) - faceAt(W, m); if (s < -3.6 || s > 3.4) return 0;
    if (aact[i] !== ACT.flee) m.wallN += w;
    if (s < 1.2 && arole[i] !== ROLE.climber) frontActs(i, m, W, SIM_DT * w);
    return s;
  }
  // which way a person in a standing crowd looks: at what they came for; a
  // leader on the bullhorn at the people he leads
  function faceOf(i, m) { const c = m.clash; if (afile[i] & 1 && !(c && c.on)) return m.face; if (c && !c.on) { const s = c.a === m ? 1 : -1; if ((ax[i] - m.centroid.x) * c.nx * s + (az[i] - m.centroid.z) * c.nz * s > -m.knotR * 0.35) return Math.atan2(c.nx * s, c.nz * s); } return arole[i] === ROLE.leader ? m.face + Math.PI : m.face + turned(i, m); }
  // nobody stands squared to it like a soldier; calm, one in eight has turned to whoever he came with
  function turned(i, m) { const u = h01(i, 5, 111); return m.mood < 2 && u > 0.88 && !holds(arole[i]) ? (u > 0.94 ? 1.5 : -1.5) : (u - 0.44) * 0.75; }
  // at the back or the sides of it (never the front: that is the barrier)
  function atEdge(i, m) {
    const fx = Math.sin(m.face), fz = Math.cos(m.face), sa = Math.sqrt(m.aspect);
    const dep = brx[i] * fx + brz[i] * fz, lat = brx[i] * fz - brz[i] * fx, a = lat / sa, b = dep * sa, r = m.rad;
    return a * a + b * b > r * r * 0.67;
  }
  // a few seconds' life in a standing crowd
  function shuffle(i, m) {
    ashuf[i] = m.t + 6 + h01(i, stepN, 71) * 14;
    if (arole[i] === ROLE.leader) {                                   // pacing along the front
      const w = (h01(i, stepN, 74) - 0.5) * 2.4;
      arx[i] = brx[i] + Math.cos(m.face) * w; arz[i] = brz[i] - Math.sin(m.face) * w;
      return;
    }
    const tr = atrait[i];
    if ((tr & TR_MOVER) && h01(i, stepN, 72) < 0.6 && m.agents.length > 8) {
      // off to another bunch: trade places with someone there (the density holds)
      const j = m.agents[(h01(i, stepN, 75) * m.agents.length) | 0];
      if (j !== i && amob[j] === m.slot && aside[j] === 0 && aact[j] === 0 && arole[j] !== ROLE.leader) {
        const tx = brx[i], tz = brz[i]; brx[i] = brx[j]; brz[i] = brz[j]; brx[j] = tx; brz[j] = tz;
        arx[i] = brx[i]; arz[i] = brz[i]; arx[j] = brx[j]; arz[j] = brz[j];
        return;
      }
    }
    if ((tr & TR_EDGE) && m.stage === "rally" && m.mood < 2 && atEdge(i, m) && h01(i, stepN, 73) < 0.12) {
      // somebody at the fringe has had enough (somebody else turns up below)
      // away from the middle, never toward what they face (that is the gate)
      const kc = m.kc || { x: 0, z: 0 };
      let ux = brx[i] - kc.x, uz = brz[i] - kc.z; const d = Math.hypot(ux, uz) || 1; ux /= d; uz /= d;
      const ffx = Math.sin(m.face), ffz = Math.cos(m.face), fw = ux * ffx + uz * ffz;
      if (fw > 0.2) { ux -= ffx * (fw + 0.3); uz -= ffz * (fw + 0.3); const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; }
      aact[i] = ACT.leave; atim[i] = 45;
      arx[i] = brx[i] + ux * 48; arz[i] = brz[i] + uz * 48;
      return;
    }
    // the weight from one foot to the other, half a step this way or that
    arx[i] = brx[i] + (h01(i, stepN, 76) - 0.5) * 0.7; arz[i] = brz[i] + (h01(i, stepN, 77) - 0.5) * 0.7;
  }
  // walking off the fringe; out of sight, the same person comes back in from
  // somewhere else (people come and go: nobody pops in view)
  const _lp = { x: 0, y: 0, z: 0 };
  function leaving(i, m) {
    const qx = m.at.x + arx[i] - ax[i], qz = m.at.z + arz[i] - az[i];
    const there = qx * qx + qz * qz < 4 || atim[i] <= 0;
    if (!there || (stepN + i) % 8) return;
    if (!unseenRow(i)) { if (atim[i] <= 0) { aact[i] = 0; arx[i] = brx[i]; arz[i] = brz[i]; } return; }
    const kc = m.kc || { x: 0, z: 0 };
    const bx = brx[i] - kc.x, bz = brz[i] - kc.z;
    const d = Math.hypot(bx, bz) || 1;
    const a = Math.atan2(bz, bx) + (h01(i, stepN, 81) - 0.5) * 2.2;
    const r = d + 30 + h01(i, stepN, 82) * 15;
    const px = m.at.x + kc.x + Math.cos(a) * r, pz = m.at.z + kc.z + Math.sin(a) * r;
    _lp.x = px; _lp.y = floorAt(px, pz); _lp.z = pz;
    const q = keepOut(m, px, pz);
    if ((CBZ.leave && CBZ.leave.unseen && !CBZ.leave.unseen(_lp)) || q.moved || blockedAt(px, pz)) { atim[i] = 2; arx[i] = ax[i] - m.at.x; arz[i] = az[i] - m.at.z; return; }
    if (arig[i] >= 0) dropRig(i);
    ax[i] = px; az[i] = pz; ay[i] = _lp.y; avx[i] = 0; avz[i] = 0; S.posT[i] = ST.clock();
    aact[i] = 0; arx[i] = brx[i]; arz[i] = brz[i];
    ashuf[i] = m.t + 20 + h01(i, stepN, 83) * 20;
  }
  /* WHAT IS THROWN IS THROWN AT SOMEBODY, and lands. A bottle in the arm of a
     man at the front goes for one of the men behind the barrier (or for the
     President, when he is standing out there), a little off, as thrown things
     are; whoever it finds is hit by it (tickShots). */
  function markOf(i, m) {
    const P = player(), pr = CBZ.presidency && CBZ.presidency.current ? CBZ.presidency.current() : null;
    if (P && pr && pr.kind === "player" && !m.support && !(CBZ.player && CBZ.player.driving) && Math.hypot(P.x - ax[i], P.z - az[i]) < 24 && h01(i, stepN, 101) < 0.5) return P;
    const G = m.bar.guards ? m.bar.guards() : null, L = m.line && !m.line.broken ? m.line : null;
    if (L && L.officers.length && h01(i, stepN, 102) < 0.6) { const o = L.officers[(h01(i, stepN, 103) * L.officers.length) | 0]; if (amob[o] === m.slot) return { x: ax[o], y: ay[o], z: az[o] }; }
    if (!G || !G.length) return null;
    let best = null, bd = 26 * 26;
    for (let k = 0; k < G.length; k++) {
      const g0 = G[(k + i) % G.length]; if (!g0 || g0.dead || !g0.pos) continue;
      const dx = g0.pos.x - ax[i], dz = g0.pos.z - az[i], d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = g0.pos; if (h01(i, stepN + k, 104) < 0.4) break; }
    }
    return best;
  }
  const LET_GO = 0.42;                 // s from the arm going back to the thing leaving the hand
  function throwAt(i, m, q) {
    const d = Math.hypot(q.x - ax[i], q.z - az[i]), off = 0.5 + d * 0.07;
    const s = lob(ax[i], ay[i] + 1.9, az[i], q.x + (h01(i, stepN, 105) - 0.5) * 2 * off, q.z + (h01(i, stepN, 106) - 0.5) * 2 * off, "bottle", 0.6 + d * 0.03, (q.y || 0) - floorAt(q.x, q.z)); s.t = -LET_GO; aonce[i] = ST.clock();
    s.m = m; s.x0 = ax[i]; s.z0 = az[i];
  }
  function landed(s) {
    const m = s.m; if (!m || m.gone) return;
    const P = player();
    if (CBZ.sfxAt && P && Math.hypot(P.x - s.x, P.z - s.z) < 60 && h01(stepN, SHOTS.length, 107) < 0.6) { try { CBZ.sfxAt("glass", s.x, s.z, { volume: 0.5 }); } catch (e) {} }
    const R = 0.62;
    if (P && CBZ.player && !CBZ.player.dead && Math.hypot(P.x - s.x, P.z - s.z) < R && s.y > (P.y || 0) - 0.5 && s.y < (P.y || 0) + 1.9 && CBZ.cityHurtPlayer) {
      try { CBZ.cityHurtPlayer(4, s.x0, s.z0, "hit by a bottle", false, null, true); } catch (e) {}
      return;
    }
    const G = m.bar && m.bar.guards ? m.bar.guards() : null;
    let hit = null;
    if (G) for (let k = 0; k < G.length && !hit; k++) { const q = G[k]; if (q && !q.dead && q.pos && Math.hypot(q.pos.x - s.x, q.pos.z - s.z) < R) hit = q; }
    for (let k = 0; k < RIGS.length && !hit; k++) { const Rg = RIGS[k]; if (Rg && Rg.cop && Rg.ped && !Rg.ped.dead && amob[Rg.i] === m.slot && Math.hypot(Rg.ped.pos.x - s.x, Rg.ped.pos.z - s.z) < R) hit = Rg.ped; }
    if (!hit) return;
    STATS.struck++;
    // (it bruises and it staggers: a man in a helmet is not killed by a bottle, but a quarter of an hour of them wears him down)
    if (hit.hp > 12) hit.hp -= 3;
    if (CBZ.body && CBZ.body.hit) { try { CBZ.body.hit(hit, { fromX: s.x0, fromZ: s.z0, force: 2 }); } catch (e) {} }
  }
  // the front rank: throw, climb, fight
  function frontActs(i, m, L, dt) {
    if (aact[i] === ACT.flee || aact[i] === ACT.throw || aact[i] === ACT.fight) return;
    const r = arole[i];
    if (r === ROLE.thrower && acd[i] <= 0 && m.anger > 0.35) {
      aact[i] = ACT.throw; atim[i] = 0.8; acd[i] = (m.bar ? 14 - 9 * m.anger : 4) + h01(i, stepN, 3) * 5;
      const fx = Math.sin(m.face), fz = Math.cos(m.face);
      // at somebody: one of the men behind the barrier, or him, if he is standing there
      const mark = m.bar ? markOf(i, m) : null;
      if (mark) { throwAt(i, m, mark); return; }
      const tx = L ? (L.cx + L.tx * (h01(i, stepN, 1) - 0.5) * L.half * 1.6 - L.nx * 1.5) : (m.at.x + fx * 4 + (h01(i, stepN, 1) - 0.5) * 10);
      const tz = L ? (L.cz + L.tz * (h01(i, stepN, 2) - 0.5) * L.half * 1.6 - L.nz * 1.5) : (m.at.z + fz * 4 + (h01(i, stepN, 2) - 0.5) * 10);
      lob(ax[i], ay[i] + 1.9, az[i], tx, tz, "bottle", 0.9).t = -LET_GO; aonce[i] = ST.clock();
      if (!m.bar) m.anger = clamp(m.anger + 0.004, 0, 1);
    } else if (r === ROLE.climber && m.anger > 0.45 && !(m.bar && m.give > 0.15)) {      // (the racks lie on the ground by then: there is nothing left to stand on)
      aact[i] = ACT.climb;
      aclimb[i] = Math.min(1.05, aclimb[i] + dt * 0.7);
    } else if (r === ROLE.fighter && acd[i] <= 0 && m.anger > 0.4) {
      aact[i] = ACT.fight; atim[i] = 1.2 + h01(i, stepN, 4); acd[i] = 2.5 + h01(i, stepN, 6) * 2;
      const ped = rigPed(i);
      if (ped) {
        const cop = nearestSecurityRig(ped.pos.x, ped.pos.z, 8.0);
        if (cop) {
          const d = Math.hypot(cop.pos.x - ped.pos.x, cop.pos.z - ped.pos.z);
          if (d <= 2.4 && CBZ.verbs && CBZ.verbs.strike) {
            try { CBZ.verbs.strike(ped, cop, { kind: h01(i, stepN, 5) < 0.5 ? "shove" : "jab" }); } catch (e) {}
            if (m.stage === "confront" && !m.bar) m.pressure += 0.35;
          } else if (m.stage === "confront" && m.anger >= 0.62 && !m.bar) {
            ped.rage = cop; ped.state = "fight";
            if (ped.target && ped.target.set) ped.target.set(cop.pos.x, 0, cop.pos.z);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- rigs (the near ring)
  const RIGS = [];          // {i, ped, cop}
  function rigPed(i) { if (abod[i]) return abod[i]; const k = arig[i]; return k >= 0 && RIGS[k] ? RIGS[k].ped : null; }
  function nearestCopRig(x, z, r) {
    let best = null, bd = r * r;
    for (let k = 0; k < RIGS.length; k++) { const R = RIGS[k]; if (!R || !R.cop || !R.ped || R.ped.dead || lying(R.ped)) continue; const dx = R.ped.pos.x - x, dz = R.ped.pos.z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = R.ped; } }
    return best;
  }
  function nearestSecurityRig(x, z, r) {
    let best = nearestCopRig(x, z, r);
    let bd = best ? (best.pos.x - x) * (best.pos.x - x) + (best.pos.z - z) * (best.pos.z - z) : r * r;
    const gd = CBZ.protection && CBZ.protection.gateDefenseCount ? CBZ.protection.gateDefenseCount() : null;
    if (gd && Array.isArray(gd.guards)) {
      for (let k = 0; k < gd.guards.length; k++) {
        const g0 = gd.guards[k];
        if (!g0 || g0.dead || !g0.pos || lying(g0)) continue;
        const dx = g0.pos.x - x, dz = g0.pos.z - z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = g0; }
      }
    }
    const cops = CBZ.cityCops;
    if (Array.isArray(cops)) {
      for (let k = 0; k < cops.length; k++) {
        const c = cops[k];
        if (!c || c.dead || !c.pos || lying(c)) continue;
        if (c._protRole !== "captain" && !c._presPublic && c._protUnit !== "mansion") continue;
        const dx = c.pos.x - x, dz = c.pos.z - z, d = dx * dx + dz * dz;
        if (d < bd) { bd = d; best = c; }
      }
    }
    return best;
  }
  function rigCount(cop) { let n = 0; for (let k = 0; k < RIGS.length; k++) if (RIGS[k] && !!RIGS[k].cop === !!cop) n++; return n; }
  const JOBS = ["electrician", "teacher", "retiree", "student", "nurse", "truck driver", "office worker", "farmer", "mechanic", "shop assistant", "veteran", "pastor"];
  // Only background recruitment can yield. Contact, orders and gunfire
  // still call makeRig directly and take ownership immediately.
  let PREP = null;
  function cancelPrep() {
    const J = PREP;
    PREP = null;
    J?.it.return?.();
  }
  function guardOptions(i) {
    return { job: "soldier", archetype: "military", kind: "security", armed: true, weapon: "Rifle", aggr: 0.3, face: ahd[i], src: "mob:guard", allowVisibleSpawn: true };
  }
  function personOptions(i) {
    const m = MOBS[amob[i]], k = m.agents.indexOf(i), small = !!CBZ.isMobileDevice;
    // THE SAME PERSON: built with the crowd member's body, skin, shirt and
    // hair style, then painted with the rest of the look (crowdgpu rigOpts
    // + dressRig), so the one who walks up is the one you were watching
    const G = CBZ.crowdGPU, lo = G && alook[i] >= 0 ? G.rigOpts(alook[i]) : {};
    return Object.assign({
      job: JOBS[(h01(k, m.seed, 31) * JOBS.length) | 0], kind: "civilian", archetype: "resident", face: ahd[i],
      armed: false, aggr: arole[i] === ROLE.fighter ? 0.6 : 0.15 + m.violent * 0.2, wealth: 0.35 + h01(k, m.seed, 32) * 0.3,
      gender: abody[i] ? "f" : "m", skin: askin[i], outfit: ashirt[i], src: "mob:" + m.id,
      // (he is made further off than one can see, or out of sight; hidden till the lens looks
      // away, he was an invisible wall in front of a crowd)
      allowVisibleSpawn: true, _mobLod: small,
      beard: null, stature: S.scale[i], physique: S.girth[i] < 0.975 ? "slim" : S.girth[i] < 1.03 ? "average" : S.girth[i] < 1.07 ? "athletic" : "stocky",
    }, lo, uniformOf(i) ? { outfit: uniformOf(i) } : null);
  }
  // what a crowd's uniform is, as clothes (city/outfits.js makes it once; every one of them wears the same)
  function uniformOf(i) {
    const m = MOBS[amob[i]], K = m && !aside[i] && (afile[i] & 2) ? m.kit : null; if (!K || !K.cut || !CBZ.cityUniform) return null;
    return CBZ.cityUniform(m.cause + ":" + K.shirt, m.name, { cut: K.cut, long: 1, torso: K.shirt, collar: K.collar != null ? K.collar : K.shirt, accent: K.trim != null ? K.trim : K.shirt, legs: K.pants, foot: "combat", shoes: 0x141416, worn: K.worn, wornHex: K.wornHex, mark: K.mark });
  }
  const HAT = [null, "ballcap", "beanie", null, null, "crown", "beret"];             // (gearCode's hatKind: entities/crowdgpu.js HATS)
  const hatOf = (i) => HAT[ahat[i]] || null;
  const soldierly = (i) => { const L = aside[i] === 1 && lineOf(i); return !!L && (L.kind === "guard" || L.kind === "army"); };
  // what he will put on over it: a soldier's helmet, somebody's cap (made with him, a piece at a time)
  function* extras(i, ch) {
    if (aside[i] === 1) { if (CBZ.cityArmorSteps) yield* CBZ.cityArmorSteps(ch, ["helmet"]); }
    else if (CBZ.crowdGPU && alook[i] >= 0) {
      // (what he wore in the crowd: his shape, his cloth and his hair were cut in the step he came, up to 240 ms)
      const cut = CBZ.lookShapeLater = []; try { CBZ.crowdGPU.dressRig(ch, alook[i], !!uniformOf(i)); } finally { CBZ.lookShapeLater = null; }
      yield; for (const it of cut) yield* it; ch._mobLook = alook[i];
    }
    if (aside[i] !== 1 && hatOf(i) && CBZ.headwear) yield* CBZ.headwear.steps(ch, hatOf(i), { color: ahatc[i] });
  }
  function makeRig(i, made) {
    if (PREP && PREP.i === i) cancelPrep();
    const m = MOBS[amob[i]]; if (!m || m.far) return false;
    let ped = null, cop = aside[i] === 1;
    const x = ax[i], z = az[i], small = !!CBZ.isMobileDevice;      // (the light limbs from six metres, the middle head from seven: forty whole people stood round the microphone)
    try {
      if (cop) {
        const L = lineOf(i);
        if (L && (L.kind === "guard" || L.kind === "army") && CBZ.cityPostNpc) {
          ped = made || CBZ.cityPostNpc(x, z, guardOptions(i));
          if (ped) ped.organization = "military";
        } else if (CBZ.citySpawnCop) {
          ped = CBZ.citySpawnCop(x, z, false);
          if (ped && ped.pos && ped.pos.set) ped.pos.set(x, floorAt(x, z), z);
          // (his place in the line is a post like any other. A police officer never read a move order: made whole he went off
          // on his beat, his shield on his back, and the rest were sent home one by one as "too many out")
          if (ped && L && CBZ.cityPostStand) { const p = CBZ.cityPostStand(ped, { x: atx[i], z: atz[i], face: faceIn(L, i), kind: "guard", tag: "mob:line", job: "police officer", relaxed: true, driven: true }); if (p) p.tol = 0.3; }
        }
        if (ped && CBZ.cityArmorDressPed) { try { CBZ.cityArmorDressPed(ped, ["helmet"]); } catch (e) {} }
        if (ped) giveShield(ped);
        if (ped && small) { ped._mobLod = true; if (ped.char) ped.char.inCrowd = true; }
      } else if (CBZ.cityPostNpc) {
        const G = CBZ.crowdGPU;
        ped = made || CBZ.cityPostNpc(x, z, personOptions(i));
        if (ped && small) { ped._mobLod = true; if (ped.char) ped.char.inCrowd = true; }
        if (ped && ped.char && G && alook[i] >= 0) {
          if (made && ped.char._mobLook === alook[i]) ped.char._mobLook = null; else G.dressRig(ped.char, alook[i], !!uniformOf(i));
          // (on his head what was on it: whole bodies wore hats by the dice and those behind them none, and that alone drew the line)
          if (CBZ.headwear) CBZ.headwear.wear(ped.char, hatOf(i), { owner: "outfit", color: ahatc[i] });
          // and in step: the stride carries on from the crowd's gait phase
          const wc = G.clip("walk");
          if (wc) ped.char.phase = wc.phase0 + aph[i];
          if (CBZ.walkStyle && !cop) { ped.char._wsWho = ped; CBZ.walkStyle.know(ped.char, { style: walkOf(i).like, seed: i }); }
        }
      }
      if (made) {                       // (they all kept walking while he was made)
        made.pos.set(x, floorAt(x, z), z); made.group.position.copy(made.pos); made.group.rotation.y = ahd[i];
      }
    } catch (e) {
      // Once posted, this person is in cityPeds. Keep ownership even
      // when an optional hat, stride or shield could not be attached.
      if (!ped) return false;
    }
    if (!ped) return false;
    ped.staffPost = null;
    ped._mob = m.id; ped._mobAgent = i; if (!cop) ped._cause = m.cause;
    if (!cop && agun[i]) { ped.armed = true; ped.weapon = GUNS[agun[i]]; ped.ammo = aammo[i] || 12; ped._holstered = false; if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(ped); } catch (e) {} } }
    // the friends he came with are his clique (city/brain_city.js reads it)
    if (!cop) ped.cliqueId = m.id + ":" + afr[i];
    if (!cop && !agun[i]) {
      const props = PP();
      if (props) {
        try {
          if (arole[i] === ROLE.sign) props.sign(ped, m.slogans[asign[i] % m.slogans.length], m.board);
          else if (arole[i] === ROLE.flag) props.flag(ped, flagOf(i, m));
          else if (arole[i] === ROLE.torch && props.torch) props.torch(ped);
          else if (arole[i] === ROLE.leader && props.bullhorn) props.bullhorn(ped);
        } catch (e) {}
      }
    }
    let k = RIGS.indexOf(null); if (k < 0) { k = RIGS.length; RIGS.push(null); }
    RIGS[k] = { i: i, ped: ped, cop: cop, t: 0, hp0: ped.hp, ko0: !!ped.ko, dead0: !!ped.dead, bang: false };
    arig[i] = k;
    S.hide[i] = 1;                    // the rig IS this person now (drawn and hit as a ped)
    STATS.peakRigs = Math.max(STATS.peakRigs, rigCount(false));
    return true;
  }
  // (entities/riotshield.js, held by entities/shieldarm.js: raised it stops what hits it)
  let shieldN = 0;
  /* HOW A LINE STANDS. The shield was up before the chin from the first minute to the last: ten men in one attitude before a
     crowd that sang. Now it hangs at his side while nothing is wrong, and each of them looks along the crowd in his own time;
     when they are angry, somebody runs or shoots, or they are at the line, it comes up, one man after the other. */
  function onGuard(m, L, ped) {
    return m.mood >= 2 || m.scareT > 0 || (L && (L.fireT > 0 || L.advance > 0)) || (m.clash && (m.clash.on || m.siege)) || m.breached || m.stage === "confront" || m.stage === "breach" || (ped._post && ped._post.foe) || (g.wanted | 0) > 0;
  }
  function lineStand(i, m, L, ped, face, R) {
    const up = onGuard(m, L, ped), RS = CBZ.riotShield; if (up) R.calmT = m.t + 4 + 5 * h01(i, 3, 163);
    if (ped._mobShield && RS && up !== !!R.shieldUp && (up ? h01(i, (m.t * 4) | 0, 164) < 0.5 : m.t > (R.calmT || 0))) { R.shieldUp = up; RS.guard(ped, up); }
    return up ? face : face + (ran(i, m, 6, 162) - 0.5) * 0.9;
  }
  function giveShield(ped) {
    const RS = CBZ.riotShield; if (!ped || !ped.char || !RS) return;
    const H = RS.take(ped, "clear", { word: "POLICE", up: false, seed: 3 + (shieldN++ % 7) }); ped._mobShield = H && H.obj;
  }
  function dropRig(i) {
    const k = arig[i]; arig[i] = -1;
    if (S.life[i] === ST.ALIVE) S.hide[i] = 0;
    const R = k >= 0 ? RIGS[k] : null; if (!R) return; RIGS[k] = null;
    letGo(R);
  }
  function letGo(R) {
    const ped = R.ped;
    if (!ped) return;
    ped.moveOrder = null;
    if (ped._mobPose) { ped._mobPose = null; if (ped.char && CBZ.setCharPose) { try { CBZ.setCharPose(ped.char, "stand"); } catch (e) {} } }
    if (ped._mobCover) { ped._mobCover = false; if (ped.char && CBZ.setCharPose) { try { CBZ.setCharPose(ped.char, "stand"); } catch (e) {} } }
    if (ped.dead) return;            // a body stays where it fell
    if (R.cop) {
      if (CBZ.cityPostRelease) { try { CBZ.cityPostRelease(ped, "stand-down"); } catch (e) {} }
      if (ped.group && ped.group.parent) ped.group.parent.remove(ped.group);
      const Lc = CBZ.cityCops; if (Lc) { const j = Lc.indexOf(ped); if (j >= 0) Lc.splice(j, 1); }
      const Lp = CBZ.cityPeds; if (Lp) { const j = Lp.indexOf(ped); if (j >= 0) Lp.splice(j, 1); }
    } else {
      // Custody can refuse the handoff. That actor still owns his rig.
      try { if (!CBZ.cityUnpostNpc?.(ped)) return; } catch (e) { return; }
    }
    // Only a discarded body reaches here. A returning row is made afresh.
    // Otherwise both rosters retain the old rig for seconds and the face
    // sweep even restores its near head after it has left the scene.
    const ch = ped.char;
    if (ped.group?.parent || !ch || ch.group !== ped.group) return;
    HELD.delete(ped); CBZ.vitals?.reset?.(ped); CBZ.farcullForget?.(ped.group);
    if (ch._lookJ) { ch._lookJ.drop(); ch._lookJ = null; }
    CBZ.pedInstanceForget?.(ped.group);
    CBZ.forgetGunJobs?.(ch);
    CBZ.faceForget?.(ch);
    CBZ.wristwatch?.forget?.(ch);
  }
  // out of the gas with an arm over his mouth; from shots bent double, for as long as he thinks they are meant for him
  function runPose(i) { return aact[i] !== ACT.flee ? null : S.panicT[i] <= 0 && GAS.length ? "pubCough" : S.panicT[i] > 5 && h01(i, 4, 115) < 0.1 ? "pubDuck" : null; }
  // a number of his own that changes every so many seconds, not everybody's at once
  function ran(i, m, secs, salt) { return h01(i, (m.t / secs + h01(i, 2, 147) * secs) | 0, salt); }
  /* WHAT HE DOES WITH HIS HANDS (poses.js; null: what his own way of standing has them do, city/tells.js). Each his own, and
     something else after a while; only a chant is one rhythm, everybody's fist up on the same beat. */
  function poseOf(i, m) {
    if (roadRole[i] && roadHot(m)) return runPose(i);
    const act = aact[i]; if (act === ACT.throw) return "pubThrow"; if (act === ACT.flee) return runPose(i); if (holds(arole[i]) || act === ACT.wait || act === ACT.leave || act === ACT.down) return null;
    const c = m.clash, on = c && (c.on || m.siege), d = on && acb[i] >= 0 ? acb[i] : 99;
    if (d < 5.5) { const u = ran(i, m, 3, 158); return d < 1.7 ? (u < 0.6 ? "pubPush" : "pubJeer") : u < 0.5 ? "pubPush" : u < 0.85 ? "pubJeer" : "pubFist"; }
    if (act === ACT.ring) { const u = ran(i, m, 4, 138); return m.him || ramHot(m) ? (m.support && !(ramHot(m) && m.ram.n > 0) ? (m.him && m.him.guard ? (u < 0.5 ? "pubJeer" : null) : u < 0.5 ? "pubCheer" : u < 0.7 ? "pubFist" : null) : u < 0.5 ? "pubJeer" : u < 0.8 ? "pubFist" : null) : atmp[i] > 0.6 ? "pubFist" : null; }
    if (act === ACT.cheer || act === ACT.climb) return "pubCheer";
    if (m.breached) { const u = ran(i, m, 4, 155); return u < 0.3 ? "pubFist" : u < 0.5 ? "pubCheer" : u < 0.7 ? "pubJeer" : null; }
    if (act === ACT.fight) return h01(i, 8, 146) < 0.7 ? "pubJeer" : "pubPush";
    if (c) { const u = ran(i, m, 5, 148), s = c.a === m ? 1 : -1, back = (ax[i] - m.centroid.x) * c.nx * s + (az[i] - m.centroid.z) * c.nz * s < -m.knotR * 0.1; return on && d < 7 ? (u < 0.4 ? "pubPush" : u < 0.7 ? "pubJeer" : "pubFist") : back && h01(i, 9, 156) < 0.7 ? null : u < 0.36 ? "pubJeer" : u < 0.6 ? "pubFist" : u < 0.7 ? "pubCheer" : null; }
    if (m.bar && m.press > 0.3 && m.stage === "confront" && arx[i] * Math.sin(m.face) + arz[i] * Math.cos(m.face) > -7 - 5 * h01(i, 6, 116)) return h01(i, 6, 149) < 0.75 ? "pubPush" : "pubJeer";
    if (act === ACT.push) return "pubPush";
    return m.stage !== "disperse" && m.chantPulse > 0 || (m.top != null && atmp[i] > 1.35 - m.anger && ran(i, m, 4, 161) < 0.45) ? "pubFist" : null;      // (between the chants now one of the hot-headed, now another)
  }
  // his standing order, given again every step in the one he has (another system's is replaced, never written into)
  function orderTo(ped, x, z, speed, stop, face, strafe) {
    let o = ped.moveOrder;
    if (!o || !o._mob) o = ped.moveOrder = { _mob: true, x: 0, z: 0, speed: 0, stop: 0, face: undefined, strafe: false, vffX: 0, vffZ: 0, leg: false, t: 0 };
    o.x = x; o.z = z; o.speed = speed; o.stop = stop; o.face = face; o.strafe = strafe; o.vffX = o.vffZ = 0; o.leg = false; o.t = now();
  }
  function rigFollow(i, m, vmax, pass) {
    const R = RIGS[arig[i]]; const ped = R && R.ped;
    if (!ped) { arig[i] = -1; return; }
    // YOU HIT ONE (or anybody did): his friends and the hot-headed answer
    const hp = ped.hp, ko = (ped.ko || 0) > 0;
    if (!R.carContact && R.hp0 != null && aside[i] === 0 && ((hp != null && hp < R.hp0 - 0.5) || (ko && !R.ko0) || (ped.dead && !R.dead0))) hitOn(i, m, ped);
    R.carContact = false; R.hp0 = hp; R.ko0 = ko; R.dead0 = !!ped.dead;
    if (ped.dead) {
      // a marcher who dies stays down, out of the mob: the body is the rig's,
      // the count is the crowd's (crowdstore.js joins it to whatever is
      // being counted here: the bomb, the shooting). Whatever he held falls
      // (an officer killed through the cop funnel never passed cityKillPed).
      dropHeldProp(ped, null);
      if (aside[i] === 1 && m) copLost(i, m, true, ped);
      aact[i] = ACT.down;
      RIGS[arig[i]] = null; arig[i] = -1;
      m._culled = true;                       // taken out of the lists after the step loop
      ST.noteDead(i, null, { logged: !!ped._mobLogged });
      ped._mobLogged = false;
      const by = (ped._vt && ped._vt.by) || (ped.mem && ped.mem.pos ? ped.mem : null);
      if (aside[i] === 0 && states(by)) { m.slain = (m.slain | 0) + 1; m.slainBy = tellBy(by, ped._vt && ped._vt.cause, ped); }
      if (amob[i] >= 0) { amob[i] = -1; agentsN--; if (aside[i] === 0) { m.dead = (m.dead | 0) + 1; if (agun[i]) m.gunDead = (m.gunDead | 0) + 1; } }
      return;
    }
    if (aside[i] === 0 && !ped._stormer && walled(m)) {
      const qp = CBZ.perimeter.clampOut(ped.pos.x, ped.pos.z, _KO);
      if (qp.moved) {
        ped.pos.x = qp.x; ped.pos.z = qp.z;
        if (ped.group) { ped.group.position.x = qp.x; ped.group.position.z = qp.z; }
      }
      if (ped.target && ped.target.set) {
        const qt = CBZ.perimeter.clampOut(ped.target.x, ped.target.z, _KO);
        if (qt.moved) ped.target.set(qt.x, ped.target.y || 0, qt.z);
      }
      const qg = CBZ.perimeter.clampOut(atx[i], atz[i], _KO);
      if (qg.moved) { atx[i] = qg.x; atz[i] = qg.z; }
    }
    // (on the ground, not on a gate's frame, a car's roof or whatever he was carried onto in the press)
    if (!ped._stormIn && !ped._traversal && !(ped.ko > 0) && !ped.ragdoll && aclimb[i] <= 0 && ped.pos.y > floorAt(ped.pos.x, ped.pos.z) + 1.1) { ped.pos.y = floorAt(ped.pos.x, ped.pos.z); if (ped.group) ped.group.position.y = ped.pos.y; }
    ax[i] = ped.pos.x; az[i] = ped.pos.z; ay[i] = ped.pos.y || 0;
    if (m.clash && m.clash.on && aside[i] === 0) inClash(m, i);
    // A witness called up after the collision must not turn a runner
    // into a spectator. Leave the route alone once the runner has it.
    const escaping = roadRole[i] && roadHot(m) && !ped.rage && !ped._stormer && !ped.restraint && !ped.ko;
    if (escaping && (aact[i] === ACT.flee || aact[i] === ACT.wait)) {
      leaveAudience(ped);
      if (aact[i] === ACT.wait) { ped.moveOrder = null; return; }
    }
    // TAKING COVER: down on his heels, hands over his head (poses.js
    // coverHead), what he held let go first; back up when the mob sends him.
    // Never keep coverHead crouch stuck on a rig whose brain is actively
    // fleeing or fighting (prevents mid-run squat/stand crouch flickering).
    if (ped._take) return;                                  // (he is at an officer: tickTakes walks him)
    if (ped._goShield && !ped.rage && able(ped)) { ped.moveOrder = { x: ped._goShield.x, z: ped._goShield.z, speed: 2.6, stop: 0.5, t: now() }; return; }
    // he has got away from it and his crowd is not going anywhere: he stops, turns round and goes back. (His own fear ran on
    // for as long as the street was open: one pistol shot, and they were 130 metres off, strolling back.)
    if (ped.state === "flee" && aside[i] === 0 && m.mood >= 2 && aact[i] === 0 && !(S.panicT[i] > 0) && !agone[i] && !roadRole[i] && !ped._stormer && m.stage !== "disperse" && comesBack(m)) {
      const f = m.fleeFrom, u = f ? Math.hypot(ax[i] - f.x, az[i] - f.z) : 99;
      if (u > 18) { ped.state = "walk"; ped._fleeTill = 0; ped.path = null; ped.finalGoal = null; if (ped.target) ped.target.set(ax[i], 0, az[i]); }
    }
    const busy = ped._stormer || ped.state === "loot" || ped._pickingUp || ped.state === "flee" || ped.state === "fight" || ped.state === "confront" || ped.state === "film" || ped.ko || ped.restraint || ped.poseCower > 0;
    const cov = aact[i] === ACT.cover && aside[i] === 0 && !ped._stormer && ped.state !== "loot" && !ped._pickingUp && ped.state !== "flee" && ped.state !== "fight" && !ped.rage;
    if (cov !== !!ped._mobCover && ped.char && CBZ.setCharPose) {
      if (cov && (ped._pubProp || ped._mobShield)) dropHeldProp(ped, null);
      ped._mobCover = cov;
      try { CBZ.setCharPose(ped.char, cov ? "coverHead" : "stand"); } catch (e) {}
    }
    // ...and what those round him do with their arms he does too: leaning into the backs before him, an arm out at the others
    // (free hands only; the pose goes when the reason goes)
    if (ped.char && CBZ.setCharPose && !cov) {
      const free = !ped._pubProp && aside[i] === 0 && arole[i] !== ROLE.leader && !ped._stormer, up = free && ped.rage && !(ped.rage.dead) && (ped.rage.pos.y || 0) > ay[i] + 1.1;
      const want = roadRole[i] && roadHot(m) ? (ped.state === "flee" ? runPose(i) : null) : !free ? null : busy ? (up ? (h01(i, (m.t / 3 + h01(i, 2, 147) * 3) | 0, 159) < 0.5 ? "pubJeer" : "pubFist") : ped.state === "flee" ? runPose(i) : null) : poseOf(i, m);
      if (want === "pubThrow") ped.char._pubThrow = clamp((ST.clock() - aonce[i]) / 0.8, 0, 1);
      if (want === "pubFist" && m.chantPulse > 0 && !busy) { ped.char._pubT = m.t - m.chantT0; ped.char._pubPh = afile[i] & 1 ? 0 : h01(i, 3, 9) * 0.35; }
      if (want !== (ped._mobPose || null)) { ped._mobPose = want; try { CBZ.setCharPose(ped.char, want || "stand"); } catch (e) {} }
    }
    // If the rig's own brain is running/fighting/reacting, yield moveOrder so
    // peds.js + pedNav + contextSteer steer cleanly around walls and crowds.
    // If the mob itself told a calm rig to flee (ACT.flee), hand off once to
    // cityFleeFrom so it routes properly instead of grinding walls on moveOrder.
    if (busy) { if (!ped._stormer) ped.moveOrder = null; return; }        // (a man who has gone in is walked by city/president_storm.js)
    if (aact[i] === ACT.flee && aside[i] === 0) {
      ped.moveOrder = null;
      const fx = S.panicT[i] > 0 ? S.fleeX[i] : (m.fleeFrom ? m.fleeFrom.x : m.centroid.x);
      const fz = S.panicT[i] > 0 ? S.fleeZ[i] : (m.fleeFrom ? m.fleeFrom.z : m.centroid.z);
      if (CBZ.cityFleeFrom) { try { CBZ.cityFleeFrom(ped, fx, fz); } catch (e) { ped.state = "flee"; } }
      else ped.state = "flee";
      return;
    }
    // GOING HOME he is one more man in the street: his own errand, along the pavements and round the corners. (They were all
    // sent thirty metres straight out from the middle, whatever stood there, and ran on the spot against the walls.)
    if (m.stage === "disperse" && !m.flee && aside[i] === 0 && !ped._stormer && !m.breached && CBZ.cityWalkAway) {
      ped.moveOrder = null;
      if (ped._mobHome !== m.id && CBZ.cityWalkAway(ped, m.centroid.x, m.centroid.z)) ped._mobHome = m.id;
      if (ped._mobHome === m.id) return;
    }
    // a car: out of its lane; a slow one nosing into him gets the hood banged
    const cr = rigCar(i, m, ped, R);
    if (cr === 1) { orderTo(ped, atx[i], atz[i], 2.4, 0.3, undefined, false); return; }
    if (cr === 2) return;
    const L = m.line;
    if (L && !L.broken && aside[i] === 0) {
      // the officers are bodies too, but a target past them would grind into them
      const s = lineSide(L, atx[i], atz[i]);
      if (s < 1.0 && Math.abs(lineAlong(L, atx[i], atz[i])) < L.half + 0.6) { atx[i] += L.nx * (1.0 - s); atz[i] += L.nz * (1.0 - s); }
      if (!m.bar && lineSide(L, ax[i], az[i]) < 1.4 && Math.abs(lineAlong(L, ax[i], az[i])) < L.half + 0.6) { m.frontContacts++; frontActs(i, m, L, SIM_DT); }
    }
    if (m.siege && m.clash && m.clash.wall && aside[i] === 0) atWall(m.clash.wall, m, i, ax[i], az[i], 1);
    if (m.bar && aside[i] === 0 && m.press > 0.5) {
      const sf = (ax[i] - m.at.x) * Math.sin(m.face) + (az[i] - m.at.z) * Math.cos(m.face) - advOf(m);
      if (sf > -3.5 && sf < 2.5) { m.frontContacts++; frontActs(i, m, L && !L.broken ? L : null, SIM_DT); }
    }
    // The near rig can turn its head before the shoulders (peds.js restLook)
    // and strafe while watching the runner. Resume its own slot afterwards.
    if (pass && !cov && !ped.rage && !ped.ragdoll && !ped._stormIn) {
      let x = ax[i] + pass.z*pass.step*.55, z = az[i] - pass.x*pass.step*.55;
      if (walled(m)) { const q = CBZ.perimeter.clampOut(x,z,_KO); x = q.x; z = q.z; }
      if (!L || L.broken || lineSide(L,x,z) >= 1) {
        orderTo(ped, x, z, Math.abs(pass.step), 0.09, pass.face, true);
        return;
      }
    }
    // a standing order, refreshed every step: walk to the slot, then hold it
    // facing what the crowd faces (the brain does not wander off between)
    const dx = atx[i] - ax[i], dz = atz[i] - az[i];
    const there = Math.hypot(dx, dz) < 0.6;
    const face = L && !L.broken && aside[i] === 0 ? Math.atan2(-L.nx, -L.nz)
      : aact[i] === ACT.ring && m.fight ? Math.atan2(m.fight.x - ax[i], m.fight.z - az[i]) + (m.him && m.him.guard ? Math.PI : 0)
      : aside[i] === 1 && lineOf(i) ? faceIn(lineOf(i), i)
      : (m.stage === "rally" || m.hold || (m.bar && m.stage === "confront") ? faceOf(i, m) : ahd[i]);
    if (R.cop && ped._post) { const p = ped._post, W = ped._fetch ? ped._fetch : CBZ.perimeter && CBZ.perimeter.sideWay ? CBZ.perimeter.sideWay(ped.pos.x, ped.pos.z, atx[i], atz[i]) : null; p.x = W ? W.x : atx[i]; p.z = W ? W.z : atz[i]; const Lp = lineOf(i), to = lineStand(i, m, Lp, ped, face, R); p.fx = Math.sin(to); p.fz = Math.cos(to); p.v = Math.max(1.2, vmax); p.relaxed = !(Lp && Lp.fireT > 0); return; }
    orderTo(ped, there ? ax[i] : atx[i], there ? az[i] : atz[i], there ? 0 : Math.min(vmax, vmax > 3 ? vmax : 1.6), 0.5, there ? face : undefined, false);
  }
  /* ---------------------------------------------------------------- WHAT THE CROWD DOES WHEN SOMETHING HAPPENS
     (owner: "If I start beating someone up, some people in the crowd should
     start fighting me. If my agents start shooting, they should run away.")
     ALARM     how scared this crowd is (0..1). A scare near them (a car into
               somebody, a man going down) raises it where it happened; the
               people who saw it run (crowdstore panic), and the running is
               itself what the rest see: a neighbour bolting starts you, with
               a chance that grows with the alarm (stepAgents).
     A GUN OUT the people who can see it (close, in front of it, or in its
               line) scatter from it at once; the alarm carries the rest.
     SHOTS     gunfire near the crowd (any gun: yours, your detail's, the
               line's, an assassin's) is a STAMPEDE: the near ones run at
               once, the far ones a beat later as the run reaches them, the
               brave few get down low first and go after; the packed runners
               knock each other over (crowdstore trample). The crowd is done:
               it disperses away from where the shots were.
     A FIGHT   a protester hit: his friends (the clique) answer through the
               shared brain (city/brain_city.js retaliate: real melee), the
               hot-headed close in and fight, others shout; everyone within a
               dozen metres turns to it and makes a ring, a few filming. A gun
               in the fight makes it the gun's story instead. */
  /* A SHOT DOES NOT SEND FORTY THOUSAND ANGRY PEOPLE HOME. It did: any gun
     fired near a crowd was a stampede and the stampede was the end of it (page,
     2026-12-22: one shot at the gate at the height of their anger, and the
     avenue was empty; twice). What a shot does depends on what brought them. A
     crowd that is standing there calmly runs and is gone. People with a reason
     run from it, the ones near enough to have heard it as a shot at them; the
     timid go home (fewer of them, the angrier the crowd); the rest stop down the
     street, turn round and come back, and they are angrier than they were.
     Ten of them killed in a minute clears a street whoever stands in it. */
  const SCARE = [{ back: 0, reach: 1e9, run: 1 }, { back: 0.45, reach: 90, run: 1 }, { back: 0.85, reach: 70, run: 0.65 }, { back: 0.95, reach: 48, run: 0.4 }];
  const MASSACRE = 10;
  function comesBack(m) { return (!!m.bar || !!m.clash || m.scareT > 0) && m.mood >= 1 && !massacred(m); }      // (between two crowds too: one looted pistol sent the other crowd home for good)
  function massacred(m) {
    const n = Math.max(m.slain | 0, m.dead | 0) - (m.gunDead | 0);      // (who was shot with a gun in his hands is no massacre)
    if (m.slainT == null || m.t - m.slainT > 60) { m.slainT = m.t; m.slain0 = n; }
    // (ten dead send four hundred people home. Thirty thousand who have the police on the run are not all there to see it)
    return n - m.slain0 >= MASSACRE * (lostGuns(m) > 0 ? clamp(1 + Math.log2(m.size / 3400), 1, 4) : 1);
  }
  function scare(m, x, z) {
    const K = SCARE[m.mood], A = m.agents, B = CBZ.cityBrain, first = !(m.t - (m.thinT != null ? m.thinT : -1e9) < 30);
    m.alarm = Math.max(m.alarm, 0.5); m.alarmX = x; m.alarmZ = z; m.fleeFrom = { x: x, z: z };
    m.scareT = 14 * K.run + 6; m.hotT = 0;
    if (first) m.thinT = m.t;
    for (let k = 0; k < A.length; k++) {
      const i = A[k];
      if (amob[i] !== m.slot || aside[i] !== 0 || S.life[i] !== ST.ALIVE) continue;
      if (first && !agone[i] && arole[i] !== ROLE.leader && h01(i, m.seed, 71 + (m.scares | 0)) > K.back) { agone[i] = 1; m.leavers = (m.leavers | 0) + 1; }
      if (aact[i] === ACT.flee || aact[i] === ACT.wait || aact[i] === ACT.cover || aact[i] === ACT.inside) continue;
      const d = Math.hypot(ax[i] - x, az[i] - z);
      if (d > K.reach) continue;
      const ped = arig[i] >= 0 ? rigPed(i) : null;
      aact[i] = ACT.wait; atim[i] = d / 70 + h01(i, stepN, 51) * (0.25 + d / 90);
      if (ped && B && B.perform && d < 30) { try { B.perform(ped, "flee", { x: x, z: z, armed: true }); } catch (e) {} }
    }
    if (first) { m.scares = (m.scares | 0) + 1; if (m.total > 0) m.total = Math.round(m.total * K.back); m.size = Math.round(m.size * K.back); }
    m.jolt = clamp(m.jolt + 0.14, -0.6, 0.5);                 // (shot at: it moves what they are heading for)
    if (m.stage === "confront") setStage(m, "rally");
    note(m, "scatter", { at: { x: x, z: z } });
  }
  // the ones who have had enough leave the world where nobody sees them do it
  function goHome(m, budget) {
    const A = m.agents, N = Math.min(A.length, 400); let n = 0;
    for (let c = 0; c < N && n < budget; c++) {
      m.goI = ((m.goI | 0) + 1) % A.length; const i = A[m.goI];
      if (!agone[i] || amob[i] !== m.slot) continue;
      n++;
      const dead = ST.life(i) !== ST.ALIVE;
      if (dead || (Math.hypot(ax[i] - m.centroid.x, az[i] - m.centroid.z) > 25 && unseenRow(i))) { agone[i] = 0; if (!dead) release(i); m.leavers--; m._culled = true; }
    }
    m.goMiss = n ? 0 : (m.goMiss | 0) + N;
    if (!A.length || m.goMiss > A.length * 2) m.leavers = 0;
  }
  function knot(m) { return (m.knotR || Math.sqrt(m.agents.length) * 0.5) + 2; }
  function alarmAt(m, x, z, r) {
    if (m.gone || m.stage === "disperse") return;
    if (Math.hypot(m.centroid.x - x, m.centroid.z - z) > r + knot(m) + 30) return;
    if (r >= 40) { stampede(m, x, z); return; }       // gunfire (crowdstore shoot), a blast
    m.alarm = Math.max(m.alarm, clamp(0.25 + r * 0.012, 0.25, 0.6));
    m.alarmX = x; m.alarmZ = z;
  }
  // a crowd that shots do not turn round any more
  // (nor one that has taken guns off the police and shoots back: until enough of them lie there)
  // the police have lost guns here: to this crowd, or to the one across the line from it (one side came to the shields again and again, and the
  // other ran from every shot of the pistol in there: seventy-seven of seventy-nine were never at the line, and it held against half of them)
  const lostGuns = (m) => (m.taken | 0) + (m.clash ? foeOf(m).taken | 0 : 0);
  function tooAngry(m) { return m.overrun || m.breached || m.stage === "breach" || m.stage === "inside" || (!m.bar && m.stage === "confront" && m.anger >= 0.62) || ((m.arms > 0 || m.mood > 2 && lostGuns(m) > 0) && m.mood >= 2 && !massacred(m)); }
  /* AND STILL NOBODY STANDS BESIDE A GUN THAT IS GOING OFF. Such a crowd stays, but
     the ones round the shots let go of whom they have and get away from there; for a
     while nobody goes for him again. (They used to go on beating him under fire.) */
  function flinch(m, x, z) {
    // (the way in is open, or they have had an officer down and are beside themselves: only who is right beside it ducks away. Every shot emptied
    // the front of thirty thousand people, and one pistol in their hands did the police more good than ten shields)
    const open = m.breached || m.stage === "breach", go = open || m.mood > 2 && lostGuns(m) > 0, press = go && !open, R0 = press ? 5 : go ? 8 : m.arms > 0 ? 13 : 24;
    if (m.t - (m.flinchT || -99) < (press ? 3 : go ? 1.8 : 0.9)) return; m.flinchT = m.t;
    if (m.him) { m.him.hitT = Math.max(m.him.hitT || 0, m.t + 7); m.him.heat *= 0.6; }
    for (let k = 0; k < RIGS.length; k++) {
      const R = RIGS[k], q = R && R.ped; if (!q || R.cop || q.dead || q.restraint || amob[R.i] !== m.slot || h01(R.i, m.flinchT * 10 | 0, 161) > (press ? 0.35 : go ? 0.45 : 0.88)) continue;
      if (q.armed && q.weapon && m.arms > 0) continue;                     // (he shoots back)
      if (Math.hypot(q.pos.x - x, q.pos.z - z) < R0) runFrom(R.i, q, x, z, (press ? 1.4 : go ? 2 : 5) + h01(R.i, stepN, 162) * (press ? 1.6 : go ? 2 : 5));
    }
    if (m.G) ST.panic(x, z, press ? 4 : go ? 6 : m.arms > 0 ? 11 : 20, { secs: go ? 3 : 7, quick: true, only: m.G });
  }
  function runFrom(i, q, x, z, secs) {
    q.rage = null; q.mem = null; if (q.state === "fight" || q.state === "confront") q.state = "idle";
    if (lying(q)) return;
    aact[i] = 0; ST.flee(i, x, z, secs); if (CBZ.cityBrain && CBZ.cityBrain.perform) { try { CBZ.cityBrain.perform(q, "flee", { x: x, z: z, armed: true }); } catch (e) {} }
  }
  // guns are up and somebody shouts it (city/handsoff.js): whoever only stands there looking gives ground
  function cower(x, z, r) {
    let n = 0;
    for (let mi = 0; mi < MOBS.length; mi++) {
      const m = MOBS[mi]; if (!m || m.gone || m.support || Math.hypot(m.centroid.x - x, m.centroid.z - z) > r + knot(m)) continue;
      if (m.him) m.him.hitT = Math.max(m.him.hitT || 0, m.t + 1.2);
      for (let k = 0; k < m.agents.length; k++) {
        const i = m.agents[k]; if (amob[i] !== m.slot || aside[i] !== 0 || S.life[i] !== ST.ALIVE || aact[i] === ACT.flee) continue;
        const d = Math.hypot(ax[i] - x, az[i] - z), q = d < r ? rigPed(i) : null; if (d >= r || (q && (q.rage || q.restraint || lying(q))) || h01(i, stepN, 163) > 0.75) continue;
        ST.flee(i, x, z, 2 + h01(i, stepN, 164) * 3); n++;
      }
    }
    return n;
  }
  // he has been put on his back by somebody who does it for a living: he goes home
  function sendOff(q, x, z) {
    for (let k = 0; k < RIGS.length; k++) {
      const R = RIGS[k]; if (!R || R.ped !== q || !(amob[R.i] >= 0)) continue;
      const m = MOBS[amob[R.i]]; if (!m) return false;
      if (!agone[R.i] && arole[R.i] !== ROLE.leader) { agone[R.i] = 1; m.leavers = (m.leavers | 0) + 1; }
      runFrom(R.i, q, x, z, 9); return true;
    }
    return false;
  }
  function stampede(m, x, z) {
    if (m.gone || (m.stage === "disperse" && m.fleeFrom)) return;
    if (tooAngry(m)) { flinch(m, x, z); return; }
    if (m.t - m.stampT < 3) return;
    m.stampT = m.t;
    if (comesBack(m)) { scare(m, x, z); return; }
    m.alarm = 1; m.alarmX = x; m.alarmZ = z; m.fleeFrom = { x: x, z: z };
    const A = m.agents, B = CBZ.cityBrain;
    for (let k = 0; k < A.length; k++) {
      const i = A[k];
      if (amob[i] !== m.slot || aside[i] !== 0 || S.life[i] !== ST.ALIVE) continue;
      if (aact[i] === ACT.flee || aact[i] === ACT.wait || aact[i] === ACT.cover || aact[i] === ACT.inside) continue;
      const d = Math.hypot(ax[i] - x, az[i] - z);
      // the near ones go at the bang; the run reaches the rest a beat later
      const delay = d / 70 + h01(i, stepN, 51) * (0.25 + d / 90);
      const ped = arig[i] >= 0 ? rigPed(i) : null;
      if ((atrait[i] & TR_BRAVE) && d < 45 && arole[i] !== ROLE.leader) {
        aact[i] = ACT.cover; atim[i] = delay + 2.5 + h01(i, stepN, 52) * 4;
        if (ped && B && B.perform) { try { B.perform(ped, "cover", { x: x, z: z, armed: true }); } catch (e) {} }
      } else {
        aact[i] = ACT.wait; atim[i] = delay;
        if (ped && B && B.perform && d < 30) { try { B.perform(ped, "flee", { x: x, z: z, armed: true }); } catch (e) {} }
      }
    }
    disperse(m.id, true, { x: x, z: z });
    note(m, "stampede", { at: { x: x, z: z } });
  }
  // a gun fired somewhere: the crowds that heard it
  let _shotT = -1e9;
  const OWN = { id: null, t: -1e9, x: 0, z: 0 };                 // (whose shot it was, when one of a crowd fired it: his own people do not run from it)
  function heardShot(x, z, loud, by) {
    if (by && by._mob) { OWN.id = by._mob; OWN.t = CLOCK; OWN.x = x; OWN.z = z; }
    if (!isFinite(x) || !isFinite(z) || CLOCK - _shotT < 0.25) return;
    _shotT = CLOCK; const own = CLOCK - OWN.t < 0.3 && Math.hypot(OWN.x - x, OWN.z - z) < 4 ? OWN.id : null;
    for (let mi = 0; mi < MOBS.length; mi++) {
      const m = MOBS[mi]; if (!m || m.gone || (own === m.id && m.mood >= 2)) continue;
      const d = Math.hypot(m.centroid.x - x, m.centroid.z - z) - knot(m);
      // (they start a beat after the bang whatever happens: a crowd of a hundred is set running in the next frame)
      const run = function () { stampede(m, x, z); };
      if (d < (loud || 60) && !(CBZ.impact && CBZ.impact.later && CBZ.impact.later("mob.shot", run))) run();
    }
  }
  // THE EARS: every round in the city is a tracer (gunfx), every bang goes
  // through the brain's hearing (law.js gunshot, peds.js cityPanic): both are
  // heard here, once each wired, whoever fired
  function wireEars() {
    if (CBZ.tracer && !CBZ.tracer._mobEar) {
      const o = CBZ.tracer;
      const w = function (from, to, how) { const r = o.apply(this, arguments); try { if (from && inCity()) heardShot(from.x, from.z, 60, how && how.shooter); } catch (e) {} return r; };
      w._mobEar = true; CBZ.tracer = w;
    }
    const CB = CBZ.cityBrain;
    if (CB && CB.hearBang && !CB.hearBang._mobEar) {
      const o = CB.hearBang;
      const w = function (x, z, radius, kind) {
        const r = o.apply(this, arguments);
        try { if ((kind === "gunshot" || kind === "explosion") && inCity()) heardShot(x, z, Math.max(40, (radius || 48) * 1.2)); } catch (e) {}
        return r;
      };
      w._mobEar = true; CB.hearBang = w;
    }
  }
  // A GUN OUT: the people who can see it get away from it
  const _PF = { x: 0, z: 1 };
  function gunOut(P) {
    const LP = CBZ.cityLaw && CBZ.cityLaw.player;
    const armed = LP ? !!LP.armed : !!(CBZ.cityHasGun && CBZ.cityHasGun());
    if (!armed || !P || (CBZ.player && CBZ.player.driving)) return;
    const aim = !!(LP && LP.aimAny);
    const pc = CBZ.playerChar, h = pc && pc.group ? pc.group.rotation.y : 0;
    _PF.x = Math.sin(h); _PF.z = Math.cos(h);
    const R = aim ? 30 : 16, R2 = R * R;
    for (let mi = 0; mi < MOBS.length; mi++) {
      const m = MOBS[mi]; if (!m || m.gone || m.stage === "disperse") continue;
      if (Math.hypot(m.centroid.x - P.x, m.centroid.z - P.z) > R + knot(m)) continue;
      let n = 0;
      const A = m.agents;
      for (let k = 0; k < A.length; k++) {
        const i = A[k];
        if (amob[i] !== m.slot || aside[i] !== 0 || aact[i] === ACT.flee || S.life[i] !== ST.ALIVE) continue;
        const dx = ax[i] - P.x, dz = az[i] - P.z, d2 = dx * dx + dz * dz;
        if (d2 > R2) continue;
        const d = Math.sqrt(d2) || 1; if (d < 12 && arig[i] >= 0) continue;      // (at that distance it is between him and you: city/brain_city.js)
        // sees it: close, or in front of it, or looking this way
        const front = (dx * _PF.x + dz * _PF.z) / d;
        const looks = -(dx * Math.sin(ahd[i]) + dz * Math.cos(ahd[i])) / d;
        if (d > 6 && front < (aim ? 0.55 : 0.25) && looks < 0.2) continue;
        ST.flee(i, P.x, P.z, 4 + h01(i, stepN, 91) * 5 + (aim ? 3 : 0));
        n++;
      }
      if (n) { m.alarm = Math.max(m.alarm, aim ? 0.75 : 0.5); m.alarmX = P.x; m.alarmZ = P.z; }
    }
  }
  const SHOUT = ["Hey!", "Get off him!", "Leave him alone!", "Hey, stop!"];
  function hitOn(i, m, ped) {
    const PA = CBZ.city && CBZ.city.playerActor, P = player();
    if (ped.restraint) return;                                       // detained, not beaten: the arrest's business
    let ag = ped.mem && ped.mem.pos && !ped.mem.dead && ped.mem !== ped ? ped.mem : null;
    if (!ag && PA && P && Math.hypot(P.x - ped.pos.x, P.z - ped.pos.z) < 6) ag = PA;
    if (!ag || !ag.pos) return;
    if (ag._mob === m.id) return;                                   // one of their own, or the line: not a stranger hitting them
    // (at the wheel: he drove into them. They get out of its way; what they think of it he hears when he stops)
    if (ag === PA && CBZ.player && CBZ.player.driving) { rammed(m); carDanger(m, ped.pos.x, ped.pos.z, true); return; }
    const gun = ag === PA ? !!(CBZ.cityHasGun && CBZ.cityHasGun()) : !!ag.armed;
    // (a man falls, and nobody has heard anything yet: those round him first. The hole opens round him, then the sound comes)
    if (gun) { alarmAt(m, ag.pos.x, ag.pos.z, 20); if ((ped.dead || ped.ko > 0) && m.G) ST.panic(ped.pos.x, ped.pos.z, 14, { secs: 7, quick: true, only: m.G }); return; }                         // the gun is the story (gunOut, the shots)
    // A punch in the fight that followed a vehicle strike used to pull
    // fleeing witnesses into a new ring. Keep the response to the strike
    // in charge here. Gunfire still has its own priority above.
    if (roadHot(m) && (roadRole[i] || Math.hypot(ped.pos.x - m.road.x, ped.pos.z - m.road.z) <= 42)) return;
    const fresh = !m.fight || m.t - m.fightT > 1.5 || m.fightAg !== ag;
    m.fight = m.fight || { x: ped.pos.x, z: ped.pos.z };
    m.fightT = m.t; m.fightAg = ag;
    m.anger = clamp(m.anger + 0.02, 0, 1);
    m.alarm = Math.max(m.alarm, 0.12);
    if (!fresh) return;
    const B = CBZ.cityBrain;
    const fx = ped.pos.x, fz = ped.pos.z;
    const friends = [], hot = [], watch = [];
    for (let k = 0; k < RIGS.length; k++) {
      const R = RIGS[k]; if (!R || R.cop || !R.ped || R.ped === ped || R.ped.dead || amob[R.i] !== m.slot) continue;
      const q = R.ped, d = Math.hypot(q.pos.x - fx, q.pos.z - fz);
      if (d > 14 || lying(q) || q.restraint || roadRole[R.i]) continue;
      if (afr[R.i] === afr[i] && d < 10) friends.push(q);
      else if (d < 9 && atmp[R.i] > 0.9 - m.anger * 0.3) hot.push(q);
      else watch.push(R);
    }
    // the clique: the brain reads friends by it, and decides who of them answers and how
    const clq = m.id + ":" + afr[i];
    ped.cliqueId = clq; ped.friends = friends.slice();
    for (let k = 0; k < friends.length; k++) { friends[k].cliqueId = clq; friends[k].friends = friends.filter(function (o) { return o !== friends[k]; }).concat([ped]); }
    if (B && B.retaliate) { try { B.retaliate(ped.dead && friends.length ? friends[0] : ped, ag, ped.dead ? 1 : null); } catch (e) {} }
    // the hot-headed ones are in it too (real melee, the city combat)
    const nHot = Math.min(hot.length, 1 + Math.round(m.anger * 4));
    for (let k = 0; k < nHot; k++) { if (B && B.perform) { try { B.perform(hot[k], "fight", { x: ag.pos.x, z: ag.pos.z, src: ag, armed: false }); } catch (e) {} } }
    // the rest turn to it: a ring, a few filming, somebody shouting
    for (let k = 0; k < watch.length; k++) {
      const R = watch[k];
      aact[R.i] = ACT.ring; atim[R.i] = 10 + h01(R.i, stepN, 93) * 6;
      if ((atrait[R.i] & TR_FILM) && B && B.perform) { try { B.perform(R.ped, "film", { x: fx, z: fz }); } catch (e) {} }
    }
    if (m.t - m.sayT > 2.5) {
      m.sayT = m.t;
      const loud = hot[0] || friends[0] || (watch[0] && watch[0].ped);
      if (loud) say(loud, SHOUT[(h01(i, stepN, 94) * SHOUT.length) | 0], "#ffd6c8", 1.8);
    }
    const A = m.agents;
    for (let k = 0; k < A.length; k++) {
      const j = A[k];
      if (amob[j] !== m.slot || aside[j] !== 0 || arig[j] >= 0 || roadRole[j]) continue;
      if (aact[j] !== 0 && aact[j] !== ACT.ring && aact[j] !== ACT.cheer && aact[j] !== ACT.push) continue;
      const dx = ax[j] - fx, dz = az[j] - fz;
      if (dx * dx + dz * dz > 13 * 13) continue;
      aact[j] = ACT.ring; atim[j] = 10 + h01(j, stepN, 95) * 6;
    }
  }
  /* HE DROVE INTO THEM. Kept as what it is (m.ram: how many, when). While he
     drives they run from the car. When it stands still among them the
     hot-headed come back to it and beat on it, all round; when he gets out
     they are on him, more of them the longer he stays, the timid are gone and
     whoever is further off stands round it and shouts. It lasts till he is
     away from there or RAM_FOR seconds have passed. */
  const RAM_FOR = 60, RAM_R = 24, RAM_MEN = { desktop: 10, tablet: 8, phone: 7 }[DEVICE] || 8;
  const NOSED = ["Get out of here!", "You drove at us!", "There he is!", "Get him!"];
  const RAGE = ["You ran them over!", "Get him!", "Murderer!", "You could have killed me!", "Don't let him go!"];
  function rammed(m) { if (!m.ram || m.t - m.ram.t > RAM_FOR) m.ram = { n: 0, t: m.t, out: 0, go: 0 }; m.ram.n++; m.ram.t = m.t; m.anger = clamp(m.anger + 0.02, 0, 1); }
  function ramHot(m) { return !!m.ram && m.t - m.ram.t < RAM_FOR && m.stage !== "disperse"; }
  // would he go for the driver? his own temper, how angry the crowd is, how many went under
  function goesFor(m, i) { return !holds(arole[i]) && arole[i] !== ROLE.leader && atmp[i] + ((atrait[i] & TR_BRAVE) ? 0.25 : 0) > 0.86 - m.anger * 0.35 - Math.min(0.15, m.ram.n * 0.02); }
  // A car cutting through a rally breaks formation. Rows without a model
  // and people already walking on their own rigs share the same incident.
  // Mark it here and resolve it once per group, never once per struck body.
  const roadRole = new Uint8Array(CAP);    // 1 leaving, 2 free to confront a stopped driver
  function carDanger(m, x, z, driver) {
    if (!m || m.far || m.gone || m.stage === "disperse") return;
    let r = m.road;
    if (!r || m.t >= r.until) {
      r = m.road = { until: 0, next: 0, driver: false, onFoot: false };
      for (const i of m.agents) if (amob[i] === m.slot) roadRole[i] = 0;
    }
    r.x = x; r.z = z; r.driver = r.driver || driver;
    r.until = m.t + RAM_FOR;
    m.chantPulse = 0;
    m.him = null;
  }
  function carContact(p, x, z, driver) {
    const i = p && p._mobAgent;
    if (i == null || i < 0 || i >= CAP || aside[i] || rigPed(i) !== p) return;
    const m = MOBS[amob[i]];
    if (!m || m.far) return;
    const R = RIGS[arig[i]];
    if (R) R.carContact = true;
    if (driver) rammed(m);
    carDanger(m, x, z, driver);
  }
  function roadHot(m) { return m.road && m.t < m.road.until && m.stage !== "disperse"; }
  function roadResponse(p) {
    const i = p._mobAgent;
    if (i == null || !roadRole[i] || rigPed(i) !== p) return false;
    const m = MOBS[amob[i]];
    return !!(m && roadHot(m) && (aact[i] === ACT.wait || aact[i] === ACT.flee || p.rage));
  }
  function leaveAudience(q) {
    if (q._cbResp === "watch") CBZ.cityBrain?.unwatch?.(q);
    if (q._cbResp === "film" || q._cbResp === "stop" || q._cbResp === "stare") {
      q._cbResp = q._cbAfter = null;
      q._cbUntil = q._reactHold = 0;
    }
    if (q.state === "film" || q.state === "watch" || (q.state === "confront" && !q.rage)) {
      q.state = "idle"; q.pause = 0;
    }
  }
  function quitRally(q) {
    if (!q) return;
    q.moveOrder = null;
    leaveAudience(q);
    if (q._pubProp) dropRunner(q);
    if (q._mobPose || q._mobCover) {
      q._mobPose = null; q._mobCover = false;
      if (q.char) CBZ.setCharPose?.(q.char, "stand");
    }
  }
  function scatterRoad(i, m, q, r, d) {
    if (roadRole[i] && aact[i] === ACT.flee && atim[i] > 0) return;
    if (q && (q.rage || q.state === "fight" || q._stormer || q.restraint || q.dead || lying(q))) return;
    if (!roadRole[i]) {
      roadRole[i] = r.driver && goesFor(m, i) && !agone[i] && q?.state !== "flee" && !(S.panicT[i] > 0) ? 2 : 1;
      quitRally(q);
    }
    // Use a short, distance-dependent reaction wave. Spreading the actual
    // navigation requests across beats keeps a hundred paths off one frame.
    const wait = Math.min(0.72, d * 0.014 + h01(i, m.seed, 201) * 0.32);
    const secs = 11 + h01(i, m.seed, 202) * 7;
    ST.flee(i, r.x, r.z, secs);
    S.reactT[i] = ST.clock() + wait;
    aact[i] = ACT.wait; atim[i] = wait;
  }
  function respondToCar(m, P, PA, pl) {
    const r = m.road, out = r.driver && !pl.driving && !pl.dead;
    if (m.t < r.next && out === r.onFoot) return;
    const justOut = out && !r.onFoot;
    r.next = m.t + 0.38; r.onFoot = out;
    const armed = !!CBZ.cityHasGun?.();
    const chase = out && !(m.scareT > 0 || m.flinchT > 0) && !keepOut(m, P.x, P.z).moved;
    let on = 0, nc = 0;
    const can = _can; nearN = 0;
    for (let k = 0; k < m.agents.length; k++) {
      const i = m.agents[k];
      if (amob[i] !== m.slot || aside[i] || S.life[i] !== ST.ALIVE || aact[i] === ACT.inside) continue;
      const q = rigPed(i);
      if (q && (q.dead || q.restraint || q._stormer || lying(q))) continue;
      if (q && q.rage) { if (q.rage === PA || q._hoBy) on++; continue; }
      const d = Math.hypot(ax[i] - r.x, az[i] - r.z), dist = Math.hypot(ax[i] - P.x, az[i] - P.z);
      if (d > 42 && !(out && dist <= RAM_R)) continue;
      if (!roadRole[i] || (aact[i] !== ACT.flee && aact[i] !== ACT.wait && !(q && q.state === "flee")))
        scatterRoad(i, m, q, r, d);
      // The people who chose to run stay out of the fight. The brave
      // get clear of a moving bumper too, then turn on the driver on exit.
      if (chase && roadRole[i] === 2 && dist < RAM_R && Math.abs(ay[i] - (P.y || 0)) < 1.3 &&
          !(q && (q._hoBy || q.state === "fight")) && (!armed || (atrait[i] & TR_BRAVE))) can[nc++] = nearOne(i, dist);
    }
    trim(can, nc);
    if (!can.length) return;
    can.sort(byD);
    const add = Math.min(justOut ? 3 : 2, (armed ? 2 : RAM_MEN) - on);
    if (add > 0) setOn(can, add, PA, justOut ? RAGE : null);
  }
  function tickRam(m) {
    const P = player(), PA = CBZ.city && CBZ.city.playerActor, pl = CBZ.player;
    if (!P || !PA || !inCity()) return;
    // (he pushes his car into people who came here against him: nobody hurt, and they have not forgotten it when he gets out)
    if (pl.driving && !m.support && pl._vehicle && !(CBZ.cityPaxAboard && CBZ.cityPaxAboard(pl._vehicle)) && !(m.t < m.noseT)) {
      m.noseT = m.t + 0.5; let n = 0;
      if (Math.hypot(P.x - m.centroid.x, P.z - m.centroid.z) < knot(m) + 6) for (let k = 0; k < m.agents.length && n < 6; k++) { const i = m.agents[k]; if (amob[i] === m.slot && aside[i] === 0 && Math.abs(ax[i] - P.x) < 4 && Math.abs(az[i] - P.z) < 4) n++; }
      if (n >= 6 && Math.abs(pl._vehicle.v || 0) > 0.6) {
        if (!ramHot(m)) m.ram = { n: 0, t: m.t, out: 0, go: 0 };
        m.ram.t = m.t;
        if (Math.abs(pl._vehicle.v || 0) > 3.4) carDanger(m, P.x, P.z, true);
      }
    }
    if (roadHot(m)) { respondToCar(m, P, PA, pl); return; }
    if (m.road) {
      m.road = null;
      for (const i of m.agents) if (amob[i] === m.slot) roadRole[i] = 0;
    }
    if (!ramHot(m) || m.scareT > 0 || m.flinchT > 0) return;
    if (pl.driving) { m.ram.out = 0; return; }
    if (pl.dead || m.t < m.ram.go || Math.hypot(P.x - m.centroid.x, P.z - m.centroid.z) > knot(m) + RAM_R) return;
    const first = !m.ram.out; m.ram.out = 1; m.ram.go = m.t + 1.2;
    const armed = !!(CBZ.cityHasGun && CBZ.cityHasGun()), men = armed ? 2 : RAM_MEN;
    let on = 0, nc = 0; const can = _can; nearN = 0;
    m.fight = m.fight || { x: P.x, z: P.z }; m.fight.x = P.x; m.fight.z = P.z; m.fightT = m.t; m.fightAg = PA;
    for (let k = 0; k < m.agents.length; k++) {
      const i = m.agents[k]; if (amob[i] !== m.slot || aside[i] !== 0 || S.life[i] !== ST.ALIVE || aact[i] === ACT.inside) continue;
      const d = Math.hypot(ax[i] - P.x, az[i] - P.z); if (d > RAM_R) continue;
      const q = rigPed(i);
      if (q && (lying(q) || q.restraint)) continue;
      if (q && q.rage === PA) { on++; continue; }
      if (aact[i] === ACT.flee || S.panicT[i] > 0 || q && (q.state === "flee" || q.rage || q._hoBy)) continue;
      if (!keepOut(m, P.x, P.z).moved && goesFor(m, i)) { can[nc++] = nearOne(i, d); continue; }
      if (!first) continue;
      // the timid go, the nearest first; the rest stand off and look at him
      if (m.ram.n ? d < 7 || h01(i, stepN, 121) < 0.35 : d < 5 && h01(i, stepN, 121) < 0.6) {
        ST.flee(i, P.x, P.z, 4 + h01(i, stepN, 122) * 5);
      } else { aact[i] = ACT.ring; atim[i] = 8 + h01(i, stepN, 123) * 8; }
    }
    trim(can, nc).sort(byD);
    const roof = !armed && (P.y || 0) > floorAt(P.x, P.z) + 1.1;      // (he has climbed up on it: they stand round it, and what is to hand goes up at him)
    setOn(can, Math.min((roof ? Math.min(4, men) : men) - on, first ? 3 : 2), PA, m.ram.n ? RAGE : NOSED);
    if (!roof) return;
    for (let k = 0; k < can.length; k++) { const i = can[k].i, q = rigPed(i); if (aact[i] === 0 && !(q && q.rage)) { aact[i] = ACT.ring; atim[i] = 6 + h01(i, stepN, 160) * 6; } }
    for (let k = can.length - 1; k >= 0; k--) { const i = can[k].i, q = rigPed(i); if (can[k].d < 3.5 || (q && (q.rage || q._pubProp))) continue; aact[i] = ACT.throw; atim[i] = 1.2; throwAt(i, m, P); break; }
  }
  // so many of these go for him with their hands, the first of them saying why
  /* The lists of who is near him (tickHim, tickRam): a record per person, used again the next time. They live as long as
     the call that asked for them: each of those starts the count again, and none of them runs inside another. */
  const NEAR_ = []; let nearN = 0;
  function nearOne(i, d) { const e = NEAR_[nearN] || (NEAR_[nearN] = { i: 0, d: 0 }); nearN++; e.i = i; e.d = d; return e; }
  function byD(a, b) { return a.d - b.d; }
  const _L = [], _can = [], _hands = [];
  function trim(L, n) { if (L.length !== n) L.length = n; return L; }
  function setOn(can, add, who, words) {
    let n = 0;
    for (let k = 0; k < can.length && n < add; k++) {
      const i = can[k].i, q = rigPed(i) || realize(i, "ram"); if (!q || q.dead || lying(q) || q.restraint || q._shotEscapeUntil > CBZ.now) continue;
      if (q._pubProp || q._mobShield) dropHeldProp(q, null);
      if (roadRole[i]) {
        leaveAudience(q);
        if (q._cbResp === "flee") { q._cbResp = q._cbAfter = null; q._cbUntil = q._reactHold = 0; }
        q.path = q.finalGoal = null; q._fleeTill = q.pause = 0;
      }
      S.panicT[i] = 0; aact[i] = 0; q.moveOrder = null; q.alarmed = 0;
      q.rage = who; q.state = "fight"; if (q.target && q.target.set) q.target.set(who.pos.x, 0, who.pos.z);
      const R = RIGS[arig[i]]; if (R) R.hitT = CLOCK;
      if (n === 0 && words) say(q, words[(h01(i, stepN, 124) * words.length) | 0], "#ffd6c8", 1.8);
      n++;
    }
    return n;
  }
  /* IT IS HIM. The President on foot among people who are in the street because
     of him (owner: "I can walk out into the crowd and they act like it's not
     me"). m.him = {t: since when, heat: 0..1}.
       THOSE AGAINST  somebody near sees who it is and says so; everybody round
                      turns to him, closes in, yells, shakes a fist, films. The
                      longer he stays and the angrier they were, the hotter: a
                      first one goes for him after a few seconds, then more of
                      them, bottles from further back, and the furious do not
                      stop when he is down. He gets away or his men get him out.
       THOSE FOR HIM  cheer and come to him; and when the others are near him or
                      at him they stand between, and whoever has his hands on him
                      has theirs on himself. */
  const SEE_R = 16, HIM_MEN = { desktop: 12, tablet: 10, phone: 8 }[DEVICE] || 9;
  const ITSHIM = ["That's him!", "It's the President!", "He's right here!", "Look who came out!"];
  const YELL = ["Resign!", "You lied to us!", "I voted for you!", "You work for us!", "You should be ashamed of yourself!", "Come on, say something!", "Don't you turn your back on us!", "You promised!",
    "Are you even listening?", "You can't hide in there forever!", "We're not leaving!", "Step down!", "Look at all these people!", "What are you gonna do about it?", "You don't even care!", "My sister lost her job because of you!",
    "Hey! I'm talking to you!", "Who's paying you?", "You make me sick!", "Get out of our house!", "I took the day off work for this!", "Four years of this? No way!", "Answer us!", "Coward!"];
  // (he has killed somebody, and they know it: city/removal.js)
  const BLOOD = ["Murderer!", "You killed them! We all saw it!", "They didn't do anything to you!", "Why aren't you in jail?", "They had families!", "You're going to prison!", "I've got you on video!", "You think you're above the law?",
    "You shot people! What's wrong with you?", "Say you're sorry! Say it!", "How are you still President?", "There were kids out here!", "What did they ever do to you?", "Arrest the President!", "You're not getting away with this!", "Resign!"];
  // one of them, and none that has just been shouted
  function shout(H, W, r) { const O = H.old || (H.old = []); let k = (r * W.length) | 0; for (let n = 0; n < W.length && O.indexOf(W[k]) >= 0; n++) k = (k + 1) % W.length; O.push(W[k]); if (O.length > Math.min(12, W.length - 1)) O.splice(0, O.length - Math.min(12, W.length - 1)); return W[k]; }
  const ATHIM = ["Get him!", "Don't let him leave!", "Not so tough now, are you?", "Hold him!"];
  const LOVE = ["Mr. President! Over here!", "We're with you!", "Don't let them get to you!", "Four more years!", "I drove six hours to see you!", "Can I get a picture?", "My dad's your biggest fan!", "Don't listen to them!", "Oh my God, hi!", "Keep going! You're doing great!", "We love you!", "Can you sign my hat?"];
  const SHIELD = ["Get away from him!", "Back off!", "Leave him alone!", "Get in front of him!", "Hey, don't touch him!", "Get your hands off him!", "Give him some room!"];
  function heIs() { try { const h = CBZ.gov && CBZ.gov.holds ? CBZ.gov.holds() : null; return !!(h && h.kind === "country"); } catch (e) { return false; } }
  let himT = 0;
  function tickHim(dt) {
    himT += dt; if (himT < 0.3) return; const el = himT; himT = 0;
    const P = player(), pl = CBZ.player, PA = CBZ.city && CBZ.city.playerActor;
    const on = !!(P && PA && pl && !pl.dead && !pl.driving && inCity() && heIs());
    let foes = 0;                                                  // people against him, at arm's length of a word
    const hands = _hands; let nh = 0; nearN = 0;                                              // whoever of them is at him
    let wall = 0; for (let k = 0; k < MOBS.length; k++) { const m = MOBS[k]; if (m && m.support && m.him && m.him.guard) wall = 1; }      // (his own stand round him: fewer get through)
    for (let mi = 0; mi < MOBS.length; mi++) {
      const m = MOBS[mi]; if (!m || m.far || m.support || roadHot(m)) continue;
      const near = on && !m.gone && m.stage !== "disperse" && m.stage !== "inside" && !(m.scareT > 0) && Math.hypot(P.x - m.centroid.x, P.z - m.centroid.z) < knot(m) + SEE_R;
      if (!near) { if (m.him) { m.him.heat -= el * 0.04; if (m.him.heat <= 0 || !on) m.him = null; } continue; }
      const L = _L, can = _can; let atHim = 0, close = 0, nl = 0, nc = 0;
      for (let k = 0; k < m.agents.length; k++) {
        const i = m.agents[k]; if (amob[i] !== m.slot || aside[i] !== 0 || S.life[i] !== ST.ALIVE || aact[i] === ACT.inside || aact[i] === ACT.flee) continue;
        const d = Math.hypot(ax[i] - P.x, az[i] - P.z); if (d > SEE_R) continue;
        const q = rigPed(i);
        if (q && q.rage === PA) { atHim++; hands[nh++] = q; continue; }
        if (q && q.rage && q._hoBy) { atHim++; continue; }           // (one of his men has him: he is one of those who are at him all the same)
        if (q && (lying(q) || q.restraint || q.rage)) continue;
        L[nl++] = nearOne(i, d); if (d < 6) close++;
      }
      trim(L, nl);
      if (!L.length && !atHim) continue;
      L.sort(byD);
      foes += L.length + atHim;
      const H = m.him || (m.him = { t: m.t, heat: 0, sayT: m.t + 0.5, hitT: m.t + 2.5 + 3 * (1 - m.anger), thrT: m.t + 4, known: false });
      H.heat = clamp(H.heat + el * (close > 3 ? 0.025 + m.anger * 0.05 : 0.008), 0, 1);
      if (m.top != null) m.jolt = clamp(m.jolt + el * 0.004, -0.6, 0.5); else m.anger = clamp(m.anger + el * 0.004, 0, 1);
      m.fight = m.fight || { x: P.x, z: P.z }; m.fight.x = P.x; m.fight.z = P.z; m.fightT = m.t; m.fightAg = PA;
      const armed = !!(CBZ.cityHasGun && CBZ.cityHasGun());
      for (let k = 0; k < L.length; k++) {
        const i = L[k].i, a = aact[i];
        if (a !== 0 && a !== ACT.ring && a !== ACT.cheer && a !== ACT.push && a !== ACT.leave) continue;
        // word of it goes from the ones beside him outward
        if (m.t - H.t < L[k].d * 0.12) continue;
        aact[i] = ACT.ring; atim[i] = 2 + h01(i, stepN, 131) * 2;
        if (!holds(arole[i]) && arole[i] !== ROLE.leader && atmp[i] + ((atrait[i] & TR_BRAVE) ? 0.25 : 0) + H.heat * 0.5 + m.anger * 0.4 > 0.95) can[nc++] = L[k];
      }
      trim(can, nc);
      if (m.t > H.sayT) {
        const c = L[(h01(stepN, L.length, 132) * Math.min(8, L.length)) | 0], q = c && (rigPed(c.i) || null);
        if (q) { const T = CBZ.removal && CBZ.removal.state && CBZ.removal.state(), W = !H.known ? ITSHIM : T && (T.dead | 0) + (T.cops | 0) > 0 ? BLOOD : m.yell || YELL; H.known = true; say(q, shout(H, W, h01(c.i, stepN, 133)), "#ffd6c8", 1.9); H.sayT = m.t + 2 + h01(stepN, 2, 134) * 3.5 * (1 - 0.5 * m.anger); }
      }
      // a gun in his hand is another matter (gunOut): only the ones who have stopped caring
      const heat = Math.max(H.heat, m.anger - 0.35), men = Math.round((armed ? 0.3 : 1) * (wall ? 0.55 : 1) * (1 + heat * 1.6 * HIM_MEN));
      // They recognise and jeer at him across the line, but hands cannot
      // reach him through a standing rack or the secured fence.
      if (m.t > H.hitT && can.length && !keepOut(m, P.x, P.z).moved) {
        const add = Math.min(2, Math.min(HIM_MEN, men) - atHim);
        if (add > 0) setOn(can, add, PA, ATHIM);
        H.hitT = m.t + (2.2 - 1.2 * heat) * (wall ? 2 : 1);
      }
      if (m.anger > 0.5 && m.t > H.thrT) {
        for (let k = L.length - 1; k >= 0; k--) { const i = L[k].i; const q = rigPed(i); if (L[k].d < 6 || holds(arole[i]) || (q && (q.rage || q._pubProp))) continue; aact[i] = ACT.throw; atim[i] = 1.2; throwAt(i, m, P); break; }
        H.thrT = m.t + 1.5 + 3 * (1 - m.anger);
      }
    }
    trim(hands, nh);
    // HIS OWN PEOPLE
    for (let mi = 0; mi < MOBS.length; mi++) {
      const m = MOBS[mi]; if (!m || m.far || !m.support || roadHot(m)) continue;
      const guard = m.cause && !m.warm ? 0 : foes;                  // (a movement he has said nothing to does not put itself between him and anybody)
      const reach = guard ? 34 : 9;                                 // (they come over for him; for a wave they stay where they are)
      const near = on && !m.gone && m.stage !== "disperse" && m.stage !== "inside" && !(m.scareT > 0) && Math.hypot(P.x - m.centroid.x, P.z - m.centroid.z) < knot(m) + reach;
      for (let k = 0; k < RIGS.length; k++) {                      // whoever has seen his man off is one of the crowd again
        const R = RIGS[k], q = R && R.ped; if (!q || !q._forHim || amob[R.i] !== m.slot) continue;
        const t = q.rage; if (t && !t.dead && !lying(t) && t.rage === PA && near) continue;
        q._forHim = false; q.rage = null; if (q.state === "fight" || q.state === "confront") q.state = "walk";
      }
      if (!near) { m.him = null; continue; }
      const H = m.him || (m.him = { t: m.t, heat: 0, sayT: m.t + 0.8, n: 0 }), L = _L; let nl = 0;
      for (let k = 0; k < m.agents.length; k++) {
        const i = m.agents[k]; if (amob[i] !== m.slot || aside[i] !== 0 || S.life[i] !== ST.ALIVE || aact[i] === ACT.inside || aact[i] === ACT.flee) continue;
        const d = Math.hypot(ax[i] - P.x, az[i] - P.z), q = rigPed(i); if (d > knot(m) + reach || (q && (lying(q) || q.restraint || q.rage))) continue;
        L[nl++] = nearOne(i, d);
      }
      trim(L, nl).sort(byD);
      H.guard = guard > 0; m.fight = m.fight || { x: P.x, z: P.z }; m.fight.x = P.x; m.fight.z = P.z; m.fightT = m.t; m.fightAg = PA;
      if (guard) { let fx = 0, fz = 0, n = 0; for (let k = 0; k < MOBS.length; k++) { const o = MOBS[k]; if (o && !o.support && o.him) { fx += o.centroid.x - P.x; fz += o.centroid.z - P.z; n++; } } if (n) H.dir = Math.atan2(fx, fz); }
      const N = Math.min(L.length, guard ? HIM_MEN * 2 + 4 : 14);
      for (let k = 0; k < N; k++) {
        const i = L[k].i, a = aact[i]; if (a !== 0 && a !== ACT.ring && a !== ACT.cheer && a !== ACT.push && a !== ACT.leave) continue;
        aact[i] = ACT.ring; atim[i] = 2 + h01(i, stepN, 131) * 2;
      }
      // hands on whoever has his hands on him: two to each
      for (let k = 0; k < (guard ? hands.length : 0); k++) {
        const t = hands[k]; if (t.dead || lying(t)) continue;
        let have = 0; for (let j = 0; j < RIGS.length; j++) { const q = RIGS[j] && RIGS[j].ped; if (q && q._forHim && q.rage === t) have++; }
        if (have >= 2) continue;
        const c = L.filter(function (e) { const q = rigPed(e.i); return e.d < 22 && !holds(arole[e.i]) && !(q && q.rage) && atmp[e.i] > 0.3; });
        const one = c[0]; if (!one) break;
        if (setOn([one], 1, t, m.t > H.sayT ? SHIELD : null)) { const q = rigPed(one.i); if (q) q._forHim = true; if (m.t > H.sayT) H.sayT = m.t + 1.6; }
      }
      if (m.t > H.sayT && L.length) {
        const q = rigPed(L[(h01(stepN, L.length, 135) * Math.min(6, L.length)) | 0].i), W = guard ? SHIELD : m.cause ? (m.warm ? m.cheer : m.yell) || LOVE : LOVE;
        if (q) { say(q, shout(H, W, h01(stepN, 3, 136)), "#d8ecff", 1.9); H.sayT = m.t + 2.4 + h01(stepN, 4, 137) * 3; }
      }
    }
  }
  // A RIG AND A CAR. 1: he steps out of its lane (atx/atz set); 2: a slow
  // car (yours) nosing into him: he faces it and bangs the hood; 0: neither
  const _rf = {};
  const HOOD = ["Hey!", "Back up!", "Move it!", "Watch it!"];
  function rigCar(i, m, ped, R) {
    const L = ST.cars ? ST.cars() : null;
    let out = 0;
    if (L && L.length) {
      for (let k = 0; k < L.length && !out; k++) {
        const c = L[k];
        const dx0 = ped.pos.x - c.pos.x, dz0 = ped.pos.z - c.pos.z;
        if (dx0 * dx0 + dz0 * dz0 > 900) continue;
        const F = ST.footprint(c, _rf); if (!F) continue;
        const lx = F.fz, lz = -F.fx;
        const a = dx0 * F.fx + dz0 * F.fz, sd = dx0 * lx + dz0 * lz;
        const side = sd >= 0 ? 1 : -1;
        const look = F.sp > 0.4 ? Math.min(26, 1.5 + F.sp * 1.5) : 0;
        if (F.sp > 1.0 && a > -F.hl && a < F.hl + look && Math.abs(sd) < F.hw + 1.0) {
          atx[i] = ped.pos.x + lx * side * 3; atz[i] = ped.pos.z + lz * side * 3;
          out = 1;
        } else if (c.player && F.sp <= 1.0 && aside[i] === 0 && ramHot(m) && goesFor(m, i) && (a > F.hl + 0.9 || a < -F.hl - 0.9 || Math.abs(sd) > F.hw + 0.9)) {
          if (dx0 * dx0 + dz0 * dz0 > 144) continue;
          const qa = clamp(a, -F.hl, F.hl), qs = clamp(sd, -F.hw - 0.4, F.hw + 0.4);
          atx[i] = c.pos.x + F.fx * qa + lx * qs; atz[i] = c.pos.z + F.fz * qa + lz * qs;
          out = 1;
        } else if (c.player && F.sp <= 1.0 && aside[i] === 0 && (ramHot(m) ? goesFor(m, i) : a > F.hl - 0.3 && a < F.hl + 1.3 && Math.abs(sd) < F.hw + 0.1 && atmp[i] > 0.35)) {
          out = 2;
          if (CBZ.cityBrain && CBZ.cityBrain.exec && CBZ.cityBrain.exec.face) { try { CBZ.cityBrain.exec.face(ped, c.pos.x, c.pos.z); } catch (e) {} }
          ped.moveOrder = null;
          if (!ped._pubProp && PP()) { try { PP().pose(ped, "pubFist"); PP().hype(ped, 1.2); } catch (e) {} R.bang = true; }
          if (m.t - m.hoodT > 0.7) {
            m.hoodT = m.t;
            if (CBZ.shake) { try { CBZ.shake(0.05); } catch (e) {} }
            // at your windscreen: heard in the car (citySay mutes the street while you drive)
            if (m.t - m.sayT > 2.2 && CBZ.speech && CBZ.speech.say) { m.sayT = m.t; try { CBZ.speech.say(ped, HOOD[(h01(i, stepN, 97) * HOOD.length) | 0], { secs: 1.6 }); } catch (e) {} }
          }
        }
      }
    }
    if (out !== 2 && R.bang) { R.bang = false; if (!ped._pubProp && PP()) { try { PP().pose(ped, "stand"); } catch (e) {} } }
    return out;
  }

  /* ---------------------------------------------------------------- EVERYBODY IN IT IS SOMEBODY
     Whoever stands within bodyR() of a player (mine or another's, near2) is a whole person, made nearest first, further off
     than one can be seen; and goes back to being a number when nobody is near any more. Who is hurt, down, in a fight or
     has an order against him stays longer. */
  const HIT_KEEP = 12, STAY = 35;
  let rigAcc = 0;
  function bodyR() { return Math.max(CBZ.pedVis ? CBZ.pedVis() : 100, NET.see ? NET.see() : 0) + 60; }
  function lying(p) {
    if (!p) return false;
    if (p.ko > 0 || p.restraint) return true;
    const f = p.char && p.char.fall;
    if (f && f.on && f.phase !== "getup") return true;
    if (p._bf && p._bf.on) return true;
    const V = CBZ.vitals;
    if (V && V.state) { try { const s = V.state(p); if (s === "down" || s === "ko" || s === "tased") return true; } catch (e) {} }
    return false;
  }
  function orderTarget() {
    const O = CBZ.cityOrders2;
    if (!O || !O.forceOrder) return null;
    try { const f = O.forceOrder(); return f ? f.target : null; } catch (e) { return null; }
  }
  function protectedRig(R, tgt) {
    const p = R.ped;
    if (!p || p.dead) return false;
    if (p === tgt || CLOCK - (R.hitT || -1e9) < HIT_KEEP) return true;
    if (p._stormer || p.armed || p.state === "loot" || p._pickingUp) return true;
    if (p._woundT || p.state === "fight" || p.state === "flee" || p.rage || lying(p) || (p.poseCower || 0) > 0) return true;
    return false;
  }
  // this person is wanted whole NOW (a round, a blast, a car has just reached him)
  function realize(i, why) {
    if (i < 0 || i >= CAP || amob[i] < 0) return null;
    if (abod[i]) return abod[i].dead ? null : abod[i]; if (MOBS[amob[i]].far) return null;
    if (arig[i] >= 0) { const p = rigPed(i); return p && !p.dead ? p : null; }
    if (!inCity() || !CBZ.cityPostNpc) return null;
    if (!makeRig(i)) return null;
    const R = RIGS[arig[i]];
    R.hitT = CLOCK; R.why = why || "hit";
    STATS.realized++;
    return R.ped;
  }
  // who is to be made, as one number each: how far (high), his row (low; CAP < 65536), so they sort with no garbage
  const CAND = new Float64Array(CAP), ROWBITS = 65536; let CN = 0, BK = 0;
  let buildRest = 0;
  function manageRigs(dt) {
    rigAcc += dt;
    if (rigAcc >= 0.2) { rigAcc = 0; whoIsNear(); }
    if (CBZ.cityImpactAt != null && CBZ.cityImpactAt === CBZ.now) return;
    // During gunfire the motor and exit searches need the frame. Charge
    // distant rig work to a rolling budget instead of starting another
    // expensive character immediately. The crowd simulation keeps running.
    const surge = CBZ.isMobileDevice && !CBZ.cardUp && CLOCK - _shotT < 2;
    buildRest = surge ? Math.max(0, buildRest - dt) : 0;
    if (buildRest > 0 && !PREP && BK < CN && CAND[BK] >= 24 * 24 * 4 * ROWBITS) return;
    const started = surge ? msNow() : 0;
    buildRigs();
    if (surge) buildRest = Math.min(0.09, buildRest + (msNow() - started) * 0.008);
  }
  const REFUSED = new Set();      // (behind the card: no body to be had for him, and he is not what it waits for)
  function whoIsNear() {
    if (REFUSED.size && !CBZ.cardUp) REFUSED.clear();
    const far = bodyR(), out = (far + STAY) * (far + STAY), city = inCity() && !!CBZ.cityPostNpc && !!player(), tgt = orderTarget();
    CN = BK = 0;
    for (let k = 0; k < RIGS.length; k++) {
      const R = RIGS[k]; if (!R) continue;
      const i = R.i, d2 = near2(ax[i], az[i]);
      if (amob[i] < 0 || !city || d2 > (protectedRig(R, tgt) ? 4 * out : out)) dropRig(i);
    }
    if (!city) return;
    for (let mi = 0; mi < MOBS.length; mi++) {
      const M = MOBS[mi];
      if (!M || M.far || Math.sqrt(near2(M.centroid.x, M.centroid.z)) > far + M.knotR * 2 + 120) continue;
      for (let k = 0; k < M.agents.length; k++) {
        const i = M.agents[k]; if (arig[i] >= 0 || amob[i] !== mi || S.life[i] !== ST.ALIVE || REFUSED.size && REFUSED.has(i)) continue;
        const d2 = near2(ax[i], az[i]); if (d2 < far * far) CAND[CN++] = Math.round(d2 * 4) * ROWBITS + i;
      }
    }
    CAND.subarray(0, CN).sort();
  }
  // the nearest first, a picture at a time: one at least (six in one picture was a hitch), all of them behind the loading card
  const msNow = typeof performance !== "undefined" && performance.now ? function () { return performance.now(); } : function () { return 0; };
  function buildRigs() {
    if (!player() || !inCity()) { cancelPrep(); return; }
    if (CBZ.citySpawnDraining) return;
    if (PREP) {
      const J = PREP, i = J.i; PREP = null;
      if (arig[i] < 0 && amob[i] >= 0 && MOBS[amob[i]] === J.mob && !J.mob.far && aside[i] === J.side && soldierly(i) === J.army && S.life[i] === ST.ALIVE && near2(ax[i], az[i]) < bodyR() ** 2) {
        let step, n = near2(ax[i], az[i]) < 18 * 18 ? 3 : 1;          // (at your elbow: three times as fast)
        try { do step = J.it.next(); while (!step.done && --n > 0); } catch (e) { makeRig(i); return; }
        if (!step.done) PREP = J; else if (step.value) makeRig(i, step.value);
        return;
      }
      if (J.it.return) J.it.return();
    }
    if (BK >= CN) return;
    const t0 = msNow(), ms = CBZ.cardUp ? 110 : 3;
    while (BK < CN) {
      const i = CAND[BK++] % ROWBITS;
      if (arig[i] >= 0 || amob[i] < 0 || S.life[i] !== ST.ALIVE) continue;
      // (whole, a body and his clothes are 30 to 300 ms on a phone: made a piece at a time)
      if (CBZ.isMobileDevice && !CBZ.cardUp && CBZ.cityPostNpc?.steps) {
        const army = soldierly(i), cop = aside[i] === 1;
        if (cop && !army) { const R = CBZ.citySpawnCop && CBZ.citySpawnCop.ready; if (R && !R(false)) { BK--; return; } makeRig(i); return; }
        // Prime shared shield geometry separately from the first soldier.
        if (cop) try { if (CBZ.riotShield?.lib) CBZ.riotShield.lib("clear"); } catch (e) { /* optional shield */ }
        PREP = { i, army, side: aside[i], mob: MOBS[amob[i]], it: CBZ.cityPostNpc.steps(ax[i], az[i], army ? guardOptions(i) : personOptions(i), (ch) => extras(i, ch)) };
        return;
      }
      if (!makeRig(i) && CBZ.cardUp) REFUSED.add(i);
      if (msNow() - t0 > ms) return;
    }
  }
  // At a car strike a hundred people can bolt on the same update. Each
  // outdoor exit search scans the city's doors and casts five cover rays.
  // Let everyone start running now. Store any outstanding search on the
  // actual rig, so removing the rig also removes the work and references.
  let escapeFrame = -1, escapeCount = 0, escapeCost = 0, escapePending = false, escapeCursor = 0;
  function escapeRoom() {
    if (escapeFrame !== CBZ.now) { escapeFrame = CBZ.now; escapeCount = 0; escapeCost = 0; }
    return escapeCount < 12 && (escapeCount < 4 || escapeCost < 1.5);
  }
  function routeEscape(R) {
    const plan = R.escape, t = msNow();
    R.escape = null;
    escapeCount++;
    plan(R.ped, R.threatX, R.threatZ);
    R.plannedAt = CBZ.now;
    R.exitX = R.ped.target.x; R.exitZ = R.ped.target.z;
    escapeCost += msNow() - t;
  }
  function startEscape(p, x, z, plan) {
    const i = p._mobAgent, R = RIGS[arig[i]], m = MOBS[amob[i]];
    if (!R || R.ped !== p || !m || R.cop || p._stormer || !p.target) return false;
    // Repeated bangs at the same location shouldn't erase a live route
    // and send the runner back to the provisional heading every few ticks.
    if (CBZ.now - R.plannedAt < 650 && !p.moveOrder && !R.escape &&
        (x - R.threatX) ** 2 + (z - R.threatZ) ** 2 < 4 &&
        p.target.x === R.exitX && p.target.z === R.exitZ &&
        (p.pos.x - R.exitX) ** 2 + (p.pos.z - R.exitZ) ** 2 > 2.25) return true;
    R.escape = plan; R.threatX = x; R.threatZ = z;
    p.moveOrder = null;
    if (escapeRoom()) { routeEscape(R); return true; }
    // The provisional heading uses the same railing and fence logic as
    // the crowd, with the regular collision motor still driving the body.
    const dx = p.pos.x - x, dz = p.pos.z - z, d = Math.hypot(dx, dz);
    along(m, i, d ? dx / d : Math.sin(ahd[i]), d ? dz / d : Math.cos(ahd[i]));
    p.path = p.finalGoal = null;
    p.target.set(atx[i], 0, atz[i]);
    R.exitX = p.target.x; R.exitZ = p.target.z;
    escapePending = true;
    return true;
  }
  function routeEscapes() {
    if (!escapePending) return;
    escapePending = false;
    for (let j = 0; j < RIGS.length; j++) {
      if (!escapeRoom()) { escapePending = true; break; }
      if (escapeCursor >= RIGS.length) escapeCursor = 0;
      const R = RIGS[escapeCursor++];
      if (!R || !R.escape) continue;
      // A newer decision, injury, arrest or target must always win.
      const p = R.ped;
      if (!inCity() || p.dead || p.rage || p.state !== "flee" || p._stormer || p.surrender || p.poseCower > 0 || lying(p) ||
          p.moveOrder || p.path?.length || p.target?.x !== R.exitX || p.target.z !== R.exitZ) {
        R.escape = null;
        continue;
      }
      routeEscape(R);
    }
  }

  // a held thing leaves the hands the moment a rig goes down (a cop killed
  // through the cop funnel, a man knocked flat, cuffed)
  // A held sign leaves the hands of anybody who RUNS, too (shot at, a
  // charge, the crowd breaking): a person bolting does not carry a placard
  // over their head. Behind them, where they let go.
  function runner(p) {
    if (p.state === "flee" || p.state === "fight" || p.rage || p.state === "loot" || p.armed) return true;
    const i = p._mobAgent;
    return i != null && i >= 0 && i < CAP && rigPed(i) === p && aact[i] === ACT.flee;
  }
  function dropRunner(p) {
    const h = p.group ? p.group.rotation.y : 0, x = p.pos ? p.pos.x : 0, z = p.pos ? p.pos.z : 0;
    _runnerDrop = true;
    try { return dropHeldProp(p, { fromX: x + Math.sin(h), fromZ: z + Math.cos(h) }); }
    finally { _runnerDrop = false; }
  }
  // every person given a sign or a flag anywhere (president_public.js giveSign
  // registers them): the rally crowds that are not mob rigs fall and run too
  const HELD = new Set();
  CBZ.heldPropWatch = function (ped) { if (ped && ped.group) HELD.add(ped); };
  function tickRigProps() {
    for (let k = 0; k < RIGS.length; k++) {
      const R = RIGS[k]; if (!R || !R.ped) continue;
      const p = R.ped;
      if ((p._pubProp || p._mobShield) && (p.dead || lying(p))) dropHeldProp(p, null);
      else if (p._pubProp && runner(p)) dropRunner(p);
    }
    if (!HELD.size) return;
    for (const p of HELD) {
      // gone with its prop (despawned out of view) or empty-handed: forget him
      if (!p._pubProp || !p.group || !p.group.parent) { HELD.delete(p); continue; }
      if (p.dead || lying(p)) { dropHeldProp(p, null); HELD.delete(p); }
      else if (runner(p)) { dropRunner(p); HELD.delete(p); }
    }
  }

  /* ---------------------------------------------------------------- WHAT THEY HOLD, WHEN THEY FALL
     A sign, a flag or a shield is never left hanging where hands were. On a
     rig (president_public.js's props on the body) it leaves on the death
     (peds.js cityKillPed -> CBZ.dropHeldProp, the same instant) or on the
     knockdown (tickRigProps, every frame); on an instanced person (blast,
     the crush, a round the store resolved) it leaves in onLife, and a runner
     drops it as they break (draw). Near the lens it is a REAL loose body
     (systems/debris.js adopt: its own board and stick as one rigid body,
     falling, tipping, landing and baked where it lies); farther, it lies
     flat on the ground in the instanced prop meshes, as long as a body does. */
  const PROP_PHYS_R = 90;
  const PHYS_PER_S = ({ desktop: 30, tablet: 16, phone: 8 })[DEVICE] || 30;
  const FALLEN_CAP = ({ desktop: 1500, tablet: 600, phone: 240 })[DEVICE] || 1500;
  const FALLEN = [];                 // {k: "sign"|"flag", x, y, z, h, text, support, flag, t}
  const LAID = [];                   // rig props laid flat with no rigid-body sim (capped)
  const DROPS = { phys: 0, flat: 0, laid: 0, physT: 0, physN: 0 };
  let fallenTtl = 0;
  const _wp = new THREE.Vector3(), _wq = new THREE.Quaternion();
  // a stampede drops hundreds of boards in a second: the runners' boards take
  // at most half the second's rigid bodies, the rest is kept for the ones
  // that matter (a man shot or knocked flat, a rig in front of you)
  let _runnerDrop = false;
  function physRoom() {
    if (CLOCK - DROPS.physT >= 1) { DROPS.physT = CLOCK; DROPS.physN = 0; }
    return DROPS.physN < (_runnerDrop ? PHYS_PER_S >> 1 : PHYS_PER_S);
  }
  // (a board on the ground is taken up only out of the picture, and not at his heels: he turns round and it is gone)
  function inView(p) {
    const c = CBZ.camera && CBZ.camera.position; if (!c) return false;
    return Math.hypot(p.x - c.x, p.z - c.z) < 25 || !!(CBZ.sightCanSee && CBZ.sightCanSee(p.x, p.y, p.z, 0.8));
  }
  function loosen(pr, vx, vz) {
    const parent = pr.parent;
    if (!parent) return false;
    pr.updateWorldMatrix(true, true);
    pr.getWorldPosition(_wp);
    const cam = CBZ.camera && CBZ.camera.position;
    const near = !cam || Math.hypot(_wp.x - cam.x, _wp.z - cam.z) < PROP_PHYS_R;
    if (near && CBZ.debris && CBZ.debris.adopt && physRoom()) {
      let out = null;
      // tipping over away from the push: spin about the horizontal axis across it
      const sp = Math.hypot(vx, vz) || 1;
      // (solid: a board that comes to rest propped up against something
      // tall enough to matter registers its box; one lying flat is in the
      // rubble height-field, which is what the next falling thing lands on)
      try {
        out = CBZ.debris.adopt(pr, { whole: "all", kind: "wood", snap: false, owner: "crowd-prop", solid: true,
          velocity: { x: vx, y: 0.4, z: vz }, angular: { x: vz / sp * 2.2, y: (Math.random() - 0.5) * 1.5, z: -vx / sp * 2.2 } });
      } catch (e) { out = null; }
      if (out && out.pieces > 0) {
        parent.remove(pr);
        DROPS.phys++; DROPS.physN++;
        return true;
      }
    }
    // no rigid-body sim here (or past its range): it lies where it fell
    const root = arenaRoot() || CBZ.scene;
    if (!root) { parent.remove(pr); return false; }
    pr.getWorldQuaternion(_wq);
    const yaw = Math.atan2(2 * (_wq.w * _wq.y + _wq.x * _wq.z), 1 - 2 * (_wq.y * _wq.y + _wq.x * _wq.x));
    parent.remove(pr);
    root.add(pr);
    pr.visible = true;
    // face up, the board resting on its own stick (origin = the stick's axis)
    pr.position.set(_wp.x + vx * 0.3, floorAt(_wp.x, _wp.z) + 0.016, _wp.z + vz * 0.3);
    pr.rotation.set(-Math.PI / 2, yaw, 0, "YXZ");
    pr.userData._laidT = CLOCK;
    LAID.push(pr);
    if (LAID.length > 64) {               // (the oldest nobody looks at; all in the picture: more lie, up to 200)
      let k = 0; while (k < LAID.length && inView(LAID[k].position)) k++;
      if (k < LAID.length || LAID.length > 200) { const o = LAID.splice(k < LAID.length ? k : 0, 1)[0]; if (o.parent) o.parent.remove(o); }
    }
    DROPS.laid++;
    return true;
  }
  function dropHeldProp(ped, imp) {
    if (!ped) return false;
    const pr = ped._pubProp, sh = ped._mobShield;
    if (!pr && !sh) return false;
    ped._pubProp = null; ped._mobShield = null;
    if (pr && ped.char && CBZ.carry) CBZ.carry.drop(ped.char, pr);      // (out of his hand, where it is)
    if (ped.char) {
      ped.char._pubProp = null;
      if (!ped.dead && CBZ.setCharPose) { try { CBZ.setCharPose(ped.char, "stand"); } catch (e) {} }
    }
    // the person is plain now: the instanced copy never grows the sign back
    const i = ped._mobAgent;
    if (i != null && i >= 0 && i < CAP && rigPed(i) === ped && holds(arole[i])) arole[i] = ROLE.plain;
    else if (i != null && i >= 0 && i < CAP && rigPed(i) === ped && arole[i] === ROLE.leader) arole[i] = ROLE.fist;
    // pushed away from whatever put him down, a little
    let vx = 0, vz = 0;
    const px = ped.pos ? ped.pos.x : 0, pz = ped.pos ? ped.pos.z : 0;
    if (imp && imp.fromX != null) { const dx = px - imp.fromX, dz = pz - imp.fromZ, l = Math.hypot(dx, dz) || 1; vx = dx / l * 1.4; vz = dz / l * 1.4; }
    else { const h = ped.group ? ped.group.rotation.y : 0; vx = Math.sin(h) * 0.8; vz = Math.cos(h) * 0.8; }
    // (a big flag on its pole goes over like a pole, and lies: as one stiff body it came to rest on the cloth, standing up)
    const fl = pr && pr.userData.bigFlag; if (fl) { const p = ped.group ? ped.group.position : ped.pos; if (pr.parent) pr.parent.remove(pr); FALLEN.push({ k: "flag", x: p.x, y: floorAt(p.x, p.z), z: p.z, h: Math.atan2(vx, vz), flag: fl, t: CLOCK }); if (FALLEN.length > FALLEN_CAP) FALLEN.shift(); DROPS.flat++; }
    else if (pr) loosen(pr, vx, vz);
    if (sh && CBZ.riotShield && CBZ.riotShield.of(ped)) CBZ.riotShield.drop(ped, { x: vx * 0.6, z: vz * 0.6 });
    return true;
  }
  // THE STREET GETS SWEPT. Real dropped boards (debris rubble, owner
  // "crowd-prop") are capped per device, and the ones past their time go
  // once the lens is away from them; the laid-flat fallbacks the same. One
  // look every two seconds, nothing per frame.
  const DROP_KEEP = ({ desktop: 80, tablet: 40, phone: 16 })[DEVICE] || 80;
  const DROP_TTL = 300;                                   // seconds a board lies there
  let trimT = 0;
  function trimDrops(dt) {
    trimT += dt;
    if (trimT < 2) return;
    trimT = 0;
    if (DROPS.phys && CBZ.debris && CBZ.debris.trim) { try { CBZ.debris.trim("crowd-prop", DROP_KEEP, DROP_TTL); } catch (e) {} }
    for (let k = LAID.length - 1; k >= 0; k--) {
      const o = LAID[k];
      const old = CLOCK - (o.userData._laidT || 0) > DROP_TTL;
      if (!o.parent || (old && !inView(o.position))) { if (o.parent) o.parent.remove(o); LAID.splice(k, 1); }
    }
  }

  // ---------------------------------------------------------------- chants, voices
  function tickVoices(m, dt) {
    if (roadHot(m)) { m.chantPulse = 0; return; }
    m.chantT -= dt; m.voiceT -= dt;
    m.chantPulse = Math.max(0, m.chantPulse - dt);
    const P = player();
    const near = P && Math.hypot(P.x - m.centroid.x, P.z - m.centroid.z) < 240;
    if (m.hush > 0) m.chantT = Math.max(m.chantT, 2.2);                    // (they are listening)
    if (m.chantT <= 0 && m.chants.length && m.stage !== "disperse") {
      // (the angrier, the closer together: at the top one chant runs into the next)
      m.chantT = m.top != null ? 7.6 - 5 * clamp((m.anger - 0.2) / 0.7, 0, 1) + rng() * 2 : 5.5 + rng() * 3;
      m.chantPulse = 2.4;
      m.chantT0 = m.t;
      const line_ = m.chants[(rng() * m.chants.length) | 0];
      m.lastChant = line_;
      // the voices that carry are the rigs near you; a leader on the
      // bullhorn calls it, the crowd answers
      let said = 0;
      for (let k = 0; k < RIGS.length && !said; k++) {
        const R = RIGS[k]; if (!R || R.cop || !R.ped || amob[R.i] !== m.slot || arole[R.i] !== ROLE.leader || R.ped._stormer) continue;      // (those who are in the house have other things to shout)
        say(R.ped, line_, m.support ? "#f3e2b8" : "#ffb4a8", 2.6); said++;
      }
      for (let k = 0; k < RIGS.length && said < 3; k++) {
        const R = RIGS[k]; if (!R || R.cop || !R.ped || amob[R.i] !== m.slot) continue;
        if ((aact[R.i] !== 0 && aact[R.i] !== ACT.push) || R.ped._stormer) continue;
        if (said === 0 || rng() < 0.35) { say(R.ped, line_, m.support ? "#f3e2b8" : "#ffb4a8", 2.6); said++; }
        const props = PP(); if (props && props.hype) { try { props.hype(R.ped, 2.4); } catch (e) {} }
      }
    }
    if (m.voiceT <= 0 && near && CBZ.crowdVoiceAt) {
      m.voiceT = 1.4;
      const angry = m.stage === "confront" || m.stage === "breach" || m.stage === "inside";
      const cheer = angry ? 0.25 + m.anger * 0.3 : (m.support ? 0.55 : 0.25);
      const boo = m.top != null && !m.support ? 0.25 + m.anger * 0.75 : angry ? 0.6 + m.anger * 0.4 : (m.support ? 0.12 : 0.5);
      const loud = m.hush > 0 ? 0.22 : m.top != null ? 0.35 + m.anger * 0.75 : 1;       // you hear it rise through the window
      try { CBZ.crowdVoiceAt(m.centroid.x, m.centroid.z, { cheer: cheer, boo: boo, size: Math.min(m.size, WEIGHT), volume: Math.min(1, 0.5 + Math.min(m.size, WEIGHT) / 500) * Math.min(1, loud) }); } catch (e) {}
    }
  }
  function react(kind, id) {
    let n = 0;
    for (let mi = 0; mi < MOBS.length; mi++) {
      const m = MOBS[mi]; if (!m || (id && m.id !== id) || m.stage === "disperse") continue;
      const pleased = kind === "cheer" ? m.support : kind === "boo" ? !m.support : true;
      m.chantPulse = 3;
      m.anger = clamp(m.anger + (kind === "roar" ? 0.08 : pleased ? 0.03 : 0.05), 0, 1);
      for (let k = 0; k < m.agents.length; k++) { const i = m.agents[k]; if (aside[i] === 0 && aact[i] === 0 && pleased) { aact[i] = ACT.cheer; atim[i] = 2.5 + h01(i, k, 3); } }
      const P = player();
      if (CBZ.crowdVoiceAt && P && Math.hypot(P.x - m.centroid.x, P.z - m.centroid.z) < 240) {
        try { CBZ.crowdVoiceAt(m.centroid.x, m.centroid.z, { cheer: pleased ? 0.9 : 0.2, boo: pleased ? 0.1 : 0.9, size: m.agents.length, force: true }); } catch (e) {}
      }
      for (let k = 0, said = 0; k < RIGS.length && said < 2; k++) {
        const R = RIGS[k]; if (!R || R.cop || !R.ped || amob[R.i] !== m.slot) continue;
        say(R.ped, pleased ? (m.support ? "Yes!" : "That's right!") : (m.support ? "No!" : "Boo!"), pleased ? "#cfe3ff" : "#ffb4a8", 2);
        said++;
      }
      n++;
    }
    return n;
  }
  function chant(id, text) {
    const m = mobById(id); if (!m || !text) return false;
    m.chants.unshift(String(text)); if (m.chants.length > 6) m.chants.pop();
    m.chantT = 0;
    return true;
  }

  // ---------------------------------------------------------------- endings
  // from {x,z}: what broke it up (shots, a blast): they go away from it
  function disperse(id, flee, from) {
    const m = mobById(id); if (!m || m.stage === "disperse" || m.far && !TOLD) return false;
    tell("home", m.id, !!flee, from && isFinite(from.x) ? from.x : null, from ? from.z : null);
    m.flee = !!flee;
    if (from && isFinite(from.x)) m.fleeFrom = { x: from.x, z: from.z };
    setStage(m, "disperse", { flee: !!flee });
    if (flee) {
      const B = CBZ.cityBrain, f = m.fleeFrom || m.centroid;
      for (let k = 0; k < RIGS.length; k++) {
        const R = RIGS[k]; if (!R || R.cop || amob[R.i] !== m.slot || (R.ped && R.ped._stormer)) continue;
        if (aact[R.i] === ACT.cover) continue;                     // down low first; the brain sends him after
        if (B && B.perform) { try { B.perform(R.ped, "flee", { x: f.x, z: f.z, armed: !!m.fleeFrom }); } catch (e) {} }
      }
    }
    return true;
  }
  /* NOBODY IN A DISPERSING CROWD BLINKS OUT. The disperse timer used to end
     the mob on the spot: every living marcher's row (and rig) gone in one
     frame, in front of the player. Now each one is let go when unseen
     (systems/leave.js's rule: off the padded screen, behind a wall, or far);
     the rest keep walking away until they are. `budget` rows a call. true =
     nobody alive is left. */
  let _thinAt = 0;
  const _thinP = { x: 0, y: 0, z: 0 };
  function unseenRow(i) {
    if (!CBZ.leave || !CBZ.leave.unseen) return true;
    _thinP.x = ax[i]; _thinP.y = ay[i] || floorAt(ax[i], az[i]); _thinP.z = az[i];
    return CBZ.leave.unseen(_thinP);
  }
  function thinUnseen(m, budget) {
    const A = m.agents;
    if (!A.length) return true;
    let n = 0;
    const start = _thinAt % A.length;
    for (let c = 0; c < A.length && n < budget; c++, n++) {
      const k = (start + c) % A.length, i = A[k];
      if (amob[i] !== m.slot) continue;
      if (ST.life(i) !== ST.ALIVE) continue;
      if (unseenRow(i)) release(i);
    }
    _thinAt += budget;
    m.agents = A.filter(function (j) { return amob[j] === m.slot && ST.life(j) === ST.ALIVE; });
    return m.agents.length === 0;
  }
  function endMob(m) {
    for (let k = m.agents.length - 1; k >= 0; k--) if (amob[m.agents[k]] === m.slot) release(m.agents[k]);
    m.agents.length = 0;
    // the living went home; the hurt and the dead stay, the store's now
    if (m.G) { m.G.release(); m.G = null; }
    for (let k = LINES.length - 1; k >= 0; k--) if (LINES[k].mob === m.id) LINES.splice(k, 1);
    m.gone = true;
    MOBS[m.slot] = null;
    note(m, "end");
  }
  function panic(x, z) {
    let n = 0;
    for (let mi = 0; mi < MOBS.length; mi++) {
      const m = MOBS[mi]; if (!m) continue;
      if (Math.hypot(m.centroid.x - x, m.centroid.z - z) < 90) { disperse(m.id, true, { x: x, z: z }); n++; }
    }
    return n;
  }

  // ---------------------------------------------------------------- the picture
  // The people are whole bodies and hold what they hold themselves. What is drawn from here is what nobody holds any more
  // (the dropped boards lying in the road) and what is in flight.
  const PROP_CAP = Math.min(2048, CAP >> 2), STICK_CAP = Math.min(4096, CAP);
  const R_ = { built: false, root: null, parts: null, signs: Object.create(null), flags: Object.create(null), shots: null, horn: null };
  const PARTS = ["stick"];
  function instanced(geo, mat, cap) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
    m.userData.dynamic = true; m.userData.transient = true;
    return m;
  }
  // shared geometry and materials (one of each for every prop set)
  let SH_ = null;
  function shared() {
    if (SH_) return SH_;
    // (a page without the item shapes, the disaster island's: a plain cone)
    const horn = CBZ.itemAssetBaked ? CBZ.itemAssetBaked(null, null, null, { kind: "bullhorn", lod: 0.35 }) : new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.30, 12).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xdfe3e6 }));
    // a flag's cloth: hoist at x = 0, fly toward -X (0.44 x 0.25 x 0.012),
    // matching giveFlag; the two printed faces (+z/-z, slot 0) and four edges (slot 1)
    const fg = new THREE.BoxGeometry(0.44, 0.25, 0.012);
    fg.translate(-0.22, -0.125, 0);
    const fi = fg.index.array, idx = [];
    for (let i = 24; i < 36; i++) idx.push(fi[i]);
    for (let i = 0; i < 24; i++) idx.push(fi[i]);
    fg.setIndex(idx); fg.clearGroups(); fg.addGroup(0, 12, 0); fg.addGroup(12, 24, 1);
    SH_ = {
      box: new THREE.BoxGeometry(1, 1, 1), horn: horn.geometry, flag: fg,
      stick: new THREE.MeshLambertMaterial({ color: 0x8a6a44 }),
      hornM: horn.material,
      signMats: Object.create(null), flagMats: Object.create(null),
    };
    for (const k in SH_) if (SH_[k] && SH_[k].isMaterial) SH_[k]._shared = true;
    return SH_;
  }
  function propSet(parent, name) {
    const X = shared();
    const grp = new THREE.Group(); grp.name = name; grp.userData.dynamic = true;
    parent.add(grp);
    const P = {};

    P.stick = instanced(X.box, X.stick, STICK_CAP);
    for (const k of PARTS) grp.add(P[k]);
    const set = { root: grp, parts: P, signs: Object.create(null), flags: Object.create(null), horn: null };
    // bullhorns in hand, or lying where they were dropped
    set.horn = instanced(X.horn, X.hornM, 64); grp.add(set.horn);
    return set;
  }
  function build() {
    if (R_.built) return !!R_.root;
    R_.built = true;
    if (!THREE.InstancedMesh || typeof document === "undefined") return false;
    const root = arenaRoot(); if (!root) { R_.built = false; return false; }
    // the global set: what lies on the ground, and what is in the air
    const set = propSet(root, "mob-fallen");
    R_.root = set.root; R_.parts = set.parts; R_.signs = set.signs; R_.flags = set.flags; R_.horn = set.horn;
    R_.shots = instanced(new THREE.LatheGeometry([[0, -0.12], [0.034, -0.12], [0.036, 0.02], [0.031, 0.05], [0.013, 0.085], [0.013, 0.125], [0, 0.125]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 7), new THREE.MeshLambertMaterial({ color: 0x3d5a3a }), 32);      // (a bottle: it was a green box as large as a brick)
    R_.root.add(R_.shots);
    readGait();
    return true;
  }
  function blankSet(set) {
    for (const k in set.parts) set.parts[k].count = 0;
    for (const k in set.signs) set.signs[k].count = 0;
    for (const k in set.flags) set.flags[k].count = 0;
    if (set.horn) set.horn.count = 0;
    if (set.torch) set.torch[0].count = set.torch[1].count = 0;
  }
  /* ---- TORCHES ------------------------------------------------------------
     After dark an angry crowd lights them: from anger 0.55 on, more of them the
     angrier it is, one in five at the top, always the same people. It is a thing in
     the hand like a sign: he drops it when he runs or falls, and it burns on where
     it lies. By day the flame is out. The nearest few are real light on the faces
     round them, out of the street's own pool of eight (city/props.js), never one
     more. */
  const TORCH_SHARE = 0.2, TORCH_FROM = 0.55, TORCH_LIGHTS = DEVICE === "phone" ? 3 : 5;
  const isDark = function () { return (CBZ.nightAmount || 0) > 0.45; };
  let torchT = 0;
  function tickTorches(dt) {
    if ((torchT -= dt) > 0) return; torchT = 1.5;
    if (!isDark()) return;
    for (let mi = 0; mi < MOBS.length; mi++) {
      const m = MOBS[mi]; if (!m || m.stage === "disperse" || !(m.anger > TORCH_FROM)) continue;
      const share = TORCH_SHARE * Math.min(1, 0.25 + (m.anger - TORCH_FROM) / (0.95 - TORCH_FROM) * 0.75), A = m.agents;
      for (let k = 0; k < A.length; k++) { const i = A[k]; if (amob[i] !== mi || aside[i] || aact[i] || (arole[i] !== ROLE.plain && arole[i] !== ROLE.fist) || (S.prot && S.prot[i]) || h01(i, 11, 53) >= share) continue;
        const p = arig[i] >= 0 ? rigPed(i) : null, c = CBZ.camera && CBZ.camera.position, props = PP();
        // (a whole body near the lens lights his too, when nobody stands right before him to see it come out of nowhere)
        if (arig[i] >= 0) { if (!p || p.dead || p.rage || p.ko > 0 || p.state === "fight" || p._pubProp || p._mobShield || p._stormer || !props || !props.torch || (c && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 7)) continue; try { props.torch(p); } catch (e) { continue; } }
        arole[i] = ROLE.torch;
      }
    }
  }
  function torchMesh(set) {
    if (set.torch) return set.torch;
    const props = PP(), T = props && props.torchParts ? props.torchParts() : null; if (!T || !set.root) return null;
    const a = instanced(T.geo, T.mat, 512), b = instanced(T.flame, T.flameM, 512); b.renderOrder = 4; set.root.add(a); set.root.add(b);
    return (set.torch = [a, b]);
  }
  // the nearest torches, not two within five metres of each other
  const NT = []; let ntN = 0, lightT = 0;
  function nearTorch(x, y, z, d2) {
    if (d2 > 45 * 45) return;
    for (let k = 0; k < ntN; k++) { const q = NT[k]; if ((q.x - x) * (q.x - x) + (q.z - z) * (q.z - z) < 25) { if (d2 < q.d) { q.x = x; q.y = y; q.z = z; q.d = d2; } return; } }
    if (ntN < TORCH_LIGHTS) { const q = NT[ntN] || (NT[ntN] = {}); q.x = x; q.y = y; q.z = z; q.d = d2; ntN++; return; }
    let w = 0; for (let k = 1; k < ntN; k++) if (NT[k].d > NT[w].d) w = k; if (d2 < NT[w].d) { const q = NT[w]; q.x = x; q.y = y; q.z = z; q.d = d2; }
  }
  const TL = [];
  function torchLights(t) {
    for (let k = 0; k < RIGS.length; k++) { const p = RIGS[k] && RIGS[k].ped; if (p && p._pubProp && p._pubProp.name === "torch" && p.pos && isDark()) { const c = CBZ.camera && CBZ.camera.position; if (c) nearTorch(p.pos.x, (p.pos.y || 0) + 2.2, p.pos.z, (p.pos.x - c.x) * (p.pos.x - c.x) + (p.pos.z - c.z) * (p.pos.z - c.z)); } }
    if (Math.abs(t - lightT) > 0.4) {
      lightT = t;
      const A = CBZ.city && CBZ.city.arena, C = A && A._lightCandidates, dark = isDark();
      if (C && (ntN || TL.length)) for (let k = 0; k < TORCH_LIGHTS; k++) {
        const l = TL[k] || (TL[k] = { x: 0, y: 0, z: 0, kind: "lamp", ref: { broken: true } }), q = k < ntN && dark ? NT[k] : null;
        if (q) { l.x = q.x; l.y = q.y; l.z = q.z; if (C.indexOf(l) < 0) C.push(l); } l.ref.broken = !q;
      }
    }
    ntN = 0;
  }
  function readGait() {
    if (GAIT.read || !CBZ.crowdGPU || CBZ.crowdGPU.bakeSoon()) return;
    const w = CBZ.crowdGPU.clip("walk"), r = CBZ.crowdGPU.clip("run");
    if (w && w.radPerM > 0) GAIT.walk = w.radPerM;
    if (r && r.radPerM > 0) GAIT.run = r.radPerM;
    { const c = CBZ.crowdGPU.clip("coughWalk"), h = CBZ.crowdGPU.clip("signWalk"); GAIT.cough = c && c.radPerM > 0 ? c.radPerM : GAIT.walk; GAIT.held = h && h.radPerM > 0 ? h.radPerM : GAIT.walk; }
    GAIT.read = true;
  }
  // THE SAME PLACARD THE RIGS HOLD (president_public.js placardGeo: stick +
  // board as one geometry, wood and faces as two draws), origin at the grip:
  // one instanced mesh per slogan draws the whole sign, stick and all
  function signMesh(set, text, support) {
    const key = (support ? "s:" : "p:") + text;
    if (set.signs[key]) return set.signs[key];
    const X = shared(), props = PP();
    const geo = props && props.placardGeo ? props.placardGeo() : null;
    if (!geo) return null;
    let mats = X.signMats[key];
    if (!mats) {
      if (props.signMats) { try { mats = props.signMats(text, support); } catch (e) { mats = null; } }
      if (!mats) { const e = new THREE.MeshLambertMaterial({ color: 0xefe6cf }); mats = [e, e]; }
      X.signMats[key] = mats;
    }
    const m = instanced(geo, mats, PROP_CAP);
    set.root.add(m);
    set.signs[key] = m;
    return m;
  }
  const isBig = function (id) { return /^(#|big:)/.test(String(id || "")); };          // (one on a pole: president_public.js bigFlag)
  function flagMesh(set, id) {
    const key = String(id || "home");
    if (set.flags[key]) return set.flags[key];
    const X = shared(), big = isBig(key) && PP() && PP().bigFlag ? PP().bigFlag(key) : null;
    if (big) { const m = instanced(big.geo, big.mat, PROP_CAP); set.root.add(m); set.flags[key] = m; return m; }
    let mats = X.flagMats[key];
    if (!mats) {
      let tex = null;
      const F = CBZ.flags;
      if (F && F.texture) { try { tex = F.texture(id || (F.home ? F.home() : "republic")); } catch (e) { tex = null; } }
      const face = new THREE.MeshLambertMaterial({ color: 0xffffff, map: tex || null, side: THREE.DoubleSide });
      if (!tex) face.color.setHex(0x1d3c7a);
      const edge = new THREE.MeshLambertMaterial({ color: 0xdedad0 });
      mats = X.flagMats[key] = [face, edge];
    }
    const m = instanced(X.flag, mats, PROP_CAP);
    set.root.add(m);
    set.flags[key] = m;
    return m;
  }
  function flushSet(set) {
    for (const k in set.parts) { const M = set.parts[k]; M.instanceMatrix.needsUpdate = M.count > 0; }
    for (const k in set.signs) set.signs[k].instanceMatrix.needsUpdate = set.signs[k].count > 0;
    for (const k in set.flags) set.flags[k].instanceMatrix.needsUpdate = set.flags[k].count > 0;
    if (set.horn) set.horn.instanceMatrix.needsUpdate = set.horn.count > 0;
    if (set.torch) { set.torch[0].instanceMatrix.needsUpdate = set.torch[0].count > 0; set.torch[1].instanceMatrix.needsUpdate = set.torch[1].count > 0; }
  }
  // one box: T(x,y,z) * B * T(pivot) * Rx(rx) * T(0,oy,0) * S(sx,sy,sz), B = Ry(h) [* Rx(bp)]
  const _B = new Float32Array(9);
  function base(h, bp) {
    const c = Math.cos(h), s = Math.sin(h);
    if (!bp) { _B[0] = c; _B[1] = 0; _B[2] = -s; _B[3] = 0; _B[4] = 1; _B[5] = 0; _B[6] = s; _B[7] = 0; _B[8] = c; return; }
    const cb = Math.cos(bp), sb = Math.sin(bp);
    // columns of Ry(h) * Rx(bp)
    _B[0] = c; _B[1] = 0; _B[2] = -s;
    _B[3] = s * sb; _B[4] = cb; _B[5] = c * sb;
    _B[6] = s * cb; _B[7] = -sb; _B[8] = c * cb;
  }
  function putBox(mesh, slot, x, y, z, px, py, pz, rx, oy, sx, sy, sz) {
    const e = mesh.instanceMatrix.array, o = slot * 16;
    const cr = Math.cos(rx), sr = Math.sin(rx);
    // R = B * Rx(rx): col0 = B0, col1 = B1*cr + B2*sr, col2 = -B1*sr + B2*cr
    const c1x = _B[3] * cr + _B[6] * sr, c1y = _B[4] * cr + _B[7] * sr, c1z = _B[5] * cr + _B[8] * sr;
    const c2x = -_B[3] * sr + _B[6] * cr, c2y = -_B[4] * sr + _B[7] * cr, c2z = -_B[5] * sr + _B[8] * cr;
    e[o] = _B[0] * sx; e[o + 1] = _B[1] * sx; e[o + 2] = _B[2] * sx; e[o + 3] = 0;
    e[o + 4] = c1x * sy; e[o + 5] = c1y * sy; e[o + 6] = c1z * sy; e[o + 7] = 0;
    e[o + 8] = c2x * sz; e[o + 9] = c2y * sz; e[o + 10] = c2z * sz; e[o + 11] = 0;
    e[o + 12] = x + _B[0] * px + _B[3] * py + _B[6] * pz + c1x * oy;
    e[o + 13] = y + _B[1] * px + _B[4] * py + _B[7] * pz + c1y * oy;
    e[o + 14] = z + _B[2] * px + _B[5] * py + _B[8] * pz + c1z * oy;
    e[o + 15] = 1;
  }
  const PROP_R = { phone: 80, tablet: 110 }[DEVICE] || 130;
  function draw(t) {
    if (!R_.built) build();
    if (!R_.root) return;
    const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : 0;
    const pp = player(), cam = CBZ.camera;
    const cx = cam && cam.position ? cam.position.x : (pp ? pp.x : 0), cz = cam && cam.position ? cam.position.z : (pp ? pp.z : 0);
    const NEAR2 = PROP_R * PROP_R;              // (what is held is drawn as far as the hand that holds it is a hand)
    let bodies = 0; for (let k = 0; k < RIGS.length; k++) if (RIGS[k]) bodies++;
    // WHAT WAS DROPPED, lying flat where it fell (past the rigid-body range):
    // local (a, b, c) -> (a, c, -b) under Ry(h) Rx(-pi/2): the stick along the
    // ground, the board's face to the sky
    blankSet(R_);
    const P = R_.parts;
    if (!fallenTtl) fallenTtl = (ST.audit && ST.audit().bodyTtl) || 600;
    const ttl = fallenTtl;
    while (FALLEN.length && CLOCK - FALLEN[0].t > ttl && !inView(FALLEN[0])) FALLEN.shift();
    for (let k = 0; k < FALLEN.length; k++) {
      const f = FALLEN[k];
      const dx = f.x - cx, dz = f.z - cz;
      if (dx * dx + dz * dz > NEAR2) continue;
      // a bullhorn stands on its bell, as it is put down
      if (f.k === "horn") { base(f.h, Math.PI / 2); if (R_.horn && R_.horn.count < R_.horn.instanceMatrix.count) putBox(R_.horn, R_.horn.count++, f.x, f.y + 0.251, f.z, 0, 0, 0, 0, 0, 1, 1, 1); continue; }
      base(f.h, -Math.PI / 2);
      if (f.k === "sign") {
        // face up, the board resting on its own stick (the laid rig prop's frame)
        const sm = signMesh(R_, f.text, f.support);
        if (sm && sm.count < sm.instanceMatrix.count) { putBox(sm, sm.count, f.x, f.y + 0.016, f.z, 0, 0, 0, 0, 0, 1, 1, 1); sm.count++; }
        continue;
      }
      if (f.k === "torch") {                                   // it burns on where it lies, a quarter of a minute
        const M = torchMesh(R_), left = 15 - (CLOCK - f.t);
        if (M && M[0].count < M[0].instanceMatrix.count) { putBox(M[0], M[0].count++, f.x, f.y + 0.04, f.z, 0, 0, 0, 0, 0, 1, 1, 1); if (left > 0) { base(f.h + t, 0); const s = Math.min(1, left / 4), q = 0.5; putBox(M[1], M[1].count++, f.x + Math.sin(f.h) * -q, f.y + 0.03, f.z + Math.cos(f.h) * -q, 0, 0, 0, 0, 0, s, s * (0.85 + 0.2 * Math.sin(t * 9 + k)), s); } }
        continue;
      }
      if (f.k === "flag" && isBig(f.flag) && PP() && PP().BIG) {
        const B = PP().BIG, u = Math.min(1, (CLOCK - f.t) / 0.6), q = u * u, y = f.y + 1.72 * (1 - q) + 0.05, fm = flagMesh(R_, f.flag); base(f.h, Math.PI / 2 * q * (h01(f.t * 60 | 0, f.x | 0, 162) < 0.5 ? 1 : -1));
        if (P.stick.count < STICK_CAP) putBox(P.stick, P.stick.count++, f.x, y, f.z, 0, B.y, 0, 0, 0, 0.034, B.pole, 0.034);
        if (fm && fm.count < fm.instanceMatrix.count) putBox(fm, fm.count++, f.x, y, f.z, 0, B.top, 0, 0, 0, 1, 1, 1 - 0.8 * q);
        continue;
      }
      if (P.stick.count < STICK_CAP) { putBox(P.stick, P.stick.count++, f.x, f.y + 0.02, f.z, 0, 0.2, 0, 0, 0, 0.034, 0.9, 0.034); }
      if (f.k === "flag") {
        const fm = flagMesh(R_, f.flag);
        if (fm && fm.count < fm.instanceMatrix.count) { putBox(fm, fm.count++, f.x, f.y + 0.02, f.z, 0, 0.645, 0, 0, 0, 1, 1, 1); }
      }
    }
    flushSet(R_);
    torchLights(t);
    // projectiles in flight
    const SH = R_.shots; let ns = 0;
    base(0, 0);
    for (let k = 0; k < SHOTS.length && ns < 32; k++) { const s = SHOTS[k]; if (!s.alive || s.t < 0) continue; base(s.t * 9, s.t * 7); putBox(SH, ns++, s.x, s.y, s.z, 0, 0, 0, 0, 0, 1, 1, 1); }
    SH.count = ns; SH.instanceMatrix.needsUpdate = ns > 0;
    STATS.drawn = bodies;
    if (t0) STATS.drawMs = STATS.drawMs * 0.9 + ((performance.now() - t0) * 0.1);
  }
  // the store's clip indices, and where a clip's hand is (crowdgpu measured it at the bake)
  const CL = ST.CLIP;
  function blank() {
    if (!R_.root) return;
    blankSet(R_);
    if (R_.shots) R_.shots.count = 0;
  }

  // ---------------------------------------------------------------- the frame
  let acc = 0, CLOCK = 0, gunT = 0;
  function frame(dt) {
    dt = Math.min(0.25, Math.max(0, dt || 0));
    CLOCK += dt;
    let any = false;
    for (let i = 0; i < MOBS.length; i++) if (MOBS[i]) { any = true; break; }
    // the dropped boards are capped and cleared over time, mob or no mob
    trimDrops(dt);
    if (!any && HELD.size) tickRigProps();
    if (!any && !SHOTS.length && !GAS.length && !FALLEN.length) {
      if (R_.root && STATS.drawn >= 0) { blank(); STATS.drawn = -1; for (let k = 0; k < TL.length; k++) TL[k].ref.broken = true; }
      return;
    }
    const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : 0;
    acc += dt;
    let steps = 0;
    while (acc >= SIM_DT && steps < MAX_STEPS) { simStep(SIM_DT); acc -= SIM_DT; steps++; }
    if (steps >= MAX_STEPS) acc = 0;
    for (let i = 0; i < MOBS.length; i++) if (MOBS[i]) { tickVoices(MOBS[i], dt); if (!MOBS[i].far && (MOBS[i].road || MOBS[i].ram || CBZ.player && CBZ.player.driving)) tickRam(MOBS[i]); }
    wireEars();
    gunT -= dt;
    if (gunT <= 0) { gunT = 0.25; if (inCity()) gunOut(player()); }
    readGait(); tickHim(dt);
    routeEscapes();
    manageRigs(dt); tickTorches(dt);
    tickRigProps();
    if (t0) STATS.stepMs = STATS.stepMs * 0.9 + ((performance.now() - t0) * 0.1);
    if (inCity()) draw(CLOCK);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.792, frame);

  // ---------------------------------------------------------------- public
  function summary(m) {
    let inside = 0, flee = 0, police = 0, crowd = 0;
    for (let k = 0; k < m.agents.length; k++) { const i = m.agents[k]; if (aside[i] === 1) police++; else crowd++; if (aact[i] === ACT.flee) flee++; }
    if (m.insideAt) for (let k = 0; k < m.agents.length; k++) { const i = m.agents[k]; if (aside[i] === 0 && Math.hypot(ax[i] - m.insideAt.x, az[i] - m.insideAt.z) < (m.insideAt.r || 10) + 4) inside++; }
    const L = m.line;
    return {
      id: m.id, cause: m.cause, name: m.name, warm: m.warm, uniformed: m.nUni | 0, rows: m.rows | 0, files: m.files | 0, kind: m.kind, side: m.side, stage: m.stage, size: m.size, agents: crowd, police: police, fleeing: flee, inside: inside,
      low: m.low, face: m.face, rad: m.rad, centroid: { x: m.centroid.x, z: m.centroid.z }, head: { x: m.head.x, z: m.head.z }, anger: +m.anger.toFixed(2),
      pressure: +m.pressure.toFixed(1), line: L ? { kind: L.kind, broken: L.broken, strength: +L.strength.toFixed(1), breakAt: +L.breakAt.toFixed(1), officers: L.officers.length } : null,
      total: m.total, foe: m.clash ? foeOf(m).id : null, fighting: !!(m.clash && m.clash.on), apart: !!(m.clash && keptApart(m.clash)), felled: m.felled | 0, mood: MOOD[m.mood], cleared: !!m.cleared, hot: Math.round(m.hotT), give: +m.give.toFixed(2), push: Math.round(m.push), hold: Math.round(m.holdF), fatigue: +(m.fatigue || 0).toFixed(2), contacts: Math.round(m.frontContacts), top: m.top,
      place: m.place, slogans: m.slogans.slice(), dead: m.dead | 0, slain: m.slain | 0, slainBy: m.slainBy || null, hurt: m.hurt | 0, copsDown: m.copsDown | 0, copsDead: m.copsDead | 0, arms: m.arms | 0, taken: m.taken | 0, shields: m.sheets | 0, clubbed: m.clubs | 0, odds: +(m.odds || 0).toFixed(2), siege: !!m.siege, few: m.clash && m.clash.wall ? +(m.clash.many || 0).toFixed(2) : null, doorForced: !!m.doorForced, events: m.events.map(function (e) { return e.phase; }),
    };
  }
  // the one "let go of what you hold" (peds.js cityKillPed calls it on every
  // death, so a president_public protester's sign falls the same way)
  CBZ.dropHeldProp = dropHeldProp;
  // near {x, z, r}: only people who are standing there now, and only new ones
  function promoteStormers(mobId, count, near) {
    const m = mobById(mobId);
    if (!m || m.gone) return [];
    m.overrun = true;
    m.breached = true;
    m.hold = false;
    if (m.stage !== "breach" && m.stage !== "inside") setStage(m, "breach", { why: "overrun" });
    const want = clamp((count | 0) || 24, 1, BUD.agents);
    const out = [];
    for (let k = 0; k < RIGS.length && out.length < want && !near; k++) {
      const R = RIGS[k];
      if (!R || R.cop || !R.ped || R.ped.dead || amob[R.i] !== m.slot) continue;
      if (R.ped._stormer) out.push(R.ped);
    }
    if (out.length >= want) return out;
    const cands = [];
    const hx = near ? near.x : m.head ? m.head.x : m.at.x, hz = near ? near.z : m.head ? m.head.z : m.at.z;
    for (let k = 0; k < m.agents.length; k++) {
      const i = m.agents[k];
      if (amob[i] !== m.slot || aside[i] !== 0 || S.life[i] !== ST.ALIVE || aact[i] === ACT.down) continue;
      if (near && (ax[i] - hx) * (ax[i] - hx) + (az[i] - hz) * (az[i] - hz) > near.r * near.r) continue;
      if (arig[i] >= 0) {
        const p = rigPed(i);
        if (p && !p.dead && !p._stormer) cands.push({ i: i, d2: (ax[i] - hx) * (ax[i] - hx) + (az[i] - hz) * (az[i] - hz) - 100 });
        continue;
      }
      if (!inCity() || !CBZ.cityPostNpc) continue;
      cands.push({ i: i, d2: (ax[i] - hx) * (ax[i] - hx) + (az[i] - hz) * (az[i] - hz) });
    }
    for (const c of cands) if (agun[c.i]) c.d2 -= 1e7;                      // (whoever has an officer's gun goes first)
    cands.sort(function (a, b) { return a.d2 - b.d2; });
    for (let k = 0; k < cands.length && out.length < want; k++) {
      const i = cands[k].i;
      let ped = arig[i] >= 0 ? rigPed(i) : null;
      if (!ped && makeRig(i)) ped = rigPed(i);
      if (!ped || ped.dead) continue;
      ped._stormer = true;
      out.push(ped);
    }
    return out;
  }
  // ---------------------------------------------------------------- the others' crowds
  const STAGES = ["rally", "march", "confront", "breach", "inside", "disperse"], R1 = function (v) { return Math.round(v * 10) / 10; }, R3 = function (v) { return Math.round(v * 1000) / 1000; };
  // how a crowd stands now, in numbers (once a second)
  function now_(m) {
    return [STAGES.indexOf(m.stage), R1(m.stageT), m.size, m.total, m.first, R1(m.arrS), R1(m.arrT), m.born, R3(m.anger), m.top == null ? -1 : R3(m.top), R3(m.give), R1(m.head.x), R1(m.head.z), m.ri, R1(m.at.x), R1(m.at.z), R1(m.lull), m.backTo, R1(m.hush),
      (m.breached ? 1 : 0) | (m.overrun ? 2 : 0) | (m.hold ? 4 : 0) | (m.flee ? 8 : 0), R3(m.dir.x), R3(m.dir.z), R1(m.scareT || 0),
      LINES.filter(function (L) { return L.mob === m.id; }).map(function (L) { return [L.id, R1(L.cx), R1(L.cz), L.broken ? 1 : 0, R1(L.fireT || 0)]; }),
      m.clash ? [foeOf(m).id, m.clash.on ? 1 : 0, R1(m.clash.x), R1(m.clash.z)] : 0];
  }
  function take(m, a) {
    TOLD++;
    try {
      const st = STAGES[a[0]] || "rally"; m.flee = !!(a[19] & 8);
      m.size = a[2]; m.total = a[3]; m.first = a[4]; m.arrS = a[5]; m.arrT = a[6]; m.cap = m.cap || 0; m.anger = a[8]; if (a[9] >= 0) m.top = a[9];
      m.give = a[10]; if (m.bar) m.pressure = m.give / m.bar.depth * 10; m.head.x = a[11]; m.head.z = a[12]; m.ri = a[13]; m.at.x = a[14]; m.at.z = a[15]; m.lull = a[16]; m.backTo = a[17]; m.hush = a[18]; m.dir.x = a[20]; m.dir.z = a[21];
      m.overrun = !!(a[19] & 2); m.hold = !!(a[19] & 4);
      if (st !== m.stage) { if (st === "disperse") disperse(m.id, m.flee); else setStage(m, st); }
      m.breached = !!(a[19] & 1);
      for (const l of a[23] || []) { const L = lineById(l[0]); if (!L) continue; L.cx = l[1]; L.cz = l[2]; if (l[3] && !L.broken) { L.broken = true; for (const i of L.officers) { aact[i] = ACT.flee; atim[i] = 6 + h01(i, 3, 5) * 4; } } }
      const c = m.clash, q = a[24]; if (c && q && foeOf(m).id === q[0]) { if (q[1] && !c.on) { c.on = true; c.t = 0; front(c); } c.on = !!q[1]; c.x = q[2]; c.z = q[3]; }
    } finally { TOLD--; }
  }
  // one that is on its way already is put where it has got to
  function settle(m) {
    if (m.stage === "rally" || m.bar && m.stage === "confront") return;
    for (const i of m.agents) { const x = m.head.x - m.dir.x * aoz[i] + m.dir.z * aox[i], z = m.head.z - m.dir.z * aoz[i] - m.dir.x * aox[i]; if (blockedAt(x, z)) continue; ax[i] = x; az[i] = z; ay[i] = floorAt(x, z); ahd[i] = Math.atan2(m.dir.x, m.dir.z); }
  }
  // the host's whole body P stands where row i is drawn: the row steps back, and he has on and holds what it had
  function wear(i, m, P) {
    if (abod[i] === P) return; abod[i] = P; S.hide[i] = 1;
    const cop = aside[i] === 1, G = CBZ.crowdGPU, props = PP();
    try {
      if (cop) { if (!P._mobShield) giveShield(P); if (CBZ.cityArmorDressPed) CBZ.cityArmorDressPed(P, ["helmet"]); return; }
      if (P.char && G && alook[i] >= 0) { G.dressRig(P.char, alook[i]); if (CBZ.headwear) CBZ.headwear.wear(P.char, hatOf(i), { owner: "outfit", color: ahatc[i] }); }
      if (!props || P._pubProp) return;
      if (arole[i] === ROLE.sign) props.sign(P, m.slogans[asign[i] % m.slogans.length], m.board); else if (arole[i] === ROLE.flag) props.flag(P, flagOf(i, m));
      else if (arole[i] === ROLE.torch && props.torch) props.torch(P); else if (arole[i] === ROLE.leader && props.bullhorn) props.bullhorn(P);
    } catch (e) { console.error("[crowd] body", e); }
  }
  /* PUT DOWN AND PICKED UP AGAIN (a saved life, city/president_public.js). The same account another player gets of a crowd, and
     on top of it what only its owner knows: what it has suffered and how long it has stood there. restore() makes it
     his again: the same people in the same places, without those who fell or went home, none of them walking in. */
  const KEPT = ["t", "slain", "dead", "hurt", "copsDown", "copsDead", "gunDead", "cameN", "itch", "rise", "jolt", "waitT", "inletN", "heart", "men0", "slainBy", "overrun"];
  function saveMob(id) {
    const m = mobById(id); if (!m || m.far || m.stage === "disperse") return null;
    const w = NET.whole(id), own = {}; KEPT.forEach(function (k) { const v = m[k]; if (v != null && typeof v !== "object") own[k] = typeof v === "number" ? R3(v) : v; });
    own.on = !!(m.clash && m.clash.on); own.ct = m.clash ? R1(m.clash.t) : 0; w.own = own; w.l.forEach(function (L) { const q = lineById(L.id); L.n = standing(q); L.no = q.no; L.gas = q.gas; });
    return JSON.parse(JSON.stringify(w));
  }
  function restoreMob(w, o) {
    if (!w || !w.f || !w.f.far || mobById(w.f.far.id)) return null;
    const num = function (s) { return +String(s).replace(/\D/g, "") || 0; }; SEQ = Math.max(SEQ, num(w.f.far.id)); w.l.forEach(function (L) { SEQ = Math.max(SEQ, num(L.id)); });
    // (whoever had run through the gate stands before it again with nothing left in his way)
    const far = w.f.far, a = far.now; if (a[0] === 3 || a[0] === 4) a[0] = 2; a[19] &= ~1;
    TOLD++;
    try {
      const id = form(Object.assign({}, w.f, { arrive: null, here: true, bar: w.f.bar ? Object.assign({}, w.f.bar, o && o.bar) : null, far: Object.assign({ mine: true }, far) })), m = id && mobById(id); if (!m) return null;
      Object.assign(m, w.own); m.was = { heart: w.own.heart, men0: w.own.men0, on: w.own.on, ct: w.own.ct }; m.lost = (far.lost || []).slice(); delete m.spec.far;
      if (w.r) m.route = w.r; if (w.y) { m.yardO = w.y; m.yard = yardOf(w.y); }
      for (const l of w.l) if (!l.broken && l.n > 0) { const L = lineById(line(id, l)); if (L) { L.apart = l.apart; L.no = l.no; m.lineN = Math.max(m.lineN | 0, l.no); } }
      take(m, a); settle(m);
      for (const i of m.agents) if (ashuf[i] < 1e8) ashuf[i] = m.t + 3 + h01(aord[i], m.seed, 45) * 14;
      return id;
    } finally { TOLD--; }
  }
  // a world is put away: nobody of them walks home
  function dropAll() { for (let i = 0; i < MOBS.length; i++) if (MOBS[i] && !MOBS[i].far) endMob(MOBS[i]); }
  // behind the loading card: is somebody near him still without a body of his own (systems/state.js CBZ.cardWaits)
  function coming() { return !!CBZ.cardUp && inCity() && !(CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) && (BK < CN || !!PREP); }
  (CBZ.cardWaits = CBZ.cardWaits || []).push(coming);

  Object.assign(NET, {
    list: function () { return MOBS.filter(function (m) { return m && !m.far; }).map(function (m) { return m.id; }); },
    now: function (id) { const m = mobById(id); return m ? now_(m) : null; },
    // all there is to know of one, for somebody who has not got it
    whole: function (id) {
      const m = mobById(id); if (!m) return null;
      return { f: Object.assign({}, m.spec, { slogans: m.slogans, chants: m.chants, route: null, bar: m.bar ? { width: m.bar.width, depth: m.bar.depth, iron: m.bar.iron, gap: m.bar.gap } : null, insideAt: m.insideAt, far: { id: m.id, seed: m.seed, now: now_(m), lost: m.lost.slice(-1500) } }),
        r: m.route, y: m.yardO || null, l: LINES.filter(function (L) { return L.mob === m.id; }).map(function (L) { return { id: L.id, at: { x: L.cx, z: L.cz }, face: Math.atan2(L.nx, L.nz), width: L.half * 2, n: L.made, kind: L.kind, shields: L.shields, gas: 0, hostile: L.hostile, retreat: L.retreat, apart: !!L.apart, broken: L.broken }; }) };
    },
    build: function (w) {
      if (!w || !w.f || !w.f.far || mobById(w.f.far.id)) return; TOLD++;
      try {
        const id = form(w.f), m = id && mobById(id); if (!m) return;
        if (w.r) { m.route = w.r; } if (w.y) { m.yard = yardOf(w.y); }
        const lost = new Set(w.f.far.lost || []);
        for (const l of w.l || []) { const L = lineById(line(id, l)); if (!L) continue; L.apart = l.apart; if (l.broken) L.broken = true; for (const i of L.officers.slice()) if (lost.has(aord[i])) release(i); }
        cull(m); take(m, w.f.far.now);
      } finally { TOLD--; }
    },
    take: function (id, a) { const m = mobById(id); if (m && m.far) take(m, a); return !!m; },
    gone: function (id) { const m = mobById(id); if (m && m.far && m.stage !== "disperse") { TOLD++; try { disperse(id, false); } finally { TOLD--; } } },
    // whose they were is gone: they go home
    quit: function () { for (let i = 0; i < MOBS.length; i++) if (MOBS[i] && MOBS[i].far) NET.gone(MOBS[i].id); },
    // what happened to it, by the names tell() gave
    hear: function (w) {
      const m = typeof w[1] === "string" ? mobById(w[1]) : null, k = w[0]; TOLD++;
      try {
        if (k === "gas") lob(w[1], w[2], w[3], w[4], w[5], "gas", w[6]);
        else if (k === "mend") mendDoors(); else if (k === "door") forceDoor(m, { x: w[2], z: w[3] });
        else if (!m || !m.far) return;
        else if (k === "fell" || k === "out") {
          const i = rowOf(m, w[2]); if (i < 0) { m.lost.push(w[2]); return; }
          if (k === "out" || abod[i]) { release(i); m._culled = true; } else (w[3] ? ST.kill : ST.hurt)(i, w[4], { fromX: w[5], fromZ: w[6], delay: w[7] });
        }
        else if (k === "drag") { const i = rowOf(m, w[2]); if (i >= 0) { aout[i] = 1; m.copsDown = (m.copsDown | 0) + 1; if (lineOf(i)) rankUp(lineOf(i), i); if (!abod[i]) ST.knock(i, { lie: 8 }); } }
        else if (k === "away") withdraw(lineById(w[2])); else if (k === "linegone") { const L = lineById(w[2]); if (L) breakLine(L, w[3]); }
        else if (k === "march") march(m.id, w[2], w[3]); else if (k === "home") disperse(m.id, w[2], w[3] != null ? { x: w[3], z: w[4] } : null);
        else if (k === "line") line(m.id, w[2]); else if (k === "more") CBZ.mob.reinforce(m.id, w[2], w[3], w[4]); else if (k === "signs") CBZ.mob.setSlogans(m.id, w[2], w[3]); else if (k === "stance") CBZ.mob.stance(m.id, w[2], w[3]); else if (k === "turn") turnTo(m.id, w[2]);
        else if (k === "join") { if (person(m, w[2], { x: w[3], z: w[4] }, { x: w[5], z: w[6] })) m.born = Math.max(m.born, w[2] + 1); }
        else if (k === "yard") m.yard = yardOf(w[2]); else if (k === "in") m.insideAt = w[2];
      } finally { TOLD--; }
    },
    // another player hit number `ord` of my crowd
    struck: function (id, ord, dead, cause, o) {
      const m = mobById(id), i = m ? rowOf(m, ord) : -1; if (i < 0) return;
      const p = rigPed(i); if (p) { if (dead && CBZ.cityKillPed) CBZ.cityKillPed(p, { fromX: o.fromX, fromZ: o.fromZ, force: 3 }, cause || "gunfire"); return; }
      (dead ? ST.kill : ST.hurt)(i, cause || "gunfire", o);
    },
    // whose number a body of mine has: [crowd, number]
    tag: function (p) { const i = p._mobAgent, m = i != null && amob[i] >= 0 ? MOBS[amob[i]] : null; return m && m.id === p._mob && aord[i] >= 0 ? [m.id, aord[i]] : undefined; },
    body: function (tag, P) { const m = mobById(tag[0]); if (!m || !m.far) return false; m.bodies.set(tag[1], P); const i = rowOf(m, tag[1]); if (i >= 0) wear(i, m, P); return true; },
    unbody: function (tag, P) {
      const m = mobById(tag[0]); if (!m || !m.far || m.bodies.get(tag[1]) !== P) return; m.bodies.delete(tag[1]); const i = rowOf(m, tag[1]); if (i < 0 || abod[i] !== P) return;
      abod[i] = null; if (P.dead) { release(i); m._culled = true; }
    },
  });
  CBZ.mob = {
    carContact: carContact, roadResponse: roadResponse,
    form: form, swell: swell, lull: lull, cower: cower, sendOff: sendOff,
    boundary, holdAtBoundary, startEscape,
    // gas again and again: each time fewer of them run, and not for so long
    gassed: function (id) { const m = mobById(id); if (!m) return 0; const n = m.gassed++; lull(id, [270, 140, 60][Math.min(n, 2)], { back: [7, 5, 3][Math.min(n, 2)] }); return n + 1; },
    // he is out there and says it to them: they stand better for it
    hearten: function (id, d) { const m = mobById(id); if (!m) return false; m.heart = clamp(m.heart + (+d || 0), 0, 1.4); m.anger = clamp(m.anger + (+d || 0) * 0.3, 0, 0.9); return true; },
    march: march,
    line: line,
    confront: function (id) {
      const m = mobById(id); if (!m || m.gone || m.stage === "disperse" || m.stage === "breach" || m.stage === "inside") return false;
      if (!m.bar) m.hold = false;
      setStage(m, "confront", { line: m.line ? m.line.kind : "gate" });
      return true;
    },
    // is this one of a crowd that is at it (with another crowd, or at the gate and in the house)?
    brawl: function (ped) { for (let k = 0; k < RIGS.length; k++) { const R = RIGS[k]; if (R && R.ped === ped) { const m = MOBS[amob[R.i]]; return !!(m && ((m.clash && m.clash.on) || m.breached || m.stage === "confront")); } } return false; },
    beside: beside, faceOff: faceOff, turnTo: turnTo, between: between, mendDoors: function () { tell("mend"); mendDoors(); }, broken: function () { return BROKEN.length; },
    promoteStormers: promoteStormers,
    forceDoor: function (id, at) {
      if (!at) return false;
      const m = typeof id === "string" ? mobById(id) : id;
      forceDoor(m || null, at);
      return true;
    },
    // who of a crowd stands in a car's way: a lane from (x, z) along (fx, fz),
    // `len` m long and `half` m either side. null, or {n, d: how far the nearest is, mood, id}
    ahead: function (x, z, fx, fz, len, half) {
      let out = null;
      for (let mi = 0; mi < MOBS.length; mi++) {
        const m = MOBS[mi]; if (!m || m.gone) continue;
        if (Math.hypot(m.centroid.x - x, m.centroid.z - z) > len + (m.knotR || 1) * 2 + 60) continue;
        for (let k = 0; k < m.agents.length; k++) {
          const i = m.agents[k]; if (amob[i] !== m.slot || aside[i] !== 0) continue;
          const dx = ax[i] - x, dz = az[i] - z, a = dx * fx + dz * fz; if (a < 0 || a > len) continue;
          const s = dx * fz - dz * fx; if (s > half || s < -half) continue;
          if (!out) out = { n: 0, d: 1e9, mood: MOOD[m.mood], id: m.id };
          out.n++; if (a < out.d) { out.d = a; out.mood = MOOD[m.mood]; out.id = m.id; }
        }
      }
      return out;
    },
    lineGuards: function (id) {
      const m = mobById(id), out = [];
      if (!m) return out;
      for (let k = 0; k < RIGS.length; k++) {
        const R = RIGS[k];
        if (!R || !R.cop || !R.ped || R.ped.dead || amob[R.i] !== m.slot) continue;
        const L = lineOf(R.i); if (L && !L.broken) out.push(R.ped);      // (a line that has run stands in nobody's way: they went on beating it a hundred metres up the avenue)
      }
      return out;
    },
    gas: function (x, z, r) { return !!gas(x, z, r); },
    lob: function (x0, y0, z0, x1, z1, kind) { return !!lob(x0, y0, z0, x1, z1, kind || "bottle"); },
    react: react,
    chant: chant,
    disperse: disperse,
    // something happened at (x, z): r >= 40 is gunfire / a blast (a stampede)
    alarm: function (x, z, r) { let n = 0; for (let i = 0; i < MOBS.length; i++) if (MOBS[i]) { alarmAt(MOBS[i], x, z, r || 20); n++; } return n; },
    shots: function (x, z) { heardShot(x, z, 80); },
    panic: panic,
    stage: function (id) { const m = mobById(id); return m ? m.stage : null; },
    get: function (id) { const m = mobById(id); return m ? summary(m) : null; },
    list: function () { const out = []; for (let i = 0; i < MOBS.length; i++) if (MOBS[i]) out.push(summary(MOBS[i])); return out; },
    near: function (x, z, r) { const m = nearestMob(x, z, r || 60); return m ? summary(m) : null; },
    temper: function (id, o) { const m = mobById(id); if (!m || !o) return false; temper(m, o); return true; },
    bar: function (id, spec) { const m = mobById(id); if (!m) return false; m.bar = spec ? barOf(spec) : null; m.give = 0; return true; },
    // the metres of ground they have won at the barrier, and how much of what was the guards' side is theirs
    give: function (id) { const m = mobById(id); return m && m.bar ? m.give : 0; },
    ground: function (id) { const m = mobById(id); return m && m.bar ? groundOf(m) : 0; },
    setAnger: function (id, a) { const m = mobById(id); if (!m) return false; m.anger = clamp(+a || 0, 0, 1); return true; },
    // is the player among people who know who he is?
    knowsHim: function () { for (let k = 0; k < MOBS.length; k++) if (MOBS[k] && MOBS[k].him) return true; return false; },
    provoke: function (id, dAnger, dPressure) {
      const m = mobById(id); if (!m) return false;
      const d = +dAnger || 0;
      m.anger = clamp(m.anger + d, 0, 1);
      // what was done to them here is not forgotten the next second: it moves what they are heading for, for minutes
      if (m.top != null) m.jolt = clamp(m.jolt + d, -0.6, 0.5);
      if (dPressure) { if (m.bar) { if (m.stage === "confront") m.give = clamp(m.give + dPressure * 0.05, 0, m.bar.depth * 0.9); } else m.pressure = Math.max(0, m.pressure + (+dPressure || 0)); }
      return true;
    },
    /* HE HAS PICKED A SIDE. The same people, and now they are his (or no longer his): who stands with whom, who shields him and
       who goes for him all follow from it. `warm`: he told them so himself, and that is what they shout about from here on. */
    stance: function (id, support, warm) {
      const m = mobById(id); if (!m) return false; m.support = !!support; m.side = support ? "supporters" : "opposition"; m.warm = !!warm; m.him = null;
      if (m.G && m.G.who != null) m.G.who = support ? "supporters" : "protesters";
      tell("stance", m.id, !!support, !!warm); return true;
    },
    setSlogans: function (id, slogans, chants) {
      const m = mobById(id); if (!m) return false;
      if (Array.isArray(slogans) && slogans.length) {
        m.slogans = slogans.slice();
        for (let k = 0; k < m.agents.length; k++) {
          const i = m.agents[k];
          if (arole[i] === ROLE.sign) asign[i] = k % m.slogans.length;
        }
      }
      if (Array.isArray(chants) && chants.length) m.chants = chants.slice();
      tell("signs", m.id, m.slogans, m.chants);
      return true;
    },
    advanceLine: function (lineId, speed) {
      const L = lineById(lineId); if (!L || L.broken) return false;
      L.advance = Math.max(0, +speed || 0); L.stalled = false; L.slowT = 0; L.took = 0;
      if (L.advance > 0) L.gas = Math.max(L.gas | 0, 3);
      return true;
    },
    ceaseFire: function (id) {
      const m = mobById(id); if (!m) return false;
      let n = 0;
      for (let k = 0; k < LINES.length; k++) {
        const L = LINES[k];
        if (L.mob === m.id) { L.fireT = 0; L.advance = 0; n++; }
      }
      return n > 0;
    },
    /* more officers for a line that is out: they run up from `from` {x, z} and
       fall in behind the ones who are there. How many came (0: no line, or it is full) */
    reinforce: function (id, n, from, apart) {
      const m = mobById(id), W = m && m.clash ? wallOf(m.clash) : null, L = apart ? W : m && m.line && !m.line.broken ? m.line : null;
      if (!L) return 0;
      const had = standing(L), per = Math.max(5, Math.round(L.half * 2 / 1.7)), gaps = L.gaps || [];
      n = Math.min(n | 0, 44 - had);
      if (n <= 0) return 0;
      if (room() < n) reclaim(n, null);
      L.ranks = L.ranks || 2;
      let came = 0, rows = 0;
      for (let k = 0; k < n; k++) {
        // (first where somebody has been pulled out of it; in a line between two crowds always one rank or the other)
        const gap = gaps.shift(), c = k % per, rank = L.apart ? k & 1 : L.ranks + ((k / per) | 0), ox = gap ? gap.x : L.apart ? ((k + 0.5) / n - 0.5) * L.half * 2 : (c - (Math.min(per, n - k + c) - 1) / 2) * (L.half * 2 / per), oz = gap ? gap.z : rank * 1.1;
        if (!gap && !L.apart) rows = Math.max(rows, ((k / per) | 0) + 1);
        const i = alloc(m, (from ? from.x : L.cx) + L.tx * ox * 0.3 - L.nx * (k % 3), (from ? from.z : L.cz) + L.tz * ox * 0.3 - L.nz * (k % 3), Math.atan2(L.nx, L.nz));
        if (i < 0) break;
        amob[i] = m.slot; aside[i] = 1; arole[i] = ROLE.officer; aact[i] = 0; atim[i] = 0; arig[i] = -1; aclimb[i] = 0;
        aox[i] = ox; aoz[i] = oz; aph[i] = 0; asp[i] = 0; avx[i] = 0; avz[i] = 0;
        dressOfficer(i, L.kind); aord[i] = 10000 + L.no * 200 + L.made++; L.officers.push(i); m.agents.push(i); came++;
      }
      L.ranks += rows; L.peak = Math.max(L.peak, standing(L));
      if (came) tell("more", m.id, came, from ? { x: from.x, z: from.z } : null, !!apart);
      L.strength += came * (L.shields ? 1.4 : 1); note(m, "line", { line: L.kind, officers: L.officers.length });
      return came;
    },
    // somebody steps out of the crowd (a leader with a bullhorn first): the same
    // man, his own body, nobody's marcher any more. null when they are too far off to be anybody
    stepOut: function (id, gender) {
      const m = mobById(id); if (!m || m.breached || m.stage === "disperse") return null;
      let i = -1;
      for (const want of [ROLE.leader, ROLE.fist, ROLE.plain]) {
        for (let k = 0; k < m.agents.length && i < 0; k++) { const j = m.agents[k]; if (amob[j] === m.slot && aside[j] === 0 && arole[j] === want && (!gender || !!abody[j] === (gender === "f")) && S.life[j] === ST.ALIVE && aact[j] !== ACT.flee && (arig[j] < 0 || !lying(rigPed(j)))) i = j; }
        if (i >= 0) break;
      }
      if (i < 0) return null;
      if (arig[i] < 0 && !makeRig(i)) return null;
      const ped = rigPed(i); if (!ped) return null;
      dropHeldProp(ped, null);
      ped._mobDress = [askin[i], ashirt[i], apants[i], ahair[i], ashoes[i], asleeve[i], abody[i], S.aff[i]];      // (he may come back)
      if (aord[i] >= 0) { m.lost.push(aord[i]); tell("out", m.id, aord[i]); }
      RIGS[arig[i]] = null; arig[i] = -1; S.hide[i] = 1;
      amob[i] = -1; aact[i] = 0; agentsN--;
      if (S.grp[i] >= 0 && m.G) m.G.remove(i);
      m.agents = m.agents.filter(function (j) { return amob[j] === m.slot; });
      ped.moveOrder = null; ped._mob = null; ped._mobAgent = null; ped._wasMob = m.id;
      return ped;
    },
    // and goes back in: the same body, a place in the front of the crowd again
    stepIn: function (id, ped) {
      const m = mobById(id); if (!m || m.breached || m.stage === "disperse" || !ped || ped.dead || !ped.pos || ped._mob) return false;
      const i = alloc(m, ped.pos.x, ped.pos.z, m.face); if (i < 0) return false;
      const lat = (h01(i, m.seed, 61) - 0.5) * Math.min(8, m.knotR), ox = lat * Math.cos(m.face), oz = -lat * Math.sin(m.face);
      brx[i] = arx[i] = ox; brz[i] = arz[i] = oz; aox[i] = lat; aoz[i] = 0; amob[i] = m.slot; aside[i] = 0; arole[i] = ROLE.fist; asign[i] = 0; atmp[i] = 0.5; atrait[i] = 0; afr[i] = 0;
      acd[i] = 4; avx[i] = avz[i] = 0; ahd[i] = m.face; ashuf[i] = m.t + 30; abody[i] = ped.gender === "f" ? 1 : 0; S.dodgeT[i] = 0;
      const w = ped._mobDress;
      if (w) { askin[i] = w[0]; ashirt[i] = w[1]; apants[i] = w[2]; ahair[i] = w[3]; ashoes[i] = w[4]; asleeve[i] = w[5]; abody[i] = w[6]; S.aff[i] = w[7]; lookOf(i); } else dressAgent(i, m, i);
      m.agents.push(i);
      let k = RIGS.indexOf(null); if (k < 0) { k = RIGS.length; RIGS.push(null); }
      RIGS[k] = { i: i, ped: ped, cop: false, t: 0, hp0: ped.hp, ko0: !!ped.ko, dead0: !!ped.dead, bang: false };
      arig[i] = k; S.hide[i] = 1;
      ped._mob = m.id; ped._mobAgent = i; ped.staffPost = null; ped.controlled = false; ped.path = null; ped.finalGoal = null; ped.state = "idle";
      return true;
    },
    // where the crowd goes once it is through the door: {x, z, r}
    yard: function (id, o) { const m = mobById(id); if (!m || !o) return false; m.yardO = o; tell("yard", m.id, o); m.yard = yardOf(o); return !!m.yard; },
    // one of those who went in is one of the crowd again, where he stands
    outAgain: function (ped) {
      if (!ped) return false;
      ped._stormer = false; ped._stormIn = false;
      for (let k = 0; k < RIGS.length; k++) if (RIGS[k] && RIGS[k].ped === ped) { aact[RIGS[k].i] = 0; return true; }
      return false;
    },
    inside: function (id, at) { const m = mobById(id); if (!m || !at) return false; tell("in", m.id, { x: +at.x, z: +at.z, r: +at.r || 10 }); m.insideAt = { x: +at.x, z: +at.z, r: +at.r || 10 }; return true; },
    // the line that stands between this crowd and the other one: how many are left of how many, and how it goes for them
    wall: function (id) { const m = mobById(id), W = m && m.clash ? LINES.find(function (L) { return L.apart && !L.broken && (L.mob === m.clash.a.id || L.mob === m.clash.b.id); }) : null; return W ? { id: W.id, officers: standing(W), peak: W.peak, there: thereOf(W), lost: W.lost | 0, formed: !!W.formed, odds: (mobById(W.mob) || m).odds || 0, few: m.clash.many || 0 } : null; },
    lineOf: function (id) { const m = mobById(id); return m && m.line ? { id: m.line.id, kind: m.line.kind, broken: m.line.broken, away: !!m.line.away, officers: standing(m.line), there: thereOf(m.line), took: m.line.took || 0, stalled: !!m.line.stalled } : null; },
    withdraw: function (lineId) { return withdraw(lineById(lineId)); },
    breakLine: function (lineId) { const L = lineById(lineId); if (!L) return false; breakLine(L, "ordered"); return true; },
    // the line shoots into the crowd for `secs` (a crackdown that becomes a
    // massacre): every round through the store's one damage path
    openFire: function (id, secs, ordered) {
      const m = mobById(id); if (!m) return false;
      let n = 0;
      for (let k = 0; k < LINES.length; k++) { const L = LINES[k]; if (L.mob === m.id && !L.broken && L.hostile) { L.ordered = !!ordered; if (!(L.fireT > 0)) L.aimT = 0.6; L.fireT = Math.max(L.fireT, 0.6 + (+secs || 8)); n++; /* (they bring them up first) */ } }
      return n > 0;
    },
    // how many whole people the crowds stand there with: the street gives way for them (city/streetlife.js)
    bodies: function () { return rigCount(false) + rigCount(true); },
    save: saveMob, restore: restoreMob, dropAll: dropAll, coming: coming,
    group: function (id) { const m = mobById(id); return m ? m.G : null; },
    budget: function () { return Object.assign({ device: DEVICE, cap: CAP }, BUD); },
    audit: function () {
      return {
        device: DEVICE, cap: BUD.agents, store: CAP, agents: liveAgents(), free: room(), rigs: rigCount(false), copRigs: rigCount(true),
        mobs: MOBS.filter(Boolean).length, lines: LINES.length, gas: GAS.length, shots: SHOTS.length,
        drawn: Math.max(0, STATS.drawn), lods: (function () { const L = []; for (let i = 0; i < MOBS.length; i++) if (MOBS[i] && MOBS[i].G && MOBS[i].G.layer) L.push(MOBS[i].G.layer.drawn.slice(1)); return L; })(), stepMs: +STATS.stepMs.toFixed(3), drawMs: +STATS.drawMs.toFixed(3), peakAgents: STATS.peakAgents, peakRigs: STATS.peakRigs,
        formed: STATS.formed, breaches: STATS.breaches, linesBroken: STATS.linesBroken, gasFired: STATS.gasFired, thrown: STATS.thrown,
        built: !!R_.root, realized: STATS.realized, struck: STATS.struck, propsPhys: DROPS.phys, propsFlat: DROPS.flat, propsLaid: DROPS.laid, fallen: FALLEN.length,
      };
    },
    // his whole body (null: nobody is near enough to see him)
    rigOf: function (row) { return row >= 0 && row < CAP && arig[row] >= 0 ? rigPed(row) : null; },
    _step: frame,
    _fallen: function () { return FALLEN.slice(); },
    _dress: function (row) { return ashirt[row]; }, _mobOf: function (row) { return amob[row] >= 0 && MOBS[amob[row]] ? MOBS[amob[row]].id : null; },
    _clash: function () { return CLASH.map(function (c) { return { a: c.a.id, b: c.b.id, on: c.on, t: +c.t.toFixed(1), x: +c.x.toFixed(1), z: +c.z.toFixed(1), v: +(c.v || 0).toFixed(2), na: c.na | 0, nb: c.nb | 0, ha: +c.a.heart.toFixed(2), hb: +c.b.heart.toFixed(2), down: c.down }; }); },
    _takes: function () { return TAKES.map(function (J) { return J.ph + ":" + J.men.length; }).join(","); },
    _slot: function (id) { const m = mobById(id); return m ? m.slot : -1; }, _file: function (i) { return afile[i]; },
    _agents: function () { return { ax: ax, az: az, amob: amob, aside: aside, aact: aact, arole: arole, aord: aord, get hi() { return ST.hi(); } }; },
    _reset: function () { for (let i = 0; i < MOBS.length; i++) if (MOBS[i]) endMob(MOBS[i]); GAS.length = 0; SHOTS.length = 0; },
  };
})();
