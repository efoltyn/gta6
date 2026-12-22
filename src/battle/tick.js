"use strict";
/* src/battle/tick.js — THE SIM, ONE STEP: what every host runs.
   Lifted out of loop.js's frame() (docs/npcwar/ARCHITECTURE.md §8): the
   sub-step every body, squad, round, hull and tier takes (simSubStep), and
   the per-frame pose pass that puts the sim on the rigs (animFrame). NPC
   War's frame() calls both, exactly where the code used to sit. Gang City
   (src/city/army.js, through core/realm.js) calls the same two functions
   from its own frame, so one sim runs on two hosts. Nothing here touches
   the DOM, the war room, the camera or the clock dial.
   Every src/battle file shares ONE script scope. */

/* one sub-step of the battle (the caller advanced simT and the clocks) */
function simSubStep(sdt) {
  if (simT - gridAt > 0.35) rebuildGrid();
  if (simT - comAt > 0.6) updateCOM();
  // the field is re-solved on a slow, STAGGERED tick: two solves in the
  // same sub-step is a visible hitch on a big battle and buys nothing
  if (NAV.on) {
    if (simT - NAV.at.red > 1.4) navSolve("red");
    else if (simT - NAV.at.blue > 1.4) navSolve("blue");
  }
  physPre(sdt);                         // how fast every body was going (src/battle/physics.js)
  tacticsStep(sdt);                    // the squads decide; grenades fly (ai/squad.js)
  convoyStep(sdt);                     // the columns drive (src/battle/convoyhost.js, systems/convoy.js)
  for (let i = 0; i < men.length; i++) stepMan(men[i], sdt);
  if (DRONES.list.length) droneTick(sdt);   // drones in packs, tubes and racks (src/battle/drones.js)
  if (MASS.on) MASS.step(sdt);          // the MID and FAR tiers (src/battle/mass.js)
  // the struck slide on their own momentum; hulls drive over what lies in their path
  if (PHYS.knock.length) stepKnock(sdt);
  physMid(sdt);
  if (PHYS.hulls.length) physPost(sdt);
  /* THE HOLD AND EVERYTHING IN THE AIR. This has to be its own call and
     not a seam inside beastFight: the strike bubble above only runs while
     the gorilla has a LIVING target inside reach, and a man being swung
     around by the ankle is usually dead before the second revolution —
     the moment his corpse stopped qualifying, the swing would freeze
     mid-air with him welded to a fist. Driven here, on the sim clock, it
     also runs at the dialled battle speed like everything else.

     GATED ON THE ROSTER for the same measured reason the corpse solver
     below is, and it is worth stating rather than copying: a war of
     riflemen is held to `overlapPeak === 0` by tools/battle-check.mjs,
     and that is a knife-edge which ANY added work in this innermost
     sub-step can push over (the solver's own note records 0 pairs on
     three runs ungated versus 1-2 with). There is no ape in a men-only
     battle, so there is nothing here for it to step. */
  if (HAS_BEASTS && CBZ.apeStep) { try { CBZ.apeStep(sdt); } catch (e) {} }
  /* THE DEAD RUN ON THE SAME CLOCK AS THE LIVING. quadruped_ragdoll.js
     normally ticks itself off the frame hook, which would leave the
     corpses folding at wall speed while the battle ran at quarter speed
     — and still folding while SPACE says the war is paused. The page
     claimed the solver (CBZ.quadRagdollDriven, set at the top) precisely
     so it could be stepped HERE, inside the sub-step, with the sim's own
     dt. Nothing else on this page has to know.

     GATED ON THE ROSTER, and the gate is not an optimisation — it is the
     proof. tools/battle-check.mjs holds a battle of RIFLEMEN to
     `overlapPeak === 0`, a knife-edge that a man's shoulder either
     crosses or does not, and adding any work to the innermost loop of
     that battle moved it (measured: 0 overlapping pairs on three runs of
     the old code, 1-2 on three runs with this call ungated). A war
     between men has no quadruped to solve, so it should not enter the
     solver at all — and now the men-only sub-step is the one it always
     was, which is the only way that check keeps meaning what it says. */
  if (deadSolving > 0) {
    if (HAS_BEASTS && CBZ.quadRagdollStep) CBZ.quadRagdollStep(sdt);
    /* A BODY FALLS AT 60 Hz WHATEVER THE DIAL SAYS. The sim's sub-step grows
       to 0.055 s at 2x-8x, and a 13-point verlet body stepped that coarsely
       freezes mid-tumble: balled up, hips in the air, 30-70 cm over its own
       shadow (tools/npcwar-body-shots.mjs at a 1/30 step). At most thirty
       bodies are ever solving, so the extra passes cost nothing. */
    if (CBZ.ragdollStep) {
      const n = Math.max(1, Math.ceil(sdt / 0.0168));
      for (let k = 0; k < n; k++) CBZ.ragdollStep(sdt / n);
    }
  }
  rebuildFine();                       // bodies moved: the body grid is stale
  separateSolve(Math.min(0.9, sdt * 26));
  if (!SEP_OLD) { rebuildFine(); pinnedPass(); }   // and what no sweep can fix: a wall
  stepRockets(sdt);
  if (AIR.on) {
    if (simT - airAimT > 3) {
      airAimT = simT;
      airAim.red = densestCellOf("blue");   // red's air looks at blue mass
      airAim.blue = densestCellOf("red");
    }
    if (CBZ.ordnance && CBZ.ordnance.step) CBZ.ordnance.step(sdt);
    stepPlanes(sdt);
  }
}

