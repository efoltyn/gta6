"use strict";
/* src/battle/camera/ride.js — NPC War: ONE SOLDIER'S EYES.

   The best footage of this war is the footage from inside it (owner,
   2026-12-21). FIRST PERSON (camera.js, mode "fp") could only be had on a
   machine or on a man who already had a kill, stood a fixed lens a metre
   sixty over his feet, and went to a tank when he died. This is that same
   mode given a soldier's body and a soldier's war:

     RIDING     an ordinary rifleman of one side, from the first step to the
                last shot. Nobody drives him: he is the infantry core's man
                (mass.js), doing what he would have done without you.
     HIS EYES   the lens is where his head is DRAWN: it ducks behind the wall
                with him, goes over it, drops when he dives, rocks when he is
                hit, and when he is killed it goes down with him. His own head
                is not drawn (you are inside it); his hands and his rifle are.
     HIS EYE    looks where he looks: down his sights at his mark (the glass
                tightens when he has settled on it), at his magazine when he
                changes it, where he is running, along his front when he has
                nobody; at a mate who goes down beside him
     HIS NERVES his chest moves the frame when he breathes, harder when he has
                run; it trembles when he is being shot at; a round past his
                head makes him flinch away from the side it passed; a wound
                blows the breath out of him and closes the edges of the picture
     PASSED ON  he dies, the picture goes dark, and it opens in the nearest
                mate's eyes, looking at the man you were

   RIDE.start(team) / RIDE.stop(). ?cam=ride, ride:a, ride:b. The camera row's
   SOLDIER button, or R. The arrows walk to the next man. Every src/battle file
   shares ONE script scope (docs/npcwar/ARCHITECTURE.md). It reads the battle
   and never writes it: riding a man cannot change what happens to him. */
const RIDE = {
  on: false, team: "red", m: null, hidden: null, passed: 0,
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vyaw: 0, vpitch: 0, fresh: true, eyes: null,
  ads: 0, still: 0, exert: 0, fear: 0, hurt: 0, cap: 1, crackT: -99, flashT: -99, lookT: 0, look: null, relT: 0,
  deadT: 0, dark: 0, wantDark: 0, lid: null, rim: null, scan: 0,
};
CBZ.npcwar.onBoot(function () {
  RIDE.eyes = V(); RIDE.look = V();
  try {
    const mk = function (id, css) { const d = document.createElement("div"); d.id = id; d.style.cssText = "position:fixed;inset:0;pointer-events:none;opacity:0;z-index:6;" + css; document.body.appendChild(d); return d; };
    RIDE.lid = mk("rideLid", "background:#000;");
    RIDE.rim = mk("rideRim", "background:radial-gradient(ellipse at center, rgba(0,0,0,0) 46%, rgba(38,4,2,.55) 78%, rgba(12,0,0,.92) 100%);");
  } catch (e) { RIDE.lid = RIDE.rim = null; }
});
function rideAble(m) { return !!m && !m.beast && !m.vehicle && !m.inVeh; }
/* WHO. An ordinary rifleman (never the leader when there is anybody else),
   in the squad nearest the enemy; or, when the last man fell, the nearest mate
   of his, his own squad first. Rows of the core have no body until somebody
   looks: MASS.rigOf gives him one. */
