"use strict";
/* src/battle/step.js — NPC War: SIM STEP: one man's body for one tick.
   Split out of games/battle.html (docs/npcwar/ARCHITECTURE.md). Every
   src/battle file shares ONE script scope: top-level names here are visible
   to the other battle files. Anything that needs the loaded engine runs in
   CBZ.npcwar.onBoot(), in file order, once the armoury is in. */

/* ============================================================ SIM STEP */
/* is there a wall between two bodies this close? Asked five times a second */
function walledOff(m, t) {
  if (m._wallAt > simT && m._wallT === t) return m._wall;
  m._wallAt = simT + 0.2; m._wallT = t;
  const y = m.pos.y + Math.min(1.1, m.losY || 0.6), y2 = t.pos.y + Math.min(1.1, t.losY || 0.9);
  return m._wall = HOST.segmentBlocked(m.pos.x, y, m.pos.z, t.pos.x, y2, t.pos.z);
}
function stepMan(m, sdt) {
  // a vehicle is its own body, brain and guns (src/battle/vehicles.js)
  if (m.vehicle) { stepVehicle(m, sdt); return; }
  // A RIG THAT SHOWS A ROW OF THE INFANTRY CORE decides nothing and moves
  // nothing: mass.js puts it where its row is, every frame (puppetSync).
  // Only its fall is the page's (killMan: the topple, the ragdoll).
  if (m.puppet && !m.dead) return;
  /* A BODY IN A GORILLA'S HAND IS NOT A MARCHER. systems/ape_combat.js owns
     this man's world transform outright while the flag is up — his position,
     his facing and his rig — exactly the way grapple.js's `heldBy` stands the
     player's own mover down. Everything below (think, locomotion, the fire
     solution) would be fighting it for the same three numbers. The flag is
     cleared by the hold itself, and by apeReset on a restart, so nothing can
     strand a man mid-air. Tested first, above the death branch, because a man
     who dies IN the hand is still in the hand until it lets go. */
  if (m._apeHeld || m._apeFlying) return;
  // AND A BODY AN ELEPHANT THREW is the throw's until it lands (player.js)
  if (m._tossed) { stepTossed(m, sdt); return; }
  if (m.dead) {
    // A SOLVED CORPSE HAS EXACTLY ONE WRITER. quadruped_ragdoll.js owns the
    // group's position and quaternion from the frame the animal died (this
    // page steps it on the sim clock — see the quadRagdollStep call in
    // frame()), and a second author here is precisely the double-write that
    // leaves a body latched half way through its own fall.
    if (m.ragdoll) return;
    // the shared tumble, when the mainland's wildlife.js is loaded and the
    // solver declined this body. Returns false once it has settled.
    if (m.tumble) {
      if (!CBZ.wildlifeDeathStep || !CBZ.wildlifeDeathStep(m, sdt)) m.tumble = false;
      return;
    }
    // the shared fall (systems/bodyfall.js), when no solver took him (death.js)
    if (m.bodyfall) {
      let on = false;
      try { on = CBZ.bodyFall.tick(m, sdt); } catch (e) { on = false; }
      if (!on || CBZ.bodyFall.asleep(m)) { m.bodyfall = false; try { restDead(m); } catch (e) { if (PROBE) console.error("[rest]", e); } }
      return;
    }
    if (m._rest) restStep(m, sdt);
    if (m.dieT > 0 && m.dieT < 1) {
      m.dieT = Math.min(1, m.dieT + sdt * 2.4);
      const k = 1 - (1 - m.dieT) * (1 - m.dieT);
      // A MAN topples over his own facing. A FOUR-LEGGED BODY falls onto its
      // flank, which is a roll about its own long axis — and on a body
      // authored nose-toward-+X that axis is rotation.x under the 'YXZ' order
      // beastDeathPhysics puts the corpse on, NOT rotation.z (which is the
      // model-local PITCH and was sitting every dead animal upright).
      if (m.beast && DEATH_OLD) m.group.rotation.z = m.dieDir * k * 1.45;   // the reverted pose
      else m.group.rotation.x = m.dieDir * k * (m.beast ? 1.45 : (Math.PI / 2 - 0.07));
    }
    return;
  }
  if (m.fled) return;              // off the field; updateMorale splices him out
  if (m._exit) { if (!m.downed) CBZ.npcwar.machines.exitStep(m, sdt); return; }      // climbing out of a hull (hulls.js)
  if (m.you) { stepYou(m, sdt); return; }
  // a man on the ground, wounded: he bleeds, crawls, waits for a mate (ai/squad.js)
  if (m.downed) { downedStep(m, sdt); return; }
  // over a low wall: the vault owns him until his feet are down (ai/squad.js)
  if (m.vault) { stepVault(m, sdt); return; }
  // a drone team's pilot: in cover behind the line, flying (src/battle/drones.js)
  if (m.droneOp && droneOpStep(m, sdt)) return;
  if (simT >= m.thinkAt) think(m, simT);
  if (m.fled) return;
  if (m.supp > 0) m.supp = Math.max(0, m.supp - sdt * SUPP_DECAY);
  armsTick(m, sdt);                      // the magazine, the stoppage (src/battle/fire.js)
  m.cool -= sdt;
  // a man knocked down is not steered: the knockdown owns him (melee.js)
  if (knockedDown(m)) { m.speed = 0; return; }
  // ...nor one with his arms round another man, or on top of him: the hold has his feet
  if (m.fists && !m.beast && CBZ.verbs && CBZ.verbs.engaged && CBZ.verbs.engaged(m)) { m.speed = 0; m.pos.y = HOST.bodyY(m, m.pos.x, m.pos.z); if (m.tgt && !m.routed) stepFists(m, m.tgt, Math.hypot(m.tgt.pos.x - m.pos.x, m.tgt.pos.z - m.pos.z), sdt); return; }

  // ---- THE STRIKE BUBBLE. Inside claw range creature_combat owns the
  // whole beat — approach, facing, windup, the hit, the recover — through
  // the exact seams it published: opts.move walks on THIS map's walls and
  // ground, opts.onHit lands in THIS page's damage funnel. Outside the
  // bubble the beast is just another marcher below.
  if (m.beast) {
    /* A GORILLA MID-SWING IS NOT MARCHING ANYWHERE. Its own hold owns its
       position, its facing and its pitch (systems/ape_combat.js, ticked by
       apeStep above). Without this the branch below falls through the moment
       the man in its hand DIES — `bt.dead` — and the locomotion at the bottom
       of this function walks a spinning silverback across the map while the
       body on its arm stays welded to a hand that is no longer where the
       swing thinks it is. */
    if (CBZ.apeOwns && CBZ.apeOwns(m)) {
      m.resT = (m.resT || 0) - sdt;
      if (m.resT <= 0) { m.resT = 0.25; HOST.resolveCircle(m.pos, m.rad || 0.5, m.pos.y, 1.8); }
      return;
    }
    if (CLASH.down(m, sdt)) return;          // knocked off its feet (beasts.js)
    const bt = m.tgt;
    if (bt && !bt.dead && !bt.fled && !over) {
      const bd = Math.hypot(bt.pos.x - m.pos.x, bt.pos.z - m.pos.z);
      // NOT THROUGH A WALL. Claw range was a plain distance: a lion inside a
      // hangar and three wolves outside it "fought" for 90 s at 2.8 m, noses
      // through the sheet metal, because neither was ever a marcher again
      if (bd < m.reach + 2.6 && !walledOff(m, bt)) {
        beastFight(m, bt, sdt);
        // a striking beast still answers to the walls: the separation pass
        // shoves bodies without asking the world, and this early return
        // used to skip the standing resolve for the whole swing — measured
        // as one gorilla probed inside an arena crate mid-maul
        m.resT = (m.resT || 0) - sdt;
        if (m.resT <= 0) { m.resT = 0.25; HOST.resolveCircle(m.pos, m.rad || 0.5, m.pos.y, 1.8); }
        return;
      }
    } else if (m._atkAnim != null && m._atkAnim >= 0 && CBZ.creatureEndAttack) {
      // the victim died under the swing: cancel it CLEANLY or the strike
      // pose stays latched on a living body forever — measured on the
      // probe as _atkAnim frozen at 0.94 on a gorilla marching victorious
      try { CBZ.creatureEndAttack(m); } catch (e) {}
    }
  }

  // ---- move toward the goal combat_iq (or the march) set. A man is not a
  // pathfinder: when a wall eats his progress he slides ALONG it for a
  // while instead of pressing his face into it — one distance test, no
  // graph, and a column flows around a tower like water instead of queueing
  // against the facade (the shipped city bug this block exists to fix). ----
  const dx = m.target.x - m.pos.x, dz = m.target.z - m.pos.z;
  const d = Math.hypot(dx, dz);
  const tgt0 = m.tgt;
  const tdist = tgt0 && !tgt0.dead
    ? Math.hypot(tgt0.pos.x - m.pos.x, tgt0.pos.z - m.pos.z) : 1e9;
  let spd = 0;
  if (d > (m.slot === "mob" ? 0.3 : 1.1)) {
    const hurtish = m.hp < m.maxHp * 0.45;
    // a wounded man limps AWAY slower than a fresh man walks IN — the old
    // 7.0 fallback outran every pursuer and froze a whole battle behind
    // one unkillable runner. And an army that outnumbers the last few
    // holdouts eight to one smells blood and sprints.
    if (m.beast) {
      // the species' own legs: charge in, lope on the march, and a beaten
      // runner flees just under charge pace — catchable, like the men
      const tn = m.tn;
      spd = m.slot === "fallback" ? tn.chase * 0.92 :
            m.slot === "push" ? tn.chase : tn.march;
      if (m.hunt && tdist < 999) spd = Math.max(spd, tn.chase * 1.08);
      if (m.paceV > 0) spd = m.paceV;                                   // the hunt's own pace (ai/herd.js)
      if (m._bx && m._bx.load > 0) spd /= 1 + m._bx.load * 2.6;         // and what is hanging on it
    } else if (m.cvTask && (spd = convoyManPace(m)) >= 0) {
      // a convoy task's own pace (src/battle/convoyhost.js): a brisk walk to the door
    } else if (m.slot === "mob" && m.mobV > 0) {
      spd = hurtish ? m.mobV * 0.8 : m.mobV;      // the ring round an animal (melee.js mobThink)
    } else if ((spd = tacSpeed(m, hurtish)) >= 0 && m.slot !== "rout") {
      // the squad's paces (ai/squad.js): march, bound, crawl, drag, withdraw
    } else {
      // a ROUTING man runs a shade faster than a pursuer walks in (6.2) and
      // slower than a sweep (7.6-8.0): a broken line gets away from a line
      // that is still fighting, and is run down by one that has won
      spd = m.slot === "rout" ? (hurtish ? 5.4 : 6.6) :
            m.slot === "fallback" ? 5.2 :
            (m.slot === "push" || m.slot === "march" || m.slot === "flank") ? (m.hunt ? 7.6 : 6.2) :
            (m.slot === "cover" || m.slot === "hull" || hurtish) ? 7.0 : 4.6;
      // holding the fire token forty metres out of range is not holding
      // anything: closing to the band is a RUN, whatever the slot says
      if (tdist < 1e9 && tdist > 42 && spd < 6.2) spd = m.hunt ? 7.6 : 6.4;
      // and a mob eight-to-one over the last holdouts does not respect the
      // band at all — it runs them down. This rule is what ENDS a battle.
      if (m.hunt && tdist < 999) spd = Math.max(spd, 8.0);
    }
    // the kit weighs (a plate carrier is 12 kg) and a man winded by a round
    // into his plate walks it off (systems/armour.js, damage.js armourHit)
    if (!m.beast) spd *= (m.kitSpeed || 1) * (m.windedT > 0 ? 0.5 : 1);
    let nx = dx / d, nz = dz / d;
    if (m.detourT > 0) {
      m.detourT -= sdt;
      const sw = m.detourDir || 1;
      const tx = nz * sw, tz = -nx * sw;      // 90 degrees off the blocked line
      nx = tx; nz = tz;
    }
    const ox = m.pos.x, oz = m.pos.z;
    m.pos.x += nx * spd * sdt;
    m.pos.z += nz * spd * sdt;
    HOST.resolveCircle(m.pos, m.rad || 0.5, m.pos.y, 1.8);
    const got = Math.hypot(m.pos.x - ox, m.pos.z - oz);
    const want = spd * sdt;
    if (want > 0.001 && got < want * 0.25 && !m.beast && tryVault(m, nx, nz)) {
      // a low wall: over it, not round it
    } else if (want > 0.001 && got < want * 0.25) {
      m.stuckT = (m.stuckT || 0) + sdt;
      if (PROBE) QUAL.wallSeconds += sdt;      // the wall-running metric, held near zero
      if (m.stuckT > 0.8) {
        m.stuckT = 0;
        m.detourT = 1.5 + ((m.i % 5) * 0.35);
        // along the wall the way he is sliding already: that is the side his goal lies on. (By his number
        // alone half of them turned away from it, every time, and ran to and fro behind one house corner
        // for as long as the fight lasted.) Three times no good: the other way round
        const slide = (m.pos.x - ox) * nz - (m.pos.z - oz) * nx; m._detN = simT - (m._detT || -99) < 9 ? (m._detN || 0) + 1 : 0; m._detT = simT;
        m.detourDir = (Math.abs(slide) > want * 0.02 ? slide > 0 : (m.i & 1)) ? 1 : -1; if (m._detN % 6 > 2) m.detourDir = -m.detourDir;
      }
    } else if (got > want * 0.6 && m.stuckT) m.stuckT = Math.max(0, m.stuckT - sdt * 2);
  } else {
    // STANDING MEN GET RESOLVED TOO. The separation pass and blast shoves
    // move bodies without asking the world, and a man embedded in a crate
    // is invisible to every line of sight — an immortal, and a battle that
    // cannot end. A slow timer keeps the cost of honesty near zero.
    m.resT = (m.resT || 0) - sdt;
    if (m.resT <= 0) {
      m.resT = 0.25;
      HOST.resolveCircle(m.pos, m.rad || 0.5, m.pos.y, 1.8);
    }
  }
  m.speed = spd;
  if (m.windedT > 0) m.windedT -= sdt;
  if (HOST.water) stepDepth(m, sdt);
  m.pos.y = HOST.bodyY(m, m.pos.x, m.pos.z);

  // face the fight when there is one, else the walk
  const tgt = m.tgt;
  if (m.beast) {
    // the animal convention: heading h faces (cos h, sin h), nose on +X.
    // Outside the strike bubble the beast faces its own travel; inside it
    // creature_combat turned the head already.
    if (spd > 0.1 && d > 0.05) {
      const want = Math.atan2(dz, dx);
      let dh = want - m.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      m.heading += dh * Math.min(1, sdt * 6);
      m.faceH = m.heading;
      CBZ.faceAnimalHeading(m, m.heading);
    }
    return;                                    // no rifle on an animal
  }

  /* ---- STANCE. In a fold he works it (down, up to shoot, down to
     reload). In the open a man who has stopped and is pinned or badly hurt
     KNEELS — smaller, and the enemy's rounds pay CROUCH_HIT for it — and
     stands again to move or once the fire comes off him. A running man is
     always up. coverK is what fireShot multiplies a round's hit chance by. */
  if (m.dragging) dragFollow(m);         // a wounded mate on the end of his arm (ai/squad.js)
  m.up = true;
  // a squad's man: posts, the cover cycle, the rush, flat when pinned, the
  // gun's own bipod stance at an open post (ai/squad.js); else THE GUN'S OWN
  // STANCE (src/battle/fire.js): a belt-fed gun or a sniper rifle goes prone
  // on its bipod, a rifleman shooting far takes a knee
  const ws = weaponStance(m, tgt, spd);
  // told to dig in: flat in the grass where he lies, one in four on a knee, up only when that is the one way to a shot
  const dug = m.order && m.order.dig && m.home && spd <= 0.1 && !m.routed && !m.fists && Math.hypot(m.pos.x - m.home.x, m.pos.z - m.home.z) < 18;
  if (dug && m.eyeH0 != null) { const st = m.crouchBlind || (m.i & 3) === 3 ? "crouch" : "prone"; if (m.stance !== st) setStance(m, st); }
  else if (stanceStep(m, spd, sdt)) { /* set */ }
  else if (m.routed || m.fists) { if (m.stance !== "stand") setStance(m, "stand"); }
  else if (m.slot === "hull" && m.hull) m.up = workHull(m, sdt);
  else if (ws) { if (m.stance !== ws) setStance(m, ws); }
  else if (m.stance === "prone") setStance(m, spd > 0.1 ? "stand" : "crouch");
  else if (m.stance === "crouch" || m.stance === "rush") {
    const kneel = holding(m) && !m.crouchBlind;        // a holder rises when only standing has the shot (think.js)
    if (spd > 0.1 || (holding(m) && m.crouchBlind) || (!kneel && (!tgt || tgt.dead || (m.supp < 0.12 && m.hp >= m.maxHp * 0.5)))) setStance(m, "stand");
    else if (m.stance !== "crouch") setStance(m, "crouch");
  } else if (spd <= 0.1 && ((holding(m) && !m.crouchBlind) || (tgt && !tgt.dead && (m.supp > 0.35 || m.hp < m.maxHp * 0.5)))) {
    setStance(m, "crouch");
  }
  if (!m.sqd || !TAC.on || m.routed || m.fists) {
    m.coverK = m.stance === "crouch" ? CROUCH_HIT
      : (m.slot === "hull" && m.hull && m.up) ? HULL_UP_HIT : 1;
  }

  const engaged = tgt && !tgt.dead && m.sees;
  if (!engaged && spd > 0.1) {
    const want = Math.atan2(dx, dz);
    let dy = want - m.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    m.yaw += dy * Math.min(1, sdt * 7);
    m.group.rotation.y = m.yaw;
  } else if (!engaged && spd <= 0.1 && holding(m)) {
    /* A HELD LINE FACES THE ENEMY. A holder who stepped back onto his mark
       stopped facing the way he walked: measured on the snow, the whole line
       knelt with its back to the attack (yaw 180 deg off) and the brain's
       200 deg field of view never let it pick a mark. Turn to the enemy's
       centre of mass while waiting. */
    const C = teamCOM[m.team === "red" ? "blue" : "red"];
    if (C) {
      let dy = Math.atan2(C.x - m.pos.x, C.z - m.pos.z) - m.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      m.yaw += dy * Math.min(1, sdt * 3);
      m.group.rotation.y = m.yaw;
    }
  }

  // ---- the trigger ----
  if (m.routed) return;                  // a broken man is not fighting
  if (!tgt || tgt.dead || tgt.fled || tgt.downed || m.reloadT > 0 || m.dragging) return;
  const dist = Math.hypot(tgt.pos.x - m.pos.x, tgt.pos.z - m.pos.z);
  if (m.fists) { stepFists(m, tgt, dist, sdt); return; }   // src/battle/melee.js
  // ducked in cover under heavy fire: rounds over the top, unaimed (ai/squad.js)
  if (m.blind && !m.up) { blindFire(m, sdt); return; }
  // the squad's slot gate (ai/squad.js): false = not on this slot, true = yes
  // whatever the slot says (an animal coming in), null = the gun's own rule
  const may = tacMayFire(m, dist);
  if (may === false) return;
  m._tacMay = may;
  if (m.launcher) { armsLauncher(m, tgt, dist); return; }   // src/battle/fire.js
  armsTrigger(m, tgt, dist, sdt);        // how he uses the gun: src/battle/fire.js
}
