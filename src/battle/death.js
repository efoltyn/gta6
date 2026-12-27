"use strict";
/* src/battle/death.js — NPC War: A BEAST DIES + A MAN DIES.
   Split out of games/battle.html (docs/npcwar/ARCHITECTURE.md). Every
   src/battle file shares ONE script scope: top-level names here are visible
   to the other battle files. Anything that needs the loaded engine runs in
   CBZ.npcwar.onBoot(), in file order, once the armoury is in. */

/* ============================================================ A BEAST DIES
   OWNER, on this page: "it shows dead beasts sitting up on back and then
   they disappear — they should be real ragdoll and not disappear."

   BOTH HALVES WERE ONE LINE EACH, AND BOTH WERE WRONG THE SAME WAY: they
   invented a death instead of asking the engine for one.

   SITTING UP. stepMan's dead branch eased `group.rotation.z` to ±1.45 rad
   with the comment "a four-legged body falls ONTO ITS SIDE — the roll axis
   is the honest one for a quadruped". The intent is right and the axis is
   not. Every animal asset is authored nose toward +X, THREE.Euler's default
   order 'XYZ' composes R = Rx·Ry·Rz, and Rz therefore applies FIRST, in
   model space — so rotation.z on one of these bodies is the model-local
   PITCH and +1.45 rad is a NOSE 83° INTO THE AIR. The page was not laying
   the animal down; it was sitting it up and pointing its head at the sky,
   which is the picture in the report, verbatim. (systems/predator_anim.js
   states the same rule in its r128 note; systems/quadruped_ragdoll.js's
   header quotes the owner's original complaint about it in the city.)

   So this page stops authoring deaths. quadruped_ragdoll.js is a real
   14-point verlet solver — legs that splay, a head that lolls, a body that
   drapes over the terrain it fell on and cannot come to rest on its feet —
   and it now rides in the `beasts` pack this page already loads. It is asked
   first, with the killing round's own direction and energy so the body goes
   over AWAY from what shot it. When it declines (a snake, a body past the
   range gate, the budget full) we fall through to CBZ.wildlifeDeathTumble
   when the mainland is loaded, and otherwise to the same tumble's shape
   inline — on rotation.order 'YXZ', where rotation.x IS the long-axis roll,
   which is the corrected version of the line this replaces. */
const _kdir = { x: 0, y: 0, z: 0 };
const _kpt = { x: 0, y: 0, z: 0 };
function beastDeathPhysics(m, imp) {
  const grp = m.group;
  if (!grp) return "none";
  if (DEATH_OLD) { m.dieT = 0.0001; return "topple"; }
  if (HOST.water && floatCorpse(m)) return "float";
  // WHICH WAY IT GOES OVER. A body does not fall over its own facing, it
  // falls away from whatever hit it: the way the killing blow pushed it if
  // that is known (a charge, a hull, a blast), the shooter's line if we have
  // one, the blast centre if we have that, else the way it was going.
  let dx = 0, dz = 0;
  const by = imp && imp.by;
  if (imp && (imp.dvx || imp.dvz)) { dx = imp.dvx; dz = imp.dvz; }
  else if (by && by.pos) { dx = m.pos.x - by.pos.x; dz = m.pos.z - by.pos.z; }
  else if (imp && imp.fromX != null) { dx = m.pos.x - imp.fromX; dz = m.pos.z - imp.fromZ; }
  const dl = Math.hypot(dx, dz);
  if (dl > 0.01) { dx /= dl; dz /= dl; }
  else { const a = lcg() * Math.PI * 2; dx = Math.cos(a); dz = Math.sin(a); }
  _kdir.x = dx; _kdir.y = 0; _kdir.z = dz;
  // the impact point: the shooter's side of the body, so the solver's roll
  // couple picks the flank the round actually crossed.
  _kpt.x = m.pos.x - dx * (m.rad || 0.5);
  _kpt.y = m.pos.y + (m.eyeH || 1) * 0.6;
  _kpt.z = m.pos.z - dz * (m.rad || 0.5);
  // ENERGY. A rocket throws a wolf; a pistol round folds it where it stands.
  // The solver's band is 1..30 (~6 a pistol, ~14 a shotgun, 20+ a blast).
  const cause = imp && imp.cause;
  let energy = cause === "bomb" ? 24 : (by && by.beast) ? 9 : 11;
  /* AND HOW HARD IS MOMENTUM, when the blow had any: the solver divides its
     kick by the square root of its own mass proxy (scale² x 1.7), so the
     speed the blow left the body with comes back out of it as that speed. A
     bull a tank hit at 12 m/s goes over hard; a rabbit a grenade lifted
     flies; a rifle round still folds an elk where it stands. */
  const dv = deathDv(m, imp);
  if (dv > 1) {
    const sc = (grp.scale && grp.scale.x > 0.05) ? grp.scale.x : 1;
    energy = Math.max(energy, Math.min(30, dv / 0.12) * Math.sqrt(Math.max(0.6, sc * sc * 1.7)));
  }
  if (CBZ.quadRagdoll) {
    try {
      if (CBZ.quadRagdoll(m, { point: _kpt, dir: _kdir, imp: energy })) {
        m.ragdoll = true; m.dieT = 0;      // the solver owns the transform now
        deadSolving++;
        return "ragdoll";
      }
    } catch (e) {}
  }
  if (CBZ.wildlifeDeathTumble) {
    try {
      if (CBZ.wildlifeDeathTumble(m, _kdir, 3.2 + energy * 0.28, _kpt)) {
        m.tumble = true; m.dieT = 0;
        return "tumble";
      }
    } catch (e) {}
  }
  // THE LAST RESORT, and the honest version of the line it replaces: roll
  // about the body's own long axis, which under 'YXZ' is rotation.x.
  grp.rotation.order = "YXZ";
  m.dieT = 0.0001;
  return "topple";
}