function ridePick(team, from, not) {
  let best = null, bs = 1e18;
  const foe = teamCOM[team === "red" ? "blue" : "red"];
  const score = function (x, z, slot, sq) {
    if (from) return Math.hypot(x - from.x, z - from.z) + (sq === from.sq ? 0 : 35);
    return Math.hypot(x - foe.x, z - foe.z) + (slot === 0 ? 60 : slot === 1 || slot === 5 ? 0 : 6);
  };
  if (MASS.on && STORE) {
    const C = STORE.cols, sd = team === "blue" ? 1 : 0;
    let br = -1;
    for (let r = 0, n = STORE.rows; r < n; r++) {
      if (C.side[r] !== sd || C.life[r] !== 1 || C.down[r] || (C.ext && C.ext[r]) || C.kind[r] !== 0) continue;
      if (not && not.row === r) continue;
      const s = score(C.x[r], C.z[r], C.slot[r], C.sqd[r]);
      if (s < bs) { bs = s; br = r; }
    }
    if (br >= 0) best = { row: br };
  }
  for (let i = 0; i < men.length; i++) {
    const m = men[i];
    if (m.team !== team || !rideAble(m) || m.puppet || m.dead || m.fled || m.downed || m.you || m === not) continue;
    const s = score(m.pos.x, m.pos.z, m.sqSlot, m.sq);
    if (s < bs) { bs = s; best = m; }
  }
  if (!best) return null;
  return best.pos ? best : MASS.rigOf(best.row);
}
function rideTake(m, from) {
  rideHead(null);
  RIDE.m = m; RIDE.fresh = true; RIDE.deadT = 0; RIDE.ads = 0; RIDE.still = 0; RIDE.exert = 0; RIDE.hurt = 0;
  RIDE.cap = 1; RIDE.crackT = RIDE.flashT = -99; RIDE.lookT = 0; RIDE.wantDark = 0;
  if (!m) return;
  if (m.row != null && m.row >= 0 && STORE) { const C = STORE.cols; RIDE.cap = C.cap[m.row]; RIDE.crackT = C.crackT[m.row]; }
  if (from) { RIDE.look.copy(from.pos); RIDE.look.y += 0.4; RIDE.lookT = 1.3; }       // (the man you were)
  lockTo(m);
  cam.fpIdle = 9;
}
RIDE.start = function (team) {
  RIDE.team = team || (cam.followM && !cam.followM.beast ? cam.followM.team : null) || youTeam() || "red";
  const f = cam.followM;
  const m = f && rideAble(f) && !f.dead && !f.fled && f.team === RIDE.team && f.row != null ? f : ridePick(RIDE.team, null, null) || ridePick(RIDE.team = RIDE.team === "red" ? "blue" : "red", null, null);
  if (!m) return null;
  RIDE.on = true; RIDE.passed = 0;
  cam.lockM = m;
  setCamMode("fp");
  rideTake(m, null);
  RIDE.dark = 1;                              // the picture opens
  paintCam();
  return m;
};
RIDE.stop = function () { if (!RIDE.on && !RIDE.hidden) return; RIDE.on = false; RIDE.m = null; rideHead(null); RIDE.wantDark = 0; RIDE.dark = 0; RIDE.hurt = 0; ridePaint(); };
RIDE.next = function () {
  const m = RIDE.m, n = ridePick(RIDE.team, m ? { x: m.pos.x, z: m.pos.z, sq: -2 } : null, m);
  if (n) { rideTake(n, null); RIDE.dark = 0.8; }
  return n;
};
/* INSIDE HIS HEAD: the head, the helmet and the glasses of the man you are
   are not drawn; everything below his collar is. */
function rideHead(m) {
  const h = RIDE.hidden;
  if (h && h !== m) { if (h.char && h.char.neck) h.char.neck.visible = true; h._carry = null; RIDE.hidden = null; }
  /* HIS RIFLE IS UP WHERE HE CAN SEE IT. Carried low or slung it is two or
     three frame heights under the picture (projected off the real rig), so a
     man on the march was a floating camera. At the high ready his hands are
     just under the bottom edge (10 to 30 percent of half a frame) and the rifle
     goes up from them. */
  if (m && m.char && m.char.neck && m.char.neck.isObject3D) { m.char.neck.visible = false; m._carry = "high"; RIDE.hidden = m; }
}
function ridePaint() {
  if (RIDE.lid) RIDE.lid.style.opacity = RIDE.dark > 0.01 ? RIDE.dark.toFixed(2) : "0";
  const w = Math.min(1, RIDE.hurt + (RIDE.on ? Math.max(0, 0.75 - RIDE.cap) * 0.9 : 0));
  if (RIDE.rim) RIDE.rim.style.opacity = w > 0.02 ? w.toFixed(2) : "0";
}
/* WHOSE EYES THIS FRAME (camera.js lockAlive asks when a ride is on). He is
   ridden down to the ground and for a beat after; a wounded man for as long as
   he is worth watching; a man who runs, until he is off the field. */