/* the render-side pass at real time: gait, aim pose, the sling, the
   prisoners, and the tiers moving with the lens. dt follows the frame,
   realDt is the wall clock (promotion budgets). */
/* A MAN LYING DOWN LIES ON THE GROUND HE IS ON. The rig's prone pose is a
   body laid out dead level about its own origin (0.8 m of legs behind it,
   0.9 m of chest and head and a rifle ahead); the dunes are
   not level. Measured (tools/npcwar-ground-contact.mjs): a third of prone
   men were sunk more than 12 cm, the worst 95 cm, with the other end of the
   same man hanging in the air over his own shadow. So a prone or wounded
   man's whole rig is pitched and rolled onto the slope under him, sampled
   at his knees, his chest and either hip, and lifted onto it. It eases in
   as he goes down and out as he gets up; a standing man is plumb. */
function lieOnGround(m, dt) {
  const g = m.group;
  if (!g || m.ragdoll || (HOST && HOST.water)) return;
  const want = (m.stance === "prone" || m.downed) ? 1 : 0;
  let k = m._lieK || 0;
  k += (want - k) * Math.min(1, dt * 5);
  if (k < 0.01) {
    if (m._lay) { m._lay = false; g.rotation.x = 0; g.rotation.z = 0; g.rotation.order = "XYZ"; }
    m._lieK = 0;
    return;
  }
  m._lieK = k; m._lay = true;
  const x = m.pos.x, z = m.pos.z, yaw = g.rotation.y;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const hF = HOST.groundAt(x + fx * 0.85, z + fz * 0.85), hB = HOST.groundAt(x - fx * 0.7, z - fz * 0.7);
  const hR = HOST.groundAt(x + fz * 0.3, z - fx * 0.3), hL = HOST.groundAt(x - fz * 0.3, z + fx * 0.3);
  const hC = HOST.groundAt(x, z);
  if (!Number.isFinite(hF + hB + hR + hL + hC)) return;
  // a step, a wall foot or a crater lip is not a slope to drape a man down
  const pitch = Math.max(-0.6, Math.min(0.6, Math.atan2(hF - hB, 1.55)));
  const roll = Math.max(-0.5, Math.min(0.5, Math.atan2(hR - hL, 0.6)));
  g.rotation.order = "YXZ";
  g.rotation.x = -pitch * k;
  g.rotation.z = roll * k;
  // on the plane through his knees and chest, at his origin
  const plane = hB + (hF - hB) * (0.7 / 1.55);
  g.position.y = hC + (Math.max(plane, hC - 0.05) - hC + 0.02) * k;
}
/* THE RIFLE OF A MAN LYING DOWN. The two-hand hold (CBZ.gunHold, systems/
   actorweapons.js) is solved for a chest that is upright: "forward" is out of
   the breastbone. On his belly that is straight down. Measured with the real
   rifle on the real rig: the barrel 81 degrees into the ground, the gun 60 cm
   under the sand and his hands 40 (every prone man in every battle, and why a
   soldier's-eye view of one had no rifle in it). Both shoulders sit on one
   sideways axis, so turning both arms about it by the same angle brings the
   barrel up onto the line and leaves the grip exactly as it was solved. Read
   off the gun as it is drawn, so it is right whoever posed the arms. The hold
   also blades the chest, which on the ground leaves the barrel 19 degrees off
   to one side: his body lies at that angle to the line of fire, as a prone
   man's does, and the barrel is on it (m.yaw stays his facing). */
