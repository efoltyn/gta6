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
     NO DEAD AIR  a soldier's war is mostly walking and waiting. The first ride
                (2026-12-22) was a minute of sand and a wrecked car while men
                died three streets away. So: he is a man who is in the fight, with
                his mates round him; the picture opens on the first contact, not
                on the march to it; and when nothing has happened to him for four
                seconds (six and a half with an enemy in sight) it dips to black and opens on the next thing that does
                (the battle is run on behind it, step for step: loop.js warRoll).
                If nothing does, it opens in somebody it is happening to. ?skip=0
                leaves every second in
     THE FIRE   rounds landing near him throw up the ground, closer ones put it
                in his face; a burst or a wound takes his sight for a second; his
                mates call it

   RIDE.start(team) / RIDE.stop(). ?cam=ride, ride:a, ride:b. The camera row's
   SOLDIER button, or R. The arrows walk to the next man. Every src/battle file
   shares ONE script scope (docs/npcwar/ARCHITECTURE.md). It reads the battle
   and never writes it: riding a man cannot change what happens to him. */
const RIDE = {
  on: false, team: "red", m: null, hidden: null, passed: 0,
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vyaw: 0, vpitch: 0, fresh: true, eyes: null,
  ads: 0, still: 0, exert: 0, fear: 0, hurt: 0, cap: 1, crackT: -99, flashT: -99, lookT: 0, look: null, relT: 0,
  deadT: 0, dark: 0, wantDark: 0, lid: null, rim: null, scan: 0,
  evT: 0, hardT: 0, tryT: -9, viewT: -9, mateT: -9, clearT: -9, openT: 0, skip: null, skips: 0, log: [], foe: null, foeT: -9, foeAt: 0, mates: null, matesT: -9, grit: 0, daze: 0, gritEl: null, filt: "", sayT: -9, sq0: null,
};
const RIDE_SKIP = Q.get("skip") !== "0", RIDE_DULL = 4, RIDE_LONG = 6.5;
CBZ.npcwar.onBoot(function () {
  RIDE.eyes = V(); RIDE.look = V();
  try {
    const mk = function (id, css) { const d = document.createElement("div"); d.id = id; d.style.cssText = "position:fixed;inset:0;pointer-events:none;opacity:0;z-index:6;" + css; document.body.appendChild(d); return d; };
    RIDE.lid = mk("rideLid", "background:#000;");
    RIDE.rim = mk("rideRim", "background:radial-gradient(ellipse at center, rgba(0,0,0,0) 46%, rgba(38,4,2,.55) 78%, rgba(12,0,0,.92) 100%);");
    // the ground in his face: a few soft clots of it, thickest at the bottom
    RIDE.gritEl = mk("rideGrit", "background:radial-gradient(circle at 22% 88%, rgba(150,128,92,.95) 0, rgba(150,128,92,0) 34%),radial-gradient(circle at 71% 96%, rgba(138,118,86,.95) 0, rgba(138,118,86,0) 42%),radial-gradient(circle at 48% 60%, rgba(160,138,100,.5) 0, rgba(160,138,100,0) 30%),radial-gradient(circle at 88% 40%, rgba(150,128,92,.6) 0, rgba(150,128,92,0) 20%);");
  } catch (e) { RIDE.lid = RIDE.rim = null; }
});
function rideAble(m) { return !!m && !m.beast && !m.vehicle && !m.inVeh; }
/* WHO. An ordinary rifleman (never the leader when there is anybody else),
   in the squad nearest the enemy; or, when the last man fell, the nearest mate
   of his, his own squad first. Rows of the core have no body until somebody
   looks: MASS.rigOf gives him one. */
const _rpF = [], _rpB = [];
/* WHAT HE CAN SEE from where he is: how many of them are near enough to make
   out (RIDE_NEAR) with a clear line from his own eye. Being close to the enemy
   is not it: the nearest man to them is often the one flat behind the crest
   with a yard of sand in front of him. */
const RIDE_NEAR = 46;
// friends the lens would have in it: any squad's, three to eighteen metres off, ahead of him (four is plenty)
/* SOMEBODY ACROSS THE LENS. Men lie shoulder to shoulder, and the dead lie where
   they fell: a back a foot from his face was the right half of the picture for
   eight seconds (filmed 2026-12-22). Anybody down on the ground, or anybody at
   all, inside a long arm's reach and ahead of him. */
function rideCrowded(r, C, yaw) {
  const t = C.tgt[r], a = yaw != null ? yaw : t >= 0 ? Math.atan2(C.x[t] - C.x[r], C.z[t] - C.z[r]) : C.heading[r], hx = Math.sin(a), hz = Math.cos(a);
  for (let o = 0; o < STORE.rows; o++) {
    if (o === r || (C.life[o] !== 1 && C.life[o] !== 4)) continue;
    const dx = C.x[o] - C.x[r], dz = C.z[o] - C.z[r], d2 = dx * dx + dz * dz;
    // (a man lying is as long as he is tall: his middle can be a metre and a half off and his boots at the lens)
    const reach = C.down[o] || C.life[o] === 4 || C.post[o] === 2 ? 1.5 : 1.1;
    if (d2 < reach * reach && dx * hx + dz * hz > 0.05 * Math.sqrt(d2)) return true;
  }
  return false;
}
function rideMates(r, C) {
  const t = C.tgt[r], hx = t >= 0 ? C.x[t] - C.x[r] : Math.sin(C.heading[r]), hz = t >= 0 ? C.z[t] - C.z[r] : Math.cos(C.heading[r]), l = Math.hypot(hx, hz) || 1;
  let n = 0;
  for (let o = 0; o < STORE.rows && n < 4; o++) {
    if (o === r || C.side[o] !== C.side[r] || C.life[o] !== 1) continue;
    const dx = C.x[o] - C.x[r], dz = C.z[o] - C.z[r], d = Math.sqrt(dx * dx + dz * dz);
    if (d > 3 && d < 18 && (dx * hx + dz * hz) / l > 0.72 * d) n++;
  }
  return n;
}
/* A WALL IN HIS FACE. In a street fight a man may be shooting through a shop
   window at somebody in the back of the shop; the round goes through and the
   viewer sees a window. How much of his front is house inside fourteen metres
   (0..3): looked for above head height, so the car he is behind is not one. */