function rideAlive(dt) {
  let m = RIDE.m;
  const gone = !m || m.fled || m.inVeh || (m.group && !m.group.parent);
  if (!gone && (m.dead || m.downed)) {
    RIDE.deadT += dt;
    const hold = m.dead ? 2.6 : 9;
    RIDE.wantDark = RIDE.deadT > hold - 0.7 ? 1 : 0;
    if (RIDE.deadT < hold) return m;
  } else if (!gone) { RIDE.deadT = 0; RIDE.wantDark = 0; return m; }
  const at = m ? { x: m.pos.x, z: m.pos.z, sq: m.row != null && m.row >= 0 && STORE ? STORE.cols.sqd[m.row] : m.sq } : null;
  const n = ridePick(RIDE.team, at, m);
  if (!n) { RIDE.stop(); setCamMode("auto"); return null; }
  RIDE.passed++;
  rideTake(n, m && m.dead && Math.hypot(n.pos.x - m.pos.x, n.pos.z - m.pos.z) < 60 ? m : null);
  RIDE.dark = 1;
  return n;
}
/* WHERE HIS EYES ARE AND WHERE THEY POINT. Writes cam.fpEye, fpDir, fpUp,
   fpRoll and wFov (camera.js frameFp calls it for every man in first person,
   ridden or not). */