const PG = { b: null, w: null, q: null, p: null, r: null, x: null };
function proneGun(m, dt) {
  const ch = m.char, prop = m._weaponProp, P = ch && ch.parts;
  if (!prop || !prop.visible || !P || !P.la || !P.ra || !P.ra.parent || m.ragdoll) return;
  if (!PG.b) { PG.b = new THREE.Vector3(); PG.w = new THREE.Vector3(); PG.p = new THREE.Vector3(); PG.q = new THREE.Quaternion(); PG.r = new THREE.Quaternion(); PG.x = new THREE.Vector3(1, 0, 0); }
  // (not on anybody and not busy with the gun or his elbows: he lies behind it all the same)
  // (the man the lens is in keeps the aimed hold: changed in front of his face, the gun was a third of the frame)
  const busy = !m._carry && (m.reloadT > 0 || (m.speed || 0) > 0.3);
  if (!(m.tgt && m.sees) && !busy && CBZ.gunHold && CBZ.gunHold.ready) { try { CBZ.gunHold.ready(ch, prop, true); } catch (e) {} }
  m.group.updateMatrixWorld(true);
  PG.b.set(0, 0, -1).applyQuaternion(prop.getWorldQuaternion(PG.q));          // the bore
  // where it should point: at his mark, else along the ground the way he faces
  const t = m.tgt && !m.tgt.dead && m.sees ? m.tgt : null;
  P.ra.getWorldPosition(PG.p);
  const yaw = m.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
  let up;
  if (t) up = (t.pos.y + (t.aimY || 1) - PG.p.y) / Math.max(2, Math.hypot(t.pos.x - PG.p.x, t.pos.z - PG.p.z));
  else up = (HOST.groundAt(PG.p.x + fx * 3, PG.p.z + fz * 3) + 0.3 - PG.p.y) / 3;
  // (never down through the ground his muzzle is over)
  const lip = (HOST.groundAt(PG.p.x + fx * 1.1, PG.p.z + fz * 1.1) + 0.14 - PG.p.y) / 1.1;
  PG.w.set(fx, busy ? -0.24 : Math.max(lip, Math.max(-0.7, Math.min(0.9, up))), fz);
  P.ra.parent.getWorldQuaternion(PG.q).invert();
  PG.b.applyQuaternion(PG.q); PG.w.applyQuaternion(PG.q);
  let a = Math.atan2(PG.w.z, PG.w.y) - Math.atan2(PG.b.z, PG.b.y);
  while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
  const k = Math.min(1, (m._lieK || 0) * 1.15);                                // (it comes up as he goes down)
  a *= k;
  PG.r.setFromAxisAngle(PG.x, a);
  if (Math.abs(a) > 0.004) { P.ra.quaternion.premultiply(PG.r); P.la.quaternion.premultiply(PG.r); }
  // the way the barrel now points, against the way he faces
  PG.b.applyQuaternion(PG.r).applyQuaternion(PG.q.invert());
  let e = busy ? 0 : Math.atan2(PG.b.x, PG.b.z) - yaw + (m._pgOff || 0);
  while (e > Math.PI) e -= Math.PI * 2; while (e < -Math.PI) e += Math.PI * 2;
  e = Math.max(-0.5, Math.min(0.5, e)) * k;
  m._pgE = (m._pgE || 0) + (e - (m._pgE || 0)) * Math.min(1, (dt || 0.016) * 7);
  m._pgOff = m._pgE; m.group.rotation.y = yaw - m._pgE;
}
/* FROM ONE POSE INTO ANOTHER THAT DOES NOT KNOW ABOUT IT. The rig's fall and
   its prone pose are two owners of the whole body, and neither fades into the
   other: a wounded man lying where he fell jumped 30 cm (measured on the rig)
   on the frame he began to crawl. poseFrom(m, s) remembers how he is drawn now
   and, for s seconds, draws him part way between that and whatever the animator
   says. The animator never sees it: its own pose is put back before it runs. */