function rideWalled(r, C) {
  const B = CBZ.micro && CBZ.micro.segmentBlocked;
  if (!B || (typeof MAP !== "undefined" && MAP && MAP.terrainTrue)) return 0;
  const t = C.tgt[r], a = t >= 0 ? Math.atan2(C.x[t] - C.x[r], C.z[t] - C.z[r]) : C.heading[r], y = HOST.groundAt(C.x[r], C.z[r]) + 3.6;
  let n = 0;
  for (let k = -1; k <= 1; k++) if (B(C.x[r], y, C.z[r], C.x[r] + Math.sin(a + k * 0.38) * 14, y, C.z[r] + Math.cos(a + k * 0.38) * 14)) n++;
  return n;
}
function rideSees(r, C) {
  const I = MASS.I, ex = C.x[r], ez = C.z[r], ey = HOST.groundAt(ex, ez) + (C.post[r] === 2 ? 0.36 : C.post[r] === 1 ? 1.1 : 1.62);
  let n = 0, tried = 0;
  for (let o = 0; o < STORE.rows && tried < 14 && n < 4; o++) {
    if (C.side[o] === C.side[r] || (C.life[o] !== 1 && C.life[o] !== 2) || C.down[o]) continue;
    const dx = C.x[o] - ex, dz = C.z[o] - ez;
    if (dx * dx + dz * dz > RIDE_NEAR * RIDE_NEAR) continue;
    tried++;
    if (I.lineClear(ex, ey, ez, C.x[o], HOST.groundAt(C.x[o], C.z[o]) + (C.post[o] === 2 ? 0.3 : C.post[o] === 1 ? 0.95 : 1.4), C.z[o])) n++;
  }
  return n;
}
function ridePick(team, from, not) {
  let best = null, bs = 1e18;
  const foe = teamCOM[team === "red" ? "blue" : "red"];
  if (MASS.on && STORE) {
    const C = STORE.cols, sd = team === "blue" ? 1 : 0, n = STORE.rows;
    // the other side, thinned to a few hundred: only how near the nearest one is matters
    _rpF.length = 0;
    for (let r = 0, st = Math.max(1, Math.floor(n / 600)); r < n; r += st) if (C.side[r] !== sd && (C.life[r] === 1) && !C.down[r]) _rpF.push(r);
    let br = -1;
    _rpB.length = 0;
    for (let r = 0; r < n; r++) {
      if (C.side[r] !== sd || C.life[r] !== 1 || C.down[r] || (C.ext && C.ext[r]) || C.kind[r] !== 0) continue;
      if (not && not.row === r) continue;
      let fd = 1e9;
      for (let k = 0; k < _rpF.length; k++) { const o = _rpF[k], d = (C.x[o] - C.x[r]) * (C.x[o] - C.x[r]) + (C.z[o] - C.z[r]) * (C.z[o] - C.z[r]); if (d < fd) fd = d; }
      /* a man who is in it: seeing them, shot at, shooting. Not the one nearest
         to them: he is on the crest at arm's length and dead in four seconds
         (half of a clip was him dying, 2026-12-22). Twenty-five to forty-five
         metres off, behind something, his mates in front of him: he lasts, and
         the fight is in front of the lens instead of behind it. */
      const d0 = Math.sqrt(fd);
      let s = d0 < 24 ? (24 - d0) * 3 : Math.min(260, d0 - 24) * 0.6;
      if (C.cvk[r]) s -= 12;
      if (simT - C.contactT[r] < 6) s -= 30;
      if (C.tgt[r] >= 0 && C.expo[r] > 0) s -= 30;
      if (simT - C.crackT[r] < 4) s -= 35;
      if (simT - C.flashT[r] < 4) s -= 25;
      // with his mates about him, and ahead of him
      const q = C.sqd[r];
      let mates = 0;
      if (q >= 0) for (let j = 0; j < 10; j++) { const o = MASS.I.squads.mem[q * 10 + j]; if (o < 0 || o === r || C.life[o] !== 1) continue; const d = Math.hypot(C.x[o] - C.x[r], C.z[o] - C.z[r]); if (d > 2 && d < 17) mates += (d > 4 ? 1 : 0.5) * (Math.sin(C.heading[r]) * (C.x[o] - C.x[r]) + Math.cos(C.heading[r]) * (C.z[o] - C.z[r]) > 1 ? 1.6 : 0.7); }
      s -= Math.min(5, mates) * 8;
      s += (C.slot[r] === 0 ? 12 : 0) + (C.cap[r] < 0.7 ? 40 : 0) + (C.mag[r] + C.ammo[r] <= 0 ? 30 : 0) + (C.post[r] === 2 ? 34 : 0);       // (flat, his world is the yard of sand in front of him)
      if (from) s += Math.hypot(C.x[r] - from.x, C.z[r] - from.z) * 0.8 + (q === from.sq ? 0 : 15);
      _rpB.push([s, r]);
    }
    // the likeliest dozen, and what each of them has in front of him
    _rpB.sort(function (a, b) { return a[0] - b[0]; });
    for (let k = 0; k < _rpB.length && k < 24; k++) {
      const v = rideSees(_rpB[k][1], C), mt = rideMates(_rpB[k][1], C), s = _rpB[k][0] - (v ? 70 + 12 * v : 0) - 8 * mt + (mt ? 0 : 45) + (rideCrowded(_rpB[k][1], C) ? 60 : 0) + 32 * rideWalled(_rpB[k][1], C);
      if (s < bs) { bs = s; br = _rpB[k][1]; }
    }
    if (br >= 0) best = { row: br };
  }
  for (let i = 0; i < men.length; i++) {
    const m = men[i];
    if (m.team !== team || !rideAble(m) || m.puppet || m.dead || m.fled || m.downed || m.you || m === not) continue;
    const s = from ? Math.hypot(m.pos.x - from.x, m.pos.z - from.z) + (m.sq === from.sq ? 0 : 15) : Math.hypot(m.pos.x - foe.x, m.pos.z - foe.z) + (m.sqSlot === 0 ? 20 : 0);
    if (s < bs) { bs = s; best = m; }
  }
  if (!best) return null;
  return best.pos ? best : MASS.rigOf(best.row);
}
/* SOMETHING HAPPENED TO HIM. The log is what the check reads
   (tools/npcwar-ride-check.mjs): when, what. */
