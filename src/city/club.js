/* ============================================================
   city/club.js — THE VELVET CLUB: the city's status apex.

   The whole wealth loop pays off HERE: money → CLOTHES → DRIP → past the
   ROPE. There is exactly ONE exclusive nightclub (the "bar" lot, flagged by
   buildings.js as lot.building.club with a door / bouncerSpot / queue). This
   file runs the velvet-rope LINE and the BOUNCER who works the door:

     • THE LINE — a queue of NPCs waiting along the queue points. Most are
       under-dressed; the bouncer waves them up one at a time and TURNS THEM
       AWAY ("not tonight") — they peel off dejected. The rare well-dressed one
       gets let in. The line is the visible proof that the rope MEANS something.

     • THE GATE (the heart) — when YOU walk up to the rope the bouncer reads
       CBZ.cityPlayerDrip() vs CBZ.CITY.CLUB_DRIP:
         under  → REJECTED, with a note telling you your drip vs what's needed
                  (so you learn to go SHOPPING — clothes are the answer).
         over   → ADMITTED ("Welcome to the Velvet, VIP."), the rope opens.
         VIP_DRIP → the elite tier: an extra perk on top.

     • PERKS (why it MATTERS) — getting in is EARNED and pays real value:
         +respect on first entry (drip is a status signal),
         a SAFE HAVEN inside (cops lose interest / heat cools — a place to
           cool off after a job),
         BOTTLE SERVICE that flexes your drip into cash + respect (and, at VIP,
           a high-roller CONNECT — a recruitable big earner / a deal lead).

   IIFE, city-gated, registers via CBZ.onUpdate. Guards every cross-global
   (Agent A's drip API, Agent D's ped drip) so it works even if a sibling
   file hasn't landed yet. CBZ.cityClubReset() clears all state on a new run.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;

  // ---- tuning (Agent A owns CBZ.CITY.CLUB_DRIP / VIP_DRIP; fall back if absent
  //   so the gate still works before config lands). A full designer fit should
  //   clear CLUB_DRIP; only luxury reaches VIP. ----
  function clubDrip() { return (CBZ.CITY && CBZ.CITY.CLUB_DRIP) || 14; }
  function vipDrip() { return (CBZ.CITY && CBZ.CITY.VIP_DRIP) || 30; }

  // ---- FINITE bouncer: a killed bouncer is CONSUMED from the city headcount
  //   (peds.js cityKillPed already decrements _popTotal). It does NOT instantly
  //   respawn. The club may HIRE at most a small number of replacements per run,
  //   and only after a LONG delay — the player can stay ahead of it and even
  //   permanently clear the door. The club still runs its line with NO bouncer
  //   present (the door just stands unmanned). ----
  // THE SHARED POST (city/occupy.js) — the four lines this file used to write
  // by hand (make ped, parent, roster, stamp the post). Degrade-safe: without
  // occupy.js the inline fallback is the byte-for-byte prior behaviour.
  function post(x, z, o) {
    if (CBZ.cityPostNpc) return CBZ.cityPostNpc(x, z, o);
    if (!CBZ.cityMakePed || !CBZ.cityPeds || !o.parent) return null;
    const p = CBZ.cityMakePed(x, z, o.rng || Math.random, o);
    if (!p) return null;
    if (o.face != null) p.group.rotation.y = o.face;
    o.parent.add(p.group); CBZ.cityPeds.push(p);
    if (o.pin) { p.staffPost = { x: x, z: z, face: o.face || 0 }; p.state = "idle"; p.speed = 0; }
    return p;
  }
  // the door/line cast used raw Math.random — the one determinism outlier the
  // census found in the nine spawners. A named stream costs nothing and makes
  // the same club produce the same doorman on every client.
  const lineRng = (CBZ.seedStream ? CBZ.seedStream("club:cast") : Math.random);

  const BOUNCER_REHIRE = 135;   // seconds the post stands EMPTY before one replacement is hired
  const BOUNCER_MAX_HIRES = 2;  // total replacement bouncers the club will ever hire per run (after the original)

  // live club state (rebuilt per run by ensure()/reset)
  const S = {
    lot: null, club: null,       // the flagged lot + its .club data
    bouncer: null,               // the bouncer ped
    rope: null,                  // what the Barfly's story says about this door tonight (city/doorman.js rope), or null
    guest: true,                 // you came in as one (whoever pays a slate or works here is not tipped for his clothes)
    line: [],                    // { ped, slot } line-goers (front = index 0)
    goingIn: [],                 // admitted line-goers walking through the door into the room
    insideGuests: [],            // admitted guests staying inside (dancing or seated)
    spawnT: 0,                   // cadence to top the line back up
    judgeT: 0,                   // cadence for the bouncer to work the front of the line
    admitted: false,            // player is inside (past the rope) right now
    everIn: false,              // player has been admitted at least once (one-time bonus)
    rejectCD: 0,                 // so a rejected player isn't spammed every frame
    bottleCD: 0,                 // bottle-service payout cadence while inside
    bouncerDownT: 0,             // >0 while the door post is empty after a kill (counts down to a slow re-hire)
    bouncerHires: 0,             // replacement bouncers hired this run (finite — see BOUNCER_MAX_HIRES)
    unmannedNoted: false,        // one-time "door's unmanned" note per empty stretch
    note: "",
  };

  // ---------- helpers ----------------------------------------------------
  function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }
  function isPhone() { return CBZ.deviceClass === "phone"; }
  function isMobile() { return isPhone() || !!CBZ.isMobileDevice; }
  function clubIsNight() {
    if (CBZ.cityNightShift && CBZ.cityNightShift()) return true;
    if (typeof CBZ.nightAmount === "number" && CBZ.nightAmount > 0.45) return true;
    return false;
  }
  function h01(x, z, salt) {
    if (CBZ.hash01) return CBZ.hash01(x, z, salt);
    let h = (Math.imul(((x * 100) | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(((z * 100) | 0) + 0x632be5ab, 0xc2b2ae35)) >>> 0;
    const str = String(salt || "");
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x27d4eb2f) >>> 0;
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
    return (h >>> 0) / 4294967296;
  }
  function hpick(arr, x, z, salt) { return arr[Math.min(arr.length - 1, (h01(x, z, salt) * arr.length) | 0)]; }

  // player drip: prefer Agent A's equipped-outfit score; fall back to the
  // inventory-sum drip (econ.drip) so the gate is never dead.
  function playerDrip() {
    if (CBZ.cityPlayerDrip) { const v = CBZ.cityPlayerDrip(); if (typeof v === "number") return v; }
    const econ = CBZ.cityEcon;
    if (econ && econ.drip) { const v = econ.drip(); if (typeof v === "number") return v; }
    return 0;
  }

  // an NPC's drip: Agent D's cityPedDrip if present, else a cheap estimate from
  // wealth + how loaded they look (valuables). Most peds score LOW (the point).
  function pedDrip(p) {
    if (CBZ.cityPedDrip) { const v = CBZ.cityPedDrip(p); if (typeof v === "number") return v; }
    if (!p) return 0;
    let d = Math.round((p.wealth || 0) * 16);                 // 0..~16 from wealth
    if (p.valuables && p.valuables.length) d += p.valuables.length * 4;   // visible ice
    if (p.archetype === "tycoon" || p.archetype === "billionaire" || p.archetype === "exec" || p.affluent) d += 14;
    return d;
  }

  // the bouncer's words go over the bouncer's head; no bouncer, no words
  function bouncerSay(words, secs, force) {
    const b = S.bouncer;
    if (b && !b.dead && CBZ.citySay) CBZ.citySay(b, words, null, { secs: secs || 2.2, force: !!force });
  }
  function note(msg, sec) { if (CBZ.city && CBZ.city.note) CBZ.city.note(msg, sec); }

  // ---------- the LINE: spawn / hold / dismiss --------------------------
  // hold a line-goer at its assigned slot, facing the door. We mark them
  // `controlled` so the main ped AI leaves them alone, and steer them to the
  // slot via the normal move() integrator (peds.js still runs move() on a
  // controlled ped). "idle" state = they stand once they arrive.
  function holdInLine(ped, slot) {
    if (!ped || ped.dead) return;
    ped.controlled = true;
    ped.companion = false; ped.guard = null; ped.rage = null; ped.fear = 0; ped.alarmed = 0;
    ped._clubLine = true;
    const d2 = dist2(ped.pos.x, ped.pos.z, slot.x, slot.z);
    // (once he is standing he stays put until he is really out of his place: at
    // one half-metre line both ways, a jostled queue walked and stopped by turns)
    if (d2 > (ped.state === "idle" ? 1.1 * 1.1 : 0.5 * 0.5)) {
      // still walking up to the rope
      ped.state = "walk";
      if (ped.target) ped.target.set(slot.x, 0, slot.z);
      ped.path = null; ped.pause = 0;
    } else {
      // arrived — stand and face the door
      ped.state = "idle"; ped.speed = 0;
      if (ped.target) ped.target.set(ped.pos.x, 0, ped.pos.z);
      // (a turn, not a snap: this runs every time the line shuffles up, and it
      // threw a man through ninety degrees in a frame: wave 3 trace, "spin")
      const fx = S.club.door.x - ped.pos.x, fz = S.club.door.z - ped.pos.z;
      if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(ped, S.club.door.x, S.club.door.z, 0.6);
      else if (fx * fx + fz * fz > 0.04) ped.group.rotation.y = Math.atan2(fx, fz);
    }
  }

  // release a ped from the line back into normal city life
  function release(ped, dejected) {
    if (!ped) return;
    ped.controlled = false; ped._clubLine = false;
    ped.state = "walk"; ped.path = null; ped.pause = 0;
    if (dejected && ped.group && S.club) {
      // peel away from the rope: head back out the way the line came in
      const n = S.club.normal;
      if (ped.target) ped.target.set(ped.pos.x + n.x * 24, 0, ped.pos.z + n.z * 24);
      ped._dejectedT = 5;     // a brief slumped walk-off (cosmetic; peds.js ignores unknown flags)
    }
  }

  // find a fresh civilian near the club to draft into the line (tag an existing
  // ped — cheap, no new rig). Falls back to CBZ.cityMakePed only if needed.
  function draftLineGoer() {
    const club = S.club; if (!club) return null;
    const anchor = club.queue[club.queue.length - 1] || club.bouncerSpot;
    let best = null, bd = 60 * 60;
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || p.vendor || p.companion || p.controlled || p.recruited || p._parked || p.gang) continue;
      if (p._clubLine || p._clubGoingIn || p._clubInside || p._venueStaff || p.staffPost) continue;
      if (p.kind !== "civilian") continue;
      if (p.npcWanted | 0) continue;
      if (p === S.bouncer) continue;
      const d2 = dist2(p.pos.x, p.pos.z, anchor.x, anchor.z);
      if (d2 < bd) { bd = d2; best = p; }
    }
    if (best) return best;
    // nobody handy → spawn one at the back of the line (guarded)
    const root = arenaRoot();
    if (root) {
      const s = club.queue[club.queue.length - 1];
      return post(s.x, s.z, { src: "club:line", parent: root, rng: lineRng });
    }
    return null;
  }

  // ---------- the BOUNCER -----------------------------------------------
  function arenaRoot() {
    const A = (CBZ.city && CBZ.city.arena) || (CBZ.buildCity ? CBZ.buildCity() : null);
    return A && A.root ? A.root : null;
  }

  function makeBouncer() {
    const club = S.club; if (!club || !CBZ.cityMakePed || !CBZ.cityPeds) return;
    const root = arenaRoot();
    if (!root) return;
    const bs = club.bouncerSpot;
    // `pin` is occupy.js's word for peds.js's OWN staffPost brain: rooted at
    // the spot, facing the street, still gunpoint-aware, still dies through
    // the kill bus — which is exactly what the four hand-written lines below
    // were emulating with `controlled` + a zeroed target.
    // NOT `pin` — holdBouncer() re-plants him with state="walk" when a car or
    // a blast shoves him off the rope, and peds.js's staffPost branch returns
    // from move() before any movement integration, which would strand him
    // wherever he was knocked to. `controlled` already keeps him off the
    // wander path, which is all this post ever needed.
    const ped = post(bs.x, bs.z, {
      src: "club:bouncer", parent: root, rng: lineRng,
      face: bs.face != null ? bs.face : 0, pose: "foldarms",
      name: "Bouncer", kind: "civilian", wealth: 0.6,
      archetype: "merchant", job: "doorman", aggr: 0.5,
      // a big, intimidating doorman who packs heat but doesn't wander
      hp: 200, armed: true, weapon: "Pistol",
    });
    if (!ped) return;
    ped.controlled = true;          // never wanders — the door is the post
    ped._clubBouncer = true;
    ped.nerve = 0.95;
    ped.guard = null; ped.companion = false;
    if (ped.target) ped.target.set(bs.x, 0, bs.z);
    ped.state = "idle"; ped.speed = 0;
    S.bouncer = ped;
  }

  // keep the bouncer planted at the rope, facing the line
  function holdBouncer() {
    const b = S.bouncer, club = S.club;
    if (!b || b.dead || !club) return;
    if (b._ladder || b.rage) return;          // he is dealing with you (city/ladder.js)
    const bs = club.bouncerSpot;
    b.controlled = true; b.state = "idle"; b.speed = 0;
    b.fear = 0; b.alarmed = 0;
    if (dist2(b.pos.x, b.pos.z, bs.x, bs.z) > 0.6 * 0.6) {
      b.state = "walk"; if (b.target) b.target.set(bs.x, 0, bs.z);
    } else if (bs.face != null) {
      b.group.rotation.y = bs.face;
    }
  }

  // pick an interior target for an admitted line-goer so they walk cleanly past
  // the door onto the dance floor (never stopping in the threshold or turning back).
  function pickAdmitDest(ped) {
    const c = S.club;
    const idx = S.insideGuests.length + S.goingIn.length;
    if (ROOM && ROOM.dfCenter && ROOM.dfRadius > 0.6) {
      const a = (idx * 2.399963 + h01(ped.pos ? ped.pos.x : idx, ped.pos ? ped.pos.z : idx, "admit")) % (Math.PI * 2);
      const r = ROOM.dfRadius * (0.35 + 0.45 * h01(idx, a, "admitr"));
      return { x: ROOM.dfCenter.x + Math.cos(a) * r, z: ROOM.dfCenter.z + Math.sin(a) * r, onFloor: true };
    }
    const nx = (c && c.door && c.door.nx) || 0, nz = (c && c.door && c.door.nz) || 0;
    return { x: c.insideSpot.x + nx * 1.6, z: c.insideSpot.z + nz * 1.6, onFloor: false };
  }

  function findOpenClubSeat() {
    if (!ROOM || !ROOM.seatRecs) return null;
    const pools = [ROOM.seatRecs.booth, ROOM.seatRecs.stool];
    for (let pi = 0; pi < pools.length; pi++) {
      const list = pools[pi];
      for (let i = 0; i < list.length; i++) {
        const rec = list[i];
        if (rec && !rec.occupant) return rec;
      }
    }
    return null;
  }

  function freeInsideGuest(p) {
    if (!p) return;
    p._clubInside = false;
    p._clubGoingIn = 0;
    p._clubDest = null;
    if (p._propSeat && CBZ.propStand) { try { CBZ.propStand(p); } catch (e) {} }
    if (p.char && (p.char.pose === "dance" || p.char.pose === "danceB") && CBZ.setCharPose) {
      try { CBZ.setCharPose(p.char, "stand"); } catch (e) {}
    }
    p.controlled = false;
  }

  function pedInsideBounds(p) {
    if (!p || !p.pos || !ROOM || !ROOM.bounds) return false;
    const B = ROOM.bounds;
    return p.pos.x >= B.minX && p.pos.x <= B.maxX && p.pos.z >= B.minZ && p.pos.z <= B.maxZ;
  }

  function tickAdmittedGuests(dt) {
    const c = S.club; if (!c) return;
    const vis = !!(ROOM && ROOM.group && ROOM.group.visible);
    const maxGuests = isPhone() ? 2 : 4;
    const roster = CBZ.cityPeds || [];

    // 1. Guide admitted line-goers all the way through the door into the club.
    for (let i = S.goingIn.length - 1; i >= 0; i--) {
      const p = S.goingIn[i];
      if (!p || p.dead || (p.ko | 0) > 0 || p.alarmed > 0 || (p.fear || 0) > 0.3 || p.rage || p.companion || p.recruited || roster.indexOf(p) < 0) {
        if (p) { p._clubGoingIn = 0; p._clubDest = null; p.controlled = false; }
        S.goingIn.splice(i, 1);
        continue;
      }
      const dest = p._clubDest || c.insideSpot;
      p.controlled = true; p._clubLine = false;
      p.state = "walk"; p.path = null; p.pause = 0;
      if (p.target) p.target.set(dest.x, 0, dest.z);
      p._clubGoingIn = (p._clubGoingIn || 0) - dt;
      const arrived = dist2(p.pos.x, p.pos.z, dest.x, dest.z) < 1.15 * 1.15;
      const inRoom = pedInsideBounds(p) || dist2(p.pos.x, p.pos.z, c.insideSpot.x, c.insideSpot.z) < 2.6 * 2.6;
      if (arrived || (p._clubGoingIn <= 0 && inRoom)) {
        S.goingIn.splice(i, 1);
        p._clubGoingIn = 0; p._clubDest = null;
        // If the room is hidden behind walls and we already have enough live
        // guests inside, fold them cleanly into the venue instead of leaking peds.
        const unseen = !vis && (!CBZ.leave || CBZ.leave.unseen(p.pos));
        if (unseen && S.insideGuests.length >= maxGuests && CBZ.cityDespawnPed) {
          try { CBZ.cityDespawnPed(p); } catch (e) {}
          continue;
        }
        // Otherwise they stay inside the club: take an open seat or dance on the floor!
        const seatRec = (!dest.onFloor || S.insideGuests.length % 2 === 1) ? findOpenClubSeat() : null;
        let seated = false;
        if (seatRec && CBZ.propSit) {
          p.controlled = false;
          try { seated = !!CBZ.propSit(p, seatRec, { instant: !vis }); } catch (e) { seated = false; }
        }
        if (!seated) {
          p.controlled = true; p.state = "idle"; p.speed = 0;
          if (p.target) p.target.set(p.pos.x, 0, p.pos.z);
          if (ROOM && ROOM.dfTopY != null && ROOM.dfCenter && ROOM.dfRadius > 0 &&
              dist2(p.pos.x, p.pos.z, ROOM.dfCenter.x, ROOM.dfCenter.z) <= (ROOM.dfRadius + 0.35) * (ROOM.dfRadius + 0.35)) {
            p.pos.y = ROOM.dfTopY;
          }
          const facePt = (ROOM && ROOM.djPos) || c.insideSpot;
          if (facePt && p.group) {
            const fx = facePt.x - p.pos.x, fz = facePt.z - p.pos.z;
            if (fx * fx + fz * fz > 0.04) p.group.rotation.y = Math.atan2(fx, fz);
          }
          if (p.char && CBZ.setCharPose) {
            try { CBZ.setCharPose(p.char, (S.insideGuests.length % 2) ? "danceB" : "dance"); } catch (e) {}
          }
        }
        p._clubInside = true;
        S.insideGuests.push(p);
        // Keep live guest headcount bounded when the player is outside.
        while (S.insideGuests.length > maxGuests && !vis) {
          const old = S.insideGuests.shift();
          if (old && CBZ.cityDespawnPed && (!CBZ.leave || CBZ.leave.unseen(old.pos))) {
            if (old._propSeat && CBZ.propStand) { try { CBZ.propStand(old, { instant: true }); } catch (e) {} }
            try { CBZ.cityDespawnPed(old); } catch (e) {}
          } else if (old) {
            freeInsideGuest(old);
          }
        }
      } else if (p._clubGoingIn <= 0) {
        // Blocked outside the door past timeout: despawn cleanly if unseen, else release
        S.goingIn.splice(i, 1);
        p._clubGoingIn = 0; p._clubDest = null;
        if (!vis && CBZ.cityDespawnPed && (!CBZ.leave || CBZ.leave.unseen(p.pos))) {
          try { CBZ.cityDespawnPed(p); } catch (e) {}
        } else {
          release(p, false);
        }
      }
    }

    // 2. Keep staying guests partying inside until disturbed/injured/left.
    for (let i = S.insideGuests.length - 1; i >= 0; i--) {
      const p = S.insideGuests[i];
      if (!p || p.dead || (p.ko | 0) > 0 || p.alarmed > 0 || (p.fear || 0) > 0.3 || p.rage || p.companion || p.recruited || roster.indexOf(p) < 0) {
        freeInsideGuest(p);
        S.insideGuests.splice(i, 1);
        continue;
      }
      if (!p._propSeat) {
        p.controlled = true; p.state = "idle"; p.speed = 0;
        if (p.target) p.target.set(p.pos.x, 0, p.pos.z);
        if (p.char && p.char.pose !== "dance" && p.char.pose !== "danceB" && CBZ.setCharPose) {
          try { CBZ.setCharPose(p.char, (i % 2) ? "danceB" : "dance"); } catch (e) {}
        }
      }
    }
  }

  // the bouncer barks at whoever's at the FRONT of the line and judges them.
  function workTheLine(dt) {
    if (!S.line.length) return;
    S.judgeT -= dt;
    if (S.judgeT > 0) return;
    S.judgeT = 2.6 + Math.random() * 1.6;     // one judgement every few seconds
    const front = S.line[0];
    if (!front || !front.ped || front.ped.dead) { S.line.shift(); return; }
    const p = front.ped;
    const d = pedDrip(p);
    const ok = d >= clubDrip();
    if (ok) {
      // A well-dressed guest gets waved in — keep them controlled through the
      // doorway so street AI never turns them back out onto the sidewalk.
      p.controlled = true; p._clubLine = false;
      p.state = "walk"; p.path = null; p.pause = 0;
      const dest = pickAdmitDest(p);
      p._clubDest = dest;
      if (p.target) p.target.set(dest.x, 0, dest.z);
      p._clubGoingIn = 9.0;
      if (S.goingIn.indexOf(p) < 0) S.goingIn.push(p);
      bouncerSay("Go right in.", 1.4);
    } else {
      // TURNED AWAY — the whole point. Dejected walk-off.
      release(p, true);
      bouncerSay("Not tonight.", 1.4);
    }
    S.line.shift();
  }

  // top the line back up to a healthy length on a slow cadence
  function refillLine(dt) {
    const c = S.club; if (!c) return;
    // prune dead / escaped line-goers
    for (let i = S.line.length - 1; i >= 0; i--) {
      const e = S.line[i];
      if (!e.ped || e.ped.dead || !e.ped._clubLine || e.ped._clubGoingIn) S.line.splice(i, 1);
    }
    S.spawnT -= dt;
    // the rope is a NIGHT thing: a token couple of hopefuls by day, the full
    // line only forms after dark (peds.js cityNightShift rides the sun clock).
    const want = Math.min((CBZ.cityNightShift && CBZ.cityNightShift()) ? 6 : 2, c.queue.length - 1);
    if (S.line.length >= want) { reslot(); return; }
    if (S.spawnT > 0) return;
    S.spawnT = 1.4 + Math.random() * 1.2;
    const ped = draftLineGoer();
    if (ped) { S.line.push({ ped, slot: c.queue[Math.min(S.line.length + 1, c.queue.length - 1)] }); reslot(); }
  }

  // re-assign every line member to its slot by position (front → back) and hold.
  // The FRONT person steps up to the rope (queue[0]); the rest hold their slot.
  function reslot() {
    const c = S.club; if (!c) return;
    for (let i = 0; i < S.line.length; i++) {
      const slot = c.queue[Math.min(i + 1, c.queue.length - 1)];   // slot 0 is reserved for "at the rope"
      S.line[i].slot = slot;
      holdInLine(S.line[i].ped, i === 0 ? c.queue[0] : slot);
    }
  }

  // ---------- THE GATE for the PLAYER -----------------------------------
  function gatePlayer(dt) {
    const c = S.club; if (!c) return;
    if (S.rejectCD > 0) S.rejectCD -= dt;
    const P = CBZ.player; if (!P || P.dead || P.driving) { setAdmitted(false); return; }
    const door = c.door;
    // are we INSIDE the club footprint? (past the door, into the room)
    const insideD2 = dist2(P.pos.x, P.pos.z, c.insideSpot.x, c.insideSpot.z);
    const inside = insideD2 < 7 * 7;
    if (inside && S.admitted) { perksWhileInside(dt); return; }

    // are we at the ROPE? (just outside the door, where the bouncer stands)
    const ropeD2 = dist2(P.pos.x, P.pos.z, c.bouncerSpot.x, c.bouncerSpot.z);
    if (ropeD2 > 4.2 * 4.2) {
      // wandered off the rope without going in → we're not admitted anymore
      if (!inside) setAdmitted(false);
      return;
    }
    // at the rope and not yet admitted → the bouncer JUDGES YOU
    if (!S.admitted) {
      const drip = playerDrip();
      const need = clubDrip(), R = S.rope;
      if (R && drip < need) {
        if (R.in) { setAdmitted(true); S.guest = false; if (R.say) bouncerSay(R.say, 2.2, true); }
        else if (S.rejectCD <= 0) rejectPlayer(drip, need, R.say);
        return;
      }
      S.guest = !(R && R.his);
      if (R && R.his) setAdmitted(true);
      else if (drip >= need) admitPlayer(drip);
      else if (S.rejectCD <= 0) rejectPlayer(drip, need);
    } else {
      perksWhileInside(dt);
    }
  }

  function admitPlayer(drip) {
    setAdmitted(true);
    const vip = drip >= vipDrip();
    // (the VIP banquettes are along the room's side wall, buildRoom below: the
    //  floor above the club is flats, so he does not send you upstairs)
    bouncerSay(vip ? "The booths at the back are yours. Enjoy your night." : "Welcome to the Velvet.", 2.2, true);
    // one-time entry bonus: drip is a STATUS signal → respect. VIP pays more.
    if (!S.everIn) {
      S.everIn = true;
      if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(vip ? 12 : 6);
    }
    S.admitted_vip = vip;
    S.bottleCD = 6;
  }

  // TURNED AWAY IS THE FIRST STEP OF THE BOUNCER'S LADDER (CBZ.brain.demand
  // "bouncer"): "Not tonight. Not in those rags." -> "Walk away." -> "Last
  // time." -> his hands in your collar and you are thrown out onto the
  // pavement ("And stay out!"). Walk away and it is over. Swing at him and he
  // beats you; draw on him and he draws too.
  function atTheDoor() {
    const c = S.club, P = CBZ.player;
    if (!c || !P || P.dead || S.admitted) return false;
    return dist2(P.pos.x, P.pos.z, c.bouncerSpot.x, c.bouncerSpot.z) < 4.2 * 4.2 ||
      dist2(P.pos.x, P.pos.z, c.insideSpot.x, c.insideSpot.z) < 7 * 7;
  }
  function outward() {
    const c = S.club;
    const dx = c.bouncerSpot.x - c.insideSpot.x, dz = c.bouncerSpot.z - c.insideSpot.z, d = Math.hypot(dx, dz) || 1;
    return { x: dx / d, z: dz / d };
  }
  function rejectPlayer(drip, need, words) {
    S.rejectCD = 3.2;
    const b = S.bouncer;
    if (b && !b.dead && CBZ.cityLadder) {
      if (b._ladder) return;
      if (CBZ.cityLadder.begin(b, "bouncer", {
        lines: { demand: words ? [words] : ["Not tonight. Not in those rags.", "Not tonight."] },
        inside: atTheDoor, outDir: outward,
      })) return;
    }
    bouncerSay(words || "Not tonight. Not in those rags.", 2.6, true);
  }

  function setAdmitted(v) {
    if (S.admitted === v) return;
    S.admitted = v;
    if (!v) { S.admitted_vip = false; }
  }

  // ---------- PERKS while you're inside ---------------------------------
  function perksWhileInside(dt) {
    if (!S.guest) return;
    // SAFE HAVEN: cops won't hassle you in here — heat cools fast, and at low
    // stars the club is a hideout (you lose them). The rope is a wall to cops.
    if (CBZ.city && (g.wanted | 0) >= 1) {
      if (CBZ.city.addHeat) CBZ.city.addHeat(-18 * dt);       // bleed heat fast inside
      if ((g.wanted | 0) <= 1 && (g.heat || 0) <= 0 && CBZ.city.clearWanted) {
        CBZ.city.clearWanted();
        note("You melt into the crowd, the heat loses you inside the Velvet.", 2.0);
      }
    }
    // BOTTLE SERVICE: your drip flexes into cash + respect on a slow cadence —
    // the high-rollers inside tip the well-dressed. VIP unlocks a CONNECT lead.
    S.bottleCD -= dt;
    if (S.bottleCD <= 0) {
      S.bottleCD = 14 + Math.random() * 8;
      const drip = playerDrip();
      const flex = Math.round(40 + drip * 12);               // bigger fit → bigger flex
      if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(flex);
      if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(1);
      note("Bottle service, your drip pulls $" + flex + " in tips & a respect nod.", 2.0);
      if (S.admitted_vip) offerConnect();
    }
  }

  // VIP CONNECT: the club is where money MEETS money. Surface a high-roller in
  // the crowd as a recruiting/deal lead — a big earner you can bring on. Cheap:
  // tag the richest nearby civilian as a one-off lead via a note (and, if the
  // recruit hook exists, make them recruitable on contact).
  let _connectCD = 0;
  function offerConnect() {
    if (_connectCD > 0) return;
    _connectCD = 40;
    const peds = CBZ.cityPeds || [];
    let best = null, bw = 0.55;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || p.vendor || p.gang || p.recruited || p === S.bouncer) continue;
      if ((p.wealth || 0) > bw && dist2(p.pos.x, p.pos.z, CBZ.player.pos.x, CBZ.player.pos.z) < 30 * 30) { bw = p.wealth; best = p; }
    }
    if (best) {
      best._clubConnect = true;     // interact.js / your crew code can read this as "rich lead"
      best.tightWithYou = true;     // warmer to recruiting (guarded read elsewhere)
      note("A high-roller in the VIP lounge, " + (best.name || "a big earner") + ", is worth knowing.", 2.4);
    } else {
      note("The VIP lounge is full of money, work the room.", 2.0);
    }
  }

  // ---------- find / build the club for this run ------------------------
  function findClubLot() {
    // prefer the descriptor buildings.js stamps; fall back to scanning lots.
    const arena = (CBZ.city && CBZ.city.arena) || (CBZ.buildCity ? CBZ.buildCity() : null);
    if (!arena) return null;
    if (arena.clubLot && arena.clubLot.building && arena.clubLot.building.club) return arena.clubLot;
    const lots = arena.lots || [];
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (L && L.building && L.building.club) return L;
    }
    return null;
  }

  // (re)initialise the club for the current run if needed. Self-heals across
  // runs: when spawnCityPeds() clears the ped pool the old bouncer is gone, so
  // we detect a stale/missing bouncer and rebuild the whole line + doorman.
  function ensure() {
    if (g.mode !== "city") return false;
    const peds = CBZ.cityPeds;
    if (!peds) return false;

    // (A) Establish the club LOT once per run. This is independent of the
    //     bouncer — the line/door logic runs even with the post empty.
    if (!S.club) {
      const lot = findClubLot();
      if (!lot || !lot.building || !lot.building.club || !lot.building.club.queue) return false;
      if (lot !== S.lot) softReset();        // truly a new run / different lot → wipe state
      S.lot = lot; S.club = lot.building.club;
    } else {
      // detect a hard pool wipe (spawnCityPeds cleared everything) → full reset.
      // If the lot descriptor is gone the city was rebuilt under us.
      const lot = findClubLot();
      if (!lot || lot !== S.lot) { softReset(); S.lot = null; S.club = null; return ensure(); }
      S.lot = lot; S.club = lot.building.club;
    }

    /* THE DOORMAN HAS QUIT, and the door is somebody else's (city/doorman.js): his man goes home on his own feet, the
       line breaks up, and nobody is judged here but by whoever stands there now. */
    S.rope = CBZ.doorman && CBZ.doorman.rope ? CBZ.doorman.rope(S.lot) : null;
    if (S.rope && S.rope.his) {
      const b = S.bouncer;
      if (b && !b.dead && !b._ladder && !b.rage) {
        S.bouncer = null; b._clubBouncer = false; b.controlled = false;
        const off = function (p) { if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(p); };
        if (peds.indexOf(b) >= 0) { if (CBZ.leave && CBZ.leave.go) CBZ.leave.go(b, { tag: "club:quit", remove: off }); else off(b); }
      } else if (b && b.dead) S.bouncer = null;
      for (let i = 0; i < S.line.length; i++) release(S.line[i].ped, false);
      S.line.length = 0; S.bouncerDownT = 0; S.bouncerHires = 0;
      return true;
    }

    // (B) FINITE bouncer. A live bouncer needs nothing.
    const inPool = S.bouncer && peds.indexOf(S.bouncer) !== -1;
    const bouncerLive = inPool && !S.bouncer.dead;
    if (bouncerLive) return true;

    if (S.bouncer) {
      const wasKilled = !!S.bouncer.dead;     // genuinely killed vs vanished from a pool wipe
      S.bouncer = null;
      if (wasKilled) {
        // KILLED — the bouncer is CONSUMED (peds.js cityKillPed already counts the
        // kill against the finite headcount). Leave the post EMPTY rather than
        // cloning instantly: arm the long re-hire clock. This is the fix.
        if (S.bouncerDownT <= 0) S.bouncerDownT = BOUNCER_REHIRE;
        if (!S.unmannedNoted) { S.unmannedNoted = true; note("The Velvet's door stands unmanned tonight.", 2.0); }
      } else if (!inPool) {
        // Bouncer ref went stale WITHOUT a death (the ped pool was wiped for a new
        // run / city rebuild). That's not a kill — restaff immediately, no penalty.
        softReset();
      }
    }

    // No replacement until the long re-hire delay elapses AND the club still has
    // a hire left in its budget. While empty, the club still runs (return true).
    if (S.bouncerDownT > 0) return true;          // post empty — door unguarded for now
    if (S.bouncerHires >= BOUNCER_MAX_HIRES) return true;  // club is out of replacements this run — door stays open forever

    // delay elapsed + budget remains → hire ONE slow replacement.
    makeBouncer();
    if (S.bouncer) { S.bouncerHires++; S.unmannedNoted = false; note("The Velvet hired a new doorman.", 2.0); }
    return true;
  }

  // ---------- reset -----------------------------------------------------
  function softReset() {
    // release line-goers and admitted guests (don't kill them — they're real city peds)
    for (let i = 0; i < S.line.length; i++) { try { release(S.line[i].ped, false); } catch (e) {} }
    S.line.length = 0;
    for (let i = 0; i < S.goingIn.length; i++) { try { freeInsideGuest(S.goingIn[i]); } catch (e) {} }
    S.goingIn.length = 0;
    for (let i = 0; i < S.insideGuests.length; i++) { try { freeInsideGuest(S.insideGuests[i]); } catch (e) {} }
    S.insideGuests.length = 0;
    // the bouncer is owned by the ped pool; if it's still around, free it
    if (S.bouncer) { S.bouncer._clubBouncer = false; S.bouncer.controlled = false; }
    S.bouncer = null;
    S.admitted = false; S.admitted_vip = false; S.everIn = false;
    S.spawnT = 0; S.judgeT = 0; S.rejectCD = 0; S.bottleCD = 0; _connectCD = 0;
    // fresh run → the door is staffed immediately (downT starts at 0) and the
    // hire budget refills, but a KILLED bouncer mid-run still costs the delay.
    S.bouncerDownT = 0; S.bouncerHires = 0; S.unmannedNoted = false;
  }

  // the door's live bouncer (for other files that want him to speak)
  CBZ.cityClubBouncer = function () { return (S.bouncer && !S.bouncer.dead) ? S.bouncer : null; };
  // EXPORT ONLY (probes): where the rope stands with you
  CBZ.cityClubState = function () {
    return { lot: !!S.lot, admitted: !!S.admitted, vip: !!S.admitted_vip, everIn: !!S.everIn, line: S.line.length,
      goingIn: S.goingIn.length, insideGuests: S.insideGuests.length,
      bouncer: !!(S.bouncer && !S.bouncer.dead), turnedAway: !!(S.bouncer && S.bouncer._ladder) };
  };
  CBZ.cityClubReset = function () {
    softReset();
    disposeRoom();
    S.lot = null; S.club = null;
  };

  // ---------- per-frame --------------------------------------------------
  (CBZ.onThird || CBZ.onUpdate)(36, function (dt) {
    if (g.mode !== "city") return;
    if (g.state && g.state !== "playing") return;     // paused / menu

    // tick the empty-post re-hire clock (a killed bouncer leaves the door empty
    // for BOUNCER_REHIRE seconds — the player can stay ahead of the replacement).
    if (S.bouncerDownT > 0) S.bouncerDownT -= dt;

    if (!ensure()) return;

    // nobody is there to be let in, and nobody hears him: the rope waits (he turned somebody away every three seconds, two
    // kilometres from you, and fetched the next one out of the street for it)
    { const l = S.lot, q = CBZ.player && CBZ.player.pos; if (l && l.cx != null && q && (l.cx - q.x) * (l.cx - q.x) + (l.cz - q.z) * (l.cz - q.z) > 340 * 340) return; }

    holdBouncer();
    tickAdmittedGuests(dt);

    // age dejected slump
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) { const p = peds[i]; if (p && p._dejectedT > 0) p._dejectedT -= dt; }

    if (!(S.rope && S.rope.his)) { refillLine(dt); reslot(); workTheLine(dt); }
    gatePlayer(dt);
  });

  /* ==========================================================================
     THE ROOM PAST THE ROPE (2026-09-27 de-slop). The club used to be glowing
     floor tiles, a lit cube for a mirror ball, blocks for booths and a DJ
     console with two cyan squares for decks, all drawn by buildings.js. The
     whole interior is built here now, lazily, only for the club you are at:
       • the back bar behind the (fit-out clad) counter: fridges with lit
         glass doors, a mirror, three shelves of real bottles, LED under-shelf
         strips; bar stools with a foot ring along the customer face;
       • a raised dance floor of dark glass tiles with dim LED panels in a
         pattern and an aluminium nosing;
       • a box truss over it on drop rods with moving heads and a faceted
         mirror ball;
       • a DJ riser against a side wall: fascia with an LED strip, two decks,
         a mixer, a laptop on a stand, monitor speakers, PA stacks either side;
       • VIP banquettes along the other wall (tufted back, cushion at 0.44,
         round pedestal tables with an ice bucket), high-top tables up front.
     Only screens, lamp lenses, LED strips and fridge interiors glow.
     Everything merges through CBZ.storeFixtureKit into a few meshes.
     ========================================================================== */
  const THREE = window.THREE;

  // ---- SHARED VENUE FIXTURES (casino.js reuses these) -----------------------
  // Both draw in the kit's CURRENT frame: local +X runs along the wall/counter,
  // local +Z faces the room, y is height above the finished floor (the caller
  // frames the kit at floor height).
  const BOTTLES = [0x5a3212, 0x7a4a18, 0x1f4a2a, 0xc9ccc4, 0x3a1a28, 0x8a6a2a, 0x24361e, 0xa8b0b4, 0x4a2410];
  function backBar(k, L, o) {
    o = o || {};
    const H = o.h || 2.4, wood = o.wood || 0x2a1d14, top = o.top || 0x141416, led = o.led || 0xffcf8a;
    const rr = (CBZ.storeFixtureKit && CBZ.storeFixtureKit.rng) ? CBZ.storeFixtureKit.rng(o.seed || 7) : Math.random;
    // under-counter fridges: steel carcass, glass doors lit from inside
    k.box(0, 0.45, 0.24, L, 0.9, 0.48, wood);
    k.box(0, 0.05, 0.49, L, 0.1, 0.02, 0x0e0e10);                                   // kick
    const doors = Math.max(1, Math.floor(L / 0.7));
    for (let i = 0; i < doors; i++) {
      const x = -L / 2 + (i + 0.5) * (L / doors);
      k.box(x, 0.5, 0.485, L / doors - 0.06, 0.66, 0.012, 0x9aa0a6, "metal");      // door frame
      k.box(x, 0.5, 0.49, L / doors - 0.12, 0.58, 0.004, 0xd8ecf2, "glow");          // lit fridge interior
      for (let r = 0; r < 2; r++) for (let j = 0; j < 4; j++)                        // cans/bottles in the fridge
        k.cyl(x - (L / doors) * 0.3 + j * (L / doors) * 0.2, 0.3 + r * 0.28, 0.45, 0.028, 0.028, 0.16, BOTTLES[(i + j + r) % BOTTLES.length], "gloss", 0, 0, 0, 8);
      k.box(x + (L / doors) * 0.38, 0.72, 0.5, 0.015, 0.2, 0.02, 0xc9ced4, "metal"); // handle
    }
    k.box(0, 0.92, 0.25, L + 0.04, 0.04, 0.52, top, "gloss");                        // worktop
    // the mirror and the shelving above it
    k.box(0, (0.95 + H) / 2 + 0.02, 0.012, L, H - 0.95, 0.012, 0x9fb0b8, "metal");
    for (const e of [-1, 1]) k.box(e * (L / 2 + 0.03), (0.95 + H) / 2, 0.14, 0.06, H - 0.9, 0.28, wood);
    k.box(0, H + 0.04, 0.14, L + 0.12, 0.08, 0.3, wood);                            // cornice
    for (let s = 0; s < 3; s++) {
      const y = 1.25 + s * 0.38;
      k.box(0, y, 0.13, L, 0.025, 0.24, 0xcfe4ec, "glass");                        // glass shelf
      k.box(0, y - 0.018, 0.23, L, 0.008, 0.012, led, "glow");                      // LED strip under the front lip
      const n = Math.floor((L - 0.1) / 0.1);
      for (let i = 0; i < n; i++) {
        if (rr() < 0.12) continue;                                                  // the gaps a working bar has
        const x = -L / 2 + 0.08 + i * 0.1 + (rr() - 0.5) * 0.02, tall = 0.18 + rr() * 0.1;
        const c = BOTTLES[Math.floor(rr() * BOTTLES.length)], z = 0.1 + rr() * 0.05;
        k.cyl(x, y + 0.012 + tall / 2, z, 0.032, 0.035, tall, c, "gloss", 0, 0, 0, 7);
        k.cyl(x, y + 0.012 + tall + 0.035, z, 0.011, 0.02, 0.07, c, "gloss", 0, 0, 0, 5);
        k.cyl(x, y + 0.012 + tall + 0.075, z, 0.012, 0.012, 0.014, rr() < 0.5 ? 0xc9a24a : 0x1c1c1e, "metal", 0, 0, 0, 5);
      }
    }
    // glassware stack and a till on the worktop
    for (let i = 0; i < 8; i++) k.cyl(-L / 2 + 0.25 + (i % 4) * 0.09, 0.99 + Math.floor(i / 4) * 0.13, 0.33, 0.035, 0.028, 0.12, 0xdcecf2, "glass", 0, 0, 0, 8);
    k.box(L / 2 - 0.35, 1.02, 0.3, 0.32, 0.16, 0.26, 0x1c1e22, "gloss");
    k.pill(L / 2 - 0.35, 1.19, 0.33, 0.31, 0.21, 0.018, 0x101215, "gloss", -0.3, 2, 0.01); k.box(L / 2 - 0.35, 1.1935, 0.3405, 0.28, 0.18, 0.003, CBZ.screens ? "till" : 0x2e4a66, CBZ.screens ? "screen" : "glow", -0.3);
  }
  // a bar stool: spun base, column, foot ring on three spokes, a buttoned round
  // cushion with its welt; o.back adds the low curved back (behind = -z). seatY
  // is the cushion TOP (propuse's declared number).
  function barStool(k, x, z, seatY, o) {
    o = o || {};
    const CH = 0xc9ced4, pad = o.pad || 0x3a1e1a, sg = CBZ.isMobileDevice ? 12 : 22, yr = seatY * 0.4;
    k.lathe(x, 0, z, [[0.215, 0], [0.218, 0.008], [0.205, 0.016], [0.1, 0.03], [0.045, 0.05], [0.032, 0.085], [0.03, 0.13]], o.metal && o.metal !== 0x2a2c30 ? o.metal : CH, "metal", sg);
    k.cyl(x, (seatY - 0.09) / 2, z, 0.024, 0.024, seatY - 0.1, CH, "metal", 0, 0, 0, sg >> 1);
    k.torus(x, yr, z, 0.17, 0.011, CH, "metal", Math.PI / 2, 0, 0, null, sg);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + Math.PI / 6; k.cyl(x + Math.cos(a) * 0.095, yr, z + Math.sin(a) * 0.095, 0.007, 0.007, 0.15, CH, "metal", 0, -a, Math.PI / 2, 6); }
    k.lathe(x, seatY - 0.09, z, [[0.03, 0], [0.075, 0.004], [0.15, 0.018], [0.172, 0.03]], 0x1c1d20, "metal", sg);
    k.lathe(x, seatY - 0.068, z, [[0.16, 0], [0.183, 0.006], [0.192, 0.022], [0.19, 0.04], [0.176, 0.056], [0.13, 0.066], [0.06, 0.068], [0.012, 0.064], [0, 0.063]], pad, "gloss", sg);
    k.torus(x, seatY - 0.026, z, 0.19, 0.0035, CH, "metal", Math.PI / 2, 0, 0, null, sg);
    if (!o.back) return;
    // the back: one upholstered pad bent round the sitter, 6 cm thick, closed and rounded at both ends
    const nA = CBZ.isMobileDevice ? 10 : 22, nC = CBZ.isMobileDevice ? 8 : 14, P = [], U = [], I = [];
    for (let i = 0; i <= nA; i++) {
      const t = i / nA * 2 - 1, a = t * 1.02, end = Math.max(0.02, Math.sqrt(1 - Math.pow(Math.max(0, (Math.abs(t) - 0.74) / 0.26), 2)));
      for (let j = 0; j <= nC; j++) { const b = j / nC * Math.PI * 2, c = Math.cos(b), s1 = Math.sin(b), rr = 0.182 + Math.sign(c) * Math.pow(Math.abs(c), 0.6) * 0.03 * (0.45 + 0.55 * end), y = Math.sign(s1) * Math.pow(Math.abs(s1), 0.6) * 0.1 * (0.35 + 0.65 * end) * (Math.abs(t) === 1 ? 0.6 : 1); P.push(Math.sin(a) * rr, y, -Math.cos(a) * rr); U.push(0, 0); }
    }
    for (let i = 0; i < nA; i++) for (let j = 0; j < nC; j++) { const a = i * (nC + 1) + j, b = a + nC + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
    for (const e of [0, nA]) { const o1 = e * (nC + 1), c = P.length / 3; let q = [0, 0, 0]; for (let j = 0; j < nC; j++) for (let d = 0; d < 3; d++) q[d] += P[(o1 + j) * 3 + d] / nC; P.push(q[0], q[1], q[2]); U.push(0, 0); for (let j = 0; j < nC; j++) e ? I.push(o1 + j, o1 + j + 1, c) : I.push(o1 + j + 1, o1 + j, c); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); pg.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); pg.setIndex(I); pg.computeVertexNormals();
    k.push(pg, pad, "gloss", x, seatY + 0.18, z - 0.012);
    for (const e of [-1, 1]) k.cyl(x + e * 0.1, seatY + 0.16, z - 0.2, 0.02, 0.02, 0.008, CH, "metal", Math.PI / 2, 0, e * 0.5, 14);
    for (const e of [-1, 1]) k.tube([[x + e * 0.1, seatY - 0.075, z - 0.13], [x + e * 0.108, seatY - 0.05, z - 0.21], [x + e * 0.104, seatY + 0.03, z - 0.222], [x + e * 0.1, seatY + 0.13, z - 0.212], [x + e * 0.1, seatY + 0.17, z - 0.196]], 0.009, CH, "metal", 14, 8);
  }
  CBZ.cityVenueFixtures = { backBar: backBar, barStool: barStool, BOTTLES: BOTTLES };

  const ROOM = {
    built: null, group: null, fixtureGroup: null, crowdWrap: null,
    bounds: null, cols: [], seats: 0, seatRecs: { all: [], booth: [], stool: [] },
    dfCenter: null, dfRadius: 0, dfTopY: null, djPos: null, djFace: 0,
    ledTiles: null, heads: [], ball: null, speckles: null, accentLight: null, strobeMat: null,
    crowdG: null, dancerSlots: [], dancerRows: [], dancerRowToSlot: new Map(), dancerShown: 0,
    disposables: { geos: [], mats: [] },
    fxTime: 0, ledAcc: 0, crowdAcc: 0, staffCount: 0, stats: null,
  };
  const CLUB_BPM = 128;
  const CLUB_BEAT_RATE = CLUB_BPM / 60;                     // beats per second
  const CLUB_DANCE_RATE = 1 / 0.9375;                       // cycles/sec matching poses.js DANCE_P (2 beats @ 128 BPM)
  const CLUB_HEAD_COLS = [0xff38a8, 0x26e2ff, 0xa25eff, 0xffcc48];
  const CLUB_ACCENT_COLS = [0xe838a8, 0x24dcff, 0x9c54ff, 0xffc84a];
  const CLUB_SKINS = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3818, 0xf6d3a6];
  const CLUB_SHIRTS = [0x141418, 0x8a1834, 0x1a3868, 0x5c1f6e, 0x164a3e, 0xd8dce4, 0x9a6c1c, 0x2a1428, 0x1f2430, 0xb82458];
  const CLUB_PANTS = [0x121318, 0x1e222b, 0x281e24, 0x1c2838, 0x2e2a26, 0x181820];
  const CLUB_HAIRS = [0x181412, 0x2c1e16, 0x5c3c22, 0x8c6838, 0xb89a64, 0x3a1824, 0x101014];
  const CLUB_SHOES = [0x141416, 0x241816, 0xd8d8dc, 0x2a2428];
  const _ledCol = THREE ? new THREE.Color() : null;
  const _ledTmp = THREE ? new THREE.Color() : null;
  const _whiteCol = THREE ? new THREE.Color(0xffffff) : null;

  // ---- DIEGETIC CLUB BEAT AUDIO ---------------------------------------------
  // Deliberate diegetic venue exception to systems/audio.js's no-global-music
  // rule: this is localized sound emitted by The Velvet Club's PA system via
  // CBZ.getAudioCtx() -> CBZ.audioSfxBus() (respecting master compressor, hush,
  // underwater muffle, and pause). Full modest mix inside the club, muffled
  // low-passed bass thump outside within 20 m, completely silent/stopped > 22 m.
  const BEAT = {
    ctx: null, lpf: null, gain: null, noiseBuf: null,
    acc: 0, step: 0, active: false,
  };
  const BEAT_STEP = 60 / CLUB_BPM / 2;                      // 8th-note grid (0.234375 s)
  const BASS_SEQ = [55.0, 0, 55.0, 65.41, 0, 55.0, 73.42, 65.41, 55.0, 0, 55.0, 82.41, 0, 73.42, 65.41, 49.0];

  function stopClubBeat() {
    BEAT.active = false;
    BEAT.acc = 0;
    if (BEAT.lpf) { try { BEAT.lpf.disconnect(); } catch (e) {} BEAT.lpf = null; }
    if (BEAT.gain) { try { BEAT.gain.disconnect(); } catch (e) {} BEAT.gain = null; }
    BEAT.ctx = null;
  }

  function ensureBeatNodes(ctx, bus) {
    if (BEAT.gain && BEAT.ctx === ctx) return true;
    stopClubBeat();
    try {
      const lpf = ctx.createBiquadFilter();
      lpf.type = "lowpass";
      lpf.frequency.value = 320;
      lpf.Q.value = 0.85;
      const gn = ctx.createGain();
      gn.gain.value = 0.0001;
      lpf.connect(gn);
      gn.connect(bus);
      if (!BEAT.noiseBuf || BEAT.noiseBuf.sampleRate !== ctx.sampleRate) {
        const len = Math.max(64, (ctx.sampleRate * 0.08) | 0);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        BEAT.noiseBuf = buf;
      }
      BEAT.ctx = ctx; BEAT.lpf = lpf; BEAT.gain = gn;
      return true;
    } catch (e) {
      stopClubBeat();
      return false;
    }
  }

  function triggerBeatStep(ctx, out, step) {
    const t = ctx.currentTime + 0.006;
    try {
      // 4-on-the-floor punchy kick on every quarter note
      if ((step & 1) === 0) {
        const osc = ctx.createOscillator();
        const gn = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(132, t);
        osc.frequency.exponentialRampToValueAtTime(46, t + 0.105);
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.linearRampToValueAtTime(0.62, t + 0.006);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
        osc.connect(gn); gn.connect(out);
        osc.start(t); osc.stop(t + 0.21);
      }
      // Crisp off-beat hi-hat (naturally filtered out outside the walls by BEAT.lpf)
      if ((step & 1) === 1 && BEAT.noiseBuf) {
        const src = ctx.createBufferSource();
        src.buffer = BEAT.noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass"; hp.frequency.value = 7400;
        const gn = ctx.createGain();
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.linearRampToValueAtTime(0.14, t + 0.004);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
        src.connect(hp); hp.connect(gn); gn.connect(out);
        src.start(t); src.stop(t + 0.065);
      }
      // Subtle syncopated A-minor bass pulse
      const freq = BASS_SEQ[step & 15];
      if (freq > 0) {
        const osc = ctx.createOscillator();
        const gn = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.linearRampToValueAtTime(0.24, t + 0.012);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
        osc.connect(gn); gn.connect(out);
        osc.start(t); osc.stop(t + 0.21);
      }
    } catch (e) {}
  }

  /* ANOTHER HOUSE WITH A FLOOR TO DANCE ON plays the same system from its own door (frontier/renner_party.js):
     while it does, the Velvet's own call stands back. */
  let guestCall = false;
  CBZ.venueBeat = function (dt, P, door, inRoom) { BEAT.guest = 4; guestCall = true; try { tickClubBeat(dt, P, { door: door }, inRoom); } finally { guestCall = false; } };
  function tickClubBeat(dt, P, club, inRoom) {
    if (!guestCall && BEAT.guest > 0) { BEAT.guest--; return; }
    if ((CBZ.CONFIG && CBZ.CONFIG.CLUB_BEAT === false) || !P || !P.pos || !club || !club.door) {
      stopClubBeat(); return;
    }
    const d = Math.hypot(P.pos.x - club.door.x, P.pos.z - club.door.z);
    if (!inRoom && d > 22) { stopClubBeat(); return; }
    const ctx = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null;
    const bus = CBZ.audioSfxBus ? CBZ.audioSfxBus() : null;
    if (!ctx || !bus || ctx.state !== "running" || (bus.gain && bus.gain.value <= 0.001)) {
      stopClubBeat(); return;
    }
    if (!ensureBeatNodes(ctx, bus)) return;
    BEAT.active = true;
    let targetGain, targetCut;
    if (inRoom) {
      targetGain = 0.22;
      targetCut = 11000;
    } else if (d <= 20) {
      const k = Math.max(0, 1 - d / 20);
      targetGain = 0.014 + 0.092 * k * k;
      targetCut = 185 + 265 * k;
    } else {
      targetGain = 0.0001;
      targetCut = 160;
    }
    const now = ctx.currentTime;
    try {
      BEAT.gain.gain.setTargetAtTime(targetGain, now, 0.08);
      BEAT.lpf.frequency.setTargetAtTime(targetCut, now, 0.08);
    } catch (e) {}
    BEAT.acc = Math.min(BEAT.acc + dt, BEAT_STEP * 2);
    if (BEAT.acc >= BEAT_STEP) {
      BEAT.acc -= BEAT_STEP;
      triggerBeatStep(ctx, BEAT.lpf, BEAT.step);
      BEAT.step = (BEAT.step + 1) & 15;
    }
  }

  // ---- CLEAN ROOM DISPOSAL --------------------------------------------------
  function disposeRoom() {
    stopClubBeat();
    if (ROOM.crowdG) { try { ROOM.crowdG.dispose(); } catch (e) {} ROOM.crowdG = null; }
    ROOM.dancerSlots.length = 0;
    ROOM.dancerRows.length = 0;
    ROOM.dancerRowToSlot.clear();
    ROOM.dancerShown = 0;
    if (CBZ.cityStaffVenue) { try { CBZ.cityStaffVenue("club", { stations: 0 }); } catch (e) {} }
    if (CBZ.propUnregister && ROOM.seatRecs.all.length) {
      try { CBZ.propUnregister(ROOM.seatRecs.all); } catch (e) {}
    }
    ROOM.seatRecs.all.length = 0; ROOM.seatRecs.booth.length = 0; ROOM.seatRecs.stool.length = 0;
    if (ROOM.cols.length && CBZ.colliders) {
      for (let i = 0; i < ROOM.cols.length; i++) {
        const ci = CBZ.colliders.indexOf(ROOM.cols[i]);
        if (ci >= 0) CBZ.colliders.splice(ci, 1);
      }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    ROOM.cols.length = 0;
    const seenGeo = new Set(), seenMat = new Set();
    if (ROOM.group) {
      if (ROOM.group.parent) ROOM.group.parent.remove(ROOM.group);
      ROOM.group.traverse(function (o) {
        if (!o.isMesh) return;
        if (o.geometry && !o.geometry._shared && !seenGeo.has(o.geometry)) {
          seenGeo.add(o.geometry);
          try { o.geometry.dispose(); } catch (e) {}
        }
        const m = o.material;
        if (Array.isArray(m)) {
          for (let i = 0; i < m.length; i++) {
            if (m[i] && !m[i]._shared && !seenMat.has(m[i])) { seenMat.add(m[i]); try { m[i].dispose(); } catch (e) {} }
          }
        } else if (m && !m._shared && !seenMat.has(m)) {
          seenMat.add(m);
          try { m.dispose(); } catch (e) {}
        }
      });
    }
    for (let i = 0; i < ROOM.disposables.geos.length; i++) {
      const g0 = ROOM.disposables.geos[i];
      if (g0 && !g0._shared && !seenGeo.has(g0)) { seenGeo.add(g0); try { g0.dispose(); } catch (e) {} }
    }
    for (let i = 0; i < ROOM.disposables.mats.length; i++) {
      const m0 = ROOM.disposables.mats[i];
      if (m0 && !m0._shared && !seenMat.has(m0)) { seenMat.add(m0); try { m0.dispose(); } catch (e) {} }
    }
    ROOM.disposables.geos.length = 0; ROOM.disposables.mats.length = 0;
    ROOM.built = null; ROOM.group = null; ROOM.fixtureGroup = null; ROOM.crowdWrap = null;
    ROOM.bounds = null; ROOM.seats = 0; ROOM.staffCount = 0; ROOM.stats = null;
    ROOM.dfCenter = null; ROOM.dfRadius = 0; ROOM.dfTopY = null; ROOM.djPos = null; ROOM.djFace = 0;
    ROOM.ledTiles = null; ROOM.heads = []; ROOM.ball = null; ROOM.speckles = null;
    ROOM.accentLight = null; ROOM.strobeMat = null;
    ROOM.fxTime = 0; ROOM.ledAcc = 0; ROOM.crowdAcc = 0;
  }

  function trackGeo(geo) { if (geo) ROOM.disposables.geos.push(geo); return geo; }
  function trackMat(mat) { if (mat) ROOM.disposables.mats.push(mat); return mat; }

  // ---- ANIMATED CLUB FX (ONLY RUNS WHILE ROOM.group.visible) ----------------
  function updateLedTiles(beats, beatPulse) {
    const L = ROOM.ledTiles;
    if (!L || !L.mesh || !_ledCol) return;
    const n = L.n, mid = (n - 1) * 0.5;
    const step = Math.floor(beats);
    const pat = Math.floor(beats / 8) & 3;
    const nightBoost = clubIsNight() ? 1.0 : 0.78;
    let idx = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (pat === 0) {
          // Checkerboard beat flip: vibrant magenta & cyan alternating every beat
          const on = ((i + j + step) & 1) === 0;
          if (on) {
            _ledCol.setHex(((i + step) & 1) ? 0xff2a9d : 0x20e4ff);
            _ledCol.multiplyScalar((0.68 + 0.32 * beatPulse) * nightBoost);
          } else {
            _ledCol.setHex(0x180a2a);
            _ledCol.multiplyScalar((0.75 + 0.25 * beatPulse) * nightBoost);
          }
        } else if (pat === 1) {
          // Radial ripple rings expanding from center on the beat
          const r = Math.hypot(i - mid, j - mid);
          const wave = 0.5 + 0.5 * Math.sin(r * 1.5 - beats * 2.5);
          const ring = Math.floor(r + step * 0.5) & 3;
          _ledCol.setHex(CLUB_ACCENT_COLS[ring]);
          _ledCol.multiplyScalar((0.18 + 0.82 * wave * (0.72 + 0.28 * beatPulse)) * nightBoost);
        } else if (pat === 2) {
          // Sweeping diagonal neon wave across the dance floor
          const ph = (i + j) * 0.55 - beats * 1.65;
          const w1 = 0.5 + 0.5 * Math.sin(ph);
          const w2 = 0.5 + 0.5 * Math.cos(ph * 0.7 + 1.2);
          _ledCol.setRGB(
            (0.14 + 0.86 * w1) * (0.75 + 0.25 * beatPulse) * nightBoost,
            (0.08 + 0.76 * w2) * (0.75 + 0.25 * beatPulse) * nightBoost,
            (0.24 + 0.76 * (1 - 0.5 * w1)) * (0.75 + 0.25 * beatPulse) * nightBoost
          );
        } else {
          // Equalizer bars pulsing out from the DJ booth side
          const colPos = L.djSide > 0 ? (n - 1 - i) : i;
          const barWave = 0.35 + 0.65 * Math.abs(Math.sin(j * 1.37 + step * 0.85));
          const lvl = barWave * (0.55 + 0.45 * beatPulse) * n;
          if (colPos < lvl) {
            const frac = colPos / Math.max(1, n - 1);
            _ledCol.setHex(frac > 0.7 ? 0xffcc42 : (frac > 0.35 ? 0xff2c9c : 0x22e6ff));
            _ledCol.multiplyScalar((0.72 + 0.28 * beatPulse) * nightBoost);
          } else {
            _ledCol.setHex(0x0d091c);
          }
        }
        L.mesh.setColorAt(idx++, _ledCol);
      }
    }
    if (L.mesh.instanceColor) L.mesh.instanceColor.needsUpdate = true;
  }

  function updateHeads(beats, beatPulse) {
    if (!ROOM.heads.length) return;
    const nightK = clubIsNight() ? 1.0 : 0.72;
    for (let i = 0; i < ROOM.heads.length; i++) {
      const H = ROOM.heads[i];
      H.panPivot.rotation.y = H.basePan + Math.sin(beats * 0.55 + H.idx * 1.5708) * 0.52;
      H.tiltPivot.rotation.x = -(0.46 + 0.20 * Math.sin(beats * 1.1 + H.idx * 1.15));
      if (H.beamMat) H.beamMat.opacity = (0.11 + 0.065 * beatPulse) * nightK;
      if (H.lensMat && _ledCol && _whiteCol) {
        _ledCol.setHex(H.baseHex).lerp(_whiteCol, 0.22 * beatPulse);
        H.lensMat.color.copy(_ledCol);
      }
    }
  }

  function syncDancers(force) {
    const G = ROOM.crowdG;
    if (!G || !ROOM.dancerSlots.length) return;
    const night = clubIsNight();
    const want = Math.min(ROOM.dancerSlots.length, night ? ROOM.dancerNightN : ROOM.dancerDayN);
    if (!force && want === ROOM.dancerShown) return;
    const prev = ROOM.dancerShown;
    ROOM.dancerShown = want;
    let changed = false;
    if (want > prev) {
      for (let i = prev; i < want; i++) {
        if (ROOM.dancerRows[i] >= 0) continue;
        const sl = ROOM.dancerSlots[i];
        if (!sl || sl.look < 0) continue;
        const r = G.add(sl.x, sl.y, sl.z, sl.yaw, sl.look, sl.clip, sl.phase, sl.rate, { aff: G.aff });
        if (r >= 0) { ROOM.dancerRows[i] = r; ROOM.dancerRowToSlot.set(r, i); changed = true; }
      }
    } else {
      for (let i = want; i < prev; i++) {
        const r = ROOM.dancerRows[i];
        if (r < 0) continue;
        ROOM.dancerRows[i] = -1;
        ROOM.dancerRowToSlot.delete(r);
        if (CBZ.crowds && CBZ.crowds.life(r) === CBZ.crowds.ALIVE) { G.remove(r); changed = true; }
      }
    }
    if (changed) G.markDirty();
  }

  function tickClubFx(dt) {
    ROOM.fxTime += dt;
    const beats = ROOM.fxTime * CLUB_BEAT_RATE;
    const beatFloor = Math.floor(beats);
    const beatFrac = beats - beatFloor;
    const beatPulse = Math.pow(1 - beatFrac, 2.2);
    const dropFlash = ((beatFloor & 7) === 0 && beatFrac < 0.24) ? (1 - beatFrac / 0.24) : 0;

    // LED dance floor (throttled to ~12 Hz desktop, ~8 Hz phone)
    ROOM.ledAcc += dt;
    const ledInterval = isPhone() ? 0.125 : 0.083;
    if (ROOM.ledAcc >= ledInterval) {
      ROOM.ledAcc = 0;
      updateLedTiles(beats, beatPulse);
    }

    // Moving-head spotlights & volumetric cones
    updateHeads(beats, beatPulse);

    // Spinning disco / mirror ball + speckle halo
    if (ROOM.ball) ROOM.ball.rotation.y += dt * 0.65;
    if (ROOM.speckles && ROOM.speckles.mesh) {
      ROOM.speckles.mesh.rotation.y -= dt * 0.48;
      if (ROOM.speckles.mat) ROOM.speckles.mat.opacity = 0.52 + 0.26 * beatPulse + 0.16 * dropFlash;
    }

    // Overhead neon accent light + gentle 8th-beat drop sparkle
    const cIdx = (Math.floor(beats / 4)) & 3;
    const cNext = (cIdx + 1) & 3;
    const blend = (beats / 4) - Math.floor(beats / 4);
    if (_ledCol && _ledTmp) {
      _ledCol.setHex(CLUB_ACCENT_COLS[cIdx]).lerp(_ledTmp.setHex(CLUB_ACCENT_COLS[cNext]), blend);
      if (dropFlash > 0 && _whiteCol) _ledCol.lerp(_whiteCol, dropFlash * 0.45);
      if (ROOM.accentLight) {
        ROOM.accentLight.color.copy(_ledCol);
        ROOM.accentLight.intensity = (clubIsNight() ? 1.25 : 0.85) + 0.45 * beatPulse + 0.55 * dropFlash;
      }
      if (ROOM.strobeMat) ROOM.strobeMat.color.copy(_ledCol);
    }

    // Periodically sync day/night dancer density
    ROOM.crowdAcc += dt;
    if (ROOM.crowdAcc >= 0.5) {
      ROOM.crowdAcc = 0;
      syncDancers(false);
    }
  }

  function roomBounds(b, ox, oz) {
    const wt = b.wt != null ? b.wt : 0.4;
    return { minX: ox - b.w / 2 + wt - 1.2, maxX: ox + b.w / 2 - wt + 1.2, minZ: oz - b.d / 2 + wt - 1.2, maxZ: oz + b.d / 2 - wt + 1.2 };
  }
  function buildRoom(lot) {
    const KIT = CBZ.storeFixtureKit;
    const b = lot.building, c = b.club;
    const root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    if (!KIT || !THREE || !root || !c || !c.door || !b.w || !b.d) return false;
    const ox = b.ox != null ? b.ox : lot.cx, oz = b.oz != null ? b.oz : lot.cz;
    const wt = b.wt != null ? b.wt : 0.4;
    const inx = c.door.nx, inz = c.door.nz, tx = -inz, tz = inx;         // INTO the club + the wall tangent
    const along = Math.abs(inx) > 0.5;
    const halfIn = (along ? b.w : b.d) / 2, halfTan = (along ? b.d : b.w) / 2;
    const slab = (Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
    const FF = slab + 0.06;
    const CEIL = ((Array.isArray(b.floorTops) && b.floorTops[1] != null) ? b.floorTops[1] : slab + (b.FH || 4.6)) - 0.212;
    const HROOM = CEIL - FF;
    // (lat, depth-from-door-wall) → world
    const W = function (lat, dep) { return { x: ox + tx * lat + inx * (dep - halfIn), z: oz + tz * lat + inz * (dep - halfIn) }; };
    const yawFace = function (dLat, dDep) { return Math.atan2(tx * dLat + inx * dDep, tz * dLat + inz * dDep); };
    const k = KIT.create({ seen: true });            // (the colours are the ones meant, as the room round it)
    const at = function (lat, dep, dLat, dDep) { const p = W(lat, dep); k.frame(p.x, FF, p.z, yawFace(dLat, dDep)); return p; };
    const Tf = halfTan - wt, back = 2 * halfIn - wt;
    const occ = [];
    const take = function (l0, l1, d0, d1) { occ.push([Math.min(l0, l1), Math.max(l0, l1), Math.min(d0, d1), Math.max(d0, d1)]); };
    // Stamp club fixture footprints into b.keepClear (building-local {x0,x1,z0,z1})
    // so elevators/late planners know where the bar, dance floor, DJ booth & VIP sit.
    if (!Array.isArray(b.keepClear)) b.keepClear = [];
    for (let ki = b.keepClear.length - 1; ki >= 0; ki--) {
      if (b.keepClear[ki] && b.keepClear[ki].tag === "club") b.keepClear.splice(ki, 1);
    }
    const stampKeepClear = function (l0, l1, d0, d1) {
      const a = W(l0, d0), q = W(l1, d1);
      b.keepClear.push({
        x0: Math.min(a.x, q.x) - ox, x1: Math.max(a.x, q.x) - ox,
        z0: Math.min(a.z, q.z) - oz, z1: Math.max(a.z, q.z) - oz,
        y0: FF, y1: CEIL, tag: "club",
      });
    };
    const free = function (l0, l1, d0, d1) {
      const a0 = Math.min(l0, l1), a1 = Math.max(l0, l1), b0 = Math.min(d0, d1), b1 = Math.max(d0, d1);
      if (a0 < -Tf || a1 > Tf || b0 < wt || b1 > back) return false;
      for (let i = 0; i < occ.length; i++) { const o = occ[i]; if (a1 > o[0] && a0 < o[1] && b1 > o[2] && b0 < o[3]) return false; }
      if (typeof b.clearFloorPoint === "function") {
        // Inset test corners slightly from the room's own inner wall faces (already
        // bounds-checked above) so wall-hugging fixtures (DJ riser, PA stacks, VIP
        // banquettes) aren't falsely rejected by clearFloorPoint's wall margin while
        // still enforcing stair-core, lift, keepRect, and door-aisle avoidance.
        const c0 = Math.max(-Tf + 0.14, a0), c1 = Math.min(Tf - 0.14, a1);
        const d0c = Math.max(wt + 0.14, b0), d1c = Math.min(back - 0.14, b1);
        const pts = [[(c0 + c1) / 2, (d0c + d1c) / 2], [c0, d0c], [c1, d0c], [c0, d1c], [c1, d1c]];
        for (let i = 0; i < pts.length; i++) { const p = W(pts[i][0], pts[i][1]); if (!b.clearFloorPoint(p.x - ox, p.z - oz, 0.1)) return false; }
      }
      return true;
    };
    const collide = function (l0, l1, d0, d1, y1) {
      const a = W(l0, d0), q = W(l1, d1);
      const r = { minX: Math.min(a.x, q.x), maxX: Math.max(a.x, q.x), minZ: Math.min(a.z, q.z), maxZ: Math.max(a.z, q.z), y0: 0, y1: FF + y1 };
      if (CBZ.colliders) { CBZ.colliders.push(r); ROOM.cols.push(r); }
    };
    const seat = function (lat, dep, dLat, dDep, kind, h) {
      if (!CBZ.propRegisterSeat) return null;
      const p = W(lat, dep);
      const rec = CBZ.propRegisterSeat(p.x, FF, p.z, yawFace(dLat, dDep), kind, lot, { cushion: h, floorBelow: 0 });
      if (rec) {
        ROOM.seats++;
        ROOM.seatRecs.all.push(rec);
        if (kind === "booth") ROOM.seatRecs.booth.push(rec);
        else if (kind === "stool") ROOM.seatRecs.stool.push(rec);
      }
      return rec;
    };
    // Keep clear of any already-picked elevator alcove in this shell
    const liftPick = (CBZ.cityLiftPeek && CBZ.cityLiftPeek(b)) || null;
    if (liftPick && liftPick.f && liftPick.V) {
      const lf = liftPick.f, lV = liftPick.V, lLat = liftPick.lat || 0;
      const hl = lV.half + 0.15, depOut = lV.dep + 0.7;
      const corners = [
        [lf.px - lf.nx * wt + lf.tx * (lLat - hl), lf.pz - lf.nz * wt + lf.tz * (lLat - hl)],
        [lf.px - lf.nx * wt + lf.tx * (lLat + hl), lf.pz - lf.nz * wt + lf.tz * (lLat + hl)],
        [lf.px - lf.nx * (wt + depOut) + lf.tx * (lLat - hl), lf.pz - lf.nz * (wt + depOut) + lf.tz * (lLat - hl)],
        [lf.px - lf.nx * (wt + depOut) + lf.tx * (lLat + hl), lf.pz - lf.nz * (wt + depOut) + lf.tz * (lLat + hl)],
      ];
      let minL = Infinity, maxL = -Infinity, minD = Infinity, maxD = -Infinity;
      for (let ci = 0; ci < corners.length; ci++) {
        const lx = corners[ci][0], lz = corners[ci][1];
        const lat = lx * tx + lz * tz, dep = lx * inx + lz * inz + halfIn;
        if (lat < minL) minL = lat; if (lat > maxL) maxL = lat;
        if (dep < minD) minD = dep; if (dep > maxD) maxD = dep;
      }
      take(minL, maxL, minD, maxD);
    }
    // entry lane + fit-out plant/bin inside the door stay clear
    take(-1.3, 1.3, 0, 2.2);

    const group = new THREE.Group();
    group.name = "velvet-club-room";
    group.visible = false;
    const fixtureGroup = new THREE.Group();
    fixtureGroup.name = "velvet-club-fixtures";
    group.add(fixtureGroup);
    const crowdWrap = new THREE.Group();
    crowdWrap.name = "velvet-club-crowd";
    group.add(crowdWrap);

    // ---- THE BAR: the fit-out clads the counter; the back bar and stools are ours
    const C = KIT.counterOf(lot);
    let cFront = back - 3.2;
    let barSpot = null;
    if (C) {
      const cLat = (C.x - ox) * tx + (C.z - oz) * tz, cDep = (C.x - ox) * inx + (C.z - oz) * inz + halfIn;
      const hL = (along ? C.d : C.w) / 2, hD = (along ? C.w : C.d) / 2;
      cFront = cDep - hD;
      take(cLat - hL - 0.3, cLat + hL + 0.3, cFront - 0.2, back);           // counter + staff side
      stampKeepClear(cLat - hL - 0.3, cLat + hL + 0.3, cFront - 0.9, back);
      const bbL = Math.min(2 * Tf - 0.4, 2 * hL + 1.0);
      at(cLat, back, 0, -1);
      backBar(k, bbL, { seed: Math.round(ox * 3 + oz), h: Math.min(2.5, HROOM - 0.3), led: 0xffc48a });
      collide(cLat - bbL / 2, cLat + bbL / 2, back - 0.5, back, 2.4);
      const n = Math.max(2, Math.floor((2 * hL - 0.3) / 0.62));
      for (let i = 0; i < n; i++) {
        const la = cLat - hL + 0.3 + (i + 0.5) * ((2 * hL - 0.6) / n);
        const p = W(la, cFront - 0.42);
        k.frame(p.x, FF, p.z, 0);
        barStool(k, 0, 0, 0.78, { pad: 0x5a1422 });
        seat(la, cFront - 0.42, 0, 1, "stool", 0.78);
      }
      take(cLat - hL, cLat + hL, cFront - 0.9, cFront);
      if (b.vendorSpot) {
        barSpot = { x: b.vendorSpot.x, z: b.vendorSpot.z, face: b.vendorSpot.face != null ? b.vendorSpot.face : yawFace(0, -1) };
      } else {
        const bp = W(cLat, Math.min(back - 0.65, cDep + hD + 0.5));
        barSpot = { x: bp.x, z: bp.z, face: yawFace(0, -1) };
      }
    } else if (b.vendorSpot) {
      barSpot = { x: b.vendorSpot.x, z: b.vendorSpot.z, face: b.vendorSpot.face != null ? b.vendorSpot.face : yawFace(0, -1) };
    }

    // ---- THE DANCE FLOOR (animated LED tiles + moving heads + spinning ball) ---
    const s = h01(lot.cx, lot.cz, "clubdj") < 0.5 ? -1 : 1;
    const dfH = Math.min(2.4, Tf - 2.3, (cFront - 1.2 - 2.6) / 2);
    let dfD = 0, dfInfo = null;
    if (dfH >= 1.2) {
      dfD = Math.max(2.6 + dfH, Math.min(halfIn, cFront - 1.4 - dfH));
      const dfL = -s * 0.4;                                                  // shifted off the DJ wall
      if (free(dfL - dfH, dfL + dfH, dfD - dfH, dfD + dfH)) {
        take(dfL - dfH, dfL + dfH, dfD - dfH, dfD + dfH);
        stampKeepClear(dfL - dfH, dfL + dfH, dfD - dfH, dfD + dfH);
        const dfCenter = at(dfL, dfD, 0, -1);
        const dfYaw = yawFace(0, -1);
        const S2 = dfH * 2, n = Math.max(4, Math.round(S2 / 0.6)), t = S2 / n;
        k.box(0, 0.04, 0, S2, 0.08, S2, 0x121216, "gloss");                 // static dark riser
        for (const e of [-1, 1]) {                                          // aluminium nosing
          k.box(e * dfH, 0.045, 0, 0.03, 0.09, S2 + 0.03, 0xb4b8bd, "metal");
          k.box(0, 0.045, e * dfH, S2 + 0.03, 0.09, 0.03, 0xb4b8bd, "metal");
        }
        // Dedicated dance-floor FX group matching at(dfL, dfD, 0, -1)
        const dfGroup = new THREE.Group();
        dfGroup.name = "velvet-dancefloor-fx";
        dfGroup.position.set(dfCenter.x, FF, dfCenter.z);
        dfGroup.rotation.y = dfYaw;
        fixtureGroup.add(dfGroup);

        // Animated LED dance floor tiles: own InstancedMesh + own local MeshBasicMaterial
        const tileGeo = trackGeo(new THREE.BoxGeometry(t - 0.032, 0.006, t - 0.032));
        const tileMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
        const tileN = n * n;
        const tiles = new THREE.InstancedMesh(tileGeo, tileMat, tileN);
        tiles.name = "velvet-led-tiles";
        const tM = new THREE.Matrix4();
        let ti = 0;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          const x = -dfH + (i + 0.5) * t, z = -dfH + (j + 0.5) * t;
          tM.makeTranslation(x, 0.082, z);
          tiles.setMatrixAt(ti, tM);
          tiles.setColorAt(ti, _ledCol.setHex(0x281040));
          ti++;
        }
        tiles.instanceMatrix.needsUpdate = true;
        if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
        dfGroup.add(tiles);
        ROOM.ledTiles = { mesh: tiles, n: n, count: tileN, djSide: s };
        ROOM.dfCenter = dfCenter;
        ROOM.dfRadius = dfH;
        ROOM.dfTopY = FF + 0.085;
        dfInfo = { dfL: dfL, dfD: dfD, dfH: dfH, dfCenter: dfCenter, dfYaw: dfYaw, S2: S2, n: n };

        // THE TRUSS: a square box truss on four drop rods (static kit), with
        // animated pan/tilt moving heads + volumetric cones + spinning mirror ball.
        // Adapts cleanly to standard 3.2 m club storeys (HROOM ≈ 2.79 m) as well
        // as taller 4.6 m shells so Downtown's Velvet Club always gets its full rig.
        const lowCeil = HROOM < 3.1;
        const tw = lowCeil ? 0.16 : 0.29;
        const tY = Math.min(HROOM - (lowCeil ? 0.18 : 0.45), 3.4);
        const tH = dfH + 0.2;
        if (tY > 2.15) {
          for (const e of [-1, 1]) for (const side of [0, 1]) {
            for (const cy of [-tw / 2, tw / 2]) for (const cz of [-tw / 2, tw / 2]) {
              if (side === 0) k.cyl(e * tH + cz, tY + cy, 0, 0.016, 0.016, 2 * tH + tw, 0xc9ced4, "metal", Math.PI / 2, 0, 0, 6);
              else k.cyl(0, tY + cy, e * tH + cz, 0.016, 0.016, 2 * tH + tw, 0xc9ced4, "metal", 0, 0, Math.PI / 2, 6);
            }
            const segs = Math.max(4, Math.round((2 * tH) / Math.max(0.24, tw)));
            for (let q = 0; q < segs; q++) {                                 // zig-zag lacing on the two sides
              const u = -tH + (q + 0.5) * (2 * tH / segs), a = (q % 2 ? 1 : -1) * 0.78;
              for (const cz of [-tw / 2, tw / 2]) {
                if (side === 0) k.cyl(e * tH + cz, tY, u, 0.007, 0.007, tw * 1.41, 0xc9ced4, "metal", a, 0, 0, 4);
                else k.cyl(u, tY, e * tH + cz, 0.007, 0.007, tw * 1.41, 0xc9ced4, "metal", 0, 0, a, 4);
              }
            }
          }
          const rodLen = Math.max(0.04, HROOM - tY);
          for (const ex of [-1, 1]) for (const ez of [-1, 1]) k.cyl(ex * tH, tY + rodLen / 2, ez * tH, 0.012, 0.012, rodLen, 0x6a6e74, "metal", 0, 0, 0, 6);

          // 4 animated moving-head spotlights with local materials + volumetric beams
          const heads = [[-1, 0], [1, 0], [0, -1], [0, 1]];
          const yb = tY - tw / 2;
          const phone = isPhone();
          const yokeH = lowCeil ? 0.16 : 0.22;
          const headH = lowCeil ? 0.19 : 0.24;
          const panDrop = lowCeil ? 0.055 : 0.065;
          const tiltDrop = lowCeil ? 0.135 : 0.175;
          const lensY = -(headH / 2 + 0.004);
          const apexY = yb - panDrop - tiltDrop + lensY;
          const yokeGeo = trackGeo(new THREE.BoxGeometry(0.03, yokeH, 0.08));
          const headGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.095, headH, 10));
          const lensGeo = trackGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.014, 10));
          const beamR = Math.min(lowCeil ? 0.56 : 0.70, dfH * 0.32);
          const beamLen = Math.min(2.5, Math.max(0.95, (apexY - 0.24 - beamR * 0.62) / 0.97));
          const beamGeo = trackGeo(new THREE.ConeGeometry(beamR, beamLen, 12, 1, true));
          beamGeo.translate(0, -beamLen / 2, 0);                            // apex at 0, flares down -Y
          const headBodyMat = trackMat(new THREE.MeshPhongMaterial({ color: 0x1a1b1e, specular: 0x444444, shininess: 40 }));

          for (let i = 0; i < heads.length; i++) {
            const h = heads[i], hx = h[0] * tH, hz = h[1] * tH;
            k.box(hx, yb - 0.03, hz, 0.22, 0.05, 0.18, 0x1a1b1e, "gloss");  // static ceiling mount
            const panPivot = new THREE.Group();
            panPivot.name = "velvet-head-pan-" + i;
            panPivot.position.set(hx, yb - panDrop, hz);
            const basePan = Math.atan2(-hx, -hz);                           // local +Z aims toward center
            panPivot.rotation.y = basePan;
            for (const e of [-1, 1]) {
              const arm = new THREE.Mesh(yokeGeo, headBodyMat);
              arm.position.set(e * 0.10, -yokeH / 2, 0);
              panPivot.add(arm);
            }
            const tiltPivot = new THREE.Group();
            tiltPivot.position.set(0, -tiltDrop, 0);
            tiltPivot.rotation.x = -0.52;                                   // tilt inward onto floor
            panPivot.add(tiltPivot);
            tiltPivot.add(new THREE.Mesh(headGeo, headBodyMat));
            const lensMat = trackMat(new THREE.MeshBasicMaterial({ color: CLUB_HEAD_COLS[i] }));
            const lensMesh = new THREE.Mesh(lensGeo, lensMat);
            lensMesh.position.set(0, lensY, 0);
            tiltPivot.add(lensMesh);
            let beamMat = null;
            if (!phone || i < 2) {
              beamMat = trackMat(new THREE.MeshBasicMaterial({
                color: CLUB_HEAD_COLS[i], transparent: true, opacity: 0.14,
                blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
              }));
              const beamMesh = new THREE.Mesh(beamGeo, beamMat);
              beamMesh.position.set(0, lensY - 0.002, 0);
              beamMesh.name = "velvet-beam-" + i;
              tiltPivot.add(beamMesh);
            }
            dfGroup.add(panPivot);
            ROOM.heads.push({ panPivot: panPivot, tiltPivot: tiltPivot, basePan: basePan, lensMat: lensMat, beamMat: beamMat, baseHex: CLUB_HEAD_COLS[i], idx: i });
          }

          // Hanging chain (static) + spinning faceted mirror ball (local material)
          const ballR = lowCeil ? 0.19 : 0.22;
          const ballY = lowCeil ? Math.min(tY - 0.16, HROOM - ballR - 0.14) : (tY - 0.46);
          const chainTop = HROOM, chainBot = Math.min(chainTop - 0.04, ballY + ballR * 0.9);
          k.cyl(0, (chainTop + chainBot) / 2, 0, 0.004, 0.004, Math.max(0.04, chainTop - chainBot), 0x9aa0a6, "metal", 0, 0, 0, 4);
          const ballGeo = trackGeo(new THREE.IcosahedronGeometry(ballR, 2));
          ballGeo.computeVertexNormals();
          const ballMat = trackMat(new THREE.MeshPhongMaterial({
            color: 0xe6ecf4, specular: 0xffffff, shininess: 140,
            emissive: 0x2a1444, emissiveIntensity: 0.45, flatShading: true,
          }));
          const ballMesh = new THREE.Mesh(ballGeo, ballMat);
          ballMesh.name = "velvet-mirror-ball";
          ballMesh.position.set(0, ballY, 0);
          dfGroup.add(ballMesh);
          ROOM.ball = ballMesh;

          // Rotating disco speckle halo hovering inside the dance floor canopy
          const spN = phone ? 10 : 20;
          const spGeo = trackGeo(new THREE.OctahedronGeometry(0.036, 0));
          const spMat = trackMat(new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 0.7,
            blending: THREE.AdditiveBlending, depthWrite: false,
          }));
          const spMesh = new THREE.InstancedMesh(spGeo, spMat, spN);
          spMesh.name = "velvet-disco-speckles";
          const spM = new THREE.Matrix4();
          const spRMax = Math.max(0.7, Math.min(dfH * 0.90, Tf - 0.5));
          const spYMin = lowCeil ? 0.85 : 0.95;
          const spYMax = Math.max(spYMin + 0.35, Math.min(yb - 0.22, HROOM - 0.32));
          for (let i = 0; i < spN; i++) {
            const ang = (i / spN) * Math.PI * 2 + h01(lot.cx + i, lot.cz, "spang") * 0.3;
            const rad = spRMax * (0.52 + 0.46 * h01(lot.cx, lot.cz + i, "sprad"));
            const sy = spYMin + (spYMax - spYMin) * h01(lot.cx + i * 2, lot.cz - i, "spy");
            spM.makeTranslation(Math.cos(ang) * rad, sy, Math.sin(ang) * rad);
            spMesh.setMatrixAt(i, spM);
            spMesh.setColorAt(i, _ledCol.setHex(i % 3 === 0 ? 0xffffff : CLUB_ACCENT_COLS[i & 3]));
          }
          spMesh.instanceMatrix.needsUpdate = true;
          if (spMesh.instanceColor) spMesh.instanceColor.needsUpdate = true;
          dfGroup.add(spMesh);
          ROOM.speckles = { mesh: spMesh, mat: spMat };

          // Overhead truss strobe accent bar (clear of mirror ball) + neon PointLight
          const stGeo = trackGeo(new THREE.BoxGeometry(Math.min(1.4, S2 * 0.32), 0.032, 0.052));
          const stMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xc878ff }));
          const stMesh = new THREE.Mesh(stGeo, stMat);
          stMesh.position.set(0, yb - 0.022, Math.max(0.55, tH - 0.22));
          dfGroup.add(stMesh);
          ROOM.strobeMat = stMat;
          if (!phone) {
            const pl = new THREE.PointLight(0xe838a8, 1.35, Math.max(9.5, S2 * 2.5), 1.6);
            pl.position.set(0, Math.max(2.05, ballY - ballR - 0.12), 0);
            dfGroup.add(pl);
            ROOM.accentLight = pl;
          }
        }
      }
    }

    // ---- THE DJ RISER + PA -----------------------------------------------------
    const djLat = s * (Tf - 0.75), djDep = dfD || Math.max(3.5, cFront - 2.5);
    let djInfo = null;
    if (free(djLat - 0.75, djLat + 0.75, djDep - 1.6, djDep + 1.6)) {
      take(djLat - 0.75, djLat + 0.75, djDep - 1.6, djDep + 1.6);
      stampKeepClear(djLat - 0.75, djLat + 0.75, djDep - 1.6, djDep + 1.6);
      at(djLat, djDep, -s, 0);                                               // faces the floor
      k.box(0, 0.15, 0, 2.0, 0.3, 1.4, 0x141416, "gloss");                    // riser
      k.box(0, 0.62, 0.36, 1.9, 0.64, 0.08, 0x1c1c20, "gloss");              // fascia
      k.box(0, 0.36, 0.405, 1.86, 0.012, 0.008, 0x8a4fff, "glow");            // LED strip in the fascia reveal
      k.box(0, 0.96, 0.2, 1.9, 0.04, 0.46, 0x222226, "gloss");               // desk
      for (const e of [-0.52, 0.52]) {                                        // two decks
        k.box(e, 1.0, 0.18, 0.34, 0.05, 0.4, 0x151517, "gloss");
        k.cyl(e, 1.03, 0.22, 0.11, 0.11, 0.012, 0x3a3c40, "metal", 0, 0, 0, 20);
        k.torus(e, 1.037, 0.22, 0.11, 0.004, 0x39d0ff, "glow", Math.PI / 2, 0, 0, null, 20);
        k.box(e, 1.03, 0.04, 0.12, 0.004, 0.07, 0x2e4a66, "glow");           // deck screen
      }
      k.box(0, 1.01, 0.18, 0.3, 0.07, 0.38, 0x151517, "gloss");              // mixer
      for (let i = 0; i < 4; i++) k.box(-0.1 + i * 0.066, 1.05, 0.26, 0.01, 0.012, 0.07, 0xc9ced4, "metal");   // faders
      k.box(0, 1.1, -0.02, 0.26, 0.2, 0.03, 0x2a2c30, "metal", -0.3);        // laptop stand + lid
      k.box(0, 1.1, -0.005, 0.24, 0.16, 0.004, 0x3a5a7a, "glow", -0.3);
      for (const e of [-0.85, 0.85]) {                                        // monitor speakers on the desk ends
        k.box(e, 1.16, 0.1, 0.18, 0.28, 0.2, 0x151517, "gloss");
        k.cyl(e, 1.12, 0.205, 0.06, 0.06, 0.01, 0x2a2c30, "metal", Math.PI / 2, 0, 0, 12);
      }
      // Collide the front console/fascia so players cannot walk through the decks,
      // leaving clean standing space behind the mixer on the 0.30 m riser for the DJ.
      collide(djLat - s * 0.45, djLat + s * 0.08, djDep - 0.98, djDep + 0.98, 1.1);
      const djStand = W(djLat + s * 0.38, djDep);
      djInfo = { x: djStand.x, z: djStand.z, face: yawFace(-s, 0), floorY: FF + 0.30 };
      ROOM.djPos = djStand;
      ROOM.djFace = djInfo.face;
      for (const e of [-1.35, 1.35]) {                                       // PA stacks either side of the riser
        const sub = W(djLat, djDep + e);
        k.frame(sub.x, FF, sub.z, yawFace(-s, 0));
        k.box(0, 0.3, 0, 0.6, 0.6, 0.6, 0x141416, "gloss");
        k.cyl(0, 0.3, 0.301, 0.22, 0.22, 0.01, 0x2a2c30, "metal", Math.PI / 2, 0, 0, 18);
        k.box(0, 1.05, 0, 0.44, 0.9, 0.44, 0x141416, "gloss");
        for (const y of [0.8, 1.2]) k.cyl(0, y, 0.221, 0.13, 0.13, 0.01, 0x2a2c30, "metal", Math.PI / 2, 0, 0, 16);
        k.box(0, 1.42, 0.221, 0.2, 0.08, 0.01, 0x2a2c30, "metal");
        collide(djLat - 0.3, djLat + 0.3, djDep + e - 0.3, djDep + e + 0.3, 1.5);
      }
    }

    // ---- VIP BANQUETTES along the other wall ------------------------------------
    const vs = -s, bLat = vs * (Tf - 0.36);
    for (let d = 2.8; d + 1.0 < cFront - 0.4; d += 2.5) {
      if (!free(vs * (Tf - 0.02), vs * (Tf - 1.9), d - 1.0, d + 1.0)) continue;
      take(vs * (Tf - 0.02), vs * (Tf - 1.9), d - 1.0, d + 1.0);
      stampKeepClear(vs * (Tf - 0.02), vs * (Tf - 1.9), d - 1.0, d + 1.0);
      at(bLat, d, -vs, 0);                                                  // faces the room
      k.box(0, 0.19, 0, 1.9, 0.38, 0.62, 0x1c1418);                          // plinth
      k.box(0, 0.41, 0.03, 1.86, 0.06, 0.58, 0x6a1622);                      // seat cushion (top 0.44)
      k.box(0, 0.72, -0.26, 1.9, 0.62, 0.14, 0x5a121c);                       // tall back
      for (let i = 0; i < 6; i++) for (let r = 0; r < 2; r++)                // buttoned tufting
        k.box(-0.8 + i * 0.32, 0.6 + r * 0.22, -0.188, 0.022, 0.022, 0.006, 0x3a0a12, "solid", 0, 0, 0.785);
      k.box(0, 1.05, -0.26, 1.96, 0.04, 0.18, 0xb08a4a, "metal");            // brass capping
      for (const e of [-1, 1]) k.box(e * 0.97, 0.34, 0, 0.06, 0.68, 0.62, 0x1c1418);   // end arms
      for (const e of [-0.45, 0.45]) seat(bLat - vs * 0.03, d + e, -vs, 0, "booth", 0.44);
      // the round table in front: pedestal, disc top, ice bucket + a bottle
      k.cyl(0, 0.02, 0.75, 0.22, 0.24, 0.04, 0x1a1a1c, "metal", 0, 0, 0, 16);
      k.cyl(0, 0.3, 0.75, 0.035, 0.035, 0.56, 0xb08a4a, "metal", 0, 0, 0, 10);
      k.cyl(0, 0.6, 0.75, 0.36, 0.36, 0.03, 0x121214, "gloss", 0, 0, 0, 22);
      k.cyl(0.08, 0.7, 0.72, 0.09, 0.07, 0.17, 0xc9ced4, "metal", 0, 0, 0, 14);
      k.cyl(0.08, 0.78, 0.72, 0.03, 0.035, 0.26, 0x1f4a2a, "gloss", 0.18, 0, 0, 8);
      for (const e of [-0.14, -0.22]) k.cyl(e, 0.66, 0.84, 0.03, 0.022, 0.1, 0xdcecf2, "glass", 0, 0, 0, 8);
      collide(bLat - vs * 0.5, bLat - vs * 1.0, d - 0.25, d + 0.25, 0.62);
    }

    // ---- INNER SECURITY GUARD post near VIP / entry ----------------------------
    let secSpot = null;
    const secCands = [
      [vs * Math.max(1.55, Tf - 1.15), 1.95, -vs, -0.5],
      [s * Math.max(1.55, Tf - 1.15), 1.95, -s, -0.5],
      [vs * Math.max(1.4, Tf - 1.0), 2.35, -vs, -0.6],
    ];
    for (let si = 0; si < secCands.length; si++) {
      const sc = secCands[si];
      if (!free(sc[0] - 0.35, sc[0] + 0.35, sc[1] - 0.35, sc[1] + 0.35)) continue;
      take(sc[0] - 0.35, sc[0] + 0.35, sc[1] - 0.35, sc[1] + 0.35);
      const sp = W(sc[0], sc[1]);
      secSpot = { x: sp.x, z: sp.z, face: yawFace(sc[2], sc[3]) };
      break;
    }

    // ---- HIGH-TOP TABLES by the front ------------------------------------------
    for (const e of [-1, 1]) {
      const hl = e * Math.min(Tf - 1.2, 2.6), hd = 3.0;
      if (!free(hl - 0.45, hl + 0.45, hd - 0.45, hd + 0.45)) continue;
      take(hl - 0.45, hl + 0.45, hd - 0.45, hd + 0.45);
      at(hl, hd, 0, -1);
      k.cyl(0, 0.015, 0, 0.24, 0.26, 0.03, 0x1a1a1c, "metal", 0, 0, 0, 16);
      k.cyl(0, 0.53, 0, 0.03, 0.03, 1.0, 0xc9ced4, "metal", 0, 0, 0, 10);
      k.cyl(0, 1.05, 0, 0.32, 0.32, 0.03, 0x121214, "gloss", 0, 0, 0, 20);
      k.cyl(0.08, 1.12, 0.05, 0.03, 0.022, 0.11, 0xdcecf2, "glass", 0, 0, 0, 8);
      collide(hl - 0.25, hl + 0.25, hd - 0.25, hd + 0.25, 1.07);
    }

    k.build(fixtureGroup);
    root.add(group);
    ROOM.group = group;
    ROOM.fixtureGroup = fixtureGroup;
    ROOM.crowdWrap = crowdWrap;
    ROOM.bounds = roomBounds(b, ox, oz);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    // Track fixtureGroup (every real fixture mesh, LED tile, beam, mirror ball)
    // while keeping crowdWrap outside the static box audit's ±1.5 m culling pad.
    if (CBZ.interiorTrackFixture) CBZ.interiorTrackFixture("velvet-club", b, group, { objects: [fixtureGroup] });

    // Initialize frame-0 FX state immediately so instant shots look lit & aimed
    updateLedTiles(0, 0.85);
    updateHeads(0, 0.85);

    // ---- DANCE FLOOR CROWD (GPU-instanced dancers, deterministic layout) -------
    const fallbackDancers = [];
    // two on the corners of the riser on the DJ's side are paid to dance, in costume
    // (posted with the staff below): their places come out of the guests' number
    const stage = !dfInfo ? [] : (isPhone() ? [1] : [1, -1]).map(function (e) { return W(dfInfo.dfL + s * (dfInfo.dfH - 0.34), dfInfo.dfD + e * (dfInfo.dfH - 0.34)); });
    if (dfInfo) {
      const span = Math.max(1.2, 2 * (dfInfo.dfH - 0.30));
      const cols = Math.max(2, Math.min(5, Math.floor(span / 0.76)));
      const rows = Math.max(2, Math.min(5, Math.floor(span / 0.76)));
      const cell = span / cols;
      const phone = isPhone();
      const nightCap = phone ? 8 : (CBZ.deviceClass === "tablet" ? 14 : 22);
      const dayCap = phone ? 4 : (CBZ.deviceClass === "tablet" ? 6 : 8);
      const facePt = djInfo ? { x: djInfo.x, z: djInfo.z } : (barSpot || W(0, back));
      const cands = [];
      for (let ci = 0; ci < cols; ci++) {
        for (let ri = 0; ri < rows; ri++) {
          const baseL = -span / 2 + (ci + 0.5) * cell;
          const baseD = -span / 2 + (ri + 0.5) * cell;
          const jL = (h01(lot.cx + ci * 3.1, lot.cz + ri * 5.7, "djl") - 0.5) * cell * 0.44;
          const jD = (h01(lot.cx + ci * 7.3, lot.cz + ri * 2.9, "djd") - 0.5) * cell * 0.44;
          const lim = dfInfo.dfH - 0.28;
          const lOff = Math.max(-lim, Math.min(lim, baseL + jL));
          const dOff = Math.max(-lim, Math.min(lim, baseD + jD));
          const wp = W(dfInfo.dfL + lOff, dfInfo.dfD + dOff);
          const dCenter = Math.hypot(lOff, dOff) / Math.max(0.5, dfInfo.dfH);
          const baseYaw = Math.atan2(facePt.x - wp.x, facePt.z - wp.z);
          const spread = (h01(wp.x, wp.z, "dyaw") - 0.5) * 1.05;
          const social = h01(wp.x, wp.z, "dsoc") < 0.2 ? ((ci & 1 ? 1 : -1) * 0.75) : 0;
          const skin = hpick(CLUB_SKINS, wp.x, wp.z, "dskin");
          const shirt = hpick(CLUB_SHIRTS, wp.x, wp.z, "dshirt");
          cands.push({
            x: wp.x, y: FF + 0.085, z: wp.z, yaw: baseYaw + spread + social,
            clip: h01(wp.x, wp.z, "dclip") < 0.55 ? "dance" : "danceB",
            phase: h01(wp.x, wp.z, "dph"),
            rate: CLUB_DANCE_RATE * (0.96 + h01(wp.x, wp.z, "drate") * 0.08),
            prio: h01(wp.x, wp.z, "dprio") * 0.65 + dCenter * 0.35,
            build: h01(wp.x, wp.z, "dbld") < 0.54 ? "f" : "m",
            skin: skin, shirt: shirt,
            pants: hpick(CLUB_PANTS, wp.x, wp.z, "dpants"),
            hair: hpick(CLUB_HAIRS, wp.x, wp.z, "dhair"),
            shoes: hpick(CLUB_SHOES, wp.x, wp.z, "dshoe"),
            sleeve: h01(wp.x, wp.z, "dslv") < 0.55 ? skin : shirt,
            look: -1,
          });
        }
      }
      cands.sort(function (a, b2) { return a.prio - b2.prio; });
      const slots = cands.filter(function (c) { return !stage.some(function (q) { return Math.hypot(c.x - q.x, c.z - q.z) < 0.7; }); }).slice(0, Math.max(0, nightCap - stage.length));
      const CG = CBZ.crowdGPU;
      const gpuOk = !!(CBZ.crowds && CG && CG.look && (!CG.ok || CG.ok()));
      if (gpuOk && slots.length) {
        for (let i = 0; i < slots.length; i++) {
          const sl = slots[i];
          sl.look = CG.look({
            build: sl.build, skin: sl.skin, shirt: sl.shirt, pants: sl.pants,
            hair: sl.hair, shoes: sl.shoes, sleeve: sl.sleeve,
          });
        }
        ROOM.dancerSlots = slots;
        ROOM.dancerNightN = slots.length;
        ROOM.dancerDayN = Math.min(slots.length, dayCap);
        ROOM.dancerRows = new Array(slots.length).fill(-1);
        ROOM.dancerRowToSlot.clear();
        ROOM.dancerShown = 0;
        ROOM.crowdG = CBZ.crowds.group({
          name: "velvet-club", kind: "club", place: "The Velvet Club", who: "clubgoers",
          parent: crowdWrap, mode: "city", cap: slots.length + 4, maxDraw: 60,
          aff: { id: "club:velvet", name: "clubgoers" },
          onLife: function (r) {
            const idx = ROOM.dancerRowToSlot.get(r);
            if (idx != null) { ROOM.dancerRows[idx] = -1; ROOM.dancerRowToSlot.delete(r); }
          },
        });
        if (ROOM.crowdG) {
          ROOM.crowdG.show(false);
          syncDancers(true);
        }
      } else {
        // Graceful fallback without GPU crowds: a small crew of real cityStaffPost dancers
        const fbN = Math.min(phone ? 2 : 3, slots.length);
        for (let i = 0; i < fbN; i++) fallbackDancers.push(slots[i]);
      }
    }

    // ---- REAL CLUB STAFF & SEATED PATRONS (venue "club") -----------------------
    let staffN = 0;
    if (CBZ.cityStaffPost) {
      if (CBZ.cityStaffVenue) CBZ.cityStaffVenue("club", { stations: 0, note: "Velvet Club DJ, bartender, inner security, VIP & bar patrons" });
      const key = Math.round(lot.cx) + "_" + Math.round(lot.cz);
      const addStaff = function (spec) {
        if (CBZ.cityStaffPost(spec)) staffN++;
      };
      if (djInfo) {
        addStaff({
          venue: "club", id: "club:" + key + ":dj", job: "dj", archetype: "professional",
          x: djInfo.x, z: djInfo.z, face: djInfo.face, pose: "dj",
          opts: { floorY: djInfo.floorY, wealth: 0.68, outfit: 0x161620, aggr: 0.12 },
        });
      }
      if (barSpot) {
        // Adopt peds.js's daytime bar vendor when live (zero doubling up), and
        // mint a night bartender when postVendor closes shop after dark.
        addStaff({
          venue: "club", id: "club:" + key + ":bartender", job: "bartender", archetype: "merchant",
          x: barSpot.x, z: barSpot.z, face: barSpot.face, pose: "table",
          adopt: function () { return (b.vendor && !b.vendor.dead) ? b.vendor : null; },
          alive: function (postRec) { return !(postRec.ped && !postRec.adopted && b.vendor && !b.vendor.dead && b.vendor !== postRec.ped); },
          opts: { wealth: 0.44, outfit: 0x1a1418, aggr: 0.15 },
        });
      }
      stage.forEach(function (q, i) {
        addStaff({
          venue: "club", id: "club:" + key + ":stage:" + i, job: "dancer", archetype: "dancer",
          x: q.x, z: q.z, face: yawFace(-s, 0), pose: i ? "danceB" : "dance", alive: clubIsNight,
          opts: { floorY: FF + 0.085, wealth: 0.4, aggr: 0.05, gender: i ? "m" : "f" },
        });
      });
      if (secSpot) {
        addStaff({
          venue: "club", id: "club:" + key + ":security", job: "club security", archetype: "merchant",
          x: secSpot.x, z: secSpot.z, face: secSpot.face, pose: "foldarms",
          opts: { wealth: 0.55, outfit: 0x12141a, aggr: 0.45, hp: 180, armed: true, weapon: "Pistol" },
        });
      }
      // VIP booth patrons (spread across booths while leaving open seats for the player)
      const booths = ROOM.seatRecs.booth;
      const maxBooth = isPhone() ? 2 : Math.min(4, Math.max(0, booths.length > 2 ? booths.length - 1 : booths.length));
      const boothOrder = [];
      for (let i = 0; i < booths.length; i += 2) boothOrder.push(i);
      for (let i = 1; i < booths.length; i += 2) boothOrder.push(i);
      for (let i = 0; i < Math.min(maxBooth, boothOrder.length); i++) {
        const rec = booths[boothOrder[i]];
        addStaff({
          venue: "club", id: "club:" + key + ":vip:" + i, job: "vip patron", archetype: "professional",
          x: rec.x, z: rec.z, face: rec.face, seat: rec,
          opts: { wealth: 0.78, outfit: hpick(CLUB_SHIRTS, rec.x, rec.z, "vipo"), aggr: 0.1 },
        });
      }
      // Bar stool patrons (spaced apart so open stools remain for the player)
      const stools = ROOM.seatRecs.stool;
      const maxStool = isPhone() ? 1 : Math.min(2, Math.max(0, stools.length - 1));
      for (let i = 0; i < maxStool; i++) {
        const si = stools.length >= 3 ? Math.min(stools.length - 1, i * 2) : i;
        const rec = stools[si];
        if (!rec) continue;
        addStaff({
          venue: "club", id: "club:" + key + ":bar:" + i, job: "patron", archetype: "worker",
          x: rec.x, z: rec.z, face: rec.face, seat: rec,
          opts: { wealth: 0.52, outfit: hpick(CLUB_SHIRTS, rec.x, rec.z, "baro"), aggr: 0.1 },
        });
      }
      // Fallback live dancers only if GPU crowds were unavailable
      for (let i = 0; i < fallbackDancers.length; i++) {
        const sl = fallbackDancers[i];
        addStaff({
          venue: "club", id: "club:" + key + ":dancer:" + i, job: "clubgoer", archetype: "resident",
          x: sl.x, z: sl.z, face: sl.yaw, pose: sl.clip,
          opts: { floorY: sl.y, wealth: 0.56, outfit: sl.shirt, aggr: 0.1 },
        });
      }
      if (CBZ.cityStaffStations) CBZ.cityStaffStations("club", staffN);
    }
    ROOM.staffCount = staffN;

    let meshes = 0, verts = 0;
    fixtureGroup.traverse(function (o) {
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
        meshes++;
        verts += o.geometry.attributes.position.count;
      }
    });
    ROOM.stats = {
      meshes: meshes, verts: verts, seats: ROOM.seats, danceFloor: !!dfInfo,
      ledTiles: ROOM.ledTiles ? ROOM.ledTiles.count : 0,
      heads: ROOM.heads.length, ball: !!ROOM.ball,
      dancerCap: ROOM.dancerSlots.length, staff: staffN,
    };
    return true;
  }

  function isClubDown(lot) {
    const b = lot && lot.building;
    const g0 = b && b.group;
    const rb = g0 && g0.userData && g0.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(lot, b)) return true;
      if (rb && rb !== b && CBZ.isBuildingDown(lot, rb)) return true;
    }
    if (lot && lot.demolished) return true;
    if (b && (b._tornDown || b.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    if (g0 && !g0.visible && !g0._cbzFarcullHid) return true;
    return false;
  }
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    if (!ROOM.built) return;
    const arena = CBZ.city && CBZ.city.arena;
    const cl = arena && arena.clubLot;
    if (!cl) return;
    const cb = cl.building;
    const same = (lot && cl === lot) || (cb && ((b && Math.abs((cb.ox || cl.cx || 0) - (b.ox || 0)) < 0.05 && Math.abs((cb.oz || cl.cz || 0) - (b.oz || 0)) < 0.05) ||
      (realB && Math.abs((cb.ox || cl.cx || 0) - (realB.ox || 0)) < 0.05 && Math.abs((cb.oz || cl.cz || 0) - (realB.oz || 0)) < 0.05)));
    if (same || isClubDown(cl)) disposeRoom();
  });

  CBZ.onUpdate(36.1, function (dt) {
    if (!g || g.mode !== "city") {
      if (ROOM.group) ROOM.group.visible = false;
      if (ROOM.crowdG) ROOM.crowdG.show(false);
      stopClubBeat();
      return;
    }
    if (g.state && g.state !== "playing") {
      stopClubBeat();
      return;
    }
    const arena = CBZ.city && CBZ.city.arena;
    if (!arena) return;
    if (ROOM.built && ROOM.built !== arena) disposeRoom();
    const P = CBZ.player; if (!P || !P.pos) return;
    const lot = arena.clubLot;
    if (!lot || !lot.building || !lot.building.club) return;
    if (isClubDown(lot)) {
      if (ROOM.built) disposeRoom();
      else stopClubBeat();
      return;
    }
    const c = lot.building.club;
    const stepDt = Math.min(0.1, Math.max(0, dt || 0.016));

    if (!ROOM.built) {
      if (P._aircraft || P.driving) {
        stopClubBeat();
        return;
      }
      const dx = P.pos.x - lot.cx, dz = P.pos.z - lot.cz;
      const buildR = isPhone() ? 24 : 110;
      if (dx * dx + dz * dz > buildR * buildR) {
        stopClubBeat();
        return;
      }
      ROOM.built = arena;
      try { buildRoom(lot); } catch (e) { /* the rope still works without the room */ }
    }

    // Only drawn while inside or right at the velvet-rope doorway so the truss
    // never bleeds through opaque side/back facades.
    let inBounds = false, vis = false;
    if (ROOM.group && ROOM.bounds) {
      const B = ROOM.bounds, x = P.pos.x, z = P.pos.z;
      inBounds = x >= B.minX && x <= B.maxX && z >= B.minZ && z <= B.maxZ;
      const atDoor = c.door && dist2(x, z, c.door.x, c.door.z) < 3.6 * 3.6;
      vis = inBounds || atDoor;
      const becameVis = vis && !ROOM.group.visible;
      if (ROOM.group.visible !== vis) ROOM.group.visible = vis;
      if (ROOM.crowdG) ROOM.crowdG.show(vis);
      if (becameVis) syncDancers(false);
    }

    if (vis) tickClubFx(stepDt);
    tickClubBeat(stepDt, P, c, inBounds);
  });
  // EXPORT ONLY (probe/preset): what the room stands
  CBZ.cityClubRoomAudit = function () {
    return ROOM.stats ? Object.assign({
      built: !!ROOM.group, visible: !!(ROOM.group && ROOM.group.visible),
      dancers: ROOM.dancerShown, beatActive: !!BEAT.active,
      boothSeats: ROOM.seatRecs.booth.length, stoolSeats: ROOM.seatRecs.stool.length,
    }, ROOM.stats) : null;
  };
})();