/* ============================================================ A MAN DIES
   The animals got a real corpse solver and the men standing next to them
   kept a plank: `group.rotation.x` eased to 90 degrees over 0.4s, one axis,
   the whole body rigid, the legs frozen mid-stride. city/ragdoll.js has
   solved this properly since it shipped — 13 mass points, Jakobsen sticks,
   joint limits, ground friction, a whisper of bounce, writing back onto the
   SAME rig meshes so the wounds and the blood soak ride along — and it
   refused to run here for one reason: it tested `game.mode === "city"`.
   That gate was never about the solver, and it is now a capability the page
   opts into (RAGDOLL_ANY_MODE, declared at the top of this file).

   Same shape as beastDeathPhysics: the killing round decides which way the
   body goes over, the solver is asked first, and the canned topple is what
   is left when it declines (budget full, too far, no rig). */
/* where a round went in, over his feet, by posture (m), and how far ahead of
   his origin that part of a prone man is */
const DIE_Y = {
  stand: { head: 1.66, torso: 1.28, gut: 0.95, armL: 1.25, armR: 1.25, legL: 0.45, legR: 0.45 },
  crouch: { head: 1.10, torso: 0.80, gut: 0.50, armL: 0.80, armR: 0.80, legL: 0.25, legR: 0.25 },
  prone: { head: 0.28, torso: 0.18, gut: 0.15, armL: 0.14, armR: 0.14, legL: 0.12, legR: 0.12 },
};
const DIE_FWD = { head: 0.85, torso: 0.5, gut: 0.1, armL: 0.8, armR: 0.8, legL: -0.5, legR: -0.5 };
function manDeathPhysics(m, imp) {
  if (DEATH_OLD || !m.group || !m.char) { m.dieT = 0.0001; return "topple"; }
  if (HOST.water && floatCorpse(m)) return "float";
  let dx = 0, dz = 0;
  const by = imp && imp.by;
  if (imp && (imp.dvx || imp.dvz)) { dx = imp.dvx; dz = imp.dvz; }
  else if (imp && (imp.dirX || imp.dirZ)) { dx = imp.dirX; dz = imp.dirZ; }
  else if (by && by.pos) { dx = m.pos.x - by.pos.x; dz = m.pos.z - by.pos.z; }
  else if (imp && imp.fromX != null) { dx = m.pos.x - imp.fromX; dz = m.pos.z - imp.fromZ; }
  const dl = Math.hypot(dx, dz);
  if (dl > 0.01) { dx /= dl; dz /= dl; }
  else { const a = lcg() * Math.PI * 2; dx = Math.cos(a); dz = Math.sin(a); }
  _kdir.x = dx; _kdir.y = 0; _kdir.z = dz;
  // THE ENTRY POINT is where the round took him, in the posture he was in (it
  // used to be chest height on a standing man, for a man lying flat as well)
  const lying = m.downed || (imp && imp.lying) || m.stance === "prone";
  const zone = (imp && imp.zone) || m.lastZone || "torso";
  const Y = DIE_Y[lying ? "prone" : m.stance === "crouch" ? "crouch" : "stand"];
  const fw = lying ? (DIE_FWD[zone] || 0) : 0, back = lying ? 0.1 : 0.2;
  _kpt.x = m.pos.x + Math.sin(m.yaw) * fw - dx * back;
  _kpt.y = m.pos.y + (Y[zone] || Y.torso);
  _kpt.z = m.pos.z + Math.cos(m.yaw) * fw - dz * back;
  /* HOW HARD. The solver's scale is ~0.12 m/s of the whole body a unit, and
     14 and over is a launch. A bullet does not move a man: an M4 round carries
     4 N s and he weighs 80 kg, so what a rifle does to a body is let go of it.
     It gets the push that reads as a hit (5 a pistol, 8 a rifle, 10 a machine
     gun), never the launch; only a shotgun inside six metres shoves him back.
     A blast, a hull, a charging animal throw by the speed they gave him. */
  const cause = imp && imp.cause;
  const w = (by && by.wid) ? CBZ.weaponById(by.wid) : null;
  let energy = 7;
  if (cause === "wounds" || (imp && imp.core && !by && !(imp.J > 0))) energy = 1.5;      // he bled out: he sags
  else if (by && by.beast) energy = 9;                    // teeth: a maul, not a round
  else if (by && by.fists) energy = 4;                    // a fist drops you where you stand
  else if (w && w.pellets) energy = by.pos && Math.hypot(m.pos.x - by.pos.x, m.pos.z - by.pos.z) < 6 ? 15 : 8;
  else if (w) energy = Math.max(5, Math.min(10, (w.damage || 20) * 0.3));
  if (lying) energy = Math.min(energy, 3);                // on the ground already: he goes slack
  const dv = deathDv(m, imp);
  // (a blast's speed is the solver's own throw, city/ragdoll.js kick: 20 is 1.5 m/s of him, 34 is 8.8)
  if (dv > 1) energy = cause === "bomb" ? 20 + 14 * Math.min(1, Math.max(0, (dv - 1.5) / 7.3)) : Math.max(energy, Math.min(34, dv / 0.12));
  if (CBZ.cityRagdoll) {
    try {
      if (CBZ.cityRagdoll(m, _kpt, _kdir, energy)) {
        m.ragdoll = true; m.dieT = 0;      // the solver owns the transform now
        deadSolving++;
        // the run he died in goes into the fall with him
        const vx = imp && imp.vx != null ? imp.vx : m._vx || 0, vz = imp && imp.vz != null ? imp.vz : m._vz || 0;
        if (CBZ.ragdollVelocity && !lying && Math.hypot(vx, vz) > 0.8 && !(m._mv || m.vel)) CBZ.ragdollVelocity(m, vx, 0, vz);
        manDeathGore(m, _kdir, energy, imp);
        return "ragdoll";
      }
    } catch (e) {}
  }
  /* NO SOLVER FOR HIM (too far for one): the fall every person in the game has
     (systems/bodyfall.js: the knees go, the hips drop, he goes over the way he
     was hit), not a plank on a hinge. stepMan ticks it. */
  if (CBZ.bodyFall && CBZ.bodyFall.start) {
    let R = null;
    try { R = CBZ.bodyFall.start(m, { alreadyLying: !!lying, dirX: dx, dirZ: dz, force: energy, vx: (imp && imp.vx) || m._vx || 0, vz: (imp && imp.vz) || m._vz || 0, dead: true, hold: true, zone: zone, cause: cause }); } catch (e) { R = null; }
    if (R) { m.bodyfall = true; m.dieT = 0; manDeathGore(m, _kdir, energy, imp); return "fall"; }
  }
  if (lying) { m.dieT = 0; manDeathGore(m, _kdir, energy, imp); return "still"; }      // he dies as he lies
  m.dieT = 0.0001;
  manDeathGore(m, _kdir, energy, imp);
  return "topple";
}