// (an enemy in sight is a reason to go on watching, not a thing that happened: hardT is the last of those)
function rideEvent(k) { RIDE.evT = simT; if (k !== "enemy") RIDE.hardT = simT; if (RIDE.log.length < 4000) RIDE.log.push({ t: simT, k: k }); }
// what would be worth opening the picture on, for the man in hand (a row), since `S` was noted
function rideNote(m) {
  const C = STORE && MASS.on && m && m.row != null && m.row >= 0 ? STORE.cols : null, r = m ? m.row : -1;
  return { m: m, r: r, C: !!C, crack: C ? C.crackT[r] : 0, flash: C ? C.flashT[r] : 0, cap: C ? C.cap[r] : 1, t: simT };
}
function rideHappens(S) {
  const m = S.m;
  if (!m || m.dead || m.fled || m.downed) return true;
  if (S.C) { const C = STORE.cols, r = S.r; return C.crackT[r] > S.crack + 0.01 || C.flashT[r] > S.flash + 0.01 || C.cap[r] < S.cap - 0.02 || C.life[r] !== 1 || !!C.down[r]; }
  const t = m.tgt;
  return !!(t && !t.dead && Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z) < 14);
}
function rideFirstContact() {
  if (MASS.on && MASS.I) { const L = MASS.I.led.firstShot; if (L[0] >= 0 || L[1] >= 0) return true; }
  for (let i = 0; i < men.length; i++) { const m = men[i], t = m.tgt; if (m.puppet || m.dead || m.vehicle) continue; if ((m.lastShotT || -9) > simT - 0.2) return true; if (t && !t.dead && Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z) < 14) return true; }
  return false;
}
/* NOT ON THE FIRST SHOT. That is one man on the crest by himself, and he was the
   first twelve seconds of the clip: sand and the tip of a rifle. It opens when
   there is somebody with the enemy in front of him and mates about him (or
   twenty-five seconds after the first shot, whatever there is). */
let _rrAt = -9;
function rideReady() {
  if (!rideFirstContact()) return false;
  if (!(MASS.on && MASS.I && STORE)) return true;
  const L = MASS.I.led.firstShot, f = L[0] < 0 ? L[1] : L[1] < 0 ? L[0] : Math.min(L[0], L[1]);
  if (simT - f > 25) return true;
  if (simT - _rrAt < 0.5 && simT >= _rrAt) return false;
  _rrAt = simT;
  const C = STORE.cols, sd = RIDE.team === "blue" ? 1 : 0;
  for (let r = 0; r < STORE.rows; r++) {
    if (C.side[r] !== sd || C.life[r] !== 1 || C.down[r] || (C.ext && C.ext[r]) || C.post[r] === 2 || C.tgt[r] < 0) continue;
    if (rideMates(r, C) > 1 && rideSees(r, C) > 0 && rideWalled(r, C) < 2) return true;
  }
  return false;
}
/* THE CUT FORWARD. One man's war, with the waiting taken out of it. */
function rideSkip(first, pass) {
  if (!RIDE_SKIP || RIDE.skip || over) return;
  if (!first) {
    /* A CUT IS A CUT. He is left for somebody who has the enemy in front of him,
       at once, with nothing in between: the picture used to dip to black for it,
       and when nobody had, it stayed black while the battle was run on (four
       seconds of it, filmed 2026-12-22). With nobody better off he stays where he
       is. Only a real lull, ten seconds of nothing to anybody, is cut out. */
    if (simT < RIDE.tryT && simT > RIDE.tryT - 1) return;
    RIDE.tryT = simT + 0.6;
    const n = ridePick(RIDE.team, null, RIDE.m);
    // (with nothing at all in his own picture, or somebody's back across it, a man among his mates will do)
    const poor = simT - Math.max(RIDE.viewT, RIDE.mateT) > 1.2 || simT - RIDE.clearT > 0.6;
    if (n && n !== RIDE.m && n.row != null && n.row >= 0 && STORE && !rideCrowded(n.row, STORE.cols) && (rideSees(n.row, STORE.cols) || (poor && rideMates(n.row, STORE.cols) > 1))) {
      RIDE.passed++; RIDE.skips++; rideTake(n, null); RIDE.dark = 0; RIDE.wantDark = 0; RIDE.openT = simT; rideEvent("open");
      return;
    }
    if (simT - Math.max(RIDE.hardT, RIDE.openT, RIDE.viewT) < 10) return;
    pass = false;
  }
  RIDE.skip = { first: !!first, pass: !!pass, done: 0, max: first ? 150 : 12, S: rideNote(RIDE.m), t0: performance.now(), rolled: 0 };
  RIDE.wantDark = 1;
}
function rideSkipStep() {
  const R = RIDE, K = R.skip;
  if (R.dark < 0.93 && !(K.first && K.done === 0)) return;       // (not until the picture is dark)
  R.dark = 1;
  if (K.pass) {
    // straight into somebody who has them in front of him: no time passes
    const n = ridePick(R.team, null, R.m);
    if (n && n.row != null && n.row >= 0 && STORE && rideSees(n.row, STORE.cols)) { R.passed++; rideTake(n, null); R.skip = null; R.skips++; R.wantDark = 0; R.dark = 1; R.openT = simT; rideEvent("open"); return; }
    K.pass = false;                                                 // (nobody has: on to when somebody does)
  }
  const hit = warRoll(5, CURTAIN.on ? 170 : COARSE ? 16 : 30, K.first ? rideReady : function () { return rideHappens(K.S); });
  K.done += warRoll.done;
  if (over) { R.skip = null; R.wantDark = 0; return; }
  // (behind a black picture for half a second and no longer; the opening has the loading screen over it: loop.js CURTAIN)
  const late = !CURTAIN.on && ++K.rolled > (COARSE ? 24 : 14);
  if (!hit && !late && K.done < K.max) return;
  const m = R.m, bad = !m || m.dead || m.downed || m.fled || (m.group && !m.group.parent);
  if (K.first || !hit || bad) {
    // whoever is in the thick of it now; then on to the next thing that happens to HIM
    const n = ridePick(R.team, bad && m ? { x: m.pos.x, z: m.pos.z, sq: -2 } : null, bad ? m : null);
    if (!n) { R.skip = null; R.wantDark = 0; return; }
    if (n !== m) { if (!K.first) R.passed++; rideTake(n, null); }
    R.wantDark = 1; R.dark = 1;
    if (!late && (K.tries = (K.tries || 0) + 1) < 4 && (K.first || bad)) { K.first = false; K.done = 0; K.max = 12; K.S = rideNote(n); return; }
  }
  R.skip = null; R.skips++; R.wantDark = 0; R.fresh = true; R.openT = simT; rideEvent("open");
}
/* WHAT HIS MATES SAY. A few words over the man who says them (systems/
   speech.js), when there is a reason to and never two at once. */
