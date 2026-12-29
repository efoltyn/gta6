/* ============================================================
   city/trolley.js — A HOMELESS MAN'S TROLLEY, AND THE ROUND HE MAKES WITH IT.

   A camp (city/props.js) had one shopping cart, baked into the pavement. Now
   every camp has one, some have two, loaded with what he owns (bin bags and a
   blanket roll; flattened cardboard; cans and a tarpaulin), and from late
   afternoon until half past nine somebody of the camp pushes it along the
   street: both hands on the bar, from one building's bins to the next, a look
   at each, and on. Then he brings it back and leaves it by the fire, where it
   stands until the next afternoon.

   He is a man of the camp who is there anyway (peds.js vagrants): his own
   name, clothes and temper. Hit him, frighten him, arrest him and he lets go;
   the trolley stays where it stopped, in the way of anybody walking, and he,
   or another of the camp, comes back for it when it is quiet.

   WHO LIVES THERE. Gang City's camps have whoever of peds.js's homeless is about;
   where that is fewer than two (a phone has sixty people for the whole city, and
   a camp was a fire with nobody at it) the camp has its own. A town that is not
   Gang City (Frontier) says how many a camp has, folk: 2 or 3. They are made when you come within CALL metres, out of your sight, the same people the
   same camp had before, and go when you are far away.

   What a camp gives (CBZ.cityCamps): x, z where its fire is, and cart: { x, z,
   yaw } where the trolley is parked (rotation.y; its bar is at local -x), with
   tx, tz along the wall behind it if there may be a second. His stops are the
   doors of the lots (city/errand.js wayIn) within 85 m of
   the camp, 12 to 60 m from one to the next; peds.js finds the way.

   Cost: one mesh for the cart and one for its load, shared; nothing moves
   further than ACTIVE metres from you, and nothing is pushed out of sight.
     CBZ.campTrolley = { rules, list(), reset() }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.onUpdate) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {}); if (CFG.CAMP_TROLLEY == null) CFG.CAMP_TROLLEY = true;
  const CALL = 150, COAT = [0x4a4438, 0x5a5244, 0x3e3a33, 0x6b5d4a];
  const PHONE = !!CBZ.isMobileDevice, ACTIVE = PHONE ? 90 : 130, SEEN = 300, PUSHED = PHONE ? 2 : 4;
  const REACH = 0.46, BAR = 0.52, GRIP_Y = 1.02, GRIP_HALF = 0.17;       // m: chest to bar, bar to the cart's middle, the bar's height, a hand either side
  function hyp(x, z) { return Math.sqrt(x * x + z * z); }
  function h01(a, b, c) { return CBZ.hash01 ? CBZ.hash01(a, b, c) : 0.5; }

  // ---------------------------------------------------------------- the rules (tools/trolley-check.mjs)
  const rules = {
    // is it the hour for a round
    out: function (h) { return h >= 16.5 && h < 21.5; },
    // the turn of the cart towards where he walks: it trails a corner (a loaded trolley does not pivot), never by more than his arms allow
    turn: function (yaw, want, dt) { let d = want - yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; const m = 2.6 * dt, lag = 0.32; yaw += Math.abs(d) < m ? d : d > 0 ? m : -m; const s = d > 0 ? 1 : -1; d = Math.abs(d) - m; return d > lag ? yaw + s * (d - lag) : yaw; },
    // where the cart stands for a man at (x, z) pushing it along `yaw`
    cart: function (x, z, yaw) { const k = REACH + BAR; return { x: x + Math.sin(yaw) * k, z: z + Math.cos(yaw) * k, ry: yaw - Math.PI / 2 }; },
    // the next stop: in front of a building near the camp he has not just been to, not too far, and not across the whole block
    stop: function (stops, camp, from, last, r) {
      let best = null, bv = -1;
      for (let i = 0; i < stops.length; i++) {
        const s = stops[i], c = hyp(s.x - camp.x, s.z - camp.z), d = hyp(s.x - from.x, s.z - from.z);
        if (c > 85 || d < 12 || d > 60 || last.indexOf(s) >= 0) continue;
        const v = h01(s.x + r * 13.1, s.z, 71) - d / 200; if (v > bv) { bv = v; best = s; }
      }
      return best;
    },
  };

  // ---------------------------------------------------------------- the thing itself
  const geos = {};
  function loadGeo(k) {
    if (geos[k]) return geos[k];
    const B = CBZ.kerbBake(), BLACK = 0x17181b, TARP = [0x0f2a5c, 0x26361e, 0x35383e][k % 3];
    if (k === 0) {                                      // two bin bags, a blanket roll across them, a bag hung off the bar
      B.sph(0.25, 9, 7, BLACK, 0.14, 0.72, 0.03, 1.1, 0.95, 0.9); B.sph(0.23, 9, 7, 0x1f2024, -0.18, 0.74, -0.05, 1.05, 0.9, 0.95); B.sph(0.05, 6, 5, BLACK, 0.16, 0.97, 0.03, 1, 1.2, 1);
      B.cyl(0.13, 0.13, 0.56, 10, TARP, 0.02, 1.05, 0, Math.PI / 2, 0, 0); for (const s of [-1, 1]) B.cyl(0.134, 0.134, 0.02, 10, 0x8a8478, 0.02, 1.05, s * 0.16, Math.PI / 2, 0, 0);
      B.sph(0.13, 8, 6, 0xb9b4a6, -0.56, 0.78, 0.17, 0.7, 1.25, 0.8); B.sph(0.2, 8, 6, 0x2a2c30, 0.02, 0.3, 0, 1.3, 0.5, 0.75);
    } else if (k === 1) {                               // flattened boxes standing on edge, a crate, a rolled mat underneath
      for (let i = 0; i < 6; i++) B.box(0.62 - i * 0.03, 0.62 - (i % 3) * 0.07, 0.012, i % 2 ? 0xa8895c : 0x967a50, 0.03 + (i % 2) * 0.03, 0.78, -0.13 + i * 0.03, 0.05 * (i % 3), 0, 0.02 * (i % 2 ? 1 : -1));
      B.box(0.3, 0.2, 0.26, 0x7a2f2a, -0.14, 0.56, 0.1, 0, 0.2, 0); B.sph(0.17, 8, 6, BLACK, 0.2, 0.62, 0.12, 1, 1, 0.8); B.cyl(0.1, 0.1, 0.5, 9, 0x5d6b52, 0.02, 0.32, 0, 0, 0, Math.PI / 2);
    } else {                                            // clear bags of cans and bottles, a tarpaulin folded over the front
      B.sph(0.27, 10, 7, 0x8f979c, 0.1, 0.76, 0, 1.15, 1, 0.92); B.sph(0.2, 8, 6, 0x9da39a, -0.22, 0.7, 0.03, 1, 1, 1);
      for (let i = 0; i < 9; i++) B.cyl(0.033, 0.033, 0.11, 7, [0xb23a32, 0xc9ccd0, 0x2d6a42, 0x31507c][i % 4], 0.1 + Math.cos(i * 2.4) * 0.26, 0.76 + Math.sin(i * 1.7) * 0.17, Math.sin(i * 2.4) * 0.2, i, i * 0.7, 0.8);
      B.box(0.26, 0.05, 0.5, TARP, 0.34, 1.0, 0, 0, 0, -0.18); B.box(0.03, 0.34, 0.48, TARP, 0.47, 0.83, 0, 0, 0, 0.1); B.sph(0.19, 8, 6, BLACK, 0, 0.31, 0, 1.4, 0.5, 0.8);
    }
    return (geos[k] = B.geo());
  }
  function build(c) {
    const HW = CBZ.streetHW, KC = CBZ.streetPropKit && CBZ.streetPropKit.cart ? CBZ.streetPropKit.cart() : null, root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (!HW || !KC || !root || !CBZ.kerbBake) return false;
    const g = new THREE.Group(), m = HW.hardwareMaterial(false), a = new THREE.Mesh(KC, m), b = new THREE.Mesh(loadGeo(c.load), m);
    a.castShadow = b.castShadow = true; g.name = "camp-trolley"; g.userData.dynamic = true; g.add(a, b); root.add(g); c.group = g; place(c); return true;
  }
  function groundAt(x, z, y) { const A = CBZ.city && CBZ.city.arena; let v = CBZ.floorAt ? +CBZ.floorAt(x, z, y + 0.6) : NaN; if (!Number.isFinite(v)) v = A && A.groundHeightAt ? +A.groundHeightAt(x, z) : 0; return Number.isFinite(v) ? v : 0; }
  function place(c) { if (c.group) { c.group.position.set(c.x, c.y, c.z); c.group.rotation.y = c.ry; } }
  // a standing trolley is in the way; a pushed one is his to steer
  function solid(c, on) {
    if (c.col) { if (CBZ.colliderRemove) CBZ.colliderRemove(c.col); c.col = null; }
    if (!on || !CBZ.colliderAdd) return;
    const s = Math.abs(Math.sin(c.ry)), k = Math.abs(Math.cos(c.ry)), ex = 0.5 * k + 0.28 * s, ez = 0.5 * s + 0.28 * k;
    c.col = { minX: c.x - ex, maxX: c.x + ex, minZ: c.z - ez, maxZ: c.z + ez, y0: c.y, y1: c.y + 1.05, dynamic: true, noBreach: true, ref: null }; CBZ.colliderAdd(c.col);
    if (CBZ.standing) CBZ.standing.mark(c.col, { kN: 2, kJ: 0.3, kg: 35, h: 1.05 }, { y: c.y, arm: 0.4, done: () => { drop(c); const i = carts.indexOf(c); if (i >= 0) carts.splice(i, 1); } });      // (a car takes it with it)
  }

  // ---------------------------------------------------------------- the camps' carts
  let world = null, carts = [], stops = [], stopsN = -1;
  function take(A) {
    if (world !== A) { carts.forEach(drop); carts = []; world = A; stopsN = -1; folk.length = 0; }
    const camps = CBZ.cityCamps || [];
    camps.forEach(function (k, i) {                    // (a camp may be written into the list at any time)
      const at = k.cart; if (!at || k._cartOf === carts) return; k._cartOf = carts;
      const n = at.tx != null && h01(k.x, k.z, 41) < 0.4 ? 2 : 1;
      for (let j = 0; j < n; j++) {
        // the second stands beyond the first, along the wall (never nearer to it or to the kerb)
        const s = (at.x - k.x) * at.tx + (at.z - k.z) * at.tz < 0 ? -1.15 : 1.15, p = j ? { x: at.x + at.tx * s, z: at.z + at.tz * s, ry: at.yaw + 2.2 } : { x: at.x, z: at.z, ry: at.yaw };
        carts.push({ camp: k, home: p, x: p.x, y: groundAt(p.x, p.z, 0.1), z: p.z, ry: p.ry, yaw: p.ry + Math.PI / 2, load: (i + j) % 3, group: null, col: null, man: null, job: null, restT: 4 + 9 * h01(k.x, k.z, 43 + j), seq: i * 7 + j });
      }
    });
    const lots = A.lots || [];
    if (stopsN !== lots.length) { stopsN = lots.length; stops = []; for (const l of lots) { if (!l || !l.building || l.building.park) continue; const s = beside(l); if (s) stops.push(s); } }
  }
  // on the pavement, beside a building's door. A door's own normal points in downtown and out in the towns: city/errand.js wayIn knows both
  function beside(l) {
    const E = CBZ.cityErrand, w = E && E.wayIn ? E.wayIn(l) : null; if (w && w.out) return { x: w.out.x + w.nz * 3.4, z: w.out.z - w.nx * 3.4 };
    const b = l.building, d = b.door; if (!d || d.nx == null) return null; const mx = (b.ox != null ? b.ox : l.cx) - d.x, mz = (b.oz != null ? b.oz : l.cz) - d.z, s = mx * d.nx + mz * d.nz < 0 ? -1 : 1, nx = d.nx * s, nz = d.nz * s;
    return { x: d.x - nx * 2.6 + nz * 3.4, z: d.z - nz * 2.6 - nx * 3.4 };
  }
  /* THE CAMP'S OWN PEOPLE, where nobody else puts them (camp.folk). One a look, never where you can see him come or go. */
  const folk = [];
  function unseen(x, z) { return CBZ.npcMintSafe ? CBZ.npcMintSafe(x, z, 14) : true; }
  function people(A, P) {
    const camps = CBZ.cityCamps || [], L = CBZ.npcLife; if (!L || !L.spawnCity || !A.root || guest()) return;
    for (let i = folk.length - 1; i >= 0; i--) {
      const f = folk[i], p = f.p, d = hyp(p.pos.x - P.x, p.pos.z - P.z);
      if (p.dead) { f.camp._lost = (f.camp._lost || 0) + 1; folk.splice(i, 1); continue; }              // (he is not born again: the camp is one fewer)
      if (hyp(f.camp.x - P.x, f.camp.z - P.z) < CALL + 90 || d < 80 || p.controlled || p._nightJob || p.rage || p.companion || p.recruited || !unseen(p.pos.x, p.pos.z)) continue;
      folk.splice(i, 1); try { L.destroyCity(p); } catch (e) {} return;
    }
    for (let i = 0; i < camps.length; i++) {
      const k = camps[i], own = k.folk == null, want = Math.min(4, (own ? k.cart ? 2 : 0 : k.folk | 0) - (k._lost || 0)); if (!(want > 0) || hyp(k.x - P.x, k.z - P.z) > CALL) continue;
      let have = 0; const used = {}; for (const f of folk) if (f.camp === k) { have++; used[f.n] = 1; }
      if (own && have < want) for (const p of CBZ.cityPeds || []) if (p && p.vagrant && !p.dead && !p._campFolk && !p._parked && p.pos && hyp(p.pos.x - k.x, p.pos.z - k.z) < 40) have++;
      if (have >= want) continue;
      let n = 0; while (used[n]) n++;
      const roll = 6 * (k._roll = ((k._roll | 0) + 1) % 40);                  // (six other places round the fire each time: who comes is fixed, where he sits is not)
      for (let t = 0; t < 6; t++) {
        const a = h01(k.x + n * 3.7, k.z, 61 + t + roll) * 6.283, r = 1.6 + h01(k.x, k.z + n * 5.1, 67 + t + roll) * (k.r || 3.6), x = k.x + Math.cos(a) * r, z = k.z + Math.sin(a) * r; if (!unseen(x, z)) continue;
        // (the same draw gives the same person, so a draw that was refused must not be drawn again: k._no)
        const no = k._no || (k._no = {}); let seq = 11 * (no[n] | 0); const mad = h01(k.x, k.z, 73 + n) < 1 / 6;
        const p = L.spawnCity("cityResident", { x: x, z: z, parent: A.root, rng: function () { return h01(k.x + 0.37 * ++seq, k.z - 0.61 * seq, 79 + n); } },
          { archetype: "vagrant", job: "panhandling", armed: false, bounty: 0, wealth: 0.03, cash: (h01(k.x, k.z, 83 + n) * 9) | 0, aggr: mad ? 0.92 : 0.08 + 0.18 * h01(k.x, k.z, 89 + n), snitch: 0.02, outfit: COAT[(h01(k.x, k.z, 97 + n) * 4) | 0] });
        if (!p) { no[n] = (no[n] | 0) + 1; return; } if (p.child) { no[n] = (no[n] | 0) + 1; try { L.destroyCity(p); } catch (e) {} return; }
        p.vagrant = true; p._role = "panhandler"; p._beg = { x: x, z: z }; p.baseSpeed = 0.65 + 0.35 * h01(k.x, k.z, 101 + n); p._campFolk = k; folk.push({ p: p, camp: k, n: n }); return;
      }
    }
  }
  function drop(c) { letGo(c, true); solid(c, false); if (c.group && c.group.parent) c.group.parent.remove(c.group); c.group = null; }

  // ---------------------------------------------------------------- the man
  function calm(p) { return p && !p.dead && !(p.ko > 0) && !p.rage && !p.surrender && !p.restraint && !p._ragdoll && !p.culled && p.state !== "flee" && p.state !== "fight" && !p._ladder && !p._grabbed && !(p.reactT > 0.4); }
  function fits(p) { return calm(p) && p.vagrant && !p.child && !p._parked && !p.inCar && !p._nightJob && !p.controlled && !p._killer && !p._bumHunt && !p._propBed && !p._propSeat && !p._npcAttached && !(p.enterT > 0) && p.pos && p.group; }
  function hire(c, list) {
    // whoever is at hand; the camp's own people come back for it from further off (they have wandered since you came)
    let best = null, bd = 1e9; for (let i = 0; i < list.length; i++) { const p = list[i]; if (!fits(p)) continue; const d = hyp(p.pos.x - c.x, p.pos.z - c.z); if (d < bd && d < (p._campFolk === c.camp ? 90 : 40)) { bd = d; best = p; } }
    if (!best) return false;
    c.man = best; c.job = { state: "fetch", t: 0, give: 22 + bd * 1.8, last: [], to: null, n: 0 }; best._nightJob = c.job; best._scene = best._scene || c.job; best.controlled = true; best._navOk = true; best.approach = null; best.path = null; best.pause = 0; c.base = best.baseSpeed; return true;
  }
  function letGo(c, quiet) {
    const p = c.man, j = c.job; c.man = null; c.job = null; if (!p) return;
    if (p._nightJob === j) p._nightJob = null; if (p._scene === j) p._scene = null;
    p.controlled = false; p._navOk = false; p.path = null; p.finalGoal = null; if (c.base > 0) p.baseSpeed = c.base;
    if (p.char && p.char.setHandPose) { try { p.char.setHandPose("both", "relaxed"); } catch (e) {} }
    if (!p.dead && calm(p)) { p.state = "walk"; p.pause = 0.6; }
    c.restT = quiet ? 5 : 40; c.y = groundAt(c.x, c.z, c.y); place(c); solid(c, true);
  }
  function go(p, x, z) { p.state = "walk"; p.pause = 0; const q = p._cartGoal; if (q && hyp(q.x - x, q.z - z) < 0.6 && (p.path || hyp(p.pos.x - x, p.pos.z - z) < 3)) return; p._cartGoal = { x: x, z: z }; p.path = null; p.target.set(x, 0, z); }
  function hold(p, fx, fz) { p.state = "idle"; p.speed = 0; p.path = null; p._cartGoal = null; p.pause = Math.max(p.pause || 0, 0.4); p.target.set(p.pos.x, 0, p.pos.z); if (fx != null && CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, fx, fz, 0.5); }
  function headingOf(p) { return p.group ? p.group.rotation.y : p.heading || 0; }

  function run(c, dt, h, near) {
    const p = c.man, j = c.job; j.t += dt;
    if (!calm(p) || p._nightJob !== j) { letGo(c); return; }
    if (j.state === "fetch") {                                                   // to the bar of it
      const b = { x: c.x - Math.sin(c.yaw) * (BAR + REACH), z: c.z - Math.cos(c.yaw) * (BAR + REACH) }, d = hyp(b.x - p.pos.x, b.z - p.pos.z);
      j.by = d < 1.5 ? (j.by || 0) + dt : 0;                                     // (the trolley itself is in his way: an arm's length off is there)
      if (d > 0.7 && j.by < 1.2 && j.t < j.give) { go(p, b.x, b.z); return; }
      if (j.t >= j.give && d > 1.6) { letGo(c, true); c.restT = 60; return; }
      solid(c, false); j.state = "push"; j.grip = 0; j.from = { x: c.x, z: c.z }; j.t = 0; j.to = null; p.baseSpeed = Math.min(c.base || 1.2, 0.85); return;
    }
    const back = !rules.out(h) || j.n >= 9;
    if (j.state === "look") {                                                    // what is in the bin
      hold(p); if (j.t > 7 + 9 * h01(c.seq, j.n, 47)) { j.state = "push"; j.t = 0; j.to = null; } return;
    }
    if (!j.to) {
      if (back) j.to = { x: c.home.x, z: c.home.z, home: true }; else { j.to = rules.stop(stops, c.camp, p.pos, j.last, j.n + c.seq); if (!j.to) j.to = { x: c.home.x, z: c.home.z, home: true }; else { j.last.push(j.to); if (j.last.length > 4) j.last.shift(); } }
      j.t = 0;
    }
    const d = hyp(j.to.x - p.pos.x, j.to.z - p.pos.z);
    if (d < (j.to.home ? 1.7 : 2.0) || j.t > 90) {
      if (j.to.home) { letGo(c, true); if (d < 6 && !near) { c.x = c.home.x; c.z = c.home.z; c.ry = c.home.ry; c.yaw = c.ry + Math.PI / 2; c.y = groundAt(c.x, c.z, 0.1); place(c); solid(c, true); } c.restT = back && !rules.out(h) ? 30 : 60 + 90 * h01(c.seq, j.n, 49); return; }
      j.n++; j.state = "look"; j.t = 0; return;
    }
    go(p, j.to.x, j.to.z);
  }
  // the cart goes where his hands are (after he has moved)
  function follow(c, dt) {
    const p = c.man; if (!p || !c.job || c.job.state === "fetch") return;
    c.yaw = rules.turn(c.yaw, headingOf(p), dt); const q = rules.cart(p.pos.x, p.pos.z, c.yaw), j = c.job;
    if (j.grip < 1) { j.grip = Math.min(1, j.grip + dt * 1.6); const k = j.grip * j.grip * (3 - 2 * j.grip); q.x = j.from.x + (q.x - j.from.x) * k; q.z = j.from.z + (q.z - j.from.z) * k; }      // he pulls it round to him
    c.x = q.x; c.z = q.z; c.ry = q.ry;
    const y = groundAt(c.x, c.z, p.pos.y || 0); c.y += (y - c.y) * Math.min(1, dt * 9); place(c);
  }
  const _w = THREE ? new THREE.Vector3() : null, _f = THREE ? new THREE.Vector3() : null;
  function hands(c) {
    const p = c.man, ch = p && p.char, S = CBZ.charArmTo && CBZ.charArmTo.wrist; if (!ch || !S || !c.job || c.job.state === "fetch" || p.group.visible === false) return;
    if (ch.setHandPose) { try { ch.setHandPose("both", "torch"); } catch (e) {} }
    const sx = Math.sin(c.yaw), sz = Math.cos(c.yaw), bx = c.x - sx * BAR, bz = c.z - sz * BAR;
    for (const s of [-1, 1]) {                           // the wrist a hand's length short of the bar and over it; the forearm comes from below and behind
      _w.set(bx - sx * 0.075 + sz * s * GRIP_HALF * -1, c.y + GRIP_Y + 0.045, bz - sz * 0.075 - sx * s * GRIP_HALF * -1);
      _f.set(-sx * 0.82, 0.34, -sz * 0.82).normalize();
      try { S(ch, _w, s < 0 ? "l" : "r", _f, Math.min(1, c.job.grip * 1.5)); } catch (e) {}
    }
  }

  let tick = 0, folkT = 0;
  function guest() { return !!(CBZ.net && CBZ.net.active && CBZ.net.guest && CBZ.net.guest()); }
  function live() { const A = CBZ.city && CBZ.city.arena; return CFG.CAMP_TROLLEY !== false && CBZ.game && CBZ.game.mode === "city" && A && THREE ? A : null; }
  CBZ.onUpdate(34.45, function (dt) {                    // (after peds.js has moved him)
    const A = live(); if (!A) { if (carts.length) { carts.forEach(drop); carts = []; world = null; } return; }
    const P = CBZ.player && CBZ.player.pos; if (!P) return; dt = Math.min(dt || 0, 0.1);
    for (const c of carts) if (c.man) follow(c, dt);
    tick -= dt; if (tick > 0) return; const step = 0.2 - tick; tick = 0.2; take(A); folkT -= step; if (folkT <= 0) { folkT = 1; people(A, P); }
    const h = CBZ.citySunHour ? CBZ.citySunHour() : 12, list = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds || []; let busy = 0; for (const c of carts) if (c.man) busy++;
    for (const c of carts) {
      const d = hyp(c.x - P.x, c.z - P.z), seen = d < SEEN;
      if (seen && !c.group) { if (!build(c)) continue; if (!c.man) solid(c, true); }
      if (c.group) c.group.visible = seen;
      if (c.man) { if (d > ACTIVE + 40) letGo(c, true); else run(c, step, h, d < 60); continue; }
      c.restT -= step;
      // left standing somewhere and nobody looking: it is back at the camp
      if (d > ACTIVE && (c.x !== c.home.x || c.z !== c.home.z)) { c.x = c.home.x; c.z = c.home.z; c.ry = c.home.ry; c.yaw = c.ry + Math.PI / 2; c.y = groundAt(c.x, c.z, 0.1); place(c); if (c.group) solid(c, true); }
      const away = hyp(c.x - c.home.x, c.z - c.home.z) > 3;
      if (c.group && c.restT <= 0 && busy < PUSHED && !guest() && d < ACTIVE && (rules.out(h) || away)) { if (hire(c, list)) busy++; else c.restT = 6; }
    }
  });
  if (CBZ.onAlways) CBZ.onAlways(54.85, function () {    // (after the animation, with the torches' hands)
    if (!carts.length) return; const C = CBZ.camera && CBZ.camera.position; if (!C) return;
    for (const c of carts) if (c.man && hyp(c.x - C.x, c.z - C.z) < (PHONE ? 30 : 45)) hands(c);
  });

  CBZ.campTrolley = { rules: rules, list: function () { return carts; }, folk: function () { return folk.map(function (f) { return f.p; }); }, reset: function () { carts.forEach(drop); carts = []; world = null; } };
})();