/* AND HE BLEEDS: the same directional spray, mist and ground pool an animal's
   bite throws, priced off what killed him. */
/* HOW THE DEAD LIE. The shared fall puts every man in the one pose (flat on his
   chest, a hand's width off the ground, his boots in the air), and a field of
   them was a field of copies. When the fall is over he goes slack into his own:
   flat, half over on a side or curled on it, an arm flung out or under him,
   the legs apart, the feet fallen over; and he is let down until the lowest of
   his body IS on the ground, found from the body itself, not from its numbers.
   (bodyFall is asleep by then and writes nothing more.) */
const _lieV = { a: null };
function lowestOf(root, skip, g) {
  const v = _lieV.a || (_lieV.a = new THREE.Vector3()); let low = 9;
  root.updateWorldMatrix(true, true);
  (function walk(o) {
    if (skip && skip.indexOf(o) >= 0 || !o.visible) return;
    const P = o.isMesh && !o.isInstancedMesh && !(o.material && o.material.transparent) && o.geometry && o.geometry.attributes.position;
    if (P) { const step = Math.max(1, Math.floor(P.count / 90)); for (let i = 0; i < P.count; i += step) { v.fromBufferAttribute(P, i); if (o.isSkinnedMesh && o.applyBoneTransform) o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld); const d = v.y - g(v.x, v.z); if (d < low) low = d; } }
    for (const c of o.children) walk(c);
  })(root);
  return low;
}
function restDead(m, at) {
  const ch = m.char, F = ch && ch.fall;
  if (!F || !F.on || !ch.model || !ch.parts || !ch.low || m._rest || m.group.position.y - HOST.groundAt(m.pos.x, m.pos.z) > 0.12) return;      // (one lying over another stays as he fell)
  const P = ch.parts, L = ch.low, face = F.variant === "face", hs = function (k) { const h = Math.sin((m.row != null ? m.row : m.i || 0) * 12.9898 + k * 78.233 + (m.team === "red" ? 0 : 3.1)) * 43758.5453; return h - Math.floor(h); };
  const J = [], put = function (o, x, y, z) { if (!o) return; const q = o.quaternion.clone(); o.rotation.set(x, y, z); J.push({ o: o, a: q, b: o.quaternion.clone() }); };
  const sd = hs(1) < 0.5 ? -1 : 1, way = hs(2), side = way > 0.72 ? 1.25 : way > 0.42 ? 0.55 : 0, k = face ? 1 : -1;
  const thigh = 1.5 * k, foot = function (l) { return l && l.userData && l.userData.foot; };
  // legs: apart; on his side the hips and knees fold, and only then (a knee folded face down is a shin in the air)
  [[P.ll, L.ll, -1, 3], [P.rl, L.rl, 1, 4]].forEach(function (q) {
    const over = side > 1 ? 0.25 + hs(q[3]) * 0.8 : side ? hs(q[3]) * 0.3 : 0, kn = side > 1 ? 0.3 + hs(q[3] + 4) * 1.1 : side ? 0.1 + hs(q[3] + 4) * 0.35 : 0.03;
    put(q[0], thigh - over * (face ? 1 : -1) * (face ? 1 : -1), 0, q[2] * (0.03 + hs(q[3] + 9) * (side > 1 ? 0.08 : 0.3)));
    put(q[1], kn, 0, 0);
    put(foot(q[0]), face ? 1.15 : 0.55 + hs(q[3] + 5) * 0.3, 0, q[2] * (face ? 0.1 : 0.5));
  });
  // arms: out along the ground, each its own way; the elbow a little
  [[P.la, L.la, 5], [P.ra, L.ra, 6]].forEach(function (q) {
    const o = q[0]; if (!o) return; const s = Math.sign(o.rotation.z) || (o === P.la ? -1 : 1), r = hs(q[2]);
    put(o, side > 1 ? -0.5 - r * 0.7 : -0.08 * k, 0, s * (side > 1 ? 0.15 : r < 0.3 ? 0.15 + r : r < 0.75 ? 0.6 + r : 1.7 + (r - 0.75) * 2));
    put(q[1], side > 1 ? -0.4 - r : -0.06 - hs(q[2] + 9) * 0.2, 0, 0);
  });
  if (ch.neck) put(ch.neck, face ? -0.12 : 0.1, face ? sd * 1.15 : sd * (0.2 + hs(8) * 0.8), side ? -sd * 0.15 : 0);
  // over on his side ABOUT HIS HIPS: the model's own origin is his standing feet, half a metre under the floor by now
  const M = ch.model, z0 = M.rotation.z, p0 = M.position.clone(), hip = function (o) { M.updateWorldMatrix(true, true); const a = P.ll.getWorldPosition(new THREE.Vector3()).add(P.rl.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5); return M.parent.worldToLocal(a); };
  const h0 = hip(); M.rotation.z = z0 + sd * side; M.position.add(h0.sub(hip()));
  const g = HOST.groundAt, sc = M.getWorldScale(new THREE.Vector3()).y || 1, low = lowestOf(M, [P.la, P.ra], g);
  if (Math.abs(low) < 0.6) M.position.y -= (low + 0.015) / sc;
  const p1 = M.position.clone();
  // an arm that went through the ground comes up at the shoulder, one in the air comes down
  for (const a of [P.la, P.ra]) { if (!a || side > 1) continue; const j = J.find(function (e) { return e.o === a; }); for (let n = 0; n < 5; n++) { const d = lowestOf(a, null, g); if (Math.abs(d) < 0.025) break; a.rotation.x += (d > 0 ? -1 : 1) * k * Math.min(0.3, Math.abs(d) * 1.4); } j.b = a.quaternion.clone(); }
  m._rest = { J: J, z0: z0, z1: M.rotation.z, p0: p0, p1: p1, t: at ? 1 : 0, M: M };
  if (!at) { for (const j of J) j.o.quaternion.copy(j.a); M.rotation.z = z0; M.position.copy(p0); }
}
function restStep(m, dt) {
  const R = m._rest; if (!R || R.t >= 1) return;
  R.t = Math.min(1, R.t + dt * 2.2); const k = R.t * R.t * (3 - 2 * R.t);
  for (const j of R.J) j.o.quaternion.slerpQuaternions(j.a, j.b, k);
  R.M.rotation.z = R.z0 + (R.z1 - R.z0) * k; R.M.position.lerpVectors(R.p0, R.p1, k);
}
/* A man the crowd drew was shot where no lens was: when he is given his body he
   has already bled. The hole, and a pool as old as he is. */