const RIDE_SAY = {
  contact: ["Contact! Front!", "There! Straight ahead!", "I see them!"], down: ["Man down!", "He's hit! He's hit!", "Medic!"], frag: ["Frag out!"], nade: ["Grenade!", "Grenade! Get down!"],
  move: ["Moving!", "Cover me!", "Go, go!"], reload: ["Reloading!", "Changing mags!"], close: ["Get down!", "They've got us!", "Stay low!"], hit: ["You're hit! Stay with me!"],
};
function rideSay(kind, who) {
  const R = RIDE;
  if (!CBZ.speech || !CBZ.speech.say || simT - R.sayT < 2.4 || !R.m) return;
  let m = who || null;
  if (!m) {
    let bd = 20 * 20;
    for (let i = 0; i < men.length; i++) {
      const o = men[i];
      if (o === R.m || o.team !== R.team || o.dead || o.downed || !rideAble(o) || !o.group || !o.group.visible) continue;
      const dx = o.pos.x - R.x, dz = o.pos.z - R.z, d2 = dx * dx + dz * dz;
      if (d2 < bd && dx * Math.sin(R.yaw) + dz * Math.cos(R.yaw) > 0) { bd = d2; m = o; }
    }
  }
  if (!m || m === R.m) return;
  const L = RIDE_SAY[kind];
  R.sayT = simT;
  try { CBZ.speech.say(m, L[Math.floor(frand() * L.length)], { ear: 45, secs: 1.7, important: true }); } catch (e) {}
}
/* A ROUND IN THE GROUND BESIDE HIM (mass.js calls it for every strike near the
   lens). The gun's own puff is a real one, a hand high; standing next to it, it
   is dirt going up past your face. */
function rideLand(x, y, z, r, mat) {
  const R = RIDE;
  if (!R.on || R.dark > 0.6) return;
  const d = Math.hypot(x - R.x, y - R.y, z - R.z);
  if (d > 18) return;
  rideEvent("strike");
  const hard = !(mat === "sand" || mat === "dirt" || mat === "snow" || mat === "ground"), c = groundColor(hard ? "dirt" : mat === "ground" ? "sand" : mat);
  const cr = hard ? 0.62 : ((c >> 16) & 255) / 255, cg = hard ? 0.6 : ((c >> 8) & 255) / 255, cb = hard ? 0.57 : (c & 255) / 255;
  if (CBZ.munitions && CBZ.munitions.smoke) for (let i = 0; i < 3; i++) {
    try { CBZ.munitions.smoke(x, y + 0.06, z, (frand() - 0.5) * 1.1, 1.9 + 1.5 * i + frand(), (frand() - 0.5) * 1.1, 0.07, 0.3 + 0.16 * i, 0.75 + 0.25 * i, 0.55 - 0.1 * i, cr, cg, cb, { drag: 2.4, rise: -0.6, wind: 0.8 }); } catch (e) {}
  }
  if (d < 6) {
    const k = 1 - d / 6, a = Math.atan2(x - R.x, z - R.z) - R.yaw, sd = Math.sin(a) > 0 ? 1 : -1;
    feelKick(-0.3 * k, sd * 0.25 * k, sd * 0.25 * k, 0, -0.3 * k, 0);
    if (d < 3.2) R.grit = Math.min(1, R.grit + 0.75 * (1 - d / 3.2) + 0.15);
    rideSay("close");
  }
}
function rideNade(n, m, d2) {
  const R = RIDE;
  if (!R.on || R.dark > 0.6) return;
  const d = Math.hypot(n.x1 - R.x, n.z1 - R.z);
  if (n.k === "throw") {
    if (m && m.team === R.team && d < 60) rideSay("frag", m);
    else if (d < 13) { R.look.set(n.x1, HOST.groundAt(n.x1, n.z1), n.z1); R.lookT = 0.8; R.lookIn = n.rel + n.fly * 0.7; rideSay("nade"); rideEvent("grenade"); }
    return;
  }
  if (d < 90) rideEvent("burst");
  if (d < 16) { const k = 1 - d / 16; R.daze = Math.min(1, R.daze + k); if (d < 9) R.grit = Math.min(1, R.grit + 0.4 + k * 0.6); }
}
/* THE MEN ROUND HIM, three times a second: a mate hit is seen, an enemy in the
   open in front of him is seen. */