const RIDE_H = { stand: 1.62, crouch: 1.1, rush: 1.45, prone: 0.36 };
const _rv = { a: null };
function rideEyes(m, dt) {
  const R = RIDE, C = STORE && m.row != null && m.row >= 0 && MASS.on ? STORE.cols : null, r = m.row, ch = m.char;
  if (R.m !== m && !R.on) { R.m = m; R.fresh = true; R.exert = 0; R.hurt = 0; R.lookT = 0; R.ads = 0; }
  rideHead(m);
  const fx = Math.sin(m.yaw), fz = Math.cos(m.yaw);
  // ---- the eye: his drawn head, a thumb ahead of its middle
  let ex = m.pos.x + fx * 0.14, ey = m.pos.y + (m.downed ? 0.3 : RIDE_H[m.stance] || 1.62), ez = m.pos.z + fz * 0.14, tilt = 0, head = false;
  if (ch && ch.head && ch.head.isObject3D) {
    if (!_rv.a) _rv.a = V();
    ch.head.updateWorldMatrix(true, false);
    const e = ch.head.matrixWorld.elements;
    if (Number.isFinite(e[12] + e[13] + e[14]) && Math.hypot(e[12] - m.pos.x, e[14] - m.pos.z) < 2.5) {
      const l = Math.hypot(e[8], e[9], e[10]) || 1;
      ex = e[12] + e[8] / l * 0.1; ey = e[13] + e[9] / l * 0.1 + 0.03; ez = e[14] + e[10] / l * 0.1;
      const ul = Math.hypot(e[0], e[1], e[2]) || 1;
      head = true;
      tilt = Math.asin(Math.max(-1, Math.min(1, e[1] / ul)));         // how far his head is over on its side
    }
  }
  if (R.fresh) { R.x = ex; R.y = ey; R.z = ez; }
  // (his neck takes most of the bounce out of his stride; what is left is the picture of a man running)
  const kh = 1 - Math.exp(-dt / 0.045), kv = 1 - Math.exp(-dt / (!head ? 0.2 : m.dead ? 0.03 : 0.075));
  R.x += (ex - R.x) * kh; R.z += (ez - R.z) * kh; R.y += (ey - R.y) * kv;
  // ---- the body he is in
  const run = m.speed || 0;
  R.exert += ((run > 2.5 ? 1 : 0) - R.exert) * Math.min(1, dt / (run > 2.5 ? 5 : 14));
  const supp = C ? C.supp[r] : m.supp || 0;
  R.fear += (Math.min(1, supp / 1.6) - R.fear) * Math.min(1, dt * 4);
  R.hurt *= Math.exp(-dt / 0.8);
  if (C && !m.dead) {
    // A ROUND PAST HIS HEAD: he is off it before he has thought about it
    if (C.crackT[r] > R.crackT + 0.05) {
      if (R.crackT > -90) {
        const a = Math.atan2(C.hitX[r] - m.pos.x, C.hitZ[r] - m.pos.z) - R.yaw, sd = Math.sin(a) > 0 ? 1 : -1;
        const k = 0.6 + 0.6 * frand();
        feelKick(-0.34 * k, sd * 0.2 * k, sd * 0.3 * k, 0, -0.35 * k, 0);
      }
      R.crackT = C.crackT[r];
    }
    // HE IS HIT
    if (C.cap[r] < R.cap - 0.02) {
      const k = Math.min(1, (R.cap - C.cap[r]) * 2 + 0.35), h = C.hda[r];
      R.hurt = Math.min(1, R.hurt + k);
      feelKick(-0.9 * k, (frand() - 0.5) * 1.2 * k, (frand() - 0.5) * 1.4 * k, Math.sin(h) * 2.2 * k, -0.8 * k, Math.cos(h) * 2.2 * k, 3 * k);
    }
    R.cap = C.cap[r];
  }
  // ---- where he is looking
  const t = m.tgt && !m.tgt.dead && !m.tgt.fled ? m.tgt : null, aiming = !!(t && m.sees) && !m.downed;
  let wy = m.yaw, wp = 0, quick = 5;
  const at = function (x, y, z) { const dx = x - R.x, dz = z - R.z, d = Math.hypot(dx, dz); if (d > 0.6) { wy = Math.atan2(dx, dz); wp = Math.atan2(y - R.y, d); } return d; };
  if (m.dead) { wy = R.yaw; wp = R.pitch * 0.9; quick = 2; }
  else if (R.lookT > 0) { R.lookT -= dt; at(R.look.x, R.look.y, R.look.z); quick = 6; }
  else if (m.reloadT > 0 && !m.downed && run < 1) {
    // down at the magazine, and up again before it is home
    R.relT += dt; const u = Math.min(1, R.relT / 0.35) * Math.min(1, m.reloadT / 0.5);
    wp = -0.42 * u; wy = m.yaw - 0.08 * u;
  } else if (aiming) { const d = at(t.pos.x, t.pos.y + (t.aimY || 1.1), t.pos.z); quick = d < 25 ? 11 : 8; }
  else if (run > 1) {
    // where he is going, with a look over at them
    const vy = C ? Math.atan2(C.vx[r], C.vz[r]) : m.yaw;
    wy = vy; wp = m.stance === "prone" ? 0.02 : -0.15;          // (a man on loose ground watches where he puts his feet)
    if (C && C.lkT[r] > 0 && simT - C.lkT[r] < 20 && Math.sin(simT * 1.1 + (r % 7)) > 0.45) { const a = Math.atan2(C.lkx[r] - R.x, C.lkz[r] - R.z); wy = vy + Math.max(-0.8, Math.min(0.8, angTo(vy, a))); }
  } else if (m.downed) { wp = 0.12; wy = m.yaw + 0.35 * Math.sin(simT * 0.5); quick = 1.6; }
  else {
    // nobody in his sights: he searches his front, slowly, near and far
    R.scan += dt;
    let mid = m.yaw;
    if (C && C.lkT[r] > 0 && simT - C.lkT[r] < 25) mid = Math.atan2(C.lkx[r] - R.x, C.lkz[r] - R.z);
    const w = MASS.on && C && simT - C.contactT[r] < 25 ? 0.16 : 0.34;
    wy = mid + w * Math.sin(R.scan * 0.62 + (r || 0)) + w * 0.35 * Math.sin(R.scan * 1.7); wp = (m.stance === "prone" ? -0.02 : -0.12) + 0.05 * Math.sin(R.scan * 0.41);
    quick = 3;
  }
  if (!(m.reloadT > 0)) R.relT = 0;
  // a mate goes down beside him
  if (R.lookT <= 0 && !aiming && !m.dead && simT - (R.mateAt || -9) > 6) {
    for (let i = corpses.length - 1, k = 0; i >= 0 && k < 4; i--, k++) {
      const o = corpses[i];
      if (o === R.mate || o.team !== m.team || o === m || Math.hypot(o.pos.x - R.x, o.pos.z - R.z) > 14) continue;
      R.mate = o; R.mateAt = simT;
      if (R.mateN != null && corpses.length > R.mateN) { R.look.set(o.pos.x, o.pos.y + 0.5, o.pos.z); R.lookT = 0.9; }
      break;
    }
    R.mateN = corpses.length;
  }
  if (R.fresh) { R.yaw = wy; R.pitch = wp; R.vyaw = R.vpitch = 0; R.roll = 0; R.fresh = false; }
  // a head has weight: a critically damped turn, never a snap (two steps keep it honest on a slow frame)
  for (let s = 0; s < 2; s++) {
    const h = dt * 0.5, w = quick;
    R.vyaw += (w * w * angTo(R.yaw, wy) - 2 * w * R.vyaw) * h; R.yaw += R.vyaw * h;
    R.vpitch += (w * w * (wp - R.pitch) - 2 * w * R.vpitch) * h; R.pitch += R.vpitch * h;
  }
  R.yaw = Math.atan2(Math.sin(R.yaw), Math.cos(R.yaw));
  R.pitch = Math.max(-1.25, Math.min(1.25, R.pitch));
  // (tilt > 0: his left ear is up, he is over on his right side, so the frame's right side goes down)
  const wr = m.dead || m.downed ? Math.max(-1.2, Math.min(1.2, -tilt)) * 0.85 : -tilt * 0.25;
  R.roll += (wr - R.roll) * Math.min(1, dt * (m.dead ? 7 : 5));
  // ---- through the sights: once he has stopped and settled on a man
  R.still = aiming && run < 0.3 ? R.still + dt : 0;
  R.ads += ((R.still > 0.3 ? 1 : 0) - R.ads) * Math.min(1, dt * (R.still > 0.3 ? 5 : 9));
  // ---- the lens
  R.dark += (R.wantDark - R.dark) * Math.min(1, dt * (R.wantDark ? 6 : 3.2));
  ridePaint();
  const E = R.eyes, k = R.ads * R.ads * (3 - 2 * R.ads);
  // (his cheek comes down onto the stock, over the bore)
  E.set(R.x - Math.cos(R.yaw) * 0.05 * k, R.y - 0.035 * k, R.z + Math.sin(R.yaw) * 0.05 * k);
  if (!cam.fpEye) cam.fpEye = V();
  cam.fpEye.copy(E);
  cam.fpDir = R.yaw + cam.fpYaw;
  cam.fpUp = Math.max(-1.3, Math.min(1.3, R.pitch + cam.fpPitch));
  cam.fpRoll = R.roll;
  const far = t ? Math.hypot(t.pos.x - R.x, t.pos.z - R.z) : 0;
  cam.wFov = 68 - k * (far > 120 ? 32 : 22);
  cam.followM = m;
}
function angTo(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
/* what his chest and his hands do to the frame (feel.js camFeel adds it):
   radians of pitch, yaw and roll, and metres of rise */
const _rb = { p: 0, y: 0, r: 0, h: 0 };
function rideBreath(t, m) {
  const R = RIDE, e = R.exert, rate = 1.5 + 2.6 * e + 1.2 * R.fear, a = (0.0022 + 0.0085 * e) * (m.stance === "prone" ? 0.55 : 1) * (1 - 0.45 * R.ads);
  R.breath = (R.breath || 0) + rate * Math.min(0.05, t - (R.bt || t)); R.bt = t;
  const b = Math.sin(R.breath), q = R.fear * 0.0011;
  _rb.p = a * b + q * Math.sin(t * 53) + 0.004 * R.hurt * Math.sin(t * 31);
  _rb.y = a * 0.35 * Math.sin(R.breath * 0.5 + 1) + q * Math.sin(t * 47 + 2);
  _rb.r = a * 0.3 * Math.sin(R.breath * 0.5);
  _rb.h = (0.004 + 0.012 * e) * b;
  return _rb;
}
/* the probe's view of it (tools) */
RIDE.state = function () {
  const m = RIDE.m;
  return { on: RIDE.on, team: RIDE.team, id: m ? m.id : null, row: m && m.row != null ? m.row : null, dead: !!(m && m.dead), downed: !!(m && m.downed), passed: RIDE.passed,
    x: RIDE.x, y: RIDE.y, z: RIDE.z, yaw: RIDE.yaw, pitch: RIDE.pitch, roll: RIDE.roll, ads: RIDE.ads, exert: RIDE.exert, fear: RIDE.fear, hurt: RIDE.hurt, dark: RIDE.dark };
};