function diedUnseen(m, r) {
  if (!CBZ.goreBleed || !CBZ.goreCorpseShot) return;
  const h = ((r * 2654435761) >>> 0) / 4294967296, p = m.group.position;
  _kpt.x = p.x + Math.sin(m.yaw + h * 6.28) * 0.18; _kpt.z = p.z + Math.cos(m.yaw + h * 6.28) * 0.18; _kpt.y = p.y + 0.15;
  _kdir.x = Math.sin(m.yaw); _kdir.y = -0.3; _kdir.z = Math.cos(m.yaw);
  try { CBZ.goreCorpseShot(m, _kpt, _kdir, { ml: 420 + 900 * h }); } catch (e) { if (PROBE) console.error("[gore]", e); }
}
function manDeathGore(m, dir, energy, imp) {
  // what a charge does to him is the same in every game: what it takes off, the soot, the holes, the blood along it (systems/gore.js)
  if (imp && imp.cause === "bomb" && imp.blastR > 0 && CBZ.gore) {
    try { CBZ.gore(m.pos.x, m.pos.y + 1, m.pos.z, { dir: dir, amount: 1.5, explosion: true, cause: "explosion", actor: m, imp: imp, lens: false }); return; } catch (e) { console.error("[gore]", e); }
  }
  if (typeof CBZ.goreImpact !== "function") return;
  const sev = Math.max(0.4, Math.min(1.8, energy * 0.09));
  _gore.dir = dir;
  _gore.amount = sev;
  _gore.mist = energy >= 13;            // only a real crunch atomises anything
  _gore.pool = energy >= 6;             // only an open wound stains the ground
  _gore.player = false;
  _gore.sfx = false;                    // gunfx already cracked; do not double it
  try { CBZ.goreImpact(m.pos.x, m.pos.y + 1.15, m.pos.z, _gore); } catch (e) {}
}
const _gore = { dir: null, amount: 0.8, mist: false, pool: true, player: false, sfx: false };