function rideRound(m, C, r) {
  const R = RIDE;
  if (simT - R.matesT < 0.3 && simT >= R.matesT) return;
  R.matesT = simT;
  const q = C.sqd[r], I = MASS.I, now_ = {};
  if (q >= 0) for (let j = 0; j < 10; j++) {
    const o = I.squads.mem[q * 10 + j];
    if (o < 0 || o === r) continue;
    const ok = C.life[o] === 1 && !C.down[o];
    now_[o] = ok;
    if (R.sq0 && R.sqOf === q && R.sq0[o] && !ok && C.life[o] !== 3 && C.life[o] !== 2) {
      const d = Math.hypot(C.x[o] - R.x, C.z[o] - R.z);
      if (d < 28) { rideEvent("mate"); if (!m.sees || d < 9) { R.look.set(C.x[o], HOST.groundAt(C.x[o], C.z[o]) + 0.5, C.z[o]); R.lookT = 1.0; } rideSay("down"); }
    }
  }
  R.sq0 = now_; R.sqOf = q;
  if (!rideCrowded(r, C, R.yaw)) R.clearT = simT;
  // somebody of his own in the picture is something to look at too
  for (let o = 0, hx = Math.sin(R.yaw), hz = Math.cos(R.yaw); o < STORE.rows; o++) {
    if (o === r || C.side[o] !== C.side[r] || C.life[o] !== 1) continue;
    const dx = C.x[o] - R.x, dz = C.z[o] - R.z, d2 = dx * dx + dz * dz;
    if (d2 < 400 && d2 > 1 && dx * hx + dz * hz > 0.76 * Math.sqrt(d2)) { R.mateT = simT; break; }
  }
  // the nearest enemy he has a line to, in front of him
  const e = STORE.rows, fx = Math.sin(R.yaw), fz = Math.cos(R.yaw), L = [];
  for (let o = 0; o < e; o++) {
    if (C.side[o] === C.side[r] || (C.life[o] !== 1 && C.life[o] !== 2)) continue;
    const dx = C.x[o] - R.x, dz = C.z[o] - R.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d > 130 || dx * fx + dz * fz < 0.4 * d) continue;
    L.push([d, o]);
  }
  L.sort(function (a, b) { return a[0] - b[0]; });
  R.foe = null;
  for (let i = 0; i < L.length && i < 5; i++) {
    const o = L[i][1], y = HOST.groundAt(C.x[o], C.z[o]) + (C.post[o] === 2 ? 0.25 : C.post[o] === 1 ? 0.9 : 1.4);
    if (!I.lineClear(R.x, R.y, R.z, C.x[o], y, C.z[o])) continue;
    R.foe = o; R.foeY = y;
    if (simT - R.foeT > 12) rideSay("contact");
    R.foeT = simT;
    if (L[i][0] < RIDE_NEAR) { rideEvent("enemy"); R.viewT = simT; }
    break;
  }
}
function rideTake(m, from) {
  rideHead(null);
  RIDE.m = m; RIDE.fresh = true; RIDE.deadT = 0; RIDE.ads = 0; RIDE.still = 0; RIDE.exert = 0; RIDE.hurt = 0;
  RIDE.cap = 1; RIDE.crackT = RIDE.flashT = -99; RIDE.lookT = 0; RIDE.wantDark = 0;
  if (!m) return;
  if (m.row != null && m.row >= 0 && STORE) { const C = STORE.cols; RIDE.cap = C.cap[m.row]; RIDE.crackT = C.crackT[m.row]; }
  RIDE.sq0 = null; RIDE.foe = null; RIDE.lookIn = 0; RIDE.evT = RIDE.hardT = RIDE.viewT = RIDE.clearT = simT;
  if (from) { RIDE.look.copy(from.pos); RIDE.look.y += 0.4; RIDE.lookT = 1.3; }       // (the man you were)
  lockTo(m);
  cam.fpIdle = 9;
}
RIDE.start = function (team) {
  RIDE.team = team || (cam.followM && !cam.followM.beast ? cam.followM.team : null) || youTeam() || "red";
  const f = cam.followM;
  const m = f && rideAble(f) && !f.dead && !f.fled && f.team === RIDE.team && f.row != null ? f : ridePick(RIDE.team, null, null) || ridePick(RIDE.team = RIDE.team === "red" ? "blue" : "red", null, null);
  if (!m) return null;
  RIDE.on = true; RIDE.passed = 0; RIDE.skips = 0; RIDE.log.length = 0; RIDE.openT = simT;
  MASS.onLand = rideLand; MASS.onNade = rideNade;
  cam.lockM = m;
  setCamMode("fp");
  rideTake(m, null);
  RIDE.dark = 1;                              // the picture opens...
  if (!rideHappensNow()) rideSkip(true);      // ...on the fight, not on the walk to it
  paintCam();
  return m;
};
// is he in it already? (a ride started in the middle of a battle)
function rideHappensNow() {
  const m = RIDE.m;
  if (!m || !(MASS.on && STORE && m.row != null && m.row >= 0)) return rideFirstContact();
  const C = STORE.cols, r = m.row;
  return simT - C.crackT[r] < 3 || simT - C.flashT[r] < 3 || (C.tgt[r] >= 0 && C.expo[r] > 0);
}
/* THE LAST OF IT. It is over (scoring.js endWar, before the card comes up): the
   last thing seen is men, the ones still standing, not an empty crossing. */
function rideLast() {
  const m = RIDE.m;
  if (!RIDE.on || !(MASS.on && STORE)) return;
  const C = STORE.cols, ok = function (n) { return n && n.row != null && n.row >= 0 && !rideCrowded(n.row, C) && (rideMates(n.row, C) > 0 || rideSees(n.row, C) > 0); };
  if (m && !m.dead && !m.downed && !m.fled && ok(m)) return;
  for (const t of [RIDE.team, RIDE.team === "red" ? "blue" : "red"]) {
    const n = ridePick(t, null, m);
    if (!ok(n)) continue;
    if (n !== m) { RIDE.team = t; RIDE.passed++; rideTake(n, null); RIDE.dark = 0; RIDE.wantDark = 0; RIDE.skip = null; RIDE.openT = simT; }
    return;
  }
}
RIDE.stop = function () { if (!RIDE.on && !RIDE.hidden) return; RIDE.on = false; RIDE.m = null; RIDE.skip = null; MASS.onLand = MASS.onNade = null; rideHead(null); RIDE.wantDark = 0; RIDE.dark = 0; RIDE.hurt = RIDE.grit = RIDE.daze = 0; ridePaint(); };
RIDE.next = function () {
  const m = RIDE.m, n = ridePick(RIDE.team, m ? { x: m.pos.x, z: m.pos.z, sq: -2 } : null, m);
  if (n) { rideTake(n, null); RIDE.dark = 0.8; }
  return n;
};
/* INSIDE HIS HEAD: the head, the helmet and the glasses of the man you are
   are not drawn; everything below his collar is. */
