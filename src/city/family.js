/* ============================================================
   city/family.js — HOUSES THAT MATTER: pools + the people in them.
   WHY (the whole loop in one file): homes show wealth (a real backyard
   pool sized to the address — a modest plunge pool on a tier-2 lot, a
   resort-style L-pool with a spa and a diving board on a mansion),
   wealth houses FAMILY (a wife, kids, a boss's mistress at a second
   address nobody is supposed to know about), and family is LEVERAGE.
   A boss's people can be robbed, taken at gunpoint (the hostage flow
   works on them) or killed — which the set takes PERSONALLY (they carry
   the gang colors, so the vendetta/witness system in gangs.js fires).
   And once YOU own a real home, you get people too — they keep a real
   DAILY ROUTINE around the house (mornings indoors, kids in the yard,
   meals on the clock, evenings in, sleep at night), they greet you when
   you come home and worry when you're hurt or hunted — and crews you've
   bled will snatch them and ring you with a number. Pay, or come take
   them back. That's why the houses exist.

   READ-ONLY SOURCE OF TRUTH (other modules consume these):
     CBZ.cityFamilies : Array<Family>
       Family = {
         gangId   : number   // 0 == the PLAYER's own family; else owning gang id
         mine     : bool     // convenience: gangId === 0
         homeX,homeZ : number  // backyard anchor (where they live their day)
         houseX,houseZ : number// house centre (doorstep / "indoors" target)
         poolX,poolZ   : number|null  // this lot's backyard pool, if any
         members  : Array<Ped> // wife / kids / mistress
         label    : string   // "Your family" / "<boss>'s family" / "<boss>'s girl"
       }
     Each KIDNAPPED member also exposes (for an external captives panel):
       ped.kidnapped : bool          // true while held
       ped.captiveOf : number        // captor gang id
       ped.ransom    : number        // dollars to free them
       ped.captiveX, ped.captiveZ    // where they're held (the fullmap waypoint)
       ped.captiveT  : number        // seconds left on the clock
     CBZ.cityFamilyReset() : re-casts on a fresh run.

   W13 — THE KIDS ARE REAL CHILDREN NOW. famPed's `kid` parameter used to be a
   boolean meaning "shrink the rig to 62% and give it 40hp": a shrunken adult,
   wrong in every ratio, frozen at that size forever. It is now an AGE IN
   YEARS, passed straight to cityMakePed as opts.age so entities/character.js
   builds the correct body for it, and handed to CBZ.cityChildAge which starts
   a PERSISTED birthday (familytree.js) so the child actually grows up while
   you play. Cast ages come from CBZ.hash01 on the kid's spawn point — NOT
   from this module's rng() — because adding a draw to a seeded stream shifts
   every value after it (CLAUDE.md's order-fragility law). city/childhood.js
   owns growth, the rig swap at each band, and the "no unaccompanied child
   outdoors at night" rule; the home-life tick below yields to it via the
   _kidHeld/_kidInside skip.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const g = CBZ.game;

  let rs = 31337;
  function rng() { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x7fffffff; }
  function hourNow() { return CBZ.cityHour ? CBZ.cityHour() : 12; }

  // ---- POOLS (DISABLED — moved indoors) ------------------------------------
  // WHY THIS IS GONE: pools used to be built as OUTDOOR backyard amenities, one
  // per tier-2+ home lot, anchored at the lot's "rear yard". But the city is
  // wall-to-wall towers with no real backyards, so the computed rear yard landed
  // on sidewalks/streets — pools scattered loose across the map. A pool is a
  // MANSION amenity, not street furniture, so it now lives as an INDOOR pool
  // FLOOR built in buildings.js. family.js no longer builds any pool geometry.
  //
  // These three symbols are kept ALIVE (read by castFamilies / dayGoalFor /
  // CBZ.cityFamilyReset) but stay empty/null: no pool ever populates them, so
  // families fall back to yard lounging (every pool read is null-guarded).
  let poolsBuilt = null; // arena ref buildPools() last ran for
  const pools = [];      // always empty now — formerly family relax magnets
  const lotPool = new Map(); // lot -> pool record; always empty now

  // Backyard anchor for a lot: the rear yard, opposite the front door. Door
  // normal (nx,nz) points OUT the front; the yard is the far side of the house
  // footprint. Returns {bx,bz,faceX,faceZ} where face points house→yard.
  function backyardOf(lot) {
    const b = lot.building, door = (b && b.door) || {};
    let nx = door.nx, nz = door.nz;
    if (nx == null || nz == null || (nx === 0 && nz === 0)) {
      // fall back to the side-of-lot the door faces (buildings.js door codes)
      nx = 1; nz = 0;
    }
    // house footprint ≈ lot inset by 2 (buildings.js uses w=lot.w-2,d=lot.d-2)
    const halfW = (lot.w - 2) / 2, halfD = (lot.d - 2) / 2;
    // distance from house centre to the rear yard, along the door axis
    const reach = (Math.abs(nx) > Math.abs(nz) ? halfW : halfD) + 0.6;
    return { bx: lot.cx - nx * reach, bz: lot.cz - nz * reach, faceX: -nx, faceZ: -nz };
  }

  // No outdoor pools are built anymore (see the POOLS note above). We keep the
  // function shell so the daily routine / castFamilies still have their once-per-
  // arena hook: it just marks the arena done and leaves pools/lotPool empty so
  // every downstream pool lookup resolves to null. The indoor pool FLOOR is
  // owned by buildings.js.
  function buildPools() {
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.homeLots || poolsBuilt === A) return;
    poolsBuilt = A;
    pools.length = 0; lotPool.clear();
  }

  // ---- FAMILIES ---------------------------------------------------------------
  // Consistent cast so names/relationships read coherently. A family draws ONE
  // wife + 1-2 kids; the first boss also keeps a mistress at a second address.
  const WIVES = ["Maria", "Tasha", "Elena", "Kim", "Rosa", "Dee"];
  const KIDS = ["Marco", "Nia", "Tito", "Zoe", "Junior", "Keke", "Andre", "Lena"];
  const SIDE = ["Candy", "Desirée", "Lola", "Bambi"];
  const families = []; // see header doc for shape
  let spawned = null;  // arena the families were cast for
  let kidnap = null;   // {ped, gangId, captors:[], ransom, t, x, z}
  let kidnapCD = 90;   // first window opens a minute and a half in

  // `gender` is REQUIRED from the caller (never left to makePed's internal
  // 48/52 fallback): famPed hands makePed `Math.random` as its rng, so an
  // un-set gender would roll off Math.random instead of this module's
  // seeded `rng()` — breaking the "deterministic from the seed" contract.
  // W12 DYNASTY NAMING: "Mrs <Surname>" — graft the head's own surname onto a
  // spawned first name (wife pool is given-names-only) so she reads as part
  // of his family, not an unrelated woman. No-op (returns firstName as-is)
  // if the head's name has no surname token to borrow.
  function withSurname(firstName, headName) {
    if (!headName) return firstName;
    const parts = String(headName).trim().split(/\s+/);
    return parts.length > 1 ? firstName + " " + parts[parts.length - 1] : firstName;
  }

  // W13 GROWING UP: `kid` used to be a boolean that meant "shrink this body
  // to 62% and give it 40hp". It is now an AGE IN YEARS (or null for a grown
  // woman) and it goes straight into cityMakePed as opts.age, so
  // entities/character.js builds a real child — near-adult head, short legs,
  // pot belly, no neck, wide-base toddler gait — instead of a scaled adult.
  // A child is NOT a scaled adult; never reach for group.scale here again
  // (CBZ.childBodyAudit() counts it, and it is pinned in the math gate).
  function famPed(x, z, name, role, gangId, kidAge, gender) {
    if (!CBZ.cityMakePed) return null;
    const p = CBZ.cityMakePed(x, z, rng, {
      name, aggr: 0, armed: false, archetype: "resident", gender,
      job: role, behavior: "timid", cash: 20 + ((rng() * 60) | 0),
      age: (kidAge != null && isFinite(kidAge)) ? kidAge : undefined,
    });
    if (!p) return null;
    registerPed(p);
    if (gangId) p.gang = gangId;        // wears the colors in the books — kill her
    // W7: renamed from p.family (a STRING role label) to p.famRole — social.js's
    // ped.family is an ARRAY of kin refs; the two collided under one name. See
    // schedule.js's worth() for the matching read-side migration.
    p.famRole = role;                   // and the SET takes it personally (gangs.js)
    // one guarded line replaces the old scale/hp couplet: starts the persisted
    // birthday, sizes hp to the actual body, tags the growth band. Degrades to
    // nothing if city/childhood.js isn't loaded (the kid is then a correctly
    // PROPORTIONED child who simply never grows — still strictly better than
    // the shrunken adult this used to build).
    if (kidAge != null && isFinite(kidAge) && CBZ.cityChildAge) CBZ.cityChildAge(p, kidAge);
    return p;
  }

  // cityMakePed builds an actor but deliberately does not attach it to the
  // arena or simulation list; ordinary spawn call sites own that registration.
  // Family members and authored captors are full city actors too, so keep the
  // same invariant here and make the operation idempotent for restored casts.
  function registerPed(p) {
    if (!p || !p.group) return p;
    const A = CBZ.city && CBZ.city.arena;
    if (A && A.root && !p.group.parent) A.root.add(p.group);
    const list = CBZ.cityPeds || (CBZ.cityPeds = []);
    if (list.indexOf(p) < 0) list.push(p);
    return p;
  }

  // ---- W8: HOUSING BRIDGE --------------------------------------------------
  // castFamilies anchors a family straight to lot GEOMETRY (backyardOf) —
  // it never touches housing.js at all, so the household's rent/occupancy/
  // persistence layers never see them. This is a DATA-level bridge only: the
  // visual/routine anchor above (fam.homeX/houseX etc., read by dayGoalFor)
  // is untouched — members still wander the yard exactly as before. We just
  // ALSO register them as occupants of a real unit on that same lot, so
  // economy.js's rent tick and schedule.js's ledger know this household
  // exists. Best-effort: if the lot has no rentable floor (deriveUnitsForLot
  // returns []) or the unit is already full (MICRO tier caps at 1 seat), a
  // member simply keeps no housing tie — harmless, matches how ungated NPCs
  // already behave with housing absent/disabled.
  function bridgeHousehold(fam) {
    if (!CBZ.cityFloorUnits || !fam || !fam._lot || !fam.members.length) return;
    let units;
    try { units = CBZ.cityFloorUnits(fam._lot); } catch (e) { return; }
    if (!units || !units.length) return;               // no rentable floor on this lot
    const lead = fam.members[0];                        // wife (or the mistress, solo) leases first
    // hint homeOf() to lease ON this exact lot (the same "adopt a cached _digs"
    // path aigoals' own fallback already relies on) rather than the citywide
    // affordability pick — the family's housing tie must match their actual home.
    lead._digs = fam._lot;
    if (CBZ.cityHomeOf) CBZ.cityHomeOf(lead);
    if (!CBZ.cityHouseholdJoin) return;
    for (let i = 1; i < fam.members.length; i++) CBZ.cityHouseholdJoin(fam.members[i], lead);
  }

  function castFamilies() {
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.homeLots || !CBZ.cityPeds || !CBZ.cityPeds.length) return;
    if (spawned === A && families.some((f) => f.members.some((m) => !m.dead))) return;
    spawned = A;
    families.length = 0;
    const gangs = (CBZ.cityGangs || []).filter((x) => x && !x.isPlayer && !(CBZ.gangMansion && CBZ.gangMansion.of(x.id)));       // (a boss with a great house has his family there: city/gangblood.js)
    // candidate home lots, richest first; the PLAYER's owned home jumps the queue
    // so his people are guaranteed to spawn at his actual address.
    const lots = A.homeLots
      .filter((l) => l.building && l.building.home && (l.building.home.tier || 0) >= 2 && !l._gang)
      .sort((a, b) => {
        const ao = a.building.home.owned ? 1 : 0, bo = b.building.home.owned ? 1 : 0;
        if (ao !== bo) return bo - ao;                 // owned home first
        return (b.building.home.tier || 0) - (a.building.home.tier || 0);
      });
    let gi = 0;
    let sideLot = null;
    for (const lot of lots.slice(0, 4)) {
      const home = lot.building.home;
      const mine = !!home.owned;        // the player's address: HIS people live here
      const gang = mine ? null : gangs[gi++ % Math.max(1, gangs.length)];
      const by = backyardOf(lot);
      const pool = lotPool.get(lot) || null;
      const boss = gang && gang.boss && gang.boss.name ? gang.boss.name : "the boss";
      const fam = {
        gangId: gang ? gang.id : 0,
        mine,
        homeX: by.bx, homeZ: by.bz,                    // they live in the yard
        houseX: lot.cx, houseZ: lot.cz,                // indoors target / doorstep
        poolX: pool ? pool.x : null, poolZ: pool ? pool.z : null,
        _pool: pool, _lot: lot, _tier: home.tier || 0,
        label: mine ? "Your family" : (boss + "'s family"),
        members: [],
      };
      const wifeFirst = WIVES[(rng() * WIVES.length) | 0];
      const wifeName = gang && gang.boss ? withSurname(wifeFirst, gang.boss.name) : wifeFirst;
      const wife = famPed(fam.homeX, fam.homeZ, wifeName,
        mine ? "your wife" : (boss + "'s wife"), fam.gangId, null, "f");
      if (wife) { wife._fam = fam; wife._role = "wife"; fam.members.push(wife); }
      // W7: link a BOSS family into the persistent family tree — gang.boss is
      // a real ped ref (gangs.js), reachable right here, so marry() has an
      // actual head to hang the edge off. The PLAYER's own family (mine, gang
      // is null) has no ped-with-a-sid to be the "head" — the player isn't a
      // ped yet — so it's skipped for now; full player-in-tree wiring is a
      // later step (see also cityPropose's citySpouseSid hook in social.js).
      if (wife && gang && gang.boss && !gang.boss.dead && CBZ.cityFamilyTree) {
        CBZ.cityFamilyTree.marry(gang.boss, wife);
      }
      const nKids = 1 + ((rng() * 2) | 0);
      for (let k = 0; k < nKids; k++) {
        const kx = fam.homeX + 1.5 + k, kz = fam.homeZ + 1.2;
        // W13 CAST AGE. A mansion kid isn't born during play — they were born
        // BEFORE the run started, so they need a plausible age (2..15) rather
        // than a birthday of "now". It MUST NOT come off this module's shared
        // rng(): adding a draw to a seeded stream shifts every value drawn
        // after it, which is the exact order-fragility CLAUDE.md's determinism
        // law bans. CBZ.hash01 is position-hashed and therefore ORDER-FREE —
        // same seed, same world, same ages, and inserting/removing this line
        // can never perturb the wife's name or the mistress's lot.
        const kidAge = 2 + (CBZ.hash01 ? CBZ.hash01(kx, kz, 0x6b1d + k) : 0.5) * 13;
        const kid = famPed(kx, kz,
          KIDS[(rng() * KIDS.length) | 0], "the kid", fam.gangId, kidAge, rng() < 0.5 ? "f" : "m");
        if (kid) { kid._fam = fam; kid._role = "kid"; fam.members.push(kid); }
        if (kid && gang && gang.boss && !gang.boss.dead && CBZ.cityFamilyTree) {
          CBZ.cityFamilyTree.bearChild(gang.boss, wife, kid);
        }
      }
      if (fam.members.length) { families.push(fam); bridgeHousehold(fam); }
      if (gang && gi === 1) sideLot = sideLot || lots.find((l) => l !== lot && (l.building.home.tier || 0) >= 2);
      // the FIRST boss also keeps a mistress at a second address — the secret
      // the street can sell: she wears no colors herself, but he pays to keep
      // her safe, so she's still HIS leverage (carries the gang id).
      if (gang && gi === 1 && sideLot) {
        const sby = backyardOf(sideLot), spool = lotPool.get(sideLot) || null;
        const her = famPed(sby.bx, sby.bz, SIDE[(rng() * SIDE.length) | 0],
          "a friend of " + boss, fam.gangId, null, "f");
        if (her) {
          const sf = {
            gangId: fam.gangId, mine: false,
            homeX: sby.bx, homeZ: sby.bz, houseX: sideLot.cx, houseZ: sideLot.cz,
            poolX: spool ? spool.x : null, poolZ: spool ? spool.z : null,
            _pool: spool, _lot: sideLot, _tier: (sideLot.building.home.tier || 0),
            label: boss + "'s girl", members: [her],
          };
          her._fam = sf; her._role = "mistress";
          families.push(sf);
          bridgeHousehold(sf);
        }
      }
    }
    if (families.length && CBZ.cityFlavor) CBZ.cityFlavor("The big houses are lived in now. Families, pools, leverage.", "#9fd0ff");
  }

  // ---- DAILY ROUTINE -------------------------------------------------------
  // A believable home day driven off CBZ.cityHour() (0..24). Each member picks a
  // place to BE for the current block; we only re-issue a target when they've
  // drifted off it, so the legs stay calm and the world reads lived-in.
  //   ~07-09  morning: loosely around the house (waking up, breakfast prep)
  //   ~09-12  kids out in the yard; wife tidies near the house
  //   12-13   MEAL: everyone gathers at the back door (lunch)
  //   13-17   afternoon: pool / yard lounging (summer city)
  //   17-19   evening: kids in, wife near the door, then MEAL again ~18
  //   19-07   night: indoors / sleep — hold at the house, don't wander
  // The relax blocks pull members to a pool lounger when the lot has a pool.

  function dayGoalFor(m, fam) {
    const h = hourNow();
    const role = m._role;
    // NIGHT / very early — indoors, no wandering
    if (h < 7 || h >= 21) return { x: fam.houseX, z: fam.houseZ, hold: true };
    // MEALS: gather at the back door (house side of the yard). `meal` is what
    // the tick reads to try a REAL TABLE first (CBZ.propSeatNpc) — this point
    // is the fallback for a house with no registered seat in reach.
    if ((h >= 12 && h < 13) || (h >= 18 && h < 19)) {
      const mx = (fam.houseX + fam.homeX) / 2, mz = (fam.houseZ + fam.homeZ) / 2;
      return { x: mx + (role === "kid" ? 0.8 : -0.8), z: mz, hold: true, meal: true };
    }
    // AFTERNOON relax (13-17): a MANSION (tier>=4) has the pool INDOORS now
    // (the indoor pool FLOOR in buildings.js), so its family heads to the door
    // to go inside instead of lounging in the open yard.
    if (h >= 13 && h < 17 && (fam._tier || 0) >= 4) {
      return { x: fam.houseX, z: fam.houseZ, hold: true };
    }
    // AFTERNOON relax (13-17): everyone gravitates to the pool deck if there is
    // one, otherwise lounges in the yard. Kids stay closest to the water.
    // (Outdoor pools are gone — fam._pool is always null — so this falls through
    // to the yard/kids branches below.)
    if (h >= 13 && h < 17 && fam._pool) {
      const p = fam._pool;
      if (p.lounge && p.lounge.length) {
        const idx = (role === "wife") ? 0 : (role === "mistress" ? (p.lounge.length - 1) : 1 % p.lounge.length);
        const seat = p.lounge[Math.min(idx, p.lounge.length - 1)];
        return { x: seat.x, z: seat.z, sit: true, face: seat.face };
      }
      return { x: p.x + (rng() - 0.5) * (p.w + 1), z: p.z + p.d / 2 + 1.0 };
    }
    // KIDS PLAY OUT (09-17 when not eating): roam the yard, not the street.
    // W13: `_role` is flipped to "grown" by city/childhood.js the day a cast
    // kid turns 18, so an adult son stops being yard-bound automatically — no
    // extra check needed here, the role test just stops matching.
    if (role === "kid") return { x: fam.homeX + (rng() - 0.5) * 7, z: fam.homeZ + (rng() - 0.5) * 7 };
    // WIFE / MISTRESS daytime: pootle near the house
    return { x: (fam.houseX + fam.homeX) / 2 + (rng() - 0.5) * 4, z: (fam.houseZ + fam.homeZ) / 2 + (rng() - 0.5) * 4 };
  }

  // ============================================================
  //  HOMECOMING — WHAT A HOUSE DOES WHEN YOU WALK INTO IT.
  //  OWNER (2026-07-28): family is "coded mathematically and not in reality
  //  and not artistically". The arrival beat below this comment used to be ONE
  //  LINE: every member's target was set 1.5 m in front of the player and left
  //  there, so a wife and a six-year-old greeted you identically, by standing.
  //  A family that welcomes you the same way it would welcome furniture is a
  //  waypoint with names on it.
  //  So the welcome is ROLE-SHAPED, and — this is the part that matters — it
  //  authors no beat of its own. city/kinship.js owns the stop/face/gesture/
  //  line grammar for the whole city; this file CALLS it:
  //    · the KIDS run in (CBZ.kinshipPace — the ONE sanctioned speed override,
  //      with kinship.js's own self-healing restore) and then ORBIT you, which
  //      is exactly what small children do and what nothing in this game has
  //      ever done.
  //    · the SPOUSE walks to conversation distance, stops, and faces you
  //      through CBZ.kinshipGreet — the same beat two people who know each
  //      other get in the street, aimed at you.
  //    · everybody else drifts over and hangs back a step.
  //  Degrade-safe: with kinship.js absent every branch falls back to the old
  //  single target write, which is what this used to be.
  // ============================================================
  function orbitPhase(m) {
    if (m._famOrbit == null) {
      m._famOrbit = (CBZ.hash01 ? CBZ.hash01(m.pos.x, m.pos.z, 0x0b17) : 0.5) * 6.2832;
    }
    return m._famOrbit;
  }
  function welcomeHome(fam, m, P) {
    const role = m._role;
    const dx = P.pos.x - m.pos.x, dz = P.pos.z - m.pos.z;
    const d = Math.hypot(dx, dz);
    if (role === "kid" && CBZ.kinshipPace) {
      // RUN in, then CIRCLE. The orbit phase is stable per child so two kids
      // never stack on one point, and the radius is a real child's idea of
      // personal space — about a metre and a half.
      CBZ.kinshipPace(m, d > 4 ? 1.85 : 1.35);
      const a = orbitPhase(m) + clock * (d > 4 ? 0.0 : 1.25);
      const r = d > 4 ? 0 : 1.5;
      if (m.target && m.target.set) m.target.set(P.pos.x + Math.cos(a) * r, 0, P.pos.z + Math.sin(a) * r);
      m.path = null; m.pause = 0;
      if (m.state !== "walk") m.state = "walk";
      return;
    }
    if (role === "wife" || role === "mistress") {
      // walk to conversation distance and STOP there — close, facing you.
      if (d > 1.9) {
        const k = 1.5 / (d || 1);
        if (m.target && m.target.set) m.target.set(P.pos.x - dx * k, 0, P.pos.z - dz * k);
        m.path = null; m.pause = 0;
        if (m.state !== "walk") m.state = "walk";
        m._famGreeted = false;
        return;
      }
      if (!m._famGreeted) {
        m._famGreeted = true;
        if (CBZ.kinshipGreet) CBZ.kinshipGreet(m, P, { kind: "warm", secs: 2.6 });
      }
      return;
    }
    if (m.target && m.target.set) m.target.set(P.pos.x + (rng() - 0.5) * 2, 0, P.pos.z - 1.8);
  }

  // ---- HOME LIFE TICK ------------------------------------------------------
  let tick = 0, reactCD = 0, clock = 0, porchCD = 14;
  CBZ.onUpdate(36.2, function (dt) {
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return;
    if (g.mode !== "city") return;
    buildPools();
    castFamilies();
    tick += dt;
    clock += dt;                                   // real-time clock (orbits, beat gates)
    porchCD -= dt;
    reactCD -= dt;
    // home-life cadence rides the perf/quality slider — tier0 ticks every 3s
    // instead of 1.2s (the family sweep is sim-correctness tolerant; goals just
    // refresh slower), Best (tier 4) keeps today's 1.2s exactly.
    if (tick < (CBZ.qScale ? CBZ.qScale(3, 1.2) : 1.2)) return;
    tick = 0;
    const P = CBZ.player;
    const playerHurt = !!(P && !P.dead && P.maxHp && P.hp < P.maxHp * 0.45);
    const playerHot = (g.wanted | 0) >= 3;
    // which meal block we are in (0 = none): the id a member stamps so the
    // seat search is tried once per sitting, not once per 1.2 s tick.
    const _h = hourNow();
    const mealId = (_h >= 12 && _h < 13) ? 1 : (_h >= 18 && _h < 19) ? 2 : 0;
    for (const fam of families) {
      // is the player HOME? (only meaningful for his own family)
      let playerHome = false;
      if (fam.mine && P && !P.dead && P.pos) {
        const ddx = P.pos.x - fam.houseX, ddz = P.pos.z - fam.houseZ;
        playerHome = (ddx * ddx + ddz * ddz) < 14 * 14;
      }
      // WALKED BACK OUT. Hand every borrowed leg back the moment you leave —
      // the excited-kid pace override carries its own TTL, but an explicit
      // release is what stops a child sprinting round an empty yard for two
      // seconds after you've gone, and it re-arms the spouse's greeting so
      // coming home again is a welcome and not a shrug.
      if (fam._wasHome && !playerHome) {
        for (const m of fam.members) {
          if (!m) continue;
          m._famGreeted = false;
          if (CBZ.kinshipPaceClear) CBZ.kinshipPaceClear(m);
        }
      }
      fam._wasHome = playerHome;
      // ---- THE HOUSE IS ALIVE WITHOUT YOU IN THE MIDDLE OF IT --------------
      // Two of your people standing in the same yard used to have nothing to
      // say to each other — the whole family sim pointed at the player and
      // went quiet when he left. A porch beat between two MEMBERS (kinship.js's
      // shared stop/face/gesture/line grammar, not a second one) is what makes
      // the household read as people who live together.
      if (porchCD <= 0 && CBZ.kinshipGreet && fam.members.length > 1) {
        const free = fam.members.filter((m) => m && !m.dead && !m.kidnapped && !m._kidHeld &&
          !m._kidInside && !m._kinBeat && !m._kinGrief && m.state !== "flee" && !(m.alarmed > 0));
        if (free.length > 1) {
          const a = free[(rng() * free.length) | 0];
          const b = free.find((q) => q !== a && Math.hypot(q.pos.x - a.pos.x, q.pos.z - a.pos.z) < 5.5);
          if (b) {
            porchCD = 26 + rng() * 34;
            CBZ.kinshipGreet(a, b, { kind: a._role === "wife" && b._role === "kid" ? "warm" : "chat" });
          }
        }
      }
      for (const m of fam.members) {
        if (!m || m.dead) continue;
        if (m.kidnapped) continue;
        if (m.state === "flee" || m.alarmed > 0) continue;   // panic owns the legs
        // W13: city/childhood.js is actively driving this body (a baby being
        // carried, a toddler on its parent's heels, a child walked home past
        // curfew and held indoors). It runs at order 34.9 and we run at 36.2,
        // so without this line our yard goal would be written LAST every frame
        // and would quietly undo the curfew. One flag, one skip — the same
        // "whoever holds the legs owns them" convention `controlled` already
        // encodes everywhere else in this codebase.
        if (m._kidHeld || m._kidInside) continue;
        // city/kinship.js is mid-beat on this body (a greeting on the porch, a
        // mourning kneel beside somebody they loved, a walk with a sibling).
        // Same "whoever holds the legs owns them" convention as the line above:
        // it runs at 36.4 and we run at 36.2, so without this skip our yard
        // goal would simply be overwritten every frame and the beat would look
        // like a stutter. One flag, one skip.
        if (m._kinBeat || m._kinGrief || m._kinUnit) continue;
        // routine target for this hour
        const goal = dayGoalFor(m, fam);
        // ---- DINNER IS A TABLE, NOT A PAVING SLAB -------------------------
        // A meal used to be "everybody stands on the same spot near the back
        // door", which is the exact shape of the owner's complaint: the logic
        // was right and the reality was missing. propuse.js has owned the
        // one-line NPC seating verb since it shipped — CBZ.propSeatNpc walks a
        // body to a real registered chair and hands off to peds.js's OWN
        // sitDesk routing, which arrives, snaps, poses and holds the seat —
        // and no family in this game had ever called it. Tried ONCE per meal
        // block per person; a house with no seat in reach falls straight back
        // to the old gather, unchanged. propuse owns the body while seated, so
        // we skip them entirely until the meal is over.
        if (m._propSeat) {
          if (goal.meal) continue;                       // at the table — hands off
          if (CBZ.propStand) CBZ.propStand(m);           // meal's over; get up properly
        } else if (goal.meal && CBZ.propSeatNpc && m._famMealAt !== mealId) {
          m._famMealAt = mealId;
          if (CBZ.propSeatNpc(m, 13)) continue;
        } else if (!goal.meal) m._famMealAt = 0;
        // RELAX: hand a calm member to the lounger sit-rig (reuses peds.js seat)
        if (goal.sit && !m.rage) {
          m.finalGoal = { sitDesk: true, anchor: { x: goal.x, z: goal.z, face: goal.face, y: 0 } };
        } else if (m.finalGoal && m.finalGoal.sitDesk) {
          m.finalGoal = null;
          if (m.char) m.char.sitting = false;
          if (m.state === "sit") m.state = "walk";
        }
        // PLAYER REACTIONS (own family only) override the wander this tick
        if (fam.mine && P && !P.dead && P.pos) {
          if (playerHome && !goal.sit) {
            welcomeHome(fam, m, P);                       // see the HOMECOMING block above
            if (reactCD <= 0 && (playerHurt || playerHot)) {
              reactCD = 12;
              if (CBZ.citySay) CBZ.citySay(m, playerHurt
                ? "You're bleeding, get inside."
                : "The whole block's watching you. Be careful.", "#9fd0ff", 2.6);
            }
            continue;
          }
        }
        if (goal.sit) continue;   // the sit-rig drives them; don't fight it
        const dx = m.pos.x - goal.x, dz = m.pos.z - goal.z;
        const off = dx * dx + dz * dz;
        // re-issue only when they've drifted off the block's spot (calm legs);
        // "hold" blocks (meals/night) keep them tightly on the mark.
        if (off > (goal.hold ? 2.2 * 2.2 : 4.5 * 4.5)) {
          if (m.target && m.target.set) m.target.set(goal.x, 0, goal.z);
        }
      }
      // a death in the family: the player's people get a feed eulogy + a "this
      // can't stand" note; a BOSS family death already fires the gang machinery
      // via .gang. Marked once.
      for (const m of fam.members) {
        if (m && m.dead && !m._mourned) {
          m._mourned = true;
          if (m.kidnapped) { m.kidnapped = false; m.captiveOf = 0; }
          // W7/W9 WIRING: a boss-family wife/kid was minted into the persistent
          // family tree at cast time (marry()/bearChild() above, castFamilies())
          // — that mint calls sidOf() which force-stamps m._sid via schedule.js's
          // cityPedStash, so m._sid is reliably present here for anyone who went
          // through that path. peds.js's own death funnel (cityKillPed) only
          // reaches CBZ.cityFamilyTree.markDeath via social.js's citySocialDeath,
          // which fires ONLY when ped.partner was set (peds.js:1613) — family.js's
          // members never set .partner (that's social.js's own couple field, a
          // different mechanism than fam/_role/famRole here), so a family.js
          // death would otherwise never reach the tree and heirOf()/isLiving()
          // would keep treating a dead wife/kid as alive forever. One guarded
          // call closes that gap without touching familytree.js's own contract
          // (mine's members never get a _sid — marry/bearChild are skipped for
          // the player's own family per the W7 note above — so this is a no-op
          // there, exactly matching "mine" families having no tree presence).
          if (m._sid && CBZ.cityFamilyTree) CBZ.cityFamilyTree.markDeath(m._sid);
          if (fam.mine) {
            if (CBZ.cityFeed) CBZ.cityFeed("They got " + (m.name || "your people") + " at the house.", "#ff7a7a");
            if (CBZ.city && CBZ.city.note) CBZ.city.note("They hit your HOME. " + (m.name || "Family") + " is gone.", 4);
          } else if (CBZ.cityFlavor) {
            CBZ.cityFlavor("" + (m.name || "Someone") + " · somebody's whole world, is gone. The set won't forget.", "#ffce7a");
          }
        }
      }
    }

    // ---- KIDNAP DIRECTOR: a crew you've bled snatches one of YOURS ----------
    if (!kidnap) {
      // The hitman campaign authors its own hostage beat. Do not let the
      // ambient timer create a competing family crisis underneath that mission;
      // cityStartFamilyKidnap remains available to the campaign director below.
      if (CBZ.cityCampaignOwnsMission && CBZ.cityCampaignOwnsMission()) return;
      kidnapCD -= 1.2;
      if (kidnapCD <= 0) {
        kidnapCD = 120 + rng() * 120;
        const mine = families.find((f) => f.mine && f.members.some((m) => !m.dead));
        const angry = (CBZ.cityGangs || []).find((x) => x && !x.isPlayer && !x.playerFriendly && (x.hostility || 0) >= 2 && x.hq);
        if (mine && angry && P && !P.dead) {
          const ped = mine.members.find((m) => !m.dead && !m.kidnapped);
          // (she is not taken out of your sight line, nor three men put down in it: people's own rule, and a moment later again)
          const see = CBZ.npcTransitionSafe;
          if (ped && see && !(see(ped.pos.x, ped.pos.z) && see(angry.hq.x + 4, angry.hq.z + 4))) kidnapCD = 6;
          else if (ped) startKidnap(ped, angry);
        }
      }
    } else {
      tickKidnap();
    }
  });

  function startKidnap(ped, gang, opts) {
    opts = opts || {};
    const hx = gang.hq.x + 4, hz = gang.hq.z + 4;
    ped.kidnapped = true;          // PUBLIC state for an external captives panel
    ped.captiveOf = gang.id;
    ped.captiveX = hx; ped.captiveZ = hz;
    ped.pos.set(hx, 0, hz);
    if (ped.char) { ped.char.handsUp = true; ped.char.sitting = false; }
    ped.finalGoal = null;
    ped.state = "idle"; ped.speed = 0;
    if (ped.target && ped.target.set) ped.target.set(hx, 0, hz);
    const captors = [];
    for (let i = 0; i < 3; i++) {
      const c = CBZ.cityMakePed && CBZ.cityMakePed(hx + Math.cos(i * 2.1) * 2.2, hz + Math.sin(i * 2.1) * 2.2, rng, {
        armed: true, aggr: 0.95, gang: gang.id, job: "holding your people",
      });
      if (c) { registerPed(c); captors.push(c); }
    }
    /* WHAT THEY ASK IS WHAT YOU HAVE. The old line read only `g.cash`, so
       stashing your money in the bank made your own family cheap to buy back,
       and a broke player and a player worth $40M were quoted numbers a
       thousandth of a percent apart. city/take.js's cityHolds is the one
       question "what does this source actually hold" — asked of YOU, with the
       bank included, because a crew holding your girl does not care which
       pocket it comes out of. A rate, never a lid: the richer you get the more
       your people cost to get back, forever. The $2,000 floor stays — it is a
       floor, not a ceiling, and it is what stops the demand collapsing to
       nothing when you are broke. */
    let worth = (g.cash || 0);
    if (CBZ.cityHolds && (!CBZ.CONFIG || CBZ.CONFIG.TAKE_IS_TRANSFER !== false)) {
      try { const h = CBZ.cityHolds("player", { bank: true, site: "family:kidnap" }); if (h) worth = h.amount; } catch (e) {}
    } else if (CBZ.cityTakeLegacy) { try { CBZ.cityTakeLegacy("family:kidnap"); } catch (e) {} }
    const ransom = Math.max(2000, Math.round(worth * 0.12 / 100) * 100);
    ped.ransom = ransom; ped.captiveT = 180;
    kidnap = { ped, gangId: gang.id, captors, ransom, t: 180, x: hx, z: hz, authored: !!opts.authored };
    if (CBZ.cityFeed) CBZ.cityFeed("The " + gang.name + " took " + (ped.name || "your girl") + ". They want $" + ransom.toLocaleString() + ".", "#ff7a7a");
    if (CBZ.city && CBZ.city.note) CBZ.city.note("They have " + (ped.name || "your family") + ". $" + ransom.toLocaleString() + " · or come take them back.", 5);
    if (CBZ.fullMap && CBZ.fullMap.setWaypoint) CBZ.fullMap.setWaypoint(hx, hz, "THEY HAVE " + (ped.name || "FAMILY").toUpperCase());
  }

  function endKidnap(freed, line, color) {
    const k = kidnap; kidnap = null;
    if (!k) return;
    k.ped.kidnapped = false; k.ped.captiveOf = 0; k.ped.captiveT = 0; k.ped.ransom = 0;
    if (k.ped.char) k.ped.char.handsUp = false;
    if (freed && !k.ped.dead) {
      const fam = families.find((f) => f.members.indexOf(k.ped) >= 0);
      if (fam && k.ped.target && k.ped.target.set) k.ped.target.set(fam.homeX, 0, fam.homeZ);
      k.ped.state = "walk"; k.ped.speed = k.ped.baseSpeed || 2;
    }
    if (CBZ.fullMap && CBZ.fullMap.clearWaypoint) CBZ.fullMap.clearWaypoint("city");
    if (line && CBZ.cityFeed) CBZ.cityFeed(line, color || "#9aa6bd");
  }

  function tickKidnap() {
    const k = kidnap, P = CBZ.player;
    if (!k) return;
    if (k.ped.dead) { endKidnap(false, "They didn't wait. " + (k.ped.name || "Family") + " is gone.", "#ff7a7a"); return; }
    k.t -= 1.2;
    k.ped.captiveT = Math.max(0, k.t);     // keep the public clock in sync
    let live = 0;
    for (const c of k.captors) if (c && !c.dead && !(c.ko > 0)) live++;
    if (!live) {
      // An authored rescue is not complete merely because the gunfire stopped.
      // Hold the captive in place until the player physically reaches them;
      // ambient kidnaps retain their original immediate-release behavior.
      if (k.authored && P && !P.dead && Math.hypot(P.pos.x - k.ped.pos.x, P.pos.z - k.ped.pos.z) > 4.5) {
        k.ped.state = "idle"; k.ped.speed = 0;
        if (k.ped.char) k.ped.char.handsUp = true;
        return;
      }
      if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(5);
      endKidnap(true, "You took " + (k.ped.name || "them") + " back the hard way. The street saw it.", "#7fe0a0");
      return;
    }
    // standing close without the money: they tell you so (with it, the pay
    // pin below is armed every frame and E on it pays)
    if (P && !P.dead && Math.hypot(P.pos.x - k.x, P.pos.z - k.z) < 5 && (g.cash || 0) < k.ransom && CBZ.city && CBZ.city.note) {
      CBZ.city.note("No $" + k.ransom.toLocaleString() + ", no deal. Don't waste my time.", 1.4, { from: "UNKNOWN NUMBER" });
    }
    if (k.t <= 0) {
      if (CBZ.cityKillPed) CBZ.cityKillPed(k.ped, { fromX: k.x + 1, fromZ: k.z, force: 4, fling: 1 }, "executed");
      endKidnap(false, "The clock ran out. They put " + (k.ped.name || "your family") + " down.", "#ff7a7a");
    }
  }

  /* PAY THE NUMBER. "Pay $X" is pinned over your family member while you stand
     close with the money; E on it (or a tap) pays. It used to be a note
     ("[E] Pay ...") plus a polled E, so the same press also fired whatever
     else E meant there.
     THE MONEY GOES SOMEWHERE. `g.cash -= k.ransom` DESTROYED it: the crew that
     took your family got not one dollar richer for it. It lands in that gang's
     treasury now - and gangs.js:869 SPENDS the treasury on raids, so the price
     of buying your girl back is a better-funded set on your block. */
  CBZ.cityKidnapPay = function () {
    const k = kidnap, P = CBZ.player;
    if (!k || !P || P.dead || (g.cash || 0) < k.ransom) return false;
    if (CBZ.arrest && CBZ.arrest.playerCuffed && CBZ.arrest.playerCuffed()) return false;   // cuffed hands cannot count out money
    if (Math.hypot(P.pos.x - k.x, P.pos.z - k.z) >= 5) return false;
    let paidOut = false;
    const gangRec = CBZ.cityGangById ? CBZ.cityGangById(k.gangId) : null;
    if (CBZ.cityTake && (!CBZ.CONFIG || CBZ.CONFIG.TAKE_IS_TRANSFER !== false)) {
      let r = null;
      try { r = CBZ.cityTake("player", { max: k.ransom, to: gangRec || k.gangId, site: "family:kidnap", by: "player" }); } catch (e) { r = null; }
      paidOut = !!(r && r.taken >= k.ransom);
    } else {
      if (CBZ.cityTakeLegacy) { try { CBZ.cityTakeLegacy("family:kidnap"); } catch (e) {} }
      g.cash -= k.ransom;
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      paidOut = true;
    }
    if (!paidOut) return false;
    for (const c of k.captors) if (c && !c.dead) { c.rage = null; c.state = "walk"; }
    endKidnap(true, "You paid. " + (k.ped.name || "They") + " walks home. The number is a memory now.", "#ffce7a");
    return true;
  };
  if (CBZ.onUpdate) CBZ.onUpdate(40.2, function () {
    const k = kidnap, P = CBZ.player;
    if (!k || !k.ped || k.ped.dead || !P || P.dead || !CBZ.prisonPrompt || (g.cash || 0) < k.ransom) return;
    const d = Math.hypot(P.pos.x - k.x, P.pos.z - k.z);
    if (d >= 5) return;
    const at = k.ped.pos;
    CBZ.prisonPrompt("kidnap-pay", "@cityKidnapPay", "Pay $" + k.ransom.toLocaleString(),
      { at: { x: at.x, y: (at.y || 0) + 2.1, z: at.z }, key: "E", bind: true, d2: d * d, city: true });
  });

  // Authored story missions need to inspect and deliberately trigger the same
  // hostage system as the ambient director. Keep the record read-only to
  // callers; startKidnap remains the single mutation path.
  CBZ.cityKidnap = function () { return kidnap; };
  CBZ.cityStartFamilyKidnap = function (ped, gang) {
    if (kidnap) return kidnap;
    if (!ped) {
      const mine = families.find((f) => f.mine && f.members.some((m) => !m.dead && !m.kidnapped));
      ped = mine && mine.members.find((m) => !m.dead && !m.kidnapped);
    }
    if (!gang) {
      gang = (CBZ.cityGangs || []).find((x) => x && !x.isPlayer && x.hq);
    }
    if (!ped || !gang) return null;
    startKidnap(ped, gang, { authored: true });
    return kidnap;
  };

  // a fresh run re-casts everything (peds were wiped by spawnCityPeds anyway)
  CBZ.cityFamilyReset = function () {
    families.length = 0;
    spawned = null;
    if (kidnap) { kidnap = null; }
    kidnapCD = 90;
    // pools are arena-bound meshes: they persist with the arena (buildPools
    // re-runs only when a NEW arena is built, so no duplicates on reset)
  };
  CBZ.cityFamilies = families;   // read-only source of truth (see header doc)
})();
