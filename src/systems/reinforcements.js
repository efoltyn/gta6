/* ============================================================
   systems/reinforcements.js — THE RESPONSE TEAM.

   Several men fighting at once, a gun loose or an officer dead is more than
   the officers standing there can hold. One of them says so on his radio,
   and five of the staff on shift leave what they are doing, run to the
   armory, put the vest and the helmet on out of the gear lockers, take a
   shield off the rack and come out together: four shields and an old hand
   behind them with the spray and no shield.

   They go in a file, one behind the other. Short of the trouble they come up
   abreast, shield to shield, the old hand tells the yard to get down, and the
   line walks: a step, sticks on shields, a step. Men see it coming; some of
   them have had enough at the sight of it. Whoever is still swinging when it
   reaches him is put back with the shield, put down with it if he comes
   again, sprayed over the top of it, or hit. When there is nobody left to
   move they stand there a while, march back, hang it all up and go back to
   their rounds.

   A riot (prisonriot.js) has a line of its own that knows how to open a door
   with twenty mattresses behind it. The team is what it is made of: they dress,
   march up, and fall in there (handOver).

   They are the same men the whole way (the roster never grows). The yard law
   (brain_prison.js) does the cuffing; an officer who sees YOU and has cause
   breaks off, drops his shield and comes after you like any other.

     CBZ.reinforcements  .count .capacity .live() .call(x, z, why)
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || typeof CBZ.onUpdate !== "function" || !CBZ.game) return;
  const g0 = CBZ.game, OB = () => CBZ.officerBody, OF = () => CBZ.officers, PF = () => CBZ.prisonForce, PB = () => CBZ.prisonBrain;
  const SIZE = 5, HOLD = 1.6, GAP = 1.05, SPACE = 0.92, COOL = 100;
  const say = (g, l, s) => { if (OF()) OF().say(g, l, s || 1.8); };
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const smooth = (u) => { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); };
  const pos = (g) => g.group.position;
  let S = null, hotT = 0, cool = 0, calling = null, slow = 0;

  // ---------------------------------------------------------------- THE ARMORY (world/gunroom.js)
  // the bank of gear lockers on the west wall, the shield rack beside the door, the ground outside it
  const LOCKER = (i) => ({ x: 20.42, z: 4.95 + 0.62 * (i % 4) + (i > 3 ? 0.3 : 0), at: 19.86 });
  const RACK = (i) => ({ x: 20.72, z: 2.60 + (i % 2 ? 0.30 : -0.30), at: 20.02 });
  const OUT = (i) => ({ x: 16.4 - 0.85 * (i % 2), z: 3.2 - 1.0 * i });

  // ---------------------------------------------------------------- HIS GEAR
  function kit(g, on) {
    if (!on && CBZ.riotKit) CBZ.riotKit.shield(g, false);
    if (!!g._reinf === !!on) return;
    g._reinf = !!on; if (CBZ.prisonOutfitSyncNow) { try { CBZ.prisonOutfitSyncNow(); } catch (e) {} }
  }
  function armed(M, g) {                                            // shield up and stick out, for as long as he is in it
    const B = OB(); if (!B || M.lead) return;
    if (M.sh && CBZ.riotShield && !CBZ.riotShield.held(g)) M.lost = true;                                          // (broken, or torn off his arm: the stick is what he has)
    if (!M.lost && (!M.sh || M.sh.rel >= 0)) M.sh = B.on(g, "shield") || B.start(g, "shield", { seed: 3 + (M.i || 0) * 5, keep: (q) => !!q._squad });
    if (PF() && (M.stT = (M.stT || 0) - 0.016) <= 0) { M.stT = 0.5; PF().stickOut(g, 2.5); }
  }
  function bare(g) { const B = OB(); if (B) { B.stop(g, "shield"); B.stop(g, "hands"); } if (g._stick != null && PF()) PF().stickIn(g); }
  // it goes on the floor where he stands, and stays there
  function letFall(g) {
    const y = g.group.rotation.y; if (CBZ.riotShield) CBZ.riotShield.drop(g, { x: Math.sin(y) * 0.6, z: Math.cos(y) * 0.6 }); const B = OB(); if (B) B.stop(g, "shield");
  }

  // ---------------------------------------------------------------- CALLED
  /* why: "riot" (at the middle of it) or "you" (where whoever is after you
     last had you). Somebody who is there has to say it, and be heard. */
  function where(why) {
    const z = CBZ.prisonRiot && CBZ.prisonRiot.at(); if (why === "riot" && z) return z;
    if (why === "riot") { const b = CBZ.lawBrawl && CBZ.lawBrawl(); return b && b.n >= b.riot ? { x: b.x, z: b.z } : null; }
    let best = null, t = -1;
    for (const g of CBZ.guards || []) if (g && !g.dead && g.lkAt != null && g.lkAt > t && g.hunt > 0) { t = g.lkAt; best = g; }
    return best ? { x: best.lkX, z: best.lkZ } : null;
  }
  function cause() {
    if (CBZ.prisonRiot && CBZ.prisonRiot.at()) return "riot";
    const b = CBZ.lawBrawl && CBZ.lawBrawl(); if (b && b.n >= b.riot) return "riot";
    const w = CBZ.lawSerious && CBZ.lawSerious(); if ((w === "weapon" || w === "killing") && !(CBZ.lawStandDown && CBZ.lawStandDown()) && where("you")) return "you";
    return null;
  }
  function pool() {
    const F = OF(), L = []; if (!F) return L;
    for (const g of CBZ.guards || []) if (g && g.post !== "gate" && !g.corrupt && F.free(g) && !((pos(g).y || 0) > 1.2)) { const d = Math.hypot(pos(g).x - 19, pos(g).z - 1); if (d < 110) L.push({ g: g, d: d + ((g.rank || 0) > 1 ? 6 : 0) }); }
    return L.sort((a, b) => a.d - b.d).map((q) => q.g);
  }
  const ASK = { riot: ["Fight's got away from us. Send the team.", "I need the team out here. Now.", "Too many of them. Send the response team."],
    you: ["Inmate with a weapon. Get the team up.", "He's armed. I need shields."] };
  function call(why, at) {
    const F = OF(); if (S || calling || !F || !at) return false;
    const men = pool(); if (men.length < 4) return false;
    const who = F.nearest(at.x, at.z, 60, (q) => F.able(q) && !(q.hunt > 0) && !q._spraying && men.indexOf(q) !== 0); if (!who) return false;
    calling = F.call(who, pick(ASK[why]), { secs: 2.0, answer: [men[0]], done: function (how) { calling = null; if (how === "out") raise_(why, at, who); else cool = 6; } });
    return true;
  }
  function raise_(why, at, by) {
    const F = OF(), men = pool().filter((q) => q !== by).slice(0, SIZE); if (men.length < 4) { cool = 20; return; }
    // the old hand leads; the rest carry
    let li = 0, ls = -1; men.forEach(function (q, i) { const T = F.temper(q).name, s = (T === "old" ? 4 : T === "strict" ? 2 : T === "jumpy" ? 0 : 1) + (q.rank || 0); if (s > ls) { ls = s; li = i; } });
    const lead = men.splice(li, 1)[0]; men.push(lead);
    S = { why: why, at: { x: at.x, z: at.z }, st: "muster", t: 0, tt: 0, trail: [], C: null, f: null, u: 0, men: [], quiet: 0, seen: new Set(), said: 0 };
    men.forEach(function (q, i) {
      const M = { g: q, i: i, lead: q === lead, ph: "locker", t: 0, S: S }; S.men.push(M);
      if (F.endPost) F.endPost(q); q._squad = M; q._job = { kind: "squad", run: true, step: (g, dt) => step(M, g, dt), end: (g) => gone(M, g) };
    });
  }
  /* He is out of it: hit, or he has seen you and gone. The gear stays on him
     until somebody has time to take it off (hangUp). */
  function gone(M, g) {
    if (g._squad !== M) return; g._squad = null;
    if (M.done) return;
    if (g.hunt > 0 || g.dead || g.ko > 0) letFall(g); bare(g);
    const T = M.S; const i = T.men.indexOf(M); if (i >= 0) T.men.splice(i, 1);
  }
  const lead = () => S.men.find((m) => m.lead) || S.men[S.men.length - 1];

  // ---------------------------------------------------------------- ONE OF THEM
  // goes there and squares up. `near`: the last stretch side-stepped, face to (fx, fz)
  function go(M, g, x, z, dt, sp, fx, fz, near) {
    const p = pos(g), d = Math.hypot(x - p.x, z - p.z); M.gt = (M.gt || 0) + dt;
    if (M.gk !== x + z * 1000) { M.gk = x + z * 1000; M.gt = 0; M.here = false; }
    if (!M.here && d > 0.30 && !(M.gt > 4 && d < 1.0)) { if (near && d < 1.6) CBZ.guardSidle(g, x, z, Math.min(sp, 1.5), p.x + fx * 4, p.z + fz * 4, dt); else CBZ.guardWalkTo(g, x, z, sp, dt, 0.16); return M.gt > 26; }
    M.here = true; CBZ.guardStand(g, dt); if (fx || fz) CBZ.guardFaceTo(g, p.x + fx * 4, p.z + fz * 4, 0.0005, dt); return true;
  }
  function ph(M, n) { M.ph = n; M.t = 0; M.k = 0; }
  function step(M, g, dt) {
    if (S !== M.S || M.done) return false;
    M.t += dt; const st = S.st;
    if (st === "muster") return gearUp(M, g, dt);
    if (st === "back" && S.home) return gearOff(M, g, dt);
    armed(M, g);
    if (st === "file" || st === "back") { file(M, g, dt); return true; }
    slot(M, g, dt); return true;
  }
  // reaching into the locker for it, and drawing it on
  function dress(M, g, L, on) {
    const B = OB(), t0 = M.t; if (!B) return;
    B.start(g, "hands", { lean: 0.16, nod: 0.12,
      l: (o) => reach(o, 1), r: (o) => reach(o, -1) });
    function reach(o, s) {
      const u = M.t - t0, p = pos(g), y = p.y || 0, a = smooth((u - 0.55) / 0.35), w = 0.05 * Math.sin(u * 9 + s);
      // in at the shelf, then both hands down the front of him to the straps (or the other way about)
      const k = on ? a : 1 - a, chX = p.x - 0.24, lx = L.at, bz = p.z + s * 0.16;         // (he faces -x: his left is +z)
      o.p.set(lx + (chX - lx) * k, y + 1.42 - 0.22 * k + w * k, bz + s * (0.02 + 0.04 * k)); o.n.set(k > 0.5 ? -1 : 0.2, k > 0.5 ? 0 : 1, 0); o.f.set(-1 + k, 0.25 * k, -k * s * 0.8); o.pose = k > 0.5 ? "grip" : "hold034";
    }
  }
  function gearUp(M, g, dt) {
    const L = LOCKER(M.i), R = RACK(M.i), O = OUT(M.i), B = OB();
    // (the door is shut in his face or the room is full: he is handed it outside)
    if (S.t > 40 && M.ph !== "ready" && !M.sh) { kit(g, true); armed(M, g); ph(M, "ready"); }
    if (M.ph === "locker") {
      if (!go(M, g, L.x, L.z, dt, 4.0, -1, 0)) { M.t = 0; return true; }
      if (!M.k) { M.k = 1; dress(M, g, L, true); if (CBZ.worldSfx) CBZ.worldSfx("door_open", L.at, L.z, { ref: 5, volume: 0.35, gap: 0.2 }); }
      if (M.t > 0.95 && M.k === 1) { M.k = 2; kit(g, true); if (CBZ.worldSfx) CBZ.worldSfx("cloth", L.x, L.z, { ref: 6, volume: 0.9, gap: 0.1 }); }
      if (M.t > 1.7) { if (B) B.stop(g, "hands"); ph(M, M.lead ? "out" : "rack"); }
      return true;
    }
    if (M.ph === "rack") {
      if (!go(M, g, R.x, R.z, dt, 2.6, -1, 0)) { M.t = 0; return true; }
      if (!M.k) { M.k = 1; if (B) B.start(g, "hands", { lean: 0.34, nod: 0.1, l: function (o) { const p = pos(g); o.p.set(R.at, (p.y || 0) + 0.92, p.z + 0.12); o.n.set(0.3, 0, 1); o.f.set(-1, -0.1, 0); o.pose = "grip"; } }); }
      if (M.t > 0.42) { if (B) B.stop(g, "hands"); if (CBZ.worldSfx) CBZ.worldSfx("metal_hit", R.at, R.z, { ref: 5, volume: 0.3, gap: 0.1 }); armed(M, g); ph(M, "out"); }
      return true;
    }
    armed(M, g);
    if (go(M, g, O.x, O.z, dt, 3.0, -1, 0)) { if (M.ph === "out") ph(M, "ready"); }
    return true;
  }
  function gearOff(M, g, dt) {
    const L = LOCKER(M.i), B = OB();
    if (M.ph !== "off") {
      if (!go(M, g, L.x, L.z, dt, 1.9, -1, 0) && S.t < 60) { armed(M, g); return true; }
      ph(M, "off"); bare(g); dress(M, g, L, false);
    }
    CBZ.guardStand(g, dt);
    if (M.t > 0.7 && g._reinf) { kit(g, false); if (CBZ.worldSfx) CBZ.worldSfx("cloth", L.x, L.z, { ref: 6, volume: 0.8, gap: 0.1 }); }
    if (M.t < 1.5) return true;
    if (B) B.stop(g, "hands"); M.done = true; g._squad = null; g._returning = true;
    S.men.splice(S.men.indexOf(M), 1); if (!S.men.length) { S = null; cool = COOL; }
    return false;
  }

  // ---- in file: the first man walks the way, the others walk where he walked
  function file(M, g, dt) {
    const me = S.men.indexOf(M), to = S.st === "back" ? OUT(0) : S.at, T = S.trail, p = pos(g);
    if (me === 0) {
      const tail = S.men[S.men.length - 1], lag = tail ? D(p, pos(tail.g)) - GAP * (S.men.length - 1) : 0, sp = S.st === "back" ? 1.7 : 3.1;
      CBZ.guardWalkTo(g, to.x, to.z, lag > 5 ? sp * 0.45 : lag > 2.5 ? sp * 0.75 : sp, dt, 0.4, true);
      const b = T[T.length - 1]; if (!b || D(b, p) > 0.35) { T.push({ x: p.x, z: p.z }); if (T.length > 48) T.shift(); }
      return;
    }
    let left = GAP * me, i = T.length - 1, hx = pos(S.men[0].g).x, hz = pos(S.men[0].g).z, tx = hx, tz = hz, dx = 0, dz = 1;
    for (; i >= 0; i--) { const q = T[i], l = Math.hypot(q.x - hx, q.z - hz); if (l > 1e-4) { dx = (hx - q.x) / l; dz = (hz - q.z) / l; } if (l >= left) { tx = hx + (q.x - hx) * left / l; tz = hz + (q.z - hz) * left / l; break; } left -= l; hx = tx = q.x; hz = tz = q.z; }
    const s = me % 2 ? 0.22 : -0.22; tx += -dz * s; tz += dx * s;                         // (staggered, so each sees past the next)
    const d = Math.hypot(tx - p.x, tz - p.z), base = S.st === "back" ? 1.7 : 3.1;
    if (d < 0.22) { CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, p.x + dx * 4, p.z + dz * 4, 0.001, dt); return; }
    CBZ.guardWalkTo(g, tx, tz, Math.min(base * 1.45, Math.max(0.7, base * (0.55 + d * 0.6))), dt, 0.12, d > 1);
  }

  // ---- abreast
  function place(M, out) {
    const f = S.f; let n = 0, k = 0;
    if (M.lead) { out.x = S.C.x - f.x * 1.55; out.z = S.C.z - f.z * 1.55; return out; }
    for (let i = 0; i < S.men.length; i++) { if (S.men[i] === M) k = n; if (!S.men[i].lead) n++; }
    const s = (k - (n - 1) / 2) * S.sp, sh = M.push ? 0.42 * Math.sin(Math.PI * Math.min(1, M.push.t / 0.55)) : 0;
    out.x = S.C.x - f.z * s + f.x * sh; out.z = S.C.z + f.x * s + f.z * sh; return out;
  }
  const _q = { x: 0, z: 0 };
  function slot(M, g, dt) {
    const p = pos(g), q = place(M, _q), d = Math.hypot(q.x - p.x, q.z - p.z);
    const V = CBZ.verbs;
    if (g._spraying) { CBZ.guardStand(g, dt); return; }
    if (V && (V.sessionOf && V.sessionOf(g) || V.strikeOf && V.strikeOf(g))) return;          // (the blow has his feet)
    if (M.push) { M.push.t += dt; if (!M.push.hit && M.push.t > 0.20) { M.push.hit = true; shoved(M, g, M.push.n); } if (M.push.t > 0.62) M.push = null; }
    if (d > 1.7) CBZ.guardWalkTo(g, q.x, q.z, 2.6, dt, 0.12);
    else if (d > 0.05) CBZ.guardSidle(g, q.x, q.z, M.push ? 2.6 : Math.min(1.6, 0.4 + d * 3), p.x + S.f.x * 5, p.z + S.f.z * 5, dt);
    else { CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, p.x + S.f.x * 5, p.z + S.f.z * 5, 0.0008, dt); }
    M.off = d;
  }

  // ---------------------------------------------------------------- WHO IS IN FRONT OF THEM
  const fighting = (n) => n && n.group && !n.dead && !(n.ko > 0) && !n.escaped && !n.cuffed && !(n._routT > 0) && !(n._ocT > 0) && !n._lawBy && n.aiState === "fight" && !!n.foe;
  function resist() {                                              // the nearest one still at it
    let b = null, bd = 18; for (const n of CBZ.npcs || []) if (fighting(n)) { const d = D(pos(n), S.C); if (d < bd) { bd = d; b = n; } }
    S.near = b ? bd : 99; return b;
  }
  const guts = (n) => { const P = n.personality || {}; return 0.55 * Math.min(1, ((n.ratings && n.ratings.fighting) || 40) / 100) + 0.45 * (P.nerve != null ? P.nerve : P.aggression != null ? P.aggression : 0.45); };
  /* He looks up and sees it. Each man answers it once: the ones without much
     in them go, sooner or later, and a man whose friends are going goes easier. */
  function sight() {
    let gone1 = 0; const L = [];
    for (const n of CBZ.npcs || []) if (fighting(n) && !S.seen.has(n) && D(pos(n), S.C) < 13) L.push(n);
    for (const n of L) {
      S.seen.add(n); const v = guts(n) - gone1 * 0.03;
      if (v > 0.52) continue; gone1++;
      OF().later(0.4 + v * 3.2, function () { if (fighting(n) && PB() && PB().rout) { if (PF()) PF().letGo(n); PB().rout(n); } });
    }
  }
  function shoved(M, g, n) {
    const p = pos(g), you = n === CBZ.player, q = you ? CBZ.player.pos : n.group && pos(n), BI = CBZ.bodyImpact; if (!q || !BI) return;
    const al = (q.x - p.x) * S.f.x + (q.z - p.z) * S.f.z; if (al > 1.55 || al < 0) return;           // (he was not there any more)
    if (CBZ.worldSfx) CBZ.worldSfx("armor_hit", q.x, q.z, { ref: 8, volume: 0.7, gap: 0.05 }); if (CBZ.worldSfx) CBZ.worldSfx("thud", q.x, q.z, { ref: 8, volume: 1, gap: 0.05 });
    if (you) { const k = CBZ.riotShield && CBZ.riotShield.stops(CBZ.player, q.x - S.f.x * 0.3, (q.y || 0) + 1.1, q.z - S.f.z * 0.3, S.f.x, 0, S.f.z, "shield", 1) ? 0.5 : 1; BI.apply(CBZ.player, BI.SHOVE, { nx: S.f.x, nz: S.f.z, dv: 1.7 * k, e: 1.8 * k, source: g }); return; }
    const was = fighting(n); n._shN = was ? (n._shN || 0) + 1 : 0;
    if (!was) { BI.apply(n, BI.SHOVE, { nx: S.f.x, nz: S.f.z, dv: 1.4, e: 1.6, source: g }); if (n.aiState === "wander" && n.target && n.target.set) { n.aiState = "flee"; n.fleeT = 1.6; n.pause = 0; } return; }
    // put back; and if he comes again, put down, and that is the fight out of him
    if (n._shN < 2) { BI.apply(n, BI.STUMBLE, { nx: S.f.x, nz: S.f.z, dv: 2.4, e: 2.6, source: g }); if (guts(n) < 0.62 && PF()) PF().letGo(n); }
    else { n._shN = 0; if (PF()) PF().letGo(n); BI.apply(n, BI.DOWN, { nx: S.f.x, nz: S.f.z, dv: 3.2, e: 3.8, source: g }); if (PB() && PB().memberDown) { try { PB().memberDown(n, g, false); } catch (e) {} } }
  }
  // each shield, and whoever has walked up to the front of it
  function contact(dt) {
    let any = false; const p0 = CBZ.player && CBZ.player.pos, cop = g0.role === "cop";
    for (const M of S.men) {
      if (M.lead || M.push || (M.off || 0) > 0.6) continue; M.cd = (M.cd || 0) - dt; if (M.cd > 0) continue;
      const p = pos(M.g); let b = null, bd = 1.38;
      const look = function (q, n) { const dx = q.x - p.x, dz = q.z - p.z, al = dx * S.f.x + dz * S.f.z, la = Math.abs(dx * -S.f.z + dz * S.f.x); if (al > 0.2 && al < bd && la < 0.62 && Math.abs((q.y || 0) - (p.y || 0)) < 1) { bd = al; b = n; } };
      for (const n of CBZ.npcs || []) if (n && n.group && !n.dead && !(n.ko > 0) && !n.cuffed && !n._lawBy && !(n._ocT > 0) && !n.escaped && n.group.visible) look(pos(n), n);
      if (p0 && !cop && !CBZ.player.dead && !(CBZ.playerDowned && CBZ.playerDowned())) look(p0, CBZ.player);
      if (!b) continue; any = true; M.cd = 1.1 + 0.5 * Math.random();
      // the ones who like a stick use the stick
      if (b !== CBZ.player && fighting(b) && b._shN && PF() && OF().temper(M.g).name !== "easy" && ((M.g.id | 0) + (b.id | 0)) % 2 && PF().baton(M.g, b, { blows: 1 })) continue;
      M.push = { t: 0, n: b }; if (CBZ.riotShield && CBZ.riotShield.held(M.g)) { const h = M.g.char; h.punchKind = (M.bn = (M.bn | 0) + 1) % 3 ? "shieldFace" : "shieldEdge"; h.punchDur = h.punchT = 0.58; h.punchLandP = -1; h.punchArm = "l"; }
      if (b === CBZ.player && S.tt - (S.toldYou || -9) > 5) { S.toldYou = S.tt; say(M.g, pick(["Get back!", "Move! Back!"]), 1.3); }
    }
    return any;
  }

  // they fall in with the officers who are there (prisonriot.js), in what they have on; hangUp() has it back when it is over
  function handOver() {
    const men = S.men.slice(); S = null; cool = COOL;
    for (const m of men) { m.done = true; const g = m.g; if (g._job && g._job.kind === "squad") g._job = null; g._squad = null; CBZ.prisonRiot.join(g, !m.lead); }
  }

  // ---------------------------------------------------------------- THE FIVE OF THEM
  function state(n) { S.st = n; S.t = 0; S.quiet = 0; }
  function clear(ax, az, bx, bz) { const V = CBZ.verbs; return !(V && V.lineBlocked && V.lineBlocked(ax, 0.9, az, bx, bz)); }
  // where the line can stand, this side of it: as wide as the ground allows
  function lineUp() {
    const a = pos(S.men[0].g), n = Math.max(1, S.men.filter((m) => !m.lead).length); let dx = S.at.x - a.x, dz = S.at.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    S.f = { x: dx, z: dz }; const rx = -dz, rz = dx, want = (n - 1) / 2 * SPACE + 0.5; let R = 0, L = 0;
    while (R < want * 2 && clear(a.x + rx * R, a.z + rz * R, a.x + rx * (R + 0.4), a.z + rz * (R + 0.4))) R += 0.4;
    while (L < want * 2 && clear(a.x - rx * L, a.z - rz * L, a.x - rx * (L + 0.4), a.z - rz * (L + 0.4))) L += 0.4;
    const have = Math.min(want * 2, R + L), mid = Math.max(-L + have / 2, Math.min(R - have / 2, 0));
    S.sp = n > 1 ? Math.max(0.66, Math.min(SPACE, (have - 0.8) / (n - 1))) : SPACE; S.C = { x: a.x + rx * mid, z: a.z + rz * mid };
  }
  function think(dt) {
    S.t += dt; S.tt += dt;
    if (!S.men.length) { S = null; cool = COOL * 0.5; return; }
    const st = S.st, men = S.men, front = men[0].g;
    const looked = (S.ck = (S.ck || 0) - dt) <= 0;
    if (looked) { S.ck = 0.5; S.why0 = cause(); const w = where(S.why); if (w) { S.at.x = w.x; S.at.z = w.z; } if (S.why0) S.quiet = 0; }
    if (!S.why0) S.quiet += dt;
    if (CBZ.prisonRiot && CBZ.prisonRiot.at() && st !== "muster" && !S.home && D(pos(front), S.at) < 17) { handOver(); return; }
    if (st === "muster") {
      const ready = men.filter((m) => m.ph === "ready").length;
      if (S.quiet > 14 && ready === men.length) { S.home = true; state("back"); men.forEach((m) => ph(m, "")); return; }        // (it is over before they are dressed)
      if (ready === men.length || (ready >= 3 && S.t > 26 && men.filter((m) => m.ph !== "ready").every((m) => m.ph === "locker" && !m.k))) {
        for (const m of men.slice()) if (m.ph !== "ready") { m.g._job = null; gone(m, m.g); m.g._returning = true; }
        const l = lead(); if (l) say(l.g, S.why === "riot" ? "On me. Stay together." : "He's armed. Shields up. On me.", 1.8);
        S.trail.length = 0; state("file");
      }
      return;
    }
    if (st === "file") {
      const p = pos(front), d = D(p, S.at);
      if (d < 7 || (d < 11.5 && clear(p.x, p.z, S.at.x, S.at.z)) || (S.t > 45 && d < 22)) { lineUp(); state("form"); }
      else if (S.t > 80) { state("back"); S.trail.length = 0; }
      return;
    }
    if (st === "form") {                                           // up beside him, either side
      if ((S.t > 1.2 && men.every((m) => (m.off == null ? 9 : m.off) < 0.35)) || S.t > 6) { state("line"); S.u = 0; order(); sight(); for (const m of men) if (m.sh && m.sh.tap) m.sh.tap(); }
      return;
    }
    if (st === "line" || st === "hold") {
      const n = resist(); let push = false;
      if ((S.ct = (S.ct || 0) - dt) <= 0) { push = contact(0.1); S.ct = 0.1; }
      if (n) {
        S.idle = 0; const q = pos(n), dx = q.x - S.C.x, dz = q.z - S.C.z, l = Math.hypot(dx, dz) || 1;
        // the whole line wheels on its middle, slowly
        const want = Math.atan2(dx / l, dz / l), cur = Math.atan2(S.f.x, S.f.z); let e = want - cur; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
        const a = cur + Math.max(-0.55 * dt, Math.min(0.55 * dt, e)); S.f.x = Math.sin(a); S.f.z = Math.cos(a);
        if (S.st === "hold") { state("line"); S.u = 0; }
        // a step, sticks on shields, a step
        const al = dx * S.f.x + dz * S.f.z; let late = 0, held = al < 1.25; for (const m of men) { if (m.push) held = true; if ((m.off || 0) > 0.8) late++; } if (late > 1) held = true;
        const u0 = S.u; S.u += dt / 0.95;
        if (!held && S.u % 1 < 0.55) { const k = Math.sin(Math.PI * (S.u % 1) / 0.55) * 1.55 * dt, nx = S.C.x + S.f.x * k, nz = S.C.z + S.f.z * k; if (clear(S.C.x, S.C.z, S.C.x + S.f.x * 0.75, S.C.z + S.f.z * 0.75)) { S.C.x = nx; S.C.z = nz; } }
        if ((u0 % 1) < 0.5 && (S.u % 1) >= 0.5) for (const m of men) if (m.sh && m.sh.tap && !m.push) m.sh.tap();
        if (S.tt - S.said > 6.5) order(); if (looked) sight(); over(n);
      } else {
        S.idle = (S.idle || 0) + dt; if (S.st === "line" && S.idle > 1.2 && !push) state("hold");
        if (S.idle > 2 && S.why0 === S.why && D(S.C, S.at) > 11 && S.tt < 200) { S.trail.length = 0; S.idle = 0; state("file"); return; }     // (it has moved)
        if (S.st === "hold" && S.t > 7 && S.quiet > 4) {
          const l = lead(); if (l && OF()) OF().call(l.g, S.why === "riot" ? pick(["It's quiet. Team's coming in.", "They're done. Heading back."]) : "Lost him. Team's coming in.", { secs: 1.8 });
          S.trail.length = 0; state("back");
        }
      }
      if (S.tt > 200) { S.trail.length = 0; state("back"); }
      return;
    }
    if (st === "back" && !S.home) {
      if (S.why0 === S.why && where(S.why) && S.t > 3 && S.tt < 200) { S.trail.length = 0; state("file"); return; }              // (again)
      if (D(pos(front), OUT(0)) < 2.2 || S.t > 70) { S.home = true; S.t = 0; men.forEach(function (m, i) { m.i = i; ph(m, ""); }); }
    }
  }
  function order() { const l = lead(); if (!l || S.why !== "riot" && S.near > 18) return; S.said = S.tt; say(l.g, pick(["On the ground! Now!", "Get down! Everybody down!", "Break it up! On the ground!"]), 1.8); if (CBZ.guardHear) CBZ.guardHear(pos(l.g).x, pos(l.g).z, 12, { ambient: true }); }
  // the old hand sprays the one who will not have it, over the top of the shields
  function over(n) {
    const l = lead(); if (!l || !l.lead || !PF() || l.g._spraying || S.t < 2.5 || (S.ocT || 0) > S.tt || (l.off || 0) > 0.5) return;
    const d = D(pos(l.g), pos(n)); if (d > 4.6 || d < 1.4 || guts(n) < 0.5) return;
    if (PF().spray(l.g, n, { secs: 1.1 })) S.ocT = S.tt + 9;
  }

  // ---------------------------------------------------------------- THE GEAR GOES BACK
  /* Anybody still in it with nothing left to do walks it back (he broke off
     after you, or the others went home without him). */
  function hangUp() {
    const F = OF(), G = CBZ.guards || []; if (!F || S) return;
    for (const g of G) {
      if (!g || !g._reinf || g._job || !F.free(g)) continue;
      const M = { g: g, i: (g.id | 0) % 4, lead: true, ph: "", t: 0, k: 0 }; let t = 0;
      g._job = { kind: "squad", soft: true, step: function (q, dt) {
        t += dt; M.t += dt; const L = LOCKER(M.i);
        if (M.ph !== "off") { if (!go(M, q, L.x, L.z, dt, 2.0, -1, 0)) return true; ph(M, "off"); dress(M, q, L, false); }
        CBZ.guardStand(q, dt); if (M.t > 0.7 && q._reinf) kit(q, false); if (M.t < 1.5) return true; q._returning = true; return false;
      }, end: function (q) { const B = OB(); if (B) B.stop(q, "hands"); } };
      return;
    }
  }

  function reset() {
    const T = S; S = null; calling = null; hotT = 0; cool = 0;
    if (T) for (const m of T.men.slice()) { m.done = true; if (m.g._job && m.g._job.kind === "squad") m.g._job = null; m.g._squad = null; }
    let any = false; for (const g of CBZ.guards || []) if (g && g._reinf) { bare(g); g._reinf = false; g._squad = null; any = true; }
    for (const n of CBZ.npcs || []) if (n) n._shN = 0;
    if (any && CBZ.prisonOutfitSyncNow) { try { CBZ.prisonOutfitSyncNow(); } catch (e) {} }
  }
  const newRun = CBZ.jailBoost ? CBZ.jailBoost.newRunWatcher(0.5) : null;
  CBZ.onUpdate(19.35, function (dt) {
    if (g0.mode !== "escape") return;
    if (newRun && newRun()) reset();
    if (cool > 0) cool -= dt;
    if (S) { think(dt); return; }
    slow -= dt; if (slow > 0) return; slow = 0.4;
    const w = cause(); if (!w) { hotT = 0; hangUp(); return; }
    hotT += 0.4; if (hotT >= HOLD && cool <= 0 && !calling) { if (!call(w, where(w))) cool = 4; }
  });
  if (CBZ.jailBoost && CBZ.jailBoost.onStateExit) CBZ.jailBoost.onStateExit(reset, ["won", "lost", "title"]);
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { S = null; calling = null; });

  CBZ.reinforcements = {
    get count() { return S ? S.men.length : 0; }, get capacity() { return SIZE; }, coming: function () { return !!(calling || S && !S.home); }, letFall: letFall,
    live: function () { return S; }, call: function (x, z, why) { return call(why || "riot", { x: x, z: z }); }, reset: reset,
  };
})();