function rideHead(m) {
  const h = RIDE.hidden;
  if (h && h !== m) { rideBody(h, false); if (h._rideQ && h.group) { h.group.quaternion.copy(h._rideQ); h._rideQ = null; h.group.rotation.y = h.yaw || 0; } if (h.char && h.char.neck) h.char.neck.visible = true; h._carry = null; RIDE.hidden = null; }
  /* HIS RIFLE IS UP WHERE HE CAN SEE IT. Carried low or slung it is two or
     three frame heights under the picture (projected off the real rig), so a
     man on the march was a floating camera. At the high ready his hands are
     just under the bottom edge (10 to 30 percent of half a frame) and the rifle
     goes up from them. */
  if (m && m.char && m.char.neck && m.char.neck.isObject3D) { m.char.neck.visible = false; m._carry = "high";
    RIDE.hidden = m; }
}
function ridePaint() {
  if (RIDE.lid) RIDE.lid.style.opacity = RIDE.dark > 0.01 ? RIDE.dark.toFixed(2) : "0";
  const w = Math.min(0.72, RIDE.hurt + (RIDE.on ? Math.max(0, 0.75 - RIDE.cap) * 0.9 : 0));     // (blood in his eyes, not a black picture)
  if (RIDE.rim) RIDE.rim.style.opacity = w > 0.02 ? w.toFixed(2) : "0";
  if (RIDE.gritEl) RIDE.gritEl.style.opacity = RIDE.grit > 0.02 ? Math.min(0.85, RIDE.grit).toFixed(2) : "0";
  /* HIS SIGHT GOES for a moment when he is hit or a burst goes off beside him */
  if (CBZ.canvasFilter && !COARSE) {
    const b = Math.min(1, RIDE.hurt * 0.9 + RIDE.daze) * (RIDE.on ? 1 : 0), q = Math.round(b * 10) / 10;
    const f = q > 0.05 ? "blur(" + (q * 4).toFixed(1) + "px) saturate(" + (1 - 0.65 * q).toFixed(2) + ") contrast(" + (1 + 0.15 * q).toFixed(2) + ")" : "";
    if (f !== RIDE.filt) { RIDE.filt = f; try { CBZ.canvasFilter("ride", f); } catch (e) {} }
  }
}
/* WHOSE EYES THIS FRAME (camera.js lockAlive asks when a ride is on). He is
   ridden down to the ground and for a beat after; a wounded man for as long as
   he is worth watching; a man who runs, until he is off the field. */
function rideAlive(dt) {
  if (RIDE.skip) { rideSkipStep(); if (!RIDE.on) return null; return RIDE.m; }
  let m = RIDE.m;
  const gone = !m || m.fled || m.inVeh || (m.group && !m.group.parent);
  // (his hands are up: you are there while they come for him, and then he is out of it)
  const taken = !gone && !m.dead && MASS.on && STORE && m.row >= 0 && STORE.cols.down[m.row] === 2;
  if (!gone && (m.dead || m.downed || taken)) {
    RIDE.deadT += dt;
    const hold = taken ? 9 : m.dead ? 1.05 : 1.25;          // (it has been nine seconds, and then two and a half; what is worth seeing of it is the first one)
    RIDE.wantDark = RIDE.deadT > hold - 0.28 ? 1 : 0;
    if (RIDE.deadT < hold) return m;
  } else if (!gone) {
    RIDE.deadT = 0; RIDE.wantDark = 0;
    // nothing has happened to him for a while: on to the next thing that does
    if (!over && speed > 0 && RIDE.dark < 0.1 && MASS.on && m.row >= 0 && ((simT - RIDE.openT > 2.6 && simT - Math.max(RIDE.viewT, RIDE.mateT) > 1.5 && simT - RIDE.hardT > 0.7) ||      // (nothing in the picture)
      (simT - RIDE.openT > 1.2 && simT - RIDE.clearT > 0.8) ||                                                                     // (somebody's back across it)
      (simT - RIDE.openT > 5 && simT - RIDE.viewT > 4 && simT - RIDE.hardT > 2.2)))                                                                       // (his mates, and no war)
      rideSkip(false, true);
    else if (!over && speed > 0 && RIDE.dark < 0.1 && (simT - RIDE.evT > RIDE_DULL || simT - RIDE.hardT > RIDE_LONG)) rideSkip(false);
    return RIDE.m;                              // (the man he is in now: a cut may just have changed him)
  }
  const at = m ? { x: m.pos.x, z: m.pos.z, sq: m.row != null && m.row >= 0 && STORE ? STORE.cols.sqd[m.row] : m.sq } : null;
  const n = ridePick(RIDE.team, at, m);
  if (!n) { RIDE.stop(); setCamMode("auto"); return null; }
  RIDE.passed++;
  rideTake(n, m && m.dead && Math.hypot(n.pos.x - m.pos.x, n.pos.z - m.pos.z) < 60 ? m : null);
  RIDE.dark = 0.85; RIDE.wantDark = 0; RIDE.openT = simT;
  return n;
}
/* WHERE HIS EYES ARE AND WHERE THEY POINT. Writes cam.fpEye, fpDir, fpUp,
   fpRoll and wFov (camera.js frameFp calls it for every man in first person,
   ridden or not). */
/* THE LENS IN HIS HEAD, AND THE GUN IN FRONT OF IT. A lens put where his eyes
   are, with the arms left as the battle poses them, looked at its own rifle from
   whatever side it happened to be on: thirty degrees up at the high ready, so
   the sight stood beside the gun; a sleeve and a receiver over half the picture
   when he lay down (filmed 2026-12-22; 32 to 47 percent of the frame, measured
   on the real rig by tools/npcwar-view-check.mjs). So the view is built from the
   gun, as he would hold it to use it:
     THE HOLD  for this one picture he has it in the shoulder (CBZ.gunHold.ready,
               the aimed hold every man uses) and square to the way he looks
     THE EYE   stands at a fixed place about the gun's own sight anchor: a hand
               above it and to its left, and, as he takes aim, straight behind it
     HIMSELF   his chest, legs and upper arms are not drawn for his own lens
               (rideBody): they are where a lens would be looking through them
   The tool runs these functions as they stand here. Nothing in them reads or
   changes what he decides. */
const RIDE_EYE = { back: 0.32, up: 0.088, left: 0.095 };
const _rl = { p: null, q: null, b: null, u: null, r: null, h: null, d: null, e: null };
function rideArmed(m) {
  const ch = m && m.char, w = m && m._weaponProp;
  return !!(ch && w && w.visible && w.parent && !m.dead && !m.downed && !m.ragdoll && !m._hands && CBZ.gunHold && CBZ.gunHold.ready && CBZ.gunAnchors);
}
/* THE GUN IS ON THE LINE OF HIS LOOK, UPRIGHT, IN EVERY POSE. The hold is solved
   against a chest, and a chest leans, crouches, lies down, is knocked about.
   Correcting the arms for each of those was a list that never ended. Nothing of
   him but the gun and the forearms is drawn here and the eye is placed by the
   gun, so for this one picture the whole man is turned until the gun's own frame
   is the lens's. animFrame (tick.js) turns him back before anything reads him. */