const POSE_Q = { a: null, b: null };
function poseJoints(ch) {
  if (ch._pjL) return ch._pjL;
  const P = ch.parts || {}, L = ch.low || {}, out = [];
  [ch.body && ch.body.parent && ch.body.parent !== ch.group ? ch.body.parent : null, ch.body, ch.neck, P.la, P.ra, P.ll, P.rl, L.la, L.ra, L.ll, L.rl].forEach(function (o) { if (o && o.isObject3D && out.indexOf(o) < 0) out.push(o); });
  return (ch._pjL = out);
}
function poseRead(J, A) { for (let i = 0, k = 0; i < J.length; i++) { const o = J[i], q = o.quaternion, p = o.position; A[k++] = q.x; A[k++] = q.y; A[k++] = q.z; A[k++] = q.w; A[k++] = p.x; A[k++] = p.y; A[k++] = p.z; A[k++] = o.scale.y; } return A; }
function poseWrite(J, A) { for (let i = 0, k = 0; i < J.length; i++, k += 8) { const o = J[i]; o.quaternion.set(A[k], A[k + 1], A[k + 2], A[k + 3]); o.position.set(A[k + 4], A[k + 5], A[k + 6]); o.scale.y = A[k + 7]; } }
function poseFrom(m, secs) {
  const ch = m.char;
  if (!ch || !ch.parts) return;
  const J = poseJoints(ch);
  m._pf = { J: J, a: poseRead(J, new Float32Array(J.length * 8)), b: new Float32Array(J.length * 8), t: 0, T: secs, has: false };
}
function poseFade(m, dt) {
  const F = m._pf, J = F.J;
  F.t += dt;
  poseRead(J, F.b); F.has = true;
  if (F.t >= F.T) { m._pf = null; return; }
  if (!POSE_Q.a) { POSE_Q.a = new THREE.Quaternion(); POSE_Q.b = new THREE.Quaternion(); }
  const u = F.t / F.T, w = u * u * (3 - 2 * u);
  for (let i = 0, k = 0; i < J.length; i++, k += 8) {
    const o = J[i], A = F.a, B = F.b;
    POSE_Q.a.set(A[k], A[k + 1], A[k + 2], A[k + 3]); POSE_Q.b.set(B[k], B[k + 1], B[k + 2], B[k + 3]);
    o.quaternion.copy(POSE_Q.a.slerp(POSE_Q.b, w));
    o.position.set(A[k + 4] + (B[k + 4] - A[k + 4]) * w, A[k + 5] + (B[k + 5] - A[k + 5]) * w, A[k + 6] + (B[k + 6] - A[k + 6]) * w);
    o.scale.y = A[k + 7] + (B[k + 7] - A[k + 7]) * w;
  }
}
function animFrame(dt, realDt) {
  const camP = CBZ.camera.position;
  for (let i = 0; i < men.length; i++) {
    const m = men[i];
    /* A MAN IN A FIST STILL HAS TO LOOK LIKE A MAN IN A FIST. animChar runs
       AFTER the sim (that ordering is the whole reason grapple.js has a
       late-write pass at order 90), so a hold pose written in the step would
       be stomped here every frame and the body would ride round the swing in
       a walk cycle. Held and airborne bodies get their own rig write instead
       — arms and legs fighting the grip, not strolling. */
    if (m._rideQ) { m.group.quaternion.copy(m._rideQ); m._rideQ = null; m.group.rotation.y = m.yaw; }      // (camera/ride.js rideHold turned him to put his gun square to his own lens)
    if (m._pgOff) { m._pgOff = 0; m.group.rotation.y = m.yaw; }          // (proneGun, below, turned him off his facing for the last picture)
    if (m._apeHeld || m._apeFlying) {
      if (CBZ.apePoseVictim) { try { CBZ.apePoseVictim(m, dt); } catch (e) {} }
      continue;
    }
    if (m.dead) continue;
    const d2 = (m.pos.x - camP.x) * (m.pos.x - camP.x) + (m.pos.z - camP.z) * (m.pos.z - camP.z);
    m.animF = (m.animF + 1) & 1023;
    const every = CBZ.battleLod.animEvery(d2);      // battle/core/lod.js: the one tier table
    // a vehicle animates itself on the SIM clock, in stepVehicle (its unit
    // file's animate(veh, dt, ctx), src/battle/vehicles.js vehAnimate)
    if (m.vehicle) continue;
    if (m.beast) {
      // the species walks on the shared rig — legs swing by distance
      // actually moved, so the charge, the march and the rout all animate
      // off the same law. LOD-skipped exactly like the men's gait.
      /* ...and a body that SWIMS beats its tail instead. Same LOD skip,
         same distance-moved law; the rig picked itself at spawn (buildSwimRig
         on an aquatic species, buildGait on anything with legs), so this is
         one test and not a species table. */
      if ((m.animF % every) === 0) animateBeast(m, dt * every);   // beasts.js: the species file's own, or the shared rig
      continue;
    }
    if ((m.animF % every) === 0 && CBZ.animChar && m.char) {
      // A MAN IN COVER GETS SMALL. `ch.crouch` is the rig's own flag —
      // animChar damps `_cb` and folds the thighs off it, and nothing here
      // had ever set it, so combat_iq could send a soldier to a real piece
      // of cover and he would stand up straight behind it. One boolean, and
      // the posture the fight brain already chose is finally visible.
      // ...and now the whole soldier: carry, stance (prone behind the gun
      // included), cover peek / lean / blind fire as entities/soldier.js's
      // ch.soldier record (ai/squad.js)
      soldierRig(m);
      if (m._pf && m._pf.has) poseWrite(m._pf.J, m._pf.b);
      try { CBZ.animChar(m.char, m.speed * speed, dt * every); } catch (e) {}
      if (m._pf) poseFade(m, dt * every);
    }
    const engaged = m.tgt && !m.tgt.dead && m.sees;
    if (engaged && d2 < 190 * 190) {
      if (m.fists) {
        // a brawler squares up by turning his whole body — there is no
        // weapon arm for actorAimAt to lay on the line
        const want = Math.atan2(m.tgt.pos.x - m.pos.x, m.tgt.pos.z - m.pos.z);
        let dy = want - m.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        m.yaw += dy * Math.min(1, dt * 9);
        m.group.rotation.y = m.yaw;
      } else if (CBZ.actorAimAt) {
        CBZ.actorAimAt(m, m.tgt, dt);
        m.yaw = m.group.rotation.y;
      }
    }
    if (m._weaponProp) {
      const showGun = d2 < 130 * 130 && !m.flying && !(m.puppet && m.downed);    // a drone pilot's rifle is slung while he flies
      if (m._weaponProp.visible !== showGun) m._weaponProp.visible = showGun;
    }
  }
  if (MASS.on) MASS.frame(realDt);      // promotion, demotion, ghosts, the crowd draw
  // after the puppets were put where their rows are (MASS.frame writes their height)
  for (let i = 0; i < men.length; i++) {
    const m = men[i];
    if (m.dead || m.vehicle || m.beast || !m.group || m._apeHeld || m._apeFlying) continue;
    if (!m._lay && m.stance !== "prone" && !m.downed) continue;
    const dx = m.pos.x - camP.x, dz = m.pos.z - camP.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 260 * 260) lieOnGround(m, dt);
    if (d2 < 90 * 90 && m.stance === "prone" && !m.downed && m.armed && !m.fists) proneGun(m, dt);
  }
}
