/* ============================================================
   city/president_household.js — THE HOUSE, NOT THE OFFICE. (the President game)

   A DOG. He belongs to you. He lies by the fire, comes and lies by your chair
   when you sit down to work, goes where you go, and wants to be noticed. He
   goes to meet whoever comes in: a tail for the ones who like you, and for the
   ones who do not, his head comes up and he growls. (Nobody else in the house
   will tell you that.) In an alarm he stands between you and the door.
   A shut door stops him: he sits down in front of it and asks.

   THE STEWARD brings coffee in the morning and tea in the afternoon on a tray,
   waits at the door while you talk, and takes the last cup away. Drink it while
   it is there. One that comes back full he remembers.

   THE CLEANER comes when the offices empty. If you are still at the desk she
   offers to come back; tell her to go ahead and she works round you.

   THE GROUNDSKEEPER who stood in the grounds with his arms at his sides rakes
   now, along his row, into a heap; he stops when you walk by.

   PUBLIC  CBZ.presHouse = { dog(), steward, cleaner, audit(), _coffee(), _clean() }
   LOAD: after city/president_westwing.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, CC = CBZ && CBZ.presCast;
  if (!CC || CBZ.presHouse) return;
  const PG = CBZ.presGame, PO = function () { return CBZ.presidentOffice || null; }, UI = function () { return CBZ.campaignUI || null; }, WW = function () { return CBZ.presWing || null; };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, today = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, me = function () { const S = PG.state(); return S ? S.c[PG.me()] : null; };
  const rnd = Math.random, pick = function (a) { return a[Math.floor(rnd() * a.length) % a.length]; }, hyp = CC.hyp, clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; }, wrap = function (a) { return Math.atan2(Math.sin(a), Math.cos(a)); };
  const P = function () { return CBZ.player; };

  // ================================================================ THE DOG
  const NAMES = ["Major", "Biscuit", "Duke", "Scout", "Walter", "Chief", "Penny", "Hank"];
  let D = null;
  function seedOf() { let x = 7; const s = String(PG.key || "") + (PG.me() | 0); for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) >>> 0; return x; }
  function oval() { return CC.room("ovaloffice"); }
  // a place on this floor he can lie: `r` clear, near q
  function spotBy(q, y, r0, r1, r) { const O = PO(); if (!O) return null; const a0 = rnd() * 6.283; for (let k = 0; k < 14; k++) { const a = a0 + k * 0.449 * 2, d = r0 + (r1 - r0) * ((k * 0.618) % 1), x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d; if (O.standableAt(x, z, y, r || 0.42)) return { x: x, y: y, z: z }; } return null; }
  function hearth() { const o = oval(); if (!o) return null; const f = o.landmarks.fireplace; if (!f) return null; const c = { x: o.x, z: o.z }, dx = c.x - f.x, dz = c.z - f.z, l = Math.hypot(dx, dz) || 1; return spotBy({ x: f.x + dx / l * 1.5, z: f.z + dz / l * 1.5 }, o.floorY, 0, 0.8, 0.45); }
  function make() {
    const M = CBZ.dogModel, o = oval(); if (!M || !o || !PO()) return null; const at = hearth() || spotBy(o, o.floorY, 0.5, 2.4, 0.45); if (!at) return null; const s = seedOf(), rig = M.build(pick2(["lab", "shepherd", "mutt"], s), 1 + (s % 97));
    M.collar(rig, 0x8c2b2b); (CBZ.city && CBZ.city.arena && CBZ.city.arena.root || CBZ.scene).add(rig.group); rig.group.traverse(function (q) { q.userData.noCollide = true; });
    D = { rig: rig, name: NAMES[(s >>> 3) % NAMES.length], x: at.x, y: at.y, z: at.z, h: rnd() * 6, v: 0, st: "lie", t: 4, path: null, i: 0, love: 0.6, bore: 0, go: null, pose: "lie", petT: 0, bark: 0, barkN: 0, look: null, growl: 0, met: {}, stay: false, shut: 0, still: 0,
      ctl: { x: 0, y: 0, z: 0, heading: 0, posture: "lie", alert: 0.2, happy: 0, sniff: 0, aggr: 0, threat: 0, fear: 0, look: null, ground: function () { return D.y; } } };
    place(); return D;
  }
  function pick2(a, s) { return a[s % a.length]; }
  function place() { const g = D.rig.group; g.position.set(D.x, D.y, D.z); g.rotation.y = -D.h; }
  const dHead = function () { return { x: D.x + Math.cos(D.h) * 0.45, y: D.y + 0.55, z: D.z + Math.sin(D.h) * 0.45 }; };
  // the way there; asked for when nobody else is being shown one this moment
  function goTo(q, pace, then) {
    const O = PO(); if (!O || (O.mayPlan && !O.mayPlan())) return false; let L = null; try { L = O.houseRoute({ x: D.x, y: D.y, z: D.z }, q); } catch (e) { L = null; } if (!L || !L.length) { D.fail = (D.fail || 0) + 1; return false; }
    D.fail = 0; D.path = L; D.i = 0; D.pace = pace || 1.2; D.then = then || null; D.st = "go"; D.pose = "stand"; D.end = q; D.shut = 0; return true;
  }
  function halt(st, t) { D.path = null; D.st = st; D.t = t; D.pose = st === "lie" || st === "sleep" ? "lie" : st === "sit" || st === "ask" ? "sit" : "stand"; }
  const _bd = [];
  function shutAhead(q) { const B = CBZ.bodyDoors; if (!B || !B.near || !B.isOpen) return null; B.near(q.x, q.z, 1.2, _bd); for (const c of _bd) if (c && c._bd && !(c.y0 != null && Math.abs(c.y0 - D.y) > 1.6) && !B.isOpen(c)) return c; return null; }
  function openerBy() { const p = P().pos; if (Math.hypot(p.x - D.x, p.z - D.z) < 3 && Math.abs(p.y - D.y) < 1.6) return true; return CC.list.some(function (A) { return A.p && !A.p.dead && Math.hypot(A.p.pos.x - D.x, A.p.pos.z - D.z) < 3 && Math.abs((A.p.pos.y || 0) - D.y) < 1.6; }); }
  function move(dt) {
    if (D.st !== "go" || !D.path) { D.v += (0 - D.v) * Math.min(1, dt * 9); return; } const q = D.path[D.i]; if (!q) { arrive(); return; }
    const dx = q.x - D.x, dz = q.z - D.z, d = Math.hypot(dx, dz), last = D.i >= D.path.length - 1;
    if (q.door && d < 1.3) { const c = shutAhead(q); if (c) { D.v += (0 - D.v) * Math.min(1, dt * 10); D.shut += dt; D.pose = D.shut > 0.6 ? "sit" : "stand"; if (openerBy()) { PO().openDoorAt(q.x, q.z, D.y, 1.3); D.pose = "stand"; } else { if (D.shut > 1.4 && (D.whine = (D.whine || 0) - dt) <= 0) { D.whine = 4 + rnd() * 3; CBZ.dogVoice && CBZ.dogVoice("whine", D.x, D.z, 1); } if (D.shut > 16) { halt("lie", 20); D.shut = 0; } } return; } D.shut = 0; }
    if (d < (last ? 0.25 : 0.34)) { D.i++; if (last) arrive(); return; }
    // he turns as he goes: the sharper the corner the slower he takes it
    const want = Math.atan2(dz, dx), da = wrap(want - D.h), rate = 5.2; D.h = wrap(D.h + clamp(da, -rate * dt, rate * dt)); const slow = Math.abs(da) > 1.5 ? 0 : 1 - Math.abs(da) / 2, near = last ? clamp(d / 0.9, 0.35, 1) : 1; D.pose = "stand"; D.v += (D.pace * slow * near - D.v) * Math.min(1, dt * 5);
    // (never through his feet)
    const p = P().pos, ax = p.x - D.x, az = p.z - D.z, pd = Math.hypot(ax, az), step = Math.min(D.v * dt, d); if (pd < 0.72 && Math.abs(p.y - D.y) < 1.2 && ax * Math.cos(D.h) + az * Math.sin(D.h) > 0) { D.x += -Math.sin(D.h) * step * 0.8; D.z += Math.cos(D.h) * step * 0.8; D.v *= 0.9; if ((D.still += dt) > 1.6) { D.still = 0; arrive(); } }
    else { D.still = 0; D.x += Math.cos(D.h) * step; D.z += Math.sin(D.h) * step; }
    if (q.y != null) D.y += clamp(q.y - D.y, -Math.max(1.6 * dt, step), Math.max(1.6 * dt, step));
  }
  function arrive() { const f = D.then; D.path = null; D.then = null; if (f) f(); else halt("stand", 2 + rnd() * 3); }
  // the man he is wary of: whoever has no love left for you
  function sour(A) { const f = A.faith != null ? A.faith * 100 : A.rec && A.rec.loyalty != null ? A.rec.loyalty : A.like != null ? 30 + A.like * 60 : 60; return f < 34; }
  function bark(n) { D.barkN = n; D.barkT = 0; }
  // ---- what he does next, and why
  function think() {
    const p = P().pos, o = oval(), pd = Math.hypot(p.x - D.x, p.z - D.z), floor = Math.abs(p.y - D.y) < 1.6, h = hour(), night = h > 22.5 || h < 5.6, sat = !!P()._propSeat, inO = CC.here(), door = WW() && WW().rooms() ? WW().rooms().door : null;
    D.bore += 0.05 + (pd < 5 ? 0 : 0.03);
    if (!CC.quiet() && CC.playing()) {                              // something is wrong: he is where it comes from
      if (floor && inO && door) { const dx = door.door.x - p.x, dz = door.door.z - p.z, l = Math.hypot(dx, dz) || 1, q = { x: p.x + dx / l * Math.min(1.8, l * 0.5), y: D.y, z: p.z + dz / l * Math.min(1.8, l * 0.5) }; if (Math.hypot(q.x - D.x, q.z - D.z) > 1.0) { goTo(q, 3.4, function () { halt("guard", 6); D.face = door.door; bark(3); }); return; } halt("guard", 4); D.face = door.door; bark(2 + (rnd() * 3 | 0)); return; }
      if (floor && pd > 2.4) { goTo(near(p, 1.2) || { x: p.x, y: D.y, z: p.z }, 3.6, function () { halt("guard", 4); D.face = null; bark(2); }); return; } halt("guard", 4); return;
    }
    // at a table with people talking, or before the press, he knows to lie down
    const K = CBZ.presCabinet && CBZ.presCabinet.state(), hush = (K && K.st === "talk") || (CBZ.presPresser && CBZ.presPresser.on()) || (CBZ.presSitroom && CBZ.presSitroom.on() && CBZ.presSitroom.inside());
    if (hush && floor && pd < 9) { if (pd > 2.3) { const q = near(p, 1.5); if (q && goTo(q, 1.1, function () { halt("lie", 20); })) return; } halt("lie", 16); return; }
    // somebody has come in: he goes and finds out who
    if (!night && D.st !== "sleep") for (const A of CC.list) {
      const a = A.p; if (!a || a.dead || !a.pos || D.met[A.key] === today() || Math.abs((a.pos.y || 0) - D.y) > 1.2 || Math.hypot(a.pos.x - D.x, a.pos.z - D.z) > 5.2) continue; D.met[A.key] = today(); const bad = sour(A);
      if (bad) { halt("wary", 5); D.face = a.pos; D.growl = 2.6; if (CC.near(a.pos, 6) && CC.fit(A) && rnd() < 0.6) CC.run(function* () { yield 1.2; if (CC.fit(A)) CC.say(A, pick(["Does he bite?", "He doesn't like me."])); }, { name: "dog" }); return; }
      const q = near(a.pos, 0.85); if (q && goTo(q, 1.9, function () { halt("greet", 3.2); D.face = a.pos; D.happyT = 3.5; if (CC.near(a.pos, 6) && CC.fit(A) && rnd() < 0.45) CC.run(function* () { yield 0.8; if (CC.fit(A) && !A.busy) CC.say(A, pick(["Hello, " + D.name + ".", "Good boy, " + D.name + ".", "Yes, you too, " + D.name + "."])); }, { name: "dog" }); })) return;
    }
    if (night && !D.stay) { if (o && !(D.st === "sleep")) { const q = hearth(); if (q && Math.hypot(q.x - D.x, q.z - D.z) > 1.6 && Math.abs(D.y - o.floorY) < 1) { goTo(q, 0.9, function () { halt("sleep", 40); }); return; } } halt("sleep", 30); return; }
    if (D.stay) { halt(rnd() < 0.6 ? "lie" : "sit", 9 + rnd() * 9); return; }
    // you went somewhere: so does he, if he thinks enough of you
    if (pd > (sat ? 7 : 4.6) && pd < 46 && (D.love > 0.35 || pd < 12)) { const q = near(p, 1.5); if (q && goTo({ x: q.x, y: p.y, z: q.z }, pd > 10 ? 3.2 : 1.7, function () { halt("sit", 3 + rnd() * 3); D.face = P().pos; })) return; if (D.fail > 3) { D.fail = 0; halt("lie", 20); return; } }
    if (floor && pd < 9 && D.bore > 1 && D.love > 0.25 && !CC.busy()) {          // notice me
      const q = near(p, 0.95); if (q && goTo(q, 1.2, function () { halt("ask", 7); D.face = P().pos; D.happyT = 1.5; if (rnd() < 0.5) CBZ.dogVoice && CBZ.dogVoice("whine", D.x, D.z, 1); })) { D.bore = 0; return; }
    }
    if (D.st === "ask") { D.love = Math.max(0.15, D.love - 0.03); }                    // (you did not)
    if (inO && sat && pd > 2.2) { const q = near(p, 1.4); if (q && goTo(q, 1.0, function () { halt("lie", 22 + rnd() * 20); })) return; }
    const r = rnd(); if (r < 0.22 && o && Math.abs(D.y - o.floorY) < 1) { const q = hearth(); if (q && Math.hypot(q.x - D.x, q.z - D.z) > 1.4 && goTo(q, 1.0, function () { halt("lie", 26 + rnd() * 20); })) return; }
    if (r < 0.45) { const q = spotBy(D, D.y, 1.2, 3.4, 0.4); if (q && goTo(q, 0.9, function () { halt("sniff", 2.5 + rnd() * 2); })) return; } halt(r < 0.75 ? "lie" : "sit", 8 + rnd() * 14);
  }
  function near(q, r) { const y = Math.abs((q.y || D.y) - D.y) < 1.6 ? D.y : q.y; return spotBy(q, y, r, r + 0.5, 0.34); }
  function pet(again) {
    if (!D) return; const p0 = P().pos, away = Math.hypot(p0.x - D.x, p0.z - D.z);
    // out of your reach he comes to your hand first
    if (away > 0.95 && !again) { const q = near(p0, 0.62); if (q && Math.hypot(q.x - p0.x, q.z - p0.z) < 1.05 && goTo(q, 2.2, function () { halt("sit", 5); D.face = P().pos; if (Math.hypot(P().pos.x - D.x, P().pos.z - D.z) < 1.35) pet(true); })) { D.happyT = 3; return; } if (away > 1.35) { D.face = p0; D.happyT = 2; return; } }
    D.petT = 2.6; D.happyT = 5; D.love = Math.min(1, D.love + 0.09); D.bore = 0; D.growl = 0; if (D.st === "go") { D.path = null; } halt("sit", 6); D.face = P().pos; CC.sfx("cloth", D, 0.25);
    const c = CBZ.playerChar; if (c && c.group) { const b = { pos: P().pos, char: c, group: c.group }, dx = D.x - b.pos.x, dz = D.z - b.pos.z, l = Math.hypot(dx, dz) || 1, F = { x: dx / l, y: -0.5, z: dz / l }; CC.touch(b, { arm: "r", into: 0.45, hold: 1.3, out: 0.5, grip: "plant", n: { x: 0, y: 1, z: 0 }, f: F, at: function (out, R) { const q = dHead(), u = Math.max(0, R.t - R.into); out.set(q.x - Math.cos(D.h) * 0.16 * (0.5 + 0.5 * Math.sin(u * 5)), q.y + 0.08, q.z - Math.sin(D.h) * 0.16 * (0.5 + 0.5 * Math.sin(u * 5))); } }); }
  }
  let dT = 0, T0 = null;
  function tickDog(dt) {
    if (!D) { if ((dT -= dt) > 0) return; dT = 2; const o = oval(); if (!o || !CC.seated()) return; const q = { x: o.x, y: o.floorY, z: o.z }; if (T0 == null) T0 = CBZ.now || 0; if (CC.near(q, 26, 7) && ((CBZ.now || 0) - T0 < 9000 || CC.unseen(q))) make(); return; }      // (he is there when you first sit down, and never arrives out of the air)
    const pd = Math.hypot(P().pos.x - D.x, P().pos.z - D.z); if (pd > 70) { if ((D.off = (D.off || 0) + dt) > 20 && D.st !== "sleep") { const q = hearth(); if (q && CC.unseen(D)) { D.x = q.x; D.y = q.y; D.z = q.z; halt("lie", 20); } D.off = 0; } D.rig.group.visible = pd < 110; return; }
    D.rig.group.visible = true; D.off = 0;
    if (D.st !== "go" && (D.t -= dt) <= 0) { D.t = 0.6; think(); } move(dt);
    // he turns to what he is looking at, a man's pace when he sits
    if (D.st !== "go" && D.face && D.pose !== "lie") { const da = wrap(Math.atan2(D.face.z - D.z, D.face.x - D.x) - D.h); if (Math.abs(da) > 0.12) D.h = wrap(D.h + clamp(da, -2.4 * dt, 2.4 * dt)); } if (D.st === "go" || D.st === "lie" || D.st === "sleep") D.face = null;
    if (D.petT > 0) D.petT -= dt; if (D.happyT > 0) D.happyT -= dt; const c = D.ctl; c.bark = false;
    if (D.growl > 0) { D.growl -= dt; if ((D.grT = (D.grT || 0) - dt) <= 0) { D.grT = 1.1; CBZ.dogVoice && CBZ.dogVoice("growl", D.x, D.z, 1); } } if (D.barkN > 0 && (D.barkT -= dt) <= 0) { D.barkN--; D.barkT = 0.42 + rnd() * 0.35; c.bark = true; CBZ.dogVoice && CBZ.dogVoice("bark", D.x, D.z, 1); }
    const guard = D.st === "guard", wary = D.st === "wary", eye = D.face && D.st !== "go" ? D.face : pd < 5 && D.st !== "sleep" && D.st !== "sniff" && !CC.busy() ? P().pos : null;
    c.x = D.x; c.y = D.y; c.z = D.z; c.heading = D.h; c.posture = D.pose; c.alert = guard || wary ? 1 : D.st === "sleep" ? 0 : D.st === "go" && D.pace > 2.5 ? 0.7 : 0.3; c.aggr = guard ? 0.45 : wary ? 0.3 : 0; c.threat = wary && D.growl > 0 ? 0.6 : 0; c.happy = D.petT > 0 ? 1 : D.happyT > 0 ? 0.8 : D.love > 0.7 && pd < 3 ? 0.35 : 0.1; c.sniff = D.st === "sniff" ? 1 : 0;
    if (eye) { const L = D.look || (D.look = { x: 0, y: 0, z: 0 }); L.x = eye.x; L.y = (eye.y || D.y) + 1.5; L.z = eye.z; c.look = L; } else c.look = null; c.idle = D.st !== "guard" && D.petT <= 0; place(); try { CBZ.dogModel.animate(D.rig, dt, c); } catch (e) { if (!D.err) { D.err = 1; console.warn("[presHouse] dog", e); } }
  }
  const I = CBZ.interactions, DT = { x: 0, y: 0, z: 0, kind: "presdog" };
  if (I && I.registerZone) I.registerZone({ id: "pres-dog", kind: "presdog", radius: 2.3, prio: 6, thumb: true, campaignSafe: true, find: function (px, pz) { if (!D || CC.busy() || D.st === "guard" || Math.abs(P().pos.y - D.y) > 1.4 || Math.hypot(D.x - px, D.z - pz) > 2.3) return null; DT.x = D.x; DT.y = D.y + 0.6; DT.z = D.z; return DT; },
    options: [{ id: "pres-dog-pet", slot: "e", prio: 6, campaignSafe: true, label: function () { return "Pet " + (D ? D.name : ""); }, onSelect: function () { pet(); } }, { id: "pres-dog-stay", slot: "i", prio: 5, campaignSafe: true, label: function () { return D && D.stay ? "Come" : "Stay"; }, onSelect: function () { if (!D) return; D.stay = !D.stay; if (D.stay) { halt("sit", 12); D.face = P().pos; } else { D.t = 0; D.happyT = 2; } } }] });

  // ================================================================ THE STEWARD
  const CUP = { m: null, at: null, day: -1, t: 0, full: false, kind: "Coffee" }, SV = { done: {}, left: 0, task: null };
  let ST = null;
  // a free place on your side of the desk for a cup, the reader's right first
  function cupSpot() { const O = PO(), w = WW(); if (!O || !w || !w.rooms()) return null; let L = []; try { L = O.deskParts(); } catch (e) {} for (const q of [[0.62, -0.02], [0.72, 0.16], [0.66, -0.20], [0.34, -0.06], [-0.46, 0.02], [-0.42, -0.16], [0.30, -0.30]]) if (!L.some(function (b) { return b.max[0] - b.min[0] < 1.2 && q[0] - 0.05 < b.max[0] && q[0] + 0.07 > b.min[0] && q[1] - 0.05 < b.max[2] && q[1] + 0.05 > b.min[2]; })) { const a = w.onDesk(q[0], 0.004, q[1]); if (a) { a.lx = q[0]; a.lz = q[1]; return a; } } return null; }
  function standFor(at) { const O = PO(), w = WW(), y = w.rooms().y; for (const q of at.lx > 0 ? [[1.46, at.lz], [1.52, at.lz - 0.25], [at.lx, -1.10], [at.lx - 0.2, -1.12]] : [[-1.46, at.lz], [at.lx, -1.10], [at.lx + 0.2, -1.12]]) { const a = w.onDesk(q[0], 0, q[1]); if (a && O.standableAt(a.x, a.z, y, 0.26)) return { x: a.x, y: y, z: a.z }; } return null; }
  function pour(m, full) { if (m && m.children[1]) m.children[1].visible = full; CUP.full = full; }
  function clearCup() { if (CUP.m) { pour(CUP.m, true); CC.free(CUP.m); } CUP.m = null; CUP.at = null; CUP.full = false; }
  function steward() { if (!ST || ST.dead) ST = CC.hire({ key: "house:steward:" + (PG.key || "") + (ST ? today() : ""), title: "Steward", job: "butler", archetype: "worker", wealth: 0.4 }); return ST; }
  function* serve(kind) {
    const w = WW(), R = w && w.rooms(), O = PO(), A = steward(); if (!R) return; let n = 0; while (!CC.come(A, [{ x: R.outer.x, y: R.y, z: R.outer.z + 1.6 }, { x: R.lobby.x, y: R.lobby.y, z: R.lobby.z }, R.out].filter(Boolean)) && n++ < 30) yield 0.8; if (!CC.live(A)) return; A.pace = 1.35;
    CC.carry(A.p, "tray"); const wait = { x: R.door.out1.x, y: R.y, z: R.door.out1.z }; if (!(yield* CC.walkS(A, wait))) return; CC.turn(A, R.door.door); yield 0.6; let t = 0; while (t < 45 && (CC.busy() || !CC.here() || near2())) { yield 0.6; t += 0.6; } if (!CC.here()) return;
    const at = CUP.m ? CUP.at : cupSpot(), q = at && standFor(at); if (!q || !(yield* CC.walkS(A, q)) || !CC.here()) return; CC.turn(A, at); yield 0.6; const ch = CC.chOf(A.p), T = ch._ph && ch._ph.mesh, onT = function (x) { const v = new THREE.Vector3(x, 0.012, 0.02); if (T && T.parent) { T.updateWorldMatrix(true, false); T.localToWorld(v); } else v.set(A.p.pos.x, A.p.pos.y + 1.05, A.p.pos.z); return v; };
    if (CUP.m) {                                                 // the last one goes back on the tray
      const was = CUP.full, m = CUP.m; let ok = 0; if (was) SV.left++; else SV.left = 0; CC.say(A, was ? (SV.left > 1 ? "You never drink it, sir." : "This one's gone cold, sir.") : "I'll take that, sir."); CC.setDown(A.p, m, CUP.at, onT(-0.02), { fetch: true, end: function () { ok = 1; } }); yield [function () { return ok; }, 4]; CUP.m = null; pour(m, true); CC.free(m); yield 0.3;
    }
    const spot = cupSpot() || at, m2 = CC.put("mug", onT(0.06), w.deskYaw()), cup = T && T.children; pour(m2, true); let ok = 0; void cup; CC.setDown(A.p, m2, onT(0.06), spot, { end: function () { ok = 1; } }); yield 0.7; const k = SV.left > 1 && kind === "Coffee" ? "Tea" : kind;
    if (CC.near(A.p.pos, 7)) CC.say(A, k !== kind ? "Tea today, sir. You leave the coffee." : hour() > 12 ? "Something warm, sir. It's a long one today." : me().approval < 38 ? "Coffee, sir. I made it strong." : "Your coffee, sir."); yield [function () { return ok; }, 4]; CUP.m = m2; CUP.at = spot; CUP.kind = k; CUP.t = 0; CUP.full = true;
    if (D && Math.hypot(D.x - A.p.pos.x, D.z - A.p.pos.z) < 3 && rnd() < 0.6) { yield 1.4; CC.turn(A, D); CC.say(A, "Not for you, " + D.name + "."); yield 1.4; } yield 0.5; yield* CC.walkS(A, wait);
  }
  // (one tray and one folder at the desk's end at a time)
  function near2() { const R = WW().rooms(), a = WW().staff().runner; return !!(a && a.p && a.busy === "paper" && Math.hypot(a.p.pos.x - R.oval.x, a.p.pos.z - R.oval.z) < 4.2); }
  function coffee(kind) { if (SV.task || !CC.quiet() || !WW() || !WW().rooms()) return false; SV.task = CC.run(function* () { yield* serve(kind); }, { name: "coffee", keep: function () { return CC.quiet(); }, off: function () { SV.task = null; if (ST && ST.p) { if (CC.holding(ST.p) !== "tray") CC.carry(ST.p, "tray"); CC.go(ST, "steward"); } } }); return true; }
  function drink() {
    if (!CUP.m || !CUP.full) return; const m = CUP.m; pour(m, false); SV.left = 0; const E = CBZ.cityEcon; try { if (E && E.add && CBZ.cityEat) { E.add("Coffee", 1); if (!CBZ.cityEat("Coffee") && E.take) E.take("Coffee", 1); } } catch (e) {} CC.sfx("glass", CUP.at, 0.25);
    const c = CBZ.playerChar; if (c && c.group) { const b = { pos: P().pos, char: c, group: c.group }, F = CC.fwd(b); CC.touch(b, { arm: "r", into: 0.4, hold: 0.25, out: 0.5, grip: "grip", at: { x: CUP.at.x, y: CUP.at.y + 0.05, z: CUP.at.z }, n: { x: -F.z, y: 0.1, z: F.x }, f: F }); }
  }
  const CT = { x: 0, y: 0, z: 0, kind: "prescup" };
  if (I && I.registerZone) I.registerZone({ id: "pres-cup", kind: "prescup", radius: 1.5, prio: 4, thumb: true, campaignSafe: true, find: function (px, pz) { if (!CUP.m || !CUP.full || CC.busy() || Math.hypot(CUP.at.x - px, CUP.at.z - pz) > 1.5 || Math.abs(P().pos.y - CUP.at.y) > 1.6) return null; CT.x = CUP.at.x; CT.y = CUP.at.y + 0.08; CT.z = CUP.at.z; return CT; }, options: [{ id: "pres-cup-drink", slot: "e", prio: 4, campaignSafe: true, label: "Drink", onSelect: drink }] });

  // ================================================================ THE CLEANER
  let CL = null, clean = null; const CM = { day: -1, sent: 0 };
  function cleaner() { if (!CL || CL.dead) CL = CC.hire({ key: "house:cleaner:" + (PG.key || "") + (CL ? today() : ""), title: "Housekeeper", job: "housekeeper", archetype: "worker", wealth: 0.25 }); return CL; }
  // the tops she does: the outer office first, the Oval last, each with where she stands for it
  function tops(R) {
    const w = WW(), O = PO(), L = [], add = function (at, near0, along, len) { let q = null; for (const k of near0) if (O.standableAt(k.x, k.z, R.y, 0.26)) { q = { x: k.x, y: R.y, z: k.z }; break; } if (q && at) L.push({ at: at, q: q, along: along, len: len }); };
    for (const k in R.seat) { const s = R.seat[k]; if (!s || Math.abs(s.y - R.y) > 0.8) continue; const A = w.staff()[k]; if (A && A.st === "sit") continue; const F = { x: Math.sin(s.face), z: Math.cos(s.face) }, S = { x: F.z, z: -F.x }, at = { x: s.x + F.x * 1.02, y: s.y + 0.765, z: s.z + F.z * 1.02 }; add(at, [{ x: s.x + F.x * 1.62, z: s.z + F.z * 1.62 }, { x: s.x + F.x * 1.55 + S.x * 0.5, z: s.z + F.z * 1.55 + S.z * 0.5 }, { x: s.x + F.x * 1.55 - S.x * 0.5, z: s.z + F.z * 1.55 - S.z * 0.5 }], S, 0.6); }
    const y = w.deskYaw(), X = { x: Math.cos(y), z: -Math.sin(y) }; for (const lx of [-0.48, 0.46]) { const at = w.onDesk(lx, 0.004, -0.47), a = w.onDesk(lx, 0, -1.02), b = w.onDesk(lx * 0.6, 0, -1.06); if (at && a && b) add(at, [a, b], X, 0.46); } return L;
  }
  function* sweep() {
    const w = WW(), R = w && w.rooms(), A = cleaner(); if (!R) return; let n = 0; while (!CC.come(A, [{ x: R.outer.x, y: R.y, z: R.outer.z - 1.4 }, { x: R.lobby.x, y: R.lobby.y, z: R.lobby.z }, R.out].filter(Boolean)) && n++ < 40) yield 0.8; if (!CC.live(A)) return; A.pace = 1.25; CC.carry(A.p, "duster"); let asked = false, ok = true;
    for (const T of tops(R)) {
      if (!CC.fit(A)) return; const inO = Math.hypot(T.at.x - R.oval.x, T.at.z - R.oval.z) < Math.max(R.oval.w, R.oval.d) / 2;
      if (inO && CC.here() && !asked) {
        asked = true; yield* CC.walkS(A, { x: R.door.out1.x, y: R.y, z: R.door.out1.z }); CC.turn(A, R.door.door); yield 0.5; const nn = { x: R.door.ox, z: R.door.oz }; CC.sfx("thud", { x: R.door.door.x, y: R.y + 1.3, z: R.door.door.z }, 0.35); void nn; yield [function () { return !CC.busy(); }, 30]; if (CC.here()) { yield* CC.walkS(A, { x: R.door.inside.x, y: R.y, z: R.door.inside.z }); CC.turn(A, P().pos); yield 0.3; let r = null, open = true, pr = null;
          try { pr = UI() && UI().say ? UI().say(A.name, CM.sent ? "It's me again, sir. Are you still working?" : "Sorry, sir. I thought you'd gone up. I can come back.", [{ id: "go", dir: "left", label: "Go ahead" }, { id: "later", dir: "right", label: "Come back later" }], { actor: A.p, timeout: false }) : null; } catch (e) { pr = null; }
          if (pr && pr.then) { pr.then(function (x) { r = x || "later"; open = false; }); yield [function () { return !open || !CC.here(); }, 30]; } if (open && pr && UI().clearDialogue) { try { UI().clearDialogue(); } catch (e) {} } if (r !== "go") { CM.sent++; if (r) { CC.say(A, CM.sent > 1 ? "You should sleep, sir." : "Of course, sir."); yield 1.4; } CM.day = -1; CM.wait = 40; ok = false; break; } CC.say(A, "You won't know I'm here."); yield 1.2; }
      }
      if (!(yield* CC.walkS(A, T.q))) continue; CC.turn(A, T.at); yield 0.5; if (!CC.fit(A)) return; let done = 0; CC.wipe(A.p, T.at, 3.2 + rnd() * 1.4, { along: T.along, len: T.len, end: function () { done = 1; } }); yield [function () { return done; }, 9]; yield 0.4; if (!CC.fit(A)) return;
      if (inO && D && Math.hypot(D.x - T.q.x, D.z - T.q.z) < 1.8 && D.st !== "go") { CC.turn(A, D); CC.say(A, "Move over, " + D.name + "."); D.t = 0.5; D.bore = 0; yield 1.5; }
      if (inO && CC.near(A.p.pos, 4) && rnd() < 0.35 && !CC.busy()) { CC.turn(A, P().pos); CC.say(A, pick(["My daughter saw you on the television.", me().approval > 50 ? "My street likes you, sir. Mostly." : "They talk about you on my bus, sir. I don't join in.", me().infl > 5 ? "Eggs are dear again, sir. I thought you should know." : "I found your pen, sir. It's in the cup."])); yield 2.6; }
    }
    if (ok) CM.sent = 0;
  }
  function cleanUp() { if (clean || !CC.quiet() || !WW() || !WW().rooms()) return false; CM.day = today(); clean = CC.run(sweep, { name: "clean", keep: function () { return CC.quiet(); }, off: function () { clean = null; if (CL && CL.p) CC.go(CL, "cleaner"); } }); return true; }

  // ================================================================ THE GROUNDSKEEPER (the one the estate already has)
  const G = { A: null, task: null, heap: null, n: 0 };
  function findHim() { const s = CBZ.presidency.site ? CBZ.presidency.site() : null, r = s && s.rect, L = CBZ.cityPeds || []; if (!r) return null; for (const p of L) if (p && !p.dead && p.job === "groundskeeper" && p.pos && p.pos.x > r.minX && p.pos.x < r.maxX && p.pos.z > r.minZ && p.pos.z < r.maxZ && !p._presCast) return p; return null; }
  function heapUp() {
    if (!G.heap) { const g = new THREE.Group(), C = [0x7a5a2c, 0x8d6a30, 0x5f6b32, 0x9a7434]; for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.30 * Math.sqrt((i % 13) / 13), m = new THREE.Mesh(CBZ.boxGeom(0.13, 0.02, 0.10), CBZ.cmat(C[i % 4])); m.position.set(Math.cos(a) * r, 0.02 + (1 - r / 0.32) * 0.13 + (i % 3) * 0.012, Math.sin(a) * r); m.rotation.set(Math.sin(i) * 0.5, a, Math.cos(i * 1.7) * 0.5); m.userData.noCollide = true; g.add(m); } (CBZ.city.arena && CBZ.city.arena.root || CBZ.scene).add(g); G.heap = g; }
    G.n++; const s = Math.min(1.7, 0.5 + G.n * 0.09); G.heap.scale.set(s, s, s); return G.heap;
  }
  function* rake() {
    const A = G.A, O = PO(), h0 = { x: A.p.pos.x, y: A.p.pos.y || 0, z: A.p.pos.z }; let dir = A.p.group.rotation.y, row = 0; CC.carry(A.p, "rake"); G.n = 0;
    while (CC.fit(A)) {
      // a row of it, a step sideways, back again; the heap is at the end of the row
      for (let i = 0; i < 4; i++) { for (let t = 0; t < 7.2; t += 0.4) { yield 0.4; if (!CC.fit(A)) return; if (!CC.near(A.p.pos, 4.4)) continue; const ch = CC.chOf(A.p), was = dir; ch._rakeRest = 1; CC.drop(A.p); CC.turn(A, P().pos); yield 0.5; if (!CC.fit(A)) return; if (A.seen !== today()) { A.seen = today(); CC.say(A, pick(["Morning, sir. Mind the wet.", "Mr. President.", "Leaves don't vote, sir. They just come back."])); } yield [function () { return !CC.near(A.p.pos, 5.4) || !CC.fit(A); }, 40]; if (!CC.fit(A)) return; CC.turn(A, was); yield 0.8; CC.carry(A.p, "rake"); }
        CC.sfx("step", A.p.pos, 0.2); const F = { x: Math.sin(dir), z: Math.cos(dir) }, S = { x: F.z, z: -F.x }, k = row % 2 ? -1 : 1, q = { x: A.p.pos.x + S.x * 0.8 * k, y: h0.y, z: A.p.pos.z + S.z * 0.8 * k, face: dir }; if (O.standableAt(q.x, q.z, 0.1, 0.4) && Math.hypot(q.x - h0.x, q.z - h0.z) < 6) yield* CC.walkS(A, q, { speed: 0.9 }); else break; const m = heapUp(); m.position.set(A.p.pos.x + F.x * 0.75, h0.y + 0.01, A.p.pos.z + F.z * 0.75); }
      row++; const F = { x: Math.sin(dir), z: Math.cos(dir) }, q = { x: A.p.pos.x + F.x * 1.1, y: h0.y, z: A.p.pos.z + F.z * 1.1, face: dir }; if (O.standableAt(q.x, q.z, 0.1, 0.4) && Math.hypot(q.x - h0.x, q.z - h0.z) < 6) yield* CC.walkS(A, q, { speed: 0.9 }); else { dir = dir + Math.PI; CC.turn(A, dir); yield 1; }
    }
  }
  function tickGarden() {
    if (G.task) { if (!G.A || !CC.live(G.A)) G.task.stop("gone"); return; } if (G.heap && !G.task && CC.unseen(G.heap.position)) { if (G.heap.parent) G.heap.parent.remove(G.heap); G.heap = null; }
    const h = hour(), w = CBZ.weather; if (h < 7.5 || h > 18 || (w && w.raining) || !CC.quiet()) return; const p = findHim(); if (!p || !CC.near(p.pos, 75, 9)) return; const A = G.A && G.A.name === p.name ? G.A : CC.hire({ key: "house:grounds", name: p.name || "Groundskeeper", gender: p.gender, title: "Groundskeeper" }); G.A = A; const home = { x: p.pos.x, z: p.pos.z, face: p.group.rotation.y }; CC.adopt(A, p); A.face = home.face; const post = p.staffPost; p.staffPost = null; p.controlled = true;
    G.task = CC.run(rake, { name: "rake", keep: function () { const q = CBZ.weather; return CC.quiet() && hour() < 18.2 && !(q && q.raining) && CC.near(p.pos, 100, 12); }, off: function () { G.task = null; if (p && !p.dead && p.group && p.group.parent) { CC.release(A); if (PO().walkCancel) PO().walkCancel(p); p.controlled = false; p.staffPost = post || { x: home.x, z: home.z, face: home.face }; } } });
  }

  // ================================================================ THE DAY
  let tick = 4;
  CBZ.onUpdate(42.1, function (dt) {
    dt = Math.min(dt || 0, 0.1); if (!CC.playing()) return; tickDog(dt); if (CUP.m) CUP.t += dt; if (CM.wait > 0) CM.wait -= dt; if ((tick -= dt) > 0) return; tick = 1.7; if (!CC.seated() || !PG.state()) return; tickGarden(); const h = hour(), d = today(), R = WW() && WW().rooms(); if (!R || !CC.quiet()) return;
    if (CUP.m && !CC.here() && CUP.t > 240 && CC.unseen(CUP.at)) clearCup();
    const free = !CC.busy() && !(CBZ.presCabinet && CBZ.presCabinet.state()) && !(CBZ.presPresser && CBZ.presPresser.on()); if (CC.here() && free && !SV.task) { const am = "am" + d, pm = "pm" + d; if (h > 7.4 && h < 11.6 && !SV.done[am] && h > (d === FIRST ? 10.55 : 7.4)) { if (coffee("Coffee")) SV.done[am] = 1; } else if (h > 15.4 && h < 17.4 && !SV.done[pm]) { if (coffee("Tea")) SV.done[pm] = 1; } }
    if ((h > 19.9 || h < 1) && CM.day !== d && !(CM.wait > 0) && !clean && CC.near(R.oval, 40, 9)) cleanUp();
  });
  const FIRST = today();
  CBZ.presHouse = { dog: function () { return D; }, steward: steward, cleaner: cleaner, pet: function () { pet(); }, drink: drink, _coffee: coffee, _clean: cleanUp, _make: make, _tops: tops,
    audit: function () { return { dog: D ? [D.name, D.st, D.pose, +D.x.toFixed(1), +D.y.toFixed(1), +D.z.toFixed(1), +D.love.toFixed(2)] : null, cup: CUP.m ? [CUP.kind, CUP.full, +CUP.t.toFixed(0)] : null, steward: ST ? ST.st : null, cleaner: CL ? CL.st : null, rake: G.task ? G.n : null }; } };
})();