function rideHold(m, yaw, pitch) {
  if (!rideArmed(m)) return false;
  const ch = m.char, g = m.group, w = m._weaponProp;
  if (!CBZ.gunHold.ready(ch, w, true)) return false;
  if (!_rl.b) for (const k of ["p", "b", "u", "r", "h"]) _rl[k] = new THREE.Vector3();
  if (!_rl.q) { _rl.q = new THREE.Quaternion(); _rl.d = new THREE.Quaternion(); _rl.e = new THREE.Euler(0, 0, 0, "YXZ"); }
  if (!m._rideQ) m._rideQ = g.quaternion.clone();
  g.updateMatrixWorld(true);
  w.getWorldQuaternion(_rl.q).invert();
  _rl.e.set(pitch, yaw + Math.PI, 0);                                     // (a gun points down its own -Z, as a lens does)
  g.quaternion.premultiply(_rl.d.setFromEuler(_rl.e).multiply(_rl.q));
  g.updateMatrixWorld(true);
  return true;
}
// where the lens stands: writes o.x, y, z; false when he has no gun up to look past (the lens is his head's then)
function rideLens(m, yaw, pitch, ads, o) {
  const prop = m._weaponProp, A = CBZ.gunAnchors.activeSight(prop), S = A && A.sight;
  if (!S || !S.pos || !S.rear || !_rl.b) return false;
  prop.localToWorld(_rl.p.copy(S.rear));                                  // the sight's own window
  prop.getWorldQuaternion(_rl.q);
  _rl.b.set(0, 0, -1).applyQuaternion(_rl.q); _rl.u.set(0, 1, 0).applyQuaternion(_rl.q); _rl.r.crossVectors(_rl.b, _rl.u);
  // through a telescope there is nothing to show but the inside of a tube: he looks just over it
  const tube = !!(A.optic && A.optic.mag > 2), k = ads * ads * (3 - 2 * ads);
  const near = tube ? 0.30 : Math.max(0.2, S.eyeRelief || 0.2);          // (aiming: the eye where that sight wants it)
  const back = RIDE_EYE.back + (near - RIDE_EYE.back) * k, up = RIDE_EYE.up + ((tube ? 0.062 : 0) - RIDE_EYE.up) * k, left = RIDE_EYE.left * (1 - k);
  o.x = _rl.p.x - _rl.b.x * back + _rl.u.x * up - _rl.r.x * left;
  o.y = _rl.p.y - _rl.b.y * back + _rl.u.y * up - _rl.r.y * left;
  o.z = _rl.p.z - _rl.b.z * back + _rl.u.z * up - _rl.r.z * left;
  return true;
}
/* what of him his own lens draws: the gun, the hands, the forearms. By layer,
   mesh by mesh, so what hangs on a hidden part is still drawn. */