/* THE OLDEST BODY LEAVES THE FIELD — it is not deleted where it lies.

   `corpses` was a hard FIFO: past the cap the oldest was dropped from the
   scene in the same frame, so a carcass you were looking at vanished
   mid-shot. That is the second half of the report and it is not a budget
   problem, it is a PRESENTATION problem — the budget has to exist, but a
   body may not blink out in front of the camera. So the oldest corpse that
   is NOT the one you are looking at starts sinking through the ground and
   is dropped once it is genuinely out of sight. The list is walked from the
   oldest end for the first body far enough from the camera; if every corpse
   on the field is close (a small battle that has not filled the budget can
   never get here), the oldest goes anyway rather than let the list grow. */
const sinking = [];
const SINK_NEAR2 = 55 * 55;          // don't start a fade this close to the eye
function retireOldestCorpse() {
  if (DEATH_OLD) {                       // the FIFO that popped a body out of the world
    const gone = corpses.shift();
    if (!gone) return;
    const j = men.indexOf(gone);
    if (j >= 0) men.splice(j, 1);
    if (gone.group) STUDIO.drop(gone.group);
    return;
  }
  let pick = -1;
  for (let i = 0; i < corpses.length; i++) {
    if (camDist2(corpses[i].pos) > SINK_NEAR2) { pick = i; break; }
  }
  if (pick < 0) pick = 0;
  const old = corpses.splice(pick, 1)[0];
  if (!old) return;
  const k = men.indexOf(old);
  if (k >= 0) men.splice(k, 1);
  if (!old.group) return;
  // hand the solver its slot back before the body starts sinking, or a
  // frozen pose keeps a slot a live death could have used — and the solver
  // would go on writing this group's transform against the sink.
  if (old._wf) { try { old._wf.release(); } catch (e) {} old._wf = null; }
  if (CBZ.quadRagdollDrop) { try { CBZ.quadRagdollDrop(old); } catch (e) {} }
  if (CBZ.ragdollDrop) { try { CBZ.ragdollDrop(old); } catch (e) {} }
  if (old.ragdoll) { old.ragdoll = false; deadSolving = Math.max(0, deadSolving - 1); }
  /* BODIES AND WRECKS STAY. The budget is on LIVE rigs, not on the dead:
     the oldest corpse is baked where it lies (its last pose, its colours)
     into the ground's static remains batch (arenas/ground.js keepBody) and
     only its live rig leaves. Thousands of dead cost a handful of draws.
     ?remains=0 is the old sink. */
  if (Q.get("remains") !== "0" && CBZ.battleGround && CBZ.battleGround.keepBody) {
    let kept = false;
    try { kept = CBZ.battleGround.keepBody(old.group); } catch (e) { kept = false; }
    if (kept) { STUDIO.drop(old.group); return; }
  }
  sinking.push({ g: old.group, t: 0, h: Math.max(0.6, (old.eyeH || 1) * 1.4) });
}
// the sink itself: real time, because it is presentation and not simulation
// — a paused battle should still finish tidying up behind itself.
function stepSinking(dt) {
  for (let i = sinking.length - 1; i >= 0; i--) {
    const s = sinking[i];
    s.t += dt;
    s.g.position.y -= dt * s.h * 0.55;
    if (s.t > 2.2) { STUDIO.drop(s.g); sinking.splice(i, 1); }
  }
}

