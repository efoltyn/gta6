/* ============================================================
   city/security.js - private guards for high-value businesses.

   Police remain the city-wide response. These guards are ordinary city peds
   with a job, a post and a local threat scan, so robberies have immediate
   consequences without a separate combat implementation.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  let _s = 91337;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  // who can afford a man at the door. (A country town's gun shop, pawnbroker and car lot each had one: a hundred and four
  // of them in Frontier, and two more stood on the step of every sheriff's office, beside the deputies.)
  const POSTS = { bank: 2, guns: 1, jewelry: 1, security: 2, carlot: 1 }, COUNTRY = { bank: 1, jewelry: 1, security: 2 };
  CBZ.citySecurity = CBZ.citySecurity || [];

  // THE SHARED POST (city/occupy.js). It is exactly the four lines this file
  // used to write by hand — make the ped, parent it, roster it, stamp the post
  // — so adopting it deletes code instead of adding any. Degrade-safe: if
  // occupy.js is absent (or OCCUPY_V1 is off) the inline fallback below is the
  // byte-for-byte prior behaviour.
  function post(x, z, o) {
    if (CBZ.cityPostNpc) return CBZ.cityPostNpc(x, z, o);
    const p = CBZ.cityMakePed(x, z, o.rng, o);
    if (!p) return null;
    (o.parent || CBZ.city.arena.root).add(p.group);
    CBZ.cityPeds.push(p);
    return p;
  }

  CBZ.spawnCitySecurity = function () { for (const _ of securitySteps()); };
  CBZ.spawnCitySecurity.steps = securitySteps;          // (a guard a step: peds.js's spawn job)
  function* securitySteps() {
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !CBZ.cityMakePed) return;
    _s = 91337;
    CBZ.citySecurity.length = 0;
    for (const lot of A.shopLots || []) {
      const count = CBZ.cityLawOffice && CBZ.cityLawOffice(lot) ? 0 : (CBZ.frontier ? COUNTRY : POSTS)[lot.kind] || 0;
      const d = lot.building && lot.building.door;
      if (!d) continue;
      for (let i = 0; i < count; i++) {
        // BESIDE the door with the wall at his back, looking at the street. He stood right in front of it, in everybody's
        // way in, and faced the door. (The door's record is a point 1.6 m INSIDE the wall on a city block and 1.6 m
        // outside it in a town: the wall itself, and which way is out, is cityLotFront's.)
        const f = CBZ.cityLotFront && CBZ.cityLotFront(lot) || { x: d.x - d.nx * 1.6, z: d.z - d.nz * 1.6, ox: -d.nx, oz: -d.nz, tx: d.nz, tz: -d.nx };
        const lateral = (i & 1 ? -1 : 1) * (Math.max(1.7, (d.w || 0) / 2 + 0.8) + (i >> 1) * 1.2);
        const x = f.x + f.ox * 1.0 + f.tx * lateral;
        const z = f.z + f.oz * 1.0 + f.tz * lateral;
        const armed = lot.kind === "bank" || lot.kind === "guns" || lot.kind === "security" || rng() < 0.72;
        const ped = post(x, z, {
          src: "security:shop", rng: rng, parent: A.root,
          kind: "security", faction: "security", archetype: "security",
          job: "private security", behavior: "defensive", reactivity: 0.78,
          guard: { x, z }, homeGuard: { x, z }, outfit: 0x4d6275, wealth: 0.46,
          aggr: 0.7 + rng() * 0.1, armed, weapon: armed ? "Pistol" : null,
          hp: 135, name: CBZ.cityMintName ? CBZ.cityMintName(rng, i & 1 ? "f" : "m") : "Ray Walsh", gender: i & 1 ? "f" : "m",
        });
        if (!ped) continue;
        ped.protectLot = lot;
        if (armed) ped.ammo = 36;
        // THE SHARED POST (city/garrison.js). This file already said "these
        // guards are ordinary city peds with a job, a post and a local threat
        // scan" — but the POST was two coordinate pairs (`guard`/`homeGuard`),
        // i.e. a WANDER LEASH, so a bank guard drifted in a lazy circle facing
        // whichever way he last walked. He stands ON the door now and faces OUT
        // of it, he returns after being shoved, and — because the shared brain
        // routes his threat read through this file's OWN citySecurityIntruder —
        // not one line of the response logic below is duplicated.
        // `guard`/`homeGuard` are deliberately KEPT: peds.js reads them for the
        // off-post branch and for the `important` simulation tier, so this is a
        // migration of the brain, not a replacement of the fields.
        if (CBZ.cityPostStand) {
          CBZ.cityPostStand(ped, {
            x: x, z: z, face: Math.atan2(f.ox, f.oz), kind: "guard",
            relaxed: true, job: "private security", tag: "security:" + (lot.kind || "shop"),
          });
        }
        CBZ.citySecurity.push(ped);
        const at = _s; yield; _s = at;
      }
    }
  };

  // a private man at a shop's door: no crew's, not the state's
  function shopMan(p) { return !!(p && p.protectLot && !p.gang && p.faction !== "state"); }
  CBZ.cityShopGuard = shopMan;
  // the man at this shop's door, on his feet and at it (city/chase.js, city/racket.js)
  CBZ.cityShopGuardOf = function (lot, r) {
    const d = lot && lot.building && lot.building.door; if (!d) return null;
    for (const q of CBZ.citySecurity || []) if (q && q.protectLot === lot && !q.dead && !(q.ko > 0) && !q.restraint && q.pos && Math.hypot(q.pos.x - d.x, q.pos.z - d.z) < (r || 16)) return q;
    return null;
  };
  /* WHAT HE REMEMBERS IS NOT A TARGET. Whoever he had once seen do something, or
     who had run into him, was his man at the next alarm of any kind, a scream two
     streets off was enough: he shot him dead at no star at all, and the fight kept
     his own alarm up, so it never ended (page r45/night: "Phone. $140, and it is
     yours.", and a minute later fifteen rounds into the customer on a doorstep).
     A shop's man fires for his shop: somebody robs it, or kills in it or before it,
     and he has just seen him do it. (Who hurts HIM is his rage: peds.js struck.) */
  const HIS = 14, FRESH = 25;
  function atHisDoor(guard, who) {
    if (guard.rage === who) return true;
    const w = guard._brain && guard._brain.witness, d = guard.protectLot.building && guard.protectLot.building.door;
    if (!w || w.perp !== who || !(w.severity >= 0.3) || w.kind === "assault") return false;
    const t = CBZ.brain && CBZ.brain.now ? CBZ.brain.now() : (CBZ.now || 0) / 1000; if (!(t - w.t < FRESH)) return false;
    return Math.hypot(w.x - guard.pos.x, w.z - guard.pos.z) < HIS || !!d && Math.hypot(w.x - d.x, w.z - d.z) < HIS;
  }

  /* WHEN THE ARMY COMES FOR HIM IT IS NOT A SHOP'S BUSINESS ANY MORE. Two men paid by the hour went on beating him in the hall
     of a bank for two minutes and a half with a column on the road and a gunship overhead (page r74, shop5). From the moment
     soldiers are on their way he lets go and gets out of there, and does not take him on again while they are about. A man
     who has just been hit by him hits back all the same. */
  function armyHas(guard) {
    const A = CBZ.armyHunt; if (!A || !shopMan(guard) || (CBZ.game.wanted | 0) < 5) return false;
    if (guard._pHitT != null && (CBZ.now || 0) - guard._pHitT < 8000) return false;
    try { return !!(A.near && A.near() > 0 || A.coming && A.coming()); } catch (e) { return false; }
  }
  const OUT = ["That's soldiers. I'm done here.", "They don't pay me for this!", "Everybody out! Out!"];
  let outT = 0;
  CBZ.onUpdate(34.35, function (dt) {
    if ((outT -= dt || 0) > 0) return; outT = 0.4; const L = CBZ.citySecurity, me = CBZ.city && CBZ.city.playerActor, g = CBZ.game; if (!L || !L.length || !me || !me.pos || !g || g.mode !== "city" || (g.wanted | 0) < 5) return;
    for (let i = 0; i < L.length; i++) {
      const q = L[i]; if (!q || q.dead || q.ko > 0 || !q.pos || q.surrender || Math.hypot(q.pos.x - me.pos.x, q.pos.z - me.pos.z) > 30 || !armyHas(q)) continue;
      const had = q.rage && (q.rage === me || q.rage.isPlayer); if (had) q.rage = null; if (q.mem && (q.mem === me || q.mem.isPlayer)) q.mem = null; if (q._post && q._post.seen === me) q._post.seen = null;
      q.fear = Math.max(q.fear || 0, 7); q.poseAimBack = false; if (q.state === "flee") continue;
      if (had && CBZ.citySay) CBZ.citySay(q, OUT[i % OUT.length]); if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(q, me.pos.x, me.pos.z); else q.state = "flee";
    }
  });

  CBZ.citySecurityIntruder = function (guard) {
    if (!guard || guard.dead) return null;
    const hands = armyHas(guard);
    // (one of his own is no intruder, whatever he is wanted for: city/ownhouse.js)
    const own = CBZ.ownHouse || function () { return ""; };
    if (guard.mem && !guard.mem.dead && guard.mem.pos && !(hands && guard.mem.isPlayer) && guard.alarmed > 0 && !own(guard, guard.mem) && (!shopMan(guard) || atHisDoor(guard, guard.mem))) return guard.mem;
    let best = null, bd = 18 * 18;
    for (const p of CBZ.cityPeds) {
      if (p === guard || p.dead || (p.npcWanted | 0) < 1) continue;
      // (a shop's man fires for HIS shop, here as with you: he shot whoever was wanted for anything and came by, the man
      // who had robbed the place next door among them, not a word said and nobody's to run after any more)
      if (shopMan(guard) && (p.npcWanted | 0) < 3 && !(p._thief && p._thief.lot === guard.protectLot) && !atHisDoor(guard, p)) continue;
      const dx = p.pos.x - guard.pos.x, dz = p.pos.z - guard.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < bd && !own(guard, p)) { bd = d2; best = p; }
    }
    const actor = CBZ.city && CBZ.city.playerActor;
    // a guard you paid (city/roles.js Bribe) looks the other way until it runs out
    const tNow = (typeof CBZ.now === "number" ? CBZ.now : Date.now()) / 1000;
    const paid = (guard._lookAwayUntil || 0) > tNow;
    // (a man in this guard's own uniform, the cover holding, is one of his:
    // outfits.js cityDisguiseFriend)
    // A MAN AT A SHOP'S DOOR IS NOT THE POLICE. One star was enough for him to shoot
    // you dead from across the street, and he never said a word: that is what four
    // stars are for. Below it he asks for the gun, if you have one in your hand (the
    // ladder below), and whoever hurts him or robs his shop is his business anyway
    // (atHisDoor, above). Every other post (the state's, a crew's) as it was.
    const bar = guard.protectLot && !guard.gang && guard.faction !== "state" ? 4 : 1;
    if (actor && !actor.dead && !paid && !hands && (CBZ.game.wanted | 0) >= bar && !own(guard, actor) && !(CBZ.cityDisguiseFriend && CBZ.cityDisguiseFriend(guard))) {
      const dx = actor.pos.x - guard.pos.x, dz = actor.pos.z - guard.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < bd) best = actor;
    }
    // he is shooting, here: that is an answer already
    if (!best && actor && !actor.dead && !hands && guard.protectLot && !own(guard, actor) && CBZ.cityLaw?.recentPlayerFire?.() && Math.hypot(actor.pos.x - guard.pos.x, actor.pos.z - guard.pos.z) < 18 && Math.abs((actor.pos.y || 0) - (guard.pos.y || 0)) < 8) best = actor;
    // A GUN AT HIS DOOR (not wanted, just carrying it out in the open): a shop
    // guard asks first, the demand ladder ("security", CBZ.brain.demand,
    // city/ladder.js): "Sir. Put the gun away." -> "Put it away. Now." ->
    // "Drop the gun!" -> he opens fire. Put it away (or walk on) and it is
    // over. Point it at him, or fire it, and the ladder skips to the end.
    if (!best && actor && !actor.dead && !paid && !hands && guard.protectLot && !guard._ladder && CBZ.cityLadder &&
        (guard._askedAt || -1e9) < tNow - 20 && CBZ.cityHasGun && CBZ.cityHasGun() && !(CBZ.player && CBZ.player.driving)) {
      const dx = actor.pos.x - guard.pos.x, dz = actor.pos.z - guard.pos.z;
      const hot = (CBZ.game.wanted | 0) >= 1, near = hot ? 14 : 8;      // (somebody they are looking for already: from further off, and not "sir")
      if (dx * dx + dz * dz < near * near && Math.abs((actor.pos.y || 0) - (guard.pos.y || 0)) < 3) {
        guard._askedAt = tNow;
        CBZ.cityLadder.begin(guard, "security", {
          startArmed: false, armed: !!guard.armed,
          lines: {
            demandAtGun: hot ? ["Drop the gun! The police are coming.", "Put it down! Hands where I can see them!"] : ["Sir. Put the gun away.", "Whoa. Put that away, sir."],
            warnAtGun: hot ? ["Put it down. Now.", "I will shoot you."] : ["Put it away. Now.", "I'm not going to ask again."],
            showAtGun: ["Drop the gun!", "Drop it! Now!"],
          },
          inside: function () {
            const P = CBZ.player;
            return !!(P && CBZ.cityHasGun && CBZ.cityHasGun() && Math.hypot(P.pos.x - guard.pos.x, P.pos.z - guard.pos.z) < (hot ? 18 : 12));
          },
        });
      }
    }
    return best;
  };

  // Reset used to only drop the tracking array, leaving every guard ped alive
  // in CBZ.cityPeds and in the scene — a real leak across a city rebuild. The
  // shared teardown (occupy.js) is the matching half of the shared post, so
  // now it actually unposts them.
  CBZ.citySecurityReset = function () {
    for (let i = 0; i < CBZ.citySecurity.length; i++) {
      // drop the shared post BEFORE the body, so garrison.js's registry never
      // holds a reference to a rig occupy.js is about to dispose.
      if (CBZ.cityPostRelease) CBZ.cityPostRelease(CBZ.citySecurity[i], "reset");
      if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(CBZ.citySecurity[i]);
    }
    CBZ.citySecurity.length = 0;
  };
})();
