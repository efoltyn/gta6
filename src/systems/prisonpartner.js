/* ============================================================
   systems/prisonpartner.js — THE MAN WHO COMES WITH YOU.

   A friend in this prison (systems/prisonfriends.js) stood at a fixed point
   two metres east of you and took a swing at anyone who hunted you. He had no
   part in the one thing the whole place is about. Now, when you get to work on
   a way out, the men with you do what men do:

     WATCH    he walks off to where he can see who is coming, folds his arms
              and looks along the ways in, one after another. He only knows
              what he sees (CBZ.brain.perception). An officer coming your way
              gets a cough, and a cough is all it is to anybody else.
     STALL    one who is close and still coming gets walked up to and talked
              at, for as long as that man can keep a conversation going. An
              officer who is after somebody does not stop to talk. The yard's
              older "keep him busy" favor (entities/ai.js diversion) is this
              same act.
     COME     you go under a cut fence, through the hole in your wall or down a
              drain, and he goes after you, on his own belly, one man at a
              time. On a ladder or a rope he climbs (systems/climb.js).
     NERVE    he has some, not endless: his own temperament sets how much. An
              officer close by, a siren, you being chased all cost him. It
              shows (he looks around faster, he says so), a hand on his
              shoulder gives some of it back, and when it is gone he goes. A
              man with no loyalty in him may go and tell somebody.

   entities/ai.js's shadowPlayer state asks step() for his target and pace;
   entities/npc.js, systems/actorcollide.js and systems/bodymove.js leave a man
   with `_belly` set to this file.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.game) return;
  const g = CBZ.game;
  const PT = CBZ.prisonPartner = {};

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const P = () => CBZ.player;
  const W = () => CBZ.prisonWork;
  const now = () => g.elapsed || 0;
  const V3 = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0);
  const hyp = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
  const at = (n) => n.group.position;
  const fit = (n) => !!(n && n.group && n.char && !n.dead && !(n.ko > 0) && !n.escaped && !n.cuffed);
  function turnTo(a, b, k) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; }
  function say(n, line, force) { try { return !!(CBZ.prisonSay && CBZ.prisonSay(n, line, { secs: 2.2, force: !!force })); } catch (e) { return false; } }
  function sfx(id, x, z, o) { if (CBZ.worldSfx) { try { CBZ.worldSfx(id, x, z, o); } catch (e) {} } }
  function sees(who, a) {
    const b = CBZ.brain && CBZ.brain.perception, p = at(a);
    if (!b || !b.seesPoint) return false;
    try { return !!b.seesPoint(who, p.x, p.y || 0, p.z, null); } catch (e) { return false; }
  }

  /* ==========================================================
     1. THE MAN: what he has in him
     ========================================================== */
  function trait(n, k) { const p = n.personality; return p && p[k] != null ? p[k] : 0.5; }
  function guts(n) { const b = CBZ.behaviorOf ? CBZ.behaviorOf(n) : null; return b && b.guts != null ? b.guts : 0.5; }
  function backbone(n) { return clamp(0.22 + 0.5 * trait(n, "nerve") + 0.22 * guts(n) + 0.12 * trait(n, "loyalty"), 0.3, 1); }
  function rec(n) {
    return n._pt || (n._pt = {
      v: backbone(n), base: backbone(n), in: false, said: 0,   // nerve left; has he seen what you are doing
      out: -1, tell: 0,                                        // until when he wants no part of it
      watch: null, look: 0, lookT: 0, cough: 0, eyeT: 0, stallT: 0,
      way: null, noT: 0, calms: 0, calmT: 0, pose: null, low: false, neck: 0, neckTo: 0,
    });
  }
  const crew = [];                      // the men at your shoulder now
  const bellies = [];                   // the ones in a hole
  function name(n) { return CBZ.actorName ? CBZ.actorName(n) : "him"; }
  function pose(n, s, k) {
    const ch = n.char;
    if (s.pose === k) return;
    if (ch.pose === s.pose || !ch.pose) { if (CBZ.setCharPose && !ch.sitting) { CBZ.setCharPose(ch, k); s.pose = k; } }
    else s.pose = null;                 // another system put him in something else: his
  }
  function stoop(n, s, on) {
    if (s.low === on) return;
    if (CBZ.moves && CBZ.moves.crouch && CBZ.moves.crouch(n, on, { walk: true })) s.low = on;
  }
  // he wants no part of it for a while (systems/prisonfriends.js asks before it puts him back at your shoulder)
  PT.quit = function (n) { const s = n && n._pt; return !!(s && s.out > now()); };
  function leave(n, secs) {
    const s = rec(n);
    pose(n, s, null); stoop(n, s, false);
    s.way = null; s.watch = null; s.out = now() + secs; s.neckTo = 0;
    if (n.aiState === "shadowPlayer" || n.aiState === "diversion") { n.aiState = "wander"; n.shadowT = 0; n.aiTimer = 0; }
    n._stall = null;
  }
  function out() { const O = CBZ.prisonOutside; return !!(O && O.isOut && O.isOut()); }

  /* HE HAS HAD ENOUGH. Inside he goes back to his own patch. Over the wire
     there is no back: he runs for the road on his own. */
  function breaks(n, s) {
    const loyal = trait(n, "loyalty");
    s.v = Math.max(s.v, 0.12);
    if (out() && beyond(n)) {
      say(n, "I'm going. Good luck.", true);
      leave(n, 9999);
      const R = CBZ.prisonRun;
      if (R && R.nearest) { n._runWay = R.nearest(n); n._runPh = 1; if (n._runWay) n.aiState = "escape"; }
      return;
    }
    say(n, loyal > 0.6 ? "I can't. I'm sorry." : "You're on your own.", true);
    leave(n, 300);
    // the kind who would rather it was somebody else's problem
    if (s.in && loyal < 0.6 && trait(n, "snitch") > 0.3) { const J = job.x != null ? job : P().pos; s.tell = now() + 28 + 30 * loyal; s.where = { x: J.x, z: J.z }; }
  }
  function beyond(n) { const p = at(n); return !!(CBZ.prisonOutOfBounds && CBZ.prisonOutOfBounds(p.x, p.z)); }

  /* ==========================================================
     2. WALKING WITH YOU. Behind your shoulder, where your back is, at your
        pace; stood still when you are; low when you are.
     ========================================================== */
  const ME = { x: 0, z: 0, v: 0, hx: 0, hz: 1, set: false };
  function readMe(dt) {
    const p = P().pos;
    if (!ME.set) { ME.set = true; ME.x = p.x; ME.z = p.z; }
    const dx = p.x - ME.x, dz = p.z - ME.z, d = Math.hypot(dx, dz);
    ME.x = p.x; ME.z = p.z;
    if (d > 3) return;                                           // put somewhere, not walked
    const v = dt > 0 ? d / dt : 0;
    ME.v += (v - ME.v) * (1 - Math.exp(-5 * dt));
    if (v > 0.6) { const k = 1 - Math.exp(-3 * dt); ME.hx += (dx / d - ME.hx) * k; ME.hz += (dz / d - ME.hz) * k; const l = Math.hypot(ME.hx, ME.hz) || 1; ME.hx /= l; ME.hz /= l; }
  }
  function still(n) { const q = at(n); n.target.set(q.x, q.y > 2 ? q.y : 0, q.z); return 0; }
  function follow(n, s, dt) {
    const p = P(), pp = p.pos, q = at(n), TR = CBZ.prisonTruck;
    // you are in a bin or a car: there is no room for him in it
    if (p.driving || (TR && TR.hidden && TR.hidden())) {
      s.lost = (s.lost || 0) + dt;
      if (s.lost > 4) { s.lost = 0; if (out() && beyond(n)) breaks(n, s); else leave(n, 25); }
      return still(n);
    }
    s.lost = 0;
    const slot = Math.max(0, crew.indexOf(n)), d = hyp(q.x, q.z, pp.x, pp.z), up = Math.abs((pp.y || 0) - (q.y || 0)) > 1.2;
    stoop(n, s, !!(p.crouch || p.prone) && ME.v < 3 && d < 9);
    if (ME.v < 0.35 && d < 2.7 + slot * 0.5 && d > 0.75 && !up) {
      // stood with you: his eyes are on everything except you
      idleEyes(n, s, dt);
      return still(n);
    }
    pose(n, s, null); s.neckTo = 0;
    const back = 1.35 + 0.6 * slot, lat = (slot & 1 ? 1 : -1) * 0.8, NV = CBZ.navGrid;
    let x = pp.x - ME.hx * back - ME.hz * lat, z = pp.z - ME.hz * back + ME.hx * lat;
    if (up || (NV && NV.lineBlocked && NV.lineBlocked(pp.x, pp.z, x, z, 0.5))) {
      // a wall where he would walk: straight up behind you, and no closer than a man stands
      if (!up && d < 1.5) return still(n);
      x = pp.x; z = pp.z;
    }
    n.target.set(x, pp.y > 2 ? pp.y : 0, z);
    const gap = hyp(q.x, q.z, x, z);
    if (gap < 0.35 && ME.v < 0.35) return still(n);
    const top = s.low ? 2.3 : 5.4;
    return clamp(ME.v + (gap - 0.5) * 0.9, 1.0, top);
  }
  // the head goes first, and now and then the feet turn after it
  function idleEyes(n, s, dt) {
    s.lookT -= dt;
    if (s.lookT > 0) return;
    const jumpy = 1 - clamp(s.v / Math.max(0.3, s.base), 0, 1);
    s.lookT = (1.3 + 2.6 * Math.random()) * (1 - 0.65 * jumpy);
    s.neckTo = (Math.random() - 0.5) * (1.5 + 0.7 * jumpy);
    if (Math.random() < 0.3 + 0.4 * jumpy) { n._faceYaw = at0(n) + (Math.random() - 0.5) * 2.6; n._faceTTL = 1.2; }
  }
  const at0 = (n) => n.group.rotation.y;

  /* ==========================================================
     3. ON WATCH
     ========================================================== */
  // the work somebody has to look out for (systems/prisonwork.js job ids)
  const WORK = { dig: 1, cover: 1, clear: 1, grille: 1, saw: 1, wire: 1, "wire-tie": 1, rope: 1 };
  const job = { x: null, z: null, idle: 9 };
  const ANG = 12, RAYS = 8, REACH = [2.6, 3.8, 5.2], FAR = [2.4, 5, 8.5, 13, 19];
  const _ray = [];
  function longest(NV, x, z, a) {
    let l = 0;
    for (const r of FAR) { if (NV.lineBlocked(x, z, x + Math.sin(a) * r, z + Math.cos(a) * r, 0)) break; l = r; }
    return l;
  }
  /* WHERE A MAN STANDS TO SEE THEM COMING: near enough that you hear him, a
     clear walk from the work, and the most floor in sight. `not` is another
     man's outlook: two men looking the same way is one man. */
  function outlook(jx, jz, n, not) {
    const NV = CBZ.navGrid;
    if (!NV || !NV.standable || !NV.lineBlocked) return null;
    let best = null, bs = -1e9;
    const q = at(n);
    for (const r of REACH) for (let i = 0; i < ANG; i++) {
      const a = i / ANG * Math.PI * 2, x = jx + Math.sin(a) * r, z = jz + Math.cos(a) * r;
      if (!NV.standable(x, z) || NV.lineBlocked(jx, jz, x, z, 0.9)) continue;
      _ray.length = 0;
      for (let k = 0; k < RAYS; k++) { const b = k / RAYS * Math.PI * 2; _ray.push({ a: b, l: longest(NV, x, z, b) }); }
      _ray.sort((u, v) => v.l - u.l);
      let sc = _ray[0].l + 0.8 * _ray[1].l + 0.5 * _ray[2].l - 1.4 * r - 0.35 * hyp(x, z, q.x, q.z);
      if (not) { sc -= Math.max(0, Math.cos(_ray[0].a - not.looks[0])) * 14; if (hyp(x, z, not.x, not.z) < 2) sc -= 12; }
      if (sc > bs) { bs = sc; best = { x: x, z: z, looks: [_ray[0].a, _ray[1].a, _ray[2].a] }; }
    }
    return best;
  }
  function post() {
    let first = null, n2 = 0;
    for (const n of crew) {
      const s = rec(n);
      s.watch = null;
      if (n2 >= 2 || s.way || n._belly || !fit(n) || hyp(at(n).x, at(n).z, job.x, job.z) > 16) continue;
      const o = outlook(job.x, job.z, n, first);
      if (!o) continue;
      s.watch = o; s.look = 0; s.lookT = 0; s.in = true; s.eyeT = 0.1 * n2;
      if (!first) first = o;
      n2++;
    }
  }
  function workTick(dt) {
    const w = W(), id = w && w.job ? w.job() : null, pp = P().pos;
    if (id && WORK[id]) {
      job.idle = 0;
      if (job.x == null || hyp(job.x, job.z, pp.x, pp.z) > 4) { job.x = pp.x; job.z = pp.z; post(); }
      return;
    }
    if (job.x == null) return;
    job.idle += dt;
    // he stays where he is while you catch your breath, and comes when you get up and go
    if (job.idle > 9 || hyp(job.x, job.z, pp.x, pp.z) > 4.5) { job.x = null; for (const n of crew) rec(n).watch = null; }
  }
  function keepWatch(n, s, dt) {
    const o = s.watch, q = at(n);
    stoop(n, s, false);
    if (hyp(q.x, q.z, o.x, o.z) > 0.55) { pose(n, s, null); s.neckTo = 0; n.target.set(o.x, 0, o.z); return 1.9; }
    if (s.cough > 0) return still(n);
    const calm = s.v > 0.5 * s.base;
    pose(n, s, calm ? "foldarms" : null);
    s.lookT -= dt;
    if (s.lookT <= 0) {
      // along one way in, then the next; every fourth look is back at you
      s.look++;
      const back = s.look % 4 === 3, yaw = back ? Math.atan2(job.x - q.x, job.z - q.z) : o.looks[s.look % 4 % o.looks.length];
      s.lookT = back ? 0.9 : (calm ? 2.6 : 1.0) + Math.random() * (calm ? 2 : 0.9);
      s.face = yaw;
      s.neckTo = back ? 0 : (Math.random() - 0.5) * 0.9;
    }
    n._faceYaw = s.face != null ? s.face : o.looks[0]; n._faceTTL = 0.3;
    return still(n);
  }
  // what he has seen since the last look: an officer, how far from the work, and is he getting closer
  function eyes(n, s, dt) {
    if ((s.eyeT -= dt) > 0) return;
    s.eyeT = 0.25;
    const q = at(n), G = CBZ.guards || [], jx = job.x, jz = job.z;
    let scare = 0;
    for (const gd of G) {
      if (!gd || !gd.group || gd.dead || gd.ko > 0 || gd.asleep) continue;
      const p = at(gd), dn = hyp(p.x, p.z, q.x, q.z);
      if (dn > 32) { gd._ptD = null; continue; }
      if (!sees(n, gd)) { gd._ptD = null; continue; }
      const d = hyp(p.x, p.z, jx, jz), was = gd._ptD;
      gd._ptD = d;
      const closing = was != null && d < was - 0.04;
      if (d < 13) scare = Math.max(scare, (1 - d / 13) * (closing ? 1 : 0.55));
      if (gd._stallBy) continue;
      if ((closing && d < 24) || d < 8) {
        if (!(gd._ptWarn > now())) { gd._ptWarn = now() + 15; warn(n, s, gd); }
        else if (closing && d < 9.5 && s.v > 0.4 && !(s.stallT > now()) && job.idle < 3 && free(gd)) {
          s.stallT = now() + 55; pose(n, s, null);
          n._stall = { gd: gd, t: 0, on: false, k: 0, T: talkFor(n) }; gd._stallBy = n; n.aiState = "diversion";
          return;
        }
      }
    }
    if (scare > 0) s.v -= 0.25 * 0.075 * scare * (1.5 - trait(n, "nerve"));
  }
  function warn(n, s, gd) {
    const pp = P().pos, d = hyp(at(n).x, at(n).z, pp.x, pp.z);
    s.cough = 1.25; n.char._pubT = 0; pose(n, s, "pubCough");
    if (CBZ.cough) { try { CBZ.cough(0.45, false, d); } catch (e) {} }
    if (d < 5) say(n, "CO.");
    s.v -= 0.02;
    s.face = Math.atan2(job.x - at(n).x, job.z - at(n).z);           // he does not stare at the man he is warning you about
    s.lookT = 1.6;
  }

  /* ==========================================================
     4. KEEPING A SCREW TALKING
     ========================================================== */
  const ASK = [["CO, my sink's running again.", "It ran all night."], ["When's my phone day?", "It was supposed to be Tuesday."], ["They shorted my commissary.", "Four soups. I counted."],
    ["I need a sick call slip.", "It's my back."], ["My mail's three weeks late.", "She said she sent it."], ["Can I get moved off that tier?", "He snores all night."]];
  const ANSWER = [["Put in a slip.", "Then put in another one."], ["Tell your counselor.", "That's not me."], ["Not my problem.", "Move along."], ["Tell the day shift.", "I just got here."]];
  const talkFor = (n) => 6 + 7 * clamp(((n.ratings && n.ratings.cunning) || 50) / 100, 0, 1);
  // will this officer stop for an inmate with a question
  // (`n`: the man walking up to him; one man at a time asks him anything)
  function free(gd, n) {
    return !!(gd && gd.group && gd.kind !== "warden" && !gd.dead && !(gd.ko > 0) && !gd.asleep && !gd.tied && !(gd.hunt > 0) && !(gd.alert > 0.6) && !gd.investigate && !gd._duty && !gd._yardCase && !gd._escort && !(gd._stallBy && gd._stallBy !== n) && !(gd._talked > now()) && gd.post !== "tower");
  }
  function nearestTo(x, z, r) {
    let b = null, bd = r;
    for (const gd of CBZ.guards || []) { if (!free(gd)) continue; const d = hyp(at(gd).x, at(gd).z, x, z); if (d < bd) { bd = d; b = gd; } }
    return b;
  }
  function hush(n) {
    const S = n._stall, s = rec(n);
    if (S && S.gd) { if (S.gd._duty && S.gd._duty.S === S) S.gd._duty = null; if (S.gd._stallBy === n) S.gd._stallBy = null; if (S.on) { S.gd._returning = true; S.gd._talked = now() + 45; } }
    n._stall = null; pose(n, s, null);
  }
  function over(n) { hush(n); if (n.pfFriend && !PT.quit(n)) { n.aiState = "shadowPlayer"; n.shadowT = Math.max(n.shadowT || 0, 30); } }
  const order = (gd) => Math.max(0, (CBZ.guards || []).indexOf(gd)) % ANSWER.length;
  // his side of it (systems/prisonschedule.js dutyStep): he stops, and he has to stand there
  function stalled(gd, dt) {
    const D = gd._duty, n = D && D.by;
    if (!n || n._stall !== D.S || !fit(n) || gd.hunt > 0) { gd._duty = null; if (D && gd._stallBy === n) gd._stallBy = null; return false; }
    if (CBZ.guardStand) CBZ.guardStand(gd, dt);
    if (CBZ.guardFaceTo) CBZ.guardFaceTo(gd, at(n).x, at(n).z, 0.02, dt);
    if (CBZ.guardLookAt) CBZ.guardLookAt(gd, at(n).x, at(n).z);
    return true;
  }
  // entities/ai.js's "diversion": his pace this think, or null when it is over
  PT.stallStep = function (n, dt) {
    const s = rec(n);
    let S = n._stall;
    if (!S) {
      const pp = P().pos, gd = nearestTo(pp.x, pp.z, 45);
      if (!gd) return null;
      S = n._stall = { gd: gd, t: 0, on: false, k: 0, T: talkFor(n) }; gd._stallBy = n;
    }
    const gd = S.gd, q = at(n), p = at(gd);
    S.t += dt;
    stoop(n, s, false);
    if (gd.dead || gd.ko > 0 || gd.hunt > 0 || S.t > (S.on ? S.T : 14)) {
      if (S.on && !(gd.hunt > 0) && !(gd.ko > 0) && !gd.dead) { say(gd, ANSWER[order(gd)][1]); s.v -= 0.03; }
      over(n);
      return null;
    }
    const d = hyp(q.x, q.z, p.x, p.z);
    if (!S.on) {
      if (d > 1.75) {
        // round in front of him, so he walks into the question
        const y = gd.group.rotation.y, k = d > 4 ? 1.1 : 0.7;
        n.target.set(p.x + Math.sin(y) * k, 0, p.z + Math.cos(y) * k);
        return d > 6 ? 3.4 : 1.7;
      }
      if (!free(gd, n)) { say(n, "CO, you got a minute?"); say(gd, "Not now.", true); s.v -= 0.05; over(n); return null; }
      S.on = true; S.t = 0; S.q = ASK[Math.floor(Math.random() * ASK.length)];
      gd._duty = { kind: "stalled", torch: true, by: n, S: S, step: stalled };
      say(n, S.q[0], true);
    }
    if (S.k === 0 && S.t > 2.4) { S.k = 1; say(gd, ANSWER[order(gd)][0], true); }
    if (S.k === 1 && S.t > 4.9) { S.k = 2; say(n, S.q[1], true); }
    pose(n, s, S.t < 2.4 || (S.t > 4.7 && S.t < 7.5) ? "talk" : null);
    n._faceYaw = Math.atan2(p.x - q.x, p.z - q.z); n._faceTTL = 0.3; s.neckTo = 0;
    return still(n);
  };

  /* ==========================================================
     5. THE WAY YOU WENT
     ========================================================== */
  // a cut fence between him and you
  function fence(n) {
    const w = CBZ.prisonWire, cuts = w && w.cuts;
    if (!cuts || !cuts.length) return null;
    const q = at(n), p = P().pos;
    for (const C of cuts) {
      if (!C.open || C.mended || C.gone) continue;
      const a = (q.x - C.mx) * C.nx + (q.z - C.mz) * C.nz, b = (p.x - C.mx) * C.nx + (p.z - C.mz) * C.nz;
      if (a * b >= 0 || Math.abs(a) > 18 || Math.abs(b) > 45 || Math.abs(b) < 0.4) continue;
      if (Math.abs((q.x - C.mx) * C.ux + (q.z - C.mz) * C.uz) > 16) continue;
      return C;
    }
    return null;
  }
  // does he go through that: what it costs him, against what he has left
  function dares(n, s, cost) {
    if (s.v >= cost) { s.v -= cost * 0.35; s.in = true; return true; }
    say(n, trait(n, "loyalty") > 0.6 ? "This is as far as I go." : "Nah. Not me.", true);
    leave(n, 240);
    return false;
  }
  function busyHole(key) { for (const A of bellies) if (A.key === key) return true; return false; }
  function goWay(n, s, dt) {
    const Y = s.way, q = at(n);
    stoop(n, s, false); pose(n, s, null);
    Y.t += dt;
    if (Y.t > 40) { s.way = null; s.noT = now() + 12; return still(n); }
    let x, z, taken;
    if (Y.C) {
      const C = Y.C, pp = P().pos;
      if (C.gone || C.mended || ((pp.x - C.mx) * C.nx + (pp.z - C.mz) * C.nz) * Y.sg > 0.3) { s.way = null; return still(n); }      // you came back
      const j = W() && W().job ? W().job() : null;
      taken = busyHole(C) || ((j === "wire-under" || j === "wire-tie") && hyp(pp.x, pp.z, C.mx, C.mz) < 3);
      x = C.mx + C.nx * Y.sg * 1.2; z = C.mz + C.nz * Y.sg * 1.2;
      if (taken) { x += C.nx * Y.sg * 0.9 + C.ux * 1.3 * (Y.i & 1 ? 1 : -1); z += C.nz * Y.sg * 0.9 + C.uz * 1.3 * (Y.i & 1 ? 1 : -1); }
    } else {
      const L = mouthSide(Y.v, q);
      taken = CBZ.crawling || busyHole(Y.v);
      x = L.x; z = L.z;
      if (taken) { x += L.nx * 1.1; z += L.nz * 1.1; }
    }
    const d = hyp(q.x, q.z, x, z);
    if (taken && d < 0.6) { idleEyes(n, s, dt); return still(n); }
    if (!taken && d < 0.5) { getDown(n, s, Y); return 0; }
    n.target.set(x, 0, z);
    return d > 4 ? 3.8 : 1.6;
  }
  // where he gets down to go into a mouth: in front of a wall's, or at the edge of a shaft on his own side
  const _L = { x: 0, z: 0, nx: 0, nz: 0 };
  function mouthSide(v, q) {
    const m = v.mouth;
    if (m.kind === "floor") {
      let x = q.x - m.x, z = q.z - m.z; const l = Math.hypot(x, z);
      if (l < 0.05) { x = 1; z = 0; } else { x /= l; z /= l; }
      const r = (m.size || 1.4) * 0.5 + 0.45;
      _L.x = m.x + x * r; _L.z = m.z + z * r; _L.nx = x; _L.nz = z;
    } else { _L.x = m.x + m.nx * 1.35; _L.z = m.z + m.nz * 1.35; _L.nx = m.nx; _L.nz = m.nz; }
    return _L;
  }
  // you went into a hole (systems/interactions.js): who comes
  PT.follow = function (v) {
    if (!v || !v.mouth || !v.dest || !v.dest.mouth || g.mode !== "escape") return;
    let i = 0;
    const pp = P().pos;
    for (const n of crew.slice()) {
      const s = rec(n);
      if (!fit(n) || n._belly || s.way || hyp(at(n).x, at(n).z, pp.x, pp.z) > 12) continue;
      if (dares(n, s, v.culvert ? 0.36 : v.through ? 0.30 : 0.16)) s.way = { v: v, t: 0, i: i++ };
    }
  };

  function getDown(n, s, Y) {
    const q = at(n);
    if (!n._runHome) n._runHome = s.home || { x: q.x, z: q.z };       // where a new run finds him (entities/ai.js aiReset)
    const A = { n: n, s: s, C: Y.C || null, sg: Y.sg, v: Y.v || null, key: Y.C || Y.v, ph: "down", t: 0, x0: q.x, z0: q.z, yaw0: at0(n), y0: q.y || 0, adv: 0, drag: -1, seenT: 0.3 };
    n._belly = A; bellies.push(A);
    n.pause = 0; s.neckTo = 0;
    const ch = n.char;
    ch.crouch = false; ch.slidePose = false;
  }
  function touchOff(n) { if (CBZ.verbs && CBZ.verbs.touchOf) for (const k of ["pt-r", "pt-l"]) { const t = CBZ.verbs.touchOf(n, k); if (t && t.release) t.release(); } }
  const _p = V3(), _q = V3(), _r = V3();
  function hand(n, key, arm, kind, p, nrm, along) {
    if (!CBZ.verbs || !CBZ.verbs.touch) return;
    CBZ.verbs.touch(n, { key: key, arm: arm, kind: kind, point: p, normal: nrm, axis: kind === "handle" ? along : null, along: kind === "handle" ? null : along, sustain: true, step: false });
  }
  // flat out at x, y, z; `up` 0..1 as he gets off the floor
  function lay(A, x, y, z, yaw, speed, dt, flat) {
    const n = A.n, ch = n.char;
    ch.pronePose = flat !== false; ch.crouch = false; ch.slidePose = false;
    n.group.rotation.y = yaw; n.group.rotation.x = 0; n.group.rotation.z = 0;
    if (CBZ.animChar) CBZ.animChar(ch, speed, dt);
    at(n).set(x, y - ((CBZ.charProneSink && CBZ.charProneSink(ch)) || 0.62) * (ch._proneB || 0), z);
  }
  function cloth(A, x, z, gap) { const c = Math.floor(A.t / gap); if (c !== A.drag) { A.drag = c; sfx("cloth", x, z, { y: 0.2, ref: 2, volume: 0.22, gap: 0.2 }); } }
  // out of the hole and on his feet (hard: knocked out, killed or grabbed in it)
  function release(A, hard) {
    const n = A.n, i = bellies.indexOf(A), q = at(n);
    if (i >= 0) bellies.splice(i, 1);
    touchOff(n);
    n._belly = null; A.s.way = null; A.s.pose = null;
    n.char.pronePose = false;
    if (n._rigOn != null) n.group.visible = n._rigOn; else n.group.visible = true;
    if (A.C) {
      const C = A.C; CBZ.prisonWire.pass.out(C, A.sg);
      const off = (q.x - C.mx) * C.nx + (q.z - C.mz) * C.nz;
      if (Math.abs(off) < 0.55) { const to = (off < 0 ? -1 : 1) * 0.6 - off; q.x += C.nx * to; q.z += C.nz * to; }
      q.y = A.y0;
    } else if (hard || A.ph !== "done") {
      // half way in he comes back out of it; past half way he is on the other side
      const K = CBZ.prisonCrawlKit, v = A.ph === "down" || A.ph === "in" ? A.v : A.v.dest, L = K ? K.landAt(v) : P().pos;
      q.set(L.x, (v.mouth.kind === "floor" && v.mouth.y) || 0, L.z);
    }
    if (CBZ.bodyTeleported) CBZ.bodyTeleported(n);
    if (CBZ.moves && CBZ.moves.reset) { try { CBZ.moves.reset(CBZ.moves.motor(n), q); } catch (e) {} }
  }
  function wireTick(A, dt) {
    const C = A.C, n = A.n, sg = A.sg, K = CBZ.prisonWire.pass, fx = -C.nx * sg, fz = -C.nz * sg, yaw = Math.atan2(fx, fz);
    if (C.gone || C.mended) { release(A, true); return; }
    const sx = C.mx + C.nx * sg * K.OUT, sz = C.mz + C.nz * sg * K.OUT;
    if (A.ph === "down") {
      const u = ease(A.t / 0.95);
      lay(A, A.x0 + (sx - A.x0) * u, A.y0, A.z0 + (sz - A.z0) * u, turnTo(A.yaw0, yaw, ease(A.t / 0.5)), 0.7 * (1 - u), dt);
      if (u >= 1) { A.ph = C.tie > 0.2 ? "untie" : "go"; A.t = 0; }
      return;
    }
    C.hold = true;
    // the loose edge is on the side away from the hinge
    const right = -fz * C.ux + fx * C.uz, near = right > 0 ? "l" : "r", other = right > 0 ? "r" : "l";
    if (A.ph === "untie") {
      const a = Math.sin(A.t * 9) * 0.9;
      lay(A, sx, A.y0, sz, yaw, 0, dt);
      CBZ.prisonWire.flapAt(C, 0, [0.34, 0.24, 0.14][Math.min(2, Math.floor(A.t * 2))], _p);
      hand(n, "pt-" + near, near, "handle", _p, _r.set(C.ux * Math.sin(a), Math.cos(a), C.uz * Math.sin(a)), _q.set(fx, 0, fz));
      if (A.t > 1.5) { C.tie = 0; A.ph = "go"; A.t = 0; sfx("click", C.x, C.z, { y: 0.3, ref: 1.6, volume: 0.16, gap: 0.2, pitch: 1.1 }); }
      return;
    }
    if (A.ph === "go") {
      if (A.th0 == null) A.th0 = C.th;
      const v = A.t > 0.35 ? 0.50 * (0.55 + 0.9 * Math.abs(Math.sin(A.t * 2.6))) : 0;
      A.adv = Math.min(K.RUN, A.adv + v * dt);
      C.th = K.bend(A.th0, sg, A.t, A.adv);
      lay(A, sx + fx * A.adv, A.y0 + K.lift(A.adv), sz + fz * A.adv, yaw, v, dt);
      if (A.adv < 0.26) { CBZ.prisonWire.flapAt(C, 0.03, 0.20, _p); hand(n, "pt-" + near, near, "handle", _p, _r.set(C.nx * sg, 0.2, C.nz * sg).normalize(), _q.set(0, 1, 0)); }
      else if (A.adv < 0.95) { CBZ.prisonWire.flapAt(C, 0.26, 0.30, _p); hand(n, "pt-" + other, other, "palm", _p, _r.set(-C.ux, 0.15, -C.uz).normalize(), _q.set(fx, 0.35, fz).normalize()); }
      cloth(A, C.mx, C.mz, 0.72);
      if (A.adv >= K.RUN) { K.out(C, sg); A.ph = "up"; A.t = 0; }
      return;
    }
    C.hold = busyWire(C, A);
    lay(A, sx + fx * (K.RUN + 0.3 * ease(A.t / 0.7)), A.y0, sz + fz * (K.RUN + 0.3 * ease(A.t / 0.7)), yaw, 0.4, dt, false);
    if (A.t > 0.75) { A.ph = "done"; release(A, false); }
  }
  // the flap is somebody else's now (another man behind him, or you with your hands on it)
  function busyWire(C, me) { for (const B of bellies) if (B !== me && B.C === C && B.ph === "go") return true; const w = W(), j = w && w.job ? w.job() : null; return (j === "wire-under" || j === "wire-tie") && C.hold; }
  function holeTick(A, dt) {
    const K = CBZ.prisonCrawlKit, n = A.n, a = A.v.mouth, b = A.v.dest.mouth;
    if (!K) { release(A, true); return; }
    if (A.ph === "down" || A.ph === "in") {
      if (a.kind === "floor") {
        const L = mouthSide(A.v, _q.set(A.x0, 0, A.z0)), f = a.y || 0;
        if (A.ph === "down") {
          const u = ease(A.t / 0.6);
          n.group.rotation.y = turnTo(A.yaw0, Math.atan2(L.nx, L.nz), ease(A.t / 0.55));
          at(n).set(A.x0 + (L.x - A.x0) * u, f, A.z0 + (L.z - A.z0) * u);
          if (CBZ.animChar) CBZ.animChar(n.char, 1.1 * (1 - u), dt);
          if (A.t > 0.65) { A.ph = "in"; A.t = 0; }
          return;
        }
        const u = Math.min(1, A.t / 1.5);
        K.shaft(a, f, 1 - u, L.nx, L.nz, dt, n);
        if (u >= 1) dark(A);
        return;
      }
      const yaw = Math.atan2(-a.nx, -a.nz), ax = a.x + a.nx * (K.HEAD + 0.35), az = a.z + a.nz * (K.HEAD + 0.35), ex = a.x - a.nx * 0.4, ez = a.z - a.nz * 0.4;
      if (A.ph === "down") {
        const u = ease(A.t / 0.9);
        lay(A, A.x0 + (ax - A.x0) * u, A.y0, A.z0 + (az - A.z0) * u, turnTo(A.yaw0, yaw, ease(A.t / 0.5)), 0.6 * (1 - u), dt);
        if (u >= 1) { A.ph = "in"; A.t = 0; }
        return;
      }
      const l = hyp(ax, az, ex, ez), u = Math.min(1, A.t * K.V * 0.92 / l), x = ax + (ex - ax) * u, z = az + (ez - az) * u;
      lay(A, x, a.sill * (1 - ease((((x - a.x) * a.nx + (z - a.z) * a.nz - K.HEAD) - 0.05) / 0.45)), z, yaw, K.V, dt);
      cloth(A, x, z, 0.6);
      if (u >= 1) { if (A.v.through) { A.ph = "out"; A.t = 0; } else dark(A); }
      return;
    }
    if (A.ph === "dark") {
      if (A.t < A.dark) return;
      n.group.visible = true; A.ph = "out"; A.t = 0;
      if (CBZ.bodyTeleported) CBZ.bodyTeleported(n);
    }
    if (b.kind === "floor") {
      const o = b.off || { x: -1, z: 0 }, ol = Math.hypot(o.x, o.z) || 1, u = Math.min(1, A.t / 1.9);
      K.shaft(b, b.y || 0, u, o.x / ol, o.z / ol, dt, n);
      if (u >= 1) { A.ph = "done"; release(A, false); }
      return;
    }
    const L = K.landAt(A.v.dest), yaw = Math.atan2(b.nx, b.nz), sx = b.x - b.nx * 0.6, sz = b.z - b.nz * 0.6, l = Math.max(0.3, hyp(L.x, L.z, sx, sz));
    if (A.ph === "out") {
      const u = Math.min(1, A.t * K.V * 0.92 / l), x = sx + (L.x - sx) * u, z = sz + (L.z - sz) * u;
      lay(A, x, b.sill * (1 - ease(((x - b.x) * b.nx + (z - b.z) * b.nz - 0.9) / 0.6)), z, yaw, K.V, dt);
      cloth(A, x, z, 0.6);
      if (u >= 1) { A.ph = "up"; A.t = 0; }
      return;
    }
    // up, and out of the way of the next man
    const k = ease(A.t / 0.7);
    lay(A, L.x + b.nx * 0.35 * k, 0, L.z + b.nz * 0.35 * k, yaw, 0.4, dt, false);
    if (A.t > 0.75) { A.ph = "done"; release(A, false); }
  }
  // out of sight in the pipe for as long as the pipe is
  function dark(A) {
    const a = A.v.mouth, b = A.v.dest.mouth;
    A.ph = "dark"; A.t = 0; A.dark = clamp(hyp(a.x, a.z, b.x, b.z) / 4, 2.4, 4.6);
    A.n.group.visible = false;
    at(A.n).set(b.x - (b.nx || 0) * 0.6, b.kind === "floor" ? (b.y || 0) - 1.95 : 0, b.z - (b.nz || 0) * 0.6);
  }
  function bellyTick(dt) {
    for (let i = bellies.length - 1; i >= 0; i--) {
      const A = bellies[i], n = A.n;
      if (!fit(n) || (CBZ.verbs && CBZ.verbs.held && CBZ.verbs.held(n))) { release(A, true); continue; }
      A.t += dt;
      if (A.C) wireTick(A, dt); else holeTick(A, dt);
      if (!n._belly || !n.group.visible) continue;
      // an officer who sees a man half way under a fence does not need it explained
      if ((A.seenT -= dt) <= 0) {
        A.seenT = 0.4;
        for (const gd of CBZ.guards || []) {
          if (!gd || !gd.group || gd.dead || gd.ko > 0 || gd.asleep || hyp(at(gd).x, at(gd).z, at(n).x, at(n).z) > 28 || !sees(gd, n)) continue;
          const B = CBZ.prisonBrain;
          A.s.v -= 0.12;
          if (B && B.beginCase && B.beginCase(gd, n, "escape")) { say(gd, "Hey! Get out of there!", true); break; }
        }
      }
    }
  }

  /* ==========================================================
     6. THE STEP (entities/ai.js shadowPlayer) AND THE NERVE
     ========================================================== */
  PT.step = function (n, dt) {
    const s = rec(n);
    if (n._belly) return 0;
    if (s.way) return goWay(n, s, dt);
    const C = s.noT > now() ? null : fence(n);
    if (C) {
      if (!dares(n, s, 0.28)) return 0;
      s.way = { C: C, sg: (at(n).x - C.mx) * C.nx + (at(n).z - C.mz) * C.nz < 0 ? -1 : 1, t: 0, i: crew.indexOf(n) };
      return goWay(n, s, dt);
    }
    if (s.watch && job.x != null) return keepWatch(n, s, dt);
    return follow(n, s, dt);
  };
  const LINES = [["We should move.", "Hurry up."], ["I don't like this.", "This is taking too long."]];
  let hot = 0, hotT = 0;
  function heat() {
    // a siren, a count with you out of it, and officers on your back
    let h = 0;
    if (CBZ.lockdown && CBZ.lockdown.active && CBZ.lockdown.active()) h = 0.022;
    const SC = CBZ.prisonSchedule;
    if (SC && SC.countLive && SC.countLive()) h = Math.max(h, 0.012);
    const pp = P().pos;
    for (const gd of CBZ.guards || []) if (gd && gd.hunt > 0 && gd.group && !gd.dead && hyp(at(gd).x, at(gd).z, pp.x, pp.z) < 24) { h += 0.035; break; }
    return h;
  }
  function nerve(n, s, dt) {
    if (s.cough > 0 && (s.cough -= dt) <= 0) { s.cough = 0; pose(n, s, null); }
    if (s.watch && job.x != null && n.aiState === "shadowPlayer" && !n._belly) eyes(n, s, dt);
    if (!s.in || n.aiState !== "shadowPlayer") return;
    const timid = 1.5 - trait(n, "nerve"), free_ = beyond(n) && out();
    if (hot > 0) s.v -= hot * timid * (free_ ? 0.5 : 1) * dt;
    else s.v = Math.min(s.base, s.v + (free_ ? 0.02 : 0.007) * dt);
    const k = s.v / s.base, pp = P().pos;
    if (s.said > 0 && k > 0.75) s.said = 0;
    if (s.said < 2 && !(s.sayT > now()) && k < (s.said ? 0.30 : 0.52) && hyp(at(n).x, at(n).z, pp.x, pp.z) < 8) { if (say(n, LINES[s.said][trait(n, "loyalty") > 0.6 ? 0 : 1])) { s.said++; s.sayT = now() + 7; } }
    if (s.v <= 0.04 && !n._belly) breaks(n, s);
  }
  // the ones who left: one of them may be looking for an officer
  function tells(n, s) {
    if (!(s.tell > 0) || now() < s.tell) return;
    const pp = P().pos;
    if (!fit(n) || n.aiState !== "wander") return;
    s.tell = hyp(at(n).x, at(n).z, pp.x, pp.z) < 12 ? now() + 6 : 0;          // not in front of you
    if (!s.tell && CBZ.sendNpcToSnitch) { try { CBZ.sendNpcToSnitch(n, 16, { type: "escape", lastKnown: { x: s.where.x, z: s.where.z, type: "escape" } }); } catch (e) {} }
  }

  /* A HAND ON HIS SHOULDER. Less good every time. */
  let shaky = null;
  function calmPrompt() {
    shaky = null;
    if (!CBZ.prisonPrompt || g.role === "cop" || CBZ.crawling || !W() || W().busy() || !W().free()) return;
    const pp = P().pos;
    let bd = 1.75;
    for (const n of crew) {
      const s = rec(n), d = hyp(at(n).x, at(n).z, pp.x, pp.z);
      if (s.in && !n._belly && s.v < 0.55 * s.base && !(s.calmT > now()) && s.calms < 4 && d < bd) { bd = d; shaky = n; }
    }
    if (shaky) CBZ.prisonPrompt("pt-calm", "@prisonPartnerCalm", "Calm down", { at: { x: at(shaky).x, y: (at(shaky).y || 0) + 1.35, z: at(shaky).z }, d2: bd * bd, key: "g", bind: true });
  }
  CBZ.prisonPartnerCalm = function () {
    const n = shaky, V = CBZ.verbs, p = P();
    if (!n || !fit(n)) return;
    const s = rec(n), q = at(n), dx = p.pos.x - q.x, dz = p.pos.z - q.z, l = Math.hypot(dx, dz) || 1;
    s.calmT = now() + 25;
    n._faceYaw = Math.atan2(dx, dz); n._faceTTL = 2.4; n.pause = Math.max(n.pause || 0, 1.8); s.neckTo = 0; s.lookT = 2.4;
    const good = function () {
      if (!fit(n)) return;
      s.v = Math.min(s.base, s.v + [0.36, 0.22, 0.12, 0.06][s.calms] * (0.7 + 0.6 * trait(n, "loyalty")));
      if (!s.calms) s.said = Math.min(s.said, 1);
      s.calms++;
      say(n, ["Yeah. Okay.", "I'm good.", "Let's just go.", "Easy for you."][s.calms - 1], true);
    };
    // the shoulder on his side nearest your right hand
    const sh = n.char.parts && n.char.parts.la;
    if (V && V.touch && sh) {
      n.group.updateMatrixWorld(true); sh.getWorldPosition(_p); _p.y += 0.05;
      V.touch(p, { key: "pt-calm", arm: "r", kind: "palm", point: _p, normal: _r.set(dx / l * 0.45, 0.9, dz / l * 0.45).normalize(), onTouch: good });
    } else good();
  };
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push({ id: "pt-calm", act: "@prisonPartnerCalm", was: "(none)", now: "Calm down, on a shaken friend" });

  /* ==========================================================
     7. THE TICK, THE END, A NEW RUN
     ========================================================== */
  function necks(dt) {
    const k = 1 - Math.exp(-6 * dt);
    for (const n of crew) {
      const s = n._pt, nk = n.char && n.char.neck;
      if (!s || !nk || !n.group.visible || n._belly || n._climb || !fit(n)) continue;
      s.neck += (clamp(s.neckTo, -1.05, 1.05) - s.neck) * k;
      if (Math.abs(s.neck) > 0.01) nk.rotation.y = s.neck;
    }
  }
  function reset() {
    // (entities/ai.js aiReset has already put everybody home; a man still in a hole goes there too)
    for (const A of bellies.slice()) { release(A, true); const h = A.s.home; if (h) at(A.n).set(h.x, 0, h.z); }
    for (const n of CBZ.npcs || []) {
      if (n._stall) hush(n);
      if (n._pt) { pose(n, n._pt, null); stoop(n, n._pt, false); n._pt = null; }
    }
    for (const gd of CBZ.guards || []) { gd._ptD = gd._ptWarn = gd._stallBy = gd._talked = null; if (gd._duty && gd._duty.kind === "stalled") gd._duty = null; }
    crew.length = 0; job.x = null; job.idle = 9; ME.set = false; ME.v = 0; hot = 0; shaky = null;
  }
  PT.reset = reset;
  // who got out with you: "Memo", "Memo and Dice" (systems/escapeend.js)
  PT.names = function () {
    const pp = P() && P().pos, L = [];
    if (pp) for (const n of CBZ.npcs || []) if (fit(n) && n.aiState === "shadowPlayer" && hyp(at(n).x, at(n).z, pp.x, pp.z) < 60) L.push(name(n));
    return L.length < 2 ? L.join("") : L.slice(0, -1).join(", ") + " and " + L[L.length - 1];
  };
  PT.audit = function () {
    return { crew: crew.map((n) => ({ name: name(n), nerve: +rec(n).v.toFixed(2), of: +rec(n).base.toFixed(2), watch: !!rec(n).watch, way: !!rec(n).way, down: !!n._belly })), job: job.x != null, heat: +hot.toFixed(3), down: bellies.length };
  };
  // he had time to think about it, and here he is again
  function back(s) { if (s.out > 0 && s.out <= now()) { s.out = -1; s.v = s.base * 0.8; s.said = s.calms = 0; s.in = false; } }
  let poll = null, crewT = 0;
  // 22.3: after entities/npc.js has walked everybody, before systems/actorcollide.js settles them (25)
  CBZ.onUpdate(22.3, function (dt) {
    if (g.mode !== "escape") { if (crew.length || bellies.length) reset(); return; }
    if (!poll && CBZ.jailBoost && CBZ.jailBoost.newRunWatcher) poll = CBZ.jailBoost.newRunWatcher(0.5);
    if (poll && poll()) reset();
    if (g.state !== "playing" || !P() || !P().pos) return;
    dt = Math.min(0.05, dt || 0);
    readMe(dt);
    if ((crewT -= dt) <= 0) {
      crewT = 0.4;
      // the order they stand in holds: a man keeps his place until he goes
      for (let i = crew.length - 1; i >= 0; i--) if (!fit(crew[i]) || (crew[i].aiState !== "shadowPlayer" && crew[i].aiState !== "diversion" && !crew[i]._belly)) { const n = crew[i]; crew.splice(i, 1); if (n.char && !n._belly) { pose(n, rec(n), null); stoop(n, rec(n), false); rec(n).watch = null; if (n._stall) hush(n); } }
      const was = crew.length;
      for (const n of CBZ.npcs || []) { if (n.aiState === "shadowPlayer" && fit(n) && crew.indexOf(n) < 0) { crew.push(n); back(rec(n)); if (!beyond(n)) rec(n).home = { x: at(n).x, z: at(n).z }; } if (n._pt && n._pt.tell > 0) tells(n, n._pt); }
      for (const n of crew) if (!n._runHome && rec(n).home && beyond(n)) n._runHome = rec(n).home;      // over the wall by a rope
      if (crew.length > was && job.x != null) post();
    }
    if (bellies.length) bellyTick(dt);
    if (!crew.length) return;
    if ((hotT -= dt) <= 0) { hotT = 0.5; hot = heat(); }
    workTick(dt);
    for (let i = crew.length - 1; i >= 0; i--) nerve(crew[i], rec(crew[i]), dt);
    necks(dt);
  });
  CBZ.onUpdate(41.63, function () { if (g.mode === "escape" && g.state === "playing" && crew.length) calmPrompt(); });
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { bellies.length = 0; crew.length = 0; job.x = null; shaky = null; });
})();