/* ============================================================ THE DEAD IN THE WATER
   On OPEN WATER a body that dies is not a ragdoll on a floor: the "floor"
   there is the swell, and a corpse rigidly lying ON a wave is a plank on a
   trampoline. It goes to world/water_float.js instead (the one float block
   every game's boats, wrecks and corpses ride), with its own buoyancy:

     a man          floats awash face down, waterlogs and goes under in ~40 s
                    (lungs: nearly neutral, slightly heavy)
     sharks         no swim bladder and no lungs: they sink straight away
     whales, orcas,
     dolphins,seals blubber: they float on their side and stay up
     other fish     the swim bladder: belly up at the surface
     land animals   lungs and fat: they float, and very slowly waterlog

   Returns false when the float block is not on the page (then the solver
   takes the body as before). */
const SINKERS = /shark|megalodon|ray|sawfish/;
const BLUBBER = /orca|whale|dolphin|porpoise|seal|sea_lion|walrus|manatee|dugong|otter/;
function floatCorpse(m) {
  if (!CBZ.waterFloat || !m.group) return false;
  // the float block asks the world where the water is; this map answers
  // with its swell and its bed (sea.js seaWorldWater)
  const id = (m.species && m.species.id) || "";
  let buoy = 1, log = 0, tilt = Math.PI / 2, ride = -0.1;
  if (!m.beast) { log = 0.02; }
  else if (SINKERS.test(id)) { buoy = 0.1; }
  else if (BLUBBER.test(id)) { buoy = 1.15; ride = -0.25; }
  else if (m.species && m.species.aquatic) { tilt = Math.PI; ride = -0.05; }
  else { log = 0.004; ride = -0.3; }
  let h = null;
  try {
    h = CBZ.waterFloat(m, { len: m.bodyL || 1.8, beam: Math.max(0.4, m.bodyW || 0.5), buoy: buoy, waterlog: log,
      ride: ride, baseTilt: tilt, keepDead: true, kind: "corpse",
      heading: m.beast ? function () { return -(m.heading || 0); } : null });
  } catch (e) { h = null; }
  if (!h) return false;
  m._wf = h;
  m.dieT = 0;
  return true;
}