function rideBody(m, own) {
  const ch = m && m.char, g = m && m.group;
  if (!ch || !g) return;
  const armed = rideArmed(m), J = armed || m._hands || (m.fists && !m.dead && !m.downed) ? ch.low || {} : {}, w = armed ? m._weaponProp : null;        // (down, or empty-handed: nothing of him)
  g.traverse(function (o) {
    if (!o.isMesh) return;
    let keep = !own;
    for (let u = o; !keep && u && u !== g; u = u.parent) if (u === w || u === J.ra || u === J.la) keep = true;
    if (keep) o.layers.enable(0); else o.layers.disable(0);
  });
}
/* END OF THE LENS */
const RIDE_H = { stand: 1.62, crouch: 1.1, rush: 1.45, prone: 0.36 };
const _rv = { a: null, b: null, e: null }, _ro = { x: 0, y: 0, z: 0 };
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
  R.hurt *= Math.exp(-dt / 0.8); R.grit *= Math.exp(-dt / 0.9); R.daze *= Math.exp(-dt / 1.1);
  if (C && !m.dead) {
    // A ROUND PAST HIS HEAD: he is off it before he has thought about it
    rideRound(m, C, r);
    if (C.flashT[r] > R.flashT + 0.01) { if (R.flashT > -90) rideEvent("fires"); R.flashT = C.flashT[r]; }
    if (C.crackT[r] > R.crackT + 0.05) {
      rideEvent("crack");
      if (R.crackT > -90) {
        const a = Math.atan2(C.hitX[r] - m.pos.x, C.hitZ[r] - m.pos.z) - R.yaw, sd = Math.sin(a) > 0 ? 1 : -1;
        const k = 0.6 + 0.6 * frand();
        feelKick(-0.34 * k, sd * 0.2 * k, sd * 0.3 * k, 0, -0.35 * k, 0);
      }
      R.crackT = C.crackT[r];
    }
    // HE IS HIT
    if (C.cap[r] < R.cap - 0.02) {
      rideEvent("hit"); rideSay("hit");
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
  if (R.lookIn > 0) R.lookIn -= dt;
  // (down, he looks out past the top of his head, the way his body points: looking along the way he had been
  //  facing put the lens through his own back, a frame of webbing and nothing else)
  let lie = null;
  if ((m.dead || m.downed) && head && ch.parts && ch.parts.ll) {
    if (!_rv.b) _rv.b = V();
    ch.parts.ll.getWorldPosition(_rv.b);
    const bx = ex - _rv.b.x, bz = ez - _rv.b.z;
    if (Math.hypot(bx, bz) > 0.3) lie = Math.atan2(bx, bz);
  }
  if (lie != null && CBZ.micro && CBZ.micro.segmentBlocked && !(typeof MAP !== "undefined" && MAP && MAP.terrainTrue)) {
    // (he fell against a wreck: he looks the way that is open, or up)
    if (!(R.lieFor === m)) {
      R.lieFor = m; R.lieTurn = 0; R.lieUp = 0;
      const shut = function (t) { return CBZ.micro.segmentBlocked(ex, ey + 0.08, ez, ex + Math.sin(lie + t) * 2.2, ey + 0.3, ez + Math.cos(lie + t) * 2.2); };
      let ok = false; for (const t of [0, 0.8, -0.8, 1.6, -1.6, 2.5, -2.5]) if (!shut(t)) { R.lieTurn = t; ok = true; break; }
      if (!ok) R.lieUp = 0.8;
    }
    lie += R.lieTurn; wp = R.lieUp;
  }
  if (lie != null) { wy = lie + (m.dead ? 0 : 0.3 * Math.sin(simT * 0.7)); wp = Math.max(0.06, wp); quick = 4.2; }
  else if (m.dead) { wy = R.yaw; wp = R.pitch * 0.9; quick = 2; }
  else if (R.lookT > 0 && !(R.lookIn > 0)) { R.lookT -= dt; at(R.look.x, R.look.y, R.look.z); quick = 6; }
  else if (!m.dead && CBZ.warActing && CBZ.warActing.eyes(m, _rv.e || (_rv.e = V()))) {
    // his hands on somebody, or on himself: he looks at what he is doing, and up now and then
    const e = _rv.e, dx = e.x - R.x, dz = e.z - R.z, d = Math.hypot(dx, dz), up = Math.max(0, Math.sin(simT * 0.9 + (r || 0)) - 0.8) * 3.5;
    wy = d > 0.12 ? Math.atan2(dx, dz) : m.yaw; wp = Math.max(-1.1, Math.atan2(e.y - R.y, Math.max(0.2, d))) * (1 - up); quick = 5;
  }
  else if (m.reloadT > 0 && !m.downed && run < 1) {
    // down at the magazine, and up again before it is home
    R.relT += dt; const u = Math.min(1, R.relT / 0.35) * Math.min(1, m.reloadT / 0.5);
    wp = (m.stance === "prone" ? -0.08 : -0.42) * u; wy = m.yaw - 0.08 * u;       // (flat, the gun is up by his face)
  } else if (aiming) { const d = at(t.pos.x, t.pos.y + (t.aimY || 1.1), t.pos.z); quick = d < 25 ? 11 : 8; }
  else if (R.foe != null && simT - R.foeT < 0.8 && run < 1.5 && C) { at(C.x[R.foe], R.foeY, C.z[R.foe]); quick = 6; }     // there he is
  else if (C && simT - C.crackT[r] < 1.6 && run < 1.5) { at(C.hitX[r], HOST.groundAt(C.hitX[r], C.hitZ[r]) + 1.1, C.hitZ[r]); quick = 6; }   // where that came from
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
  const cut = R.fresh;
  if (R.fresh) { R.yaw = wy; R.pitch = wp; R.vyaw = R.vpitch = 0; R.roll = 0; R.fresh = false; }
  // a head has weight: a critically damped turn, never a snap (two steps keep it honest on a slow frame)
  for (let s = 0; s < 2; s++) {
    const h = dt * 0.5, w = quick;
    R.vyaw += (w * w * angTo(R.yaw, wy) - 2 * w * R.vyaw) * h;
    R.vyaw = Math.max(-6.2, Math.min(6.2, R.vyaw)); R.yaw += R.vyaw * h;               // (a man whips his head round at about a turn a second, not faster)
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
  R.dark += (R.wantDark - R.dark) * Math.min(1, dt * (R.wantDark ? 11 : 7));
  ridePaint();
  const E = R.eyes, k = R.ads * R.ads * (3 - 2 * R.ads);
  E.set(R.x, R.y, R.z);
  /* the gun up, and the eye behind it (above). Its place is kept about his own
     body, so a man running does not leave his rifle behind the lens. */
  let gk = 0;
  const held = rideHold(m, R.yaw, R.pitch);
  if (held && CBZ.warActing) CBZ.warActing.over(m);          // (it has stopped firing: his left hand is at it)
  if (held && rideLens(m, R.yaw, R.pitch, R.ads, _ro)) {
    gk = 1;
    const ox = _ro.x - m.pos.x, oy = _ro.y - m.pos.y, oz = _ro.z - m.pos.z;
    if (cut || !(R.gunK > 0.02)) { R.gx = ox; R.gy = oy; R.gz = oz; }
    R.gx += (ox - R.gx) * kh; R.gy += (oy - R.gy) * kh; R.gz += (oz - R.gz) * kh;
  }
  R.gunK = cut ? gk : (R.gunK || 0) + (gk - (R.gunK || 0)) * Math.min(1, dt * 9);
  if (R.gunK > 0.01) { const j = R.gunK; E.set(E.x + (m.pos.x + R.gx - E.x) * j, E.y + (m.pos.y + R.gy - E.y) * j, E.z + (m.pos.z + R.gz - E.z) * j); }
  const up_ = gk + (m.dead || m.downed ? 2 : 0) + (m._hands ? 4 : 0);
  if (R.bodyOf !== m || R.bodyUp !== up_ || (R.bodyT = (R.bodyT || 0) - dt) < 0) { R.bodyOf = m; R.bodyUp = up_; R.bodyT = 0.5; rideBody(m, true); }        // (at once when he goes down; twice a second for a gun drawn, a pack dropped)
  if (!cam.fpEye) cam.fpEye = V();
  cam.fpEye.copy(E);
  cam.fpDir = R.yaw + cam.fpYaw;
  cam.fpUp = Math.max(-1.3, Math.min(1.3, R.pitch + cam.fpPitch));
  cam.fpRoll = R.roll;
  const far = t ? Math.hypot(t.pos.x - R.x, t.pos.z - R.z) : 0;
  /* THE LENS: about eighty degrees across, whatever the shape of the picture
     (upright on a phone it is as tall as it is allowed to be). At 68 degrees tall
     on a wide screen it was a hundred across, and a man at forty metres was as
     small as one at sixty. */
  const wide = Math.max(46, Math.min(66, 2 * Math.atan(0.86 / Math.max(0.4, (CBZ.camera && CBZ.camera.aspect) || 1.6)) * 57.3));
  cam.wFov = wide - k * (far > 120 ? 28 : 16);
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
    skips: RIDE.skips, skipping: !!RIDE.skip, events: RIDE.log.length, lastEvent: RIDE.log.length ? RIDE.log[RIDE.log.length - 1] : null,
    x: RIDE.x, y: RIDE.y, z: RIDE.z, yaw: RIDE.yaw, pitch: RIDE.pitch, roll: RIDE.roll, ads: RIDE.ads, exert: RIDE.exert, fear: RIDE.fear, hurt: RIDE.hurt, dark: RIDE.dark };
};
