/* ============================================================
   city/basestores.js — WHAT FORT BRANDT HAS, AND WHAT IT IS WITHOUT IT.

   The bunkers were blocks with doors painted on, the fuel tanks four pictures of
   fuel tanks: there was nothing on the base to go in for. Now

   THREE BUNKERS (world/basekit.js: dark rooms under earth, far from everybody)
     the first   rifle, SMG and pistol ammunition, in crates on pallets
     the second  rockets and 40 mm grenades
     the third   the bombs for the aircraft. Nobody carries those away
   A padlock on each. Break it (ten seconds, and every blow is heard), take what
   two arms carry; more goes on a lorry. A crate is the same crate the gun shop
   sells (city/storage.js): it goes on your own pallet, or to the pawnbroker.
   A door that stands open is seen by the next man who comes past, and the base
   stands to.

   THE LORRY (city/baselorry.js) comes home loaded. Take it, and what is on it is
   yours.

   FIRE. A tank of fuel burns like any other in this game (city/fuel_hazards.js):
   shoot it, burn it, blow it up, and it takes the next one with it. A bunker is
   made to stand: against earth and concrete only a very big bomb does it; at its
   door, or inside, a grenade is enough. Then all of it goes, for half a minute.

   WHAT HAPPENS THEN is the point of it. CBZ.fortStores.ammo() and .fuel() say
   what is left (1 all, 0 none), and whoever fights for this base asks: without
   fuel the lorry stays where it is, and no column drives out; without ammunition
   the range is silent and the armour does not come (city/armyhunt.js). It is
   brought back piece by piece, one in three days. Kept in the save.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  const T = function () { return window.THREE; };
  const DAYS = 3, ARMS = 2, BED = 12;
  // which crate stands on which pallet: five along each wall, four crates a pallet
  const KEEP = [["carbine", "carbine", "carbine", "smg", "smg", "carbine", "carbine", "sidearm", "sidearm", "smg"], ["glauncher", "glauncher", "glauncher", "bazooka", "bazooka", "glauncher", "glauncher", "bazooka", "bazooka", "bazooka"], null];
  const LOAD = ["carbine", "carbine", "carbine", "carbine", "smg", "smg", "glauncher", "glauncher", "bazooka", "bazooka"];      // what the lorry brings
  /* FULL TO THE ROOF: two stacks deep along each wall, eight stacks long, three pallets
     high, and a lane between. Ten of the front ones are being worked: one pallet high, with
     loose crates on it (those are the ones to take). */
  const COLS = 8, HIGH = 1.04, zOf = function (c) { return -4.75 + c * 1.4; }, OPEN = [1, 3, 4, 6, 7];
  const spot = function (p) { return { x: p < 5 ? -1.5 : 1.5, z: zOf(OPEN[p % 5]), y: HIGH }; };

  /* DOES A BUNKER HOLD? q: the blast in its own metres (0,0 its middle, +z its door),
     size = radius x power of the blast. True: it holds. */
  function holds(q, size, face) {
    const inside = Math.abs(q.x) < 3.6 && q.z > -5.5 && q.z < face, door = Math.abs(q.x) < 4 && q.z >= face - 1 && q.z < face + 5;
    if (inside) return false; if (door) return size < (q.open ? 3 : 5.5); return size < 20;
  }
  // one thing comes back every DAYS days, the oldest loss first. list: [day it went | 0]
  function resupply(list, last, day) { let n = Math.floor((day - last) / DAYS); const out = list.slice(); while (n-- > 0) { let k = -1; for (let i = 0; i < out.length; i++) if (out[i] && (k < 0 || out[i] < out[k])) k = i; if (k < 0) break; out[k] = 0; } return out; }
  const rules = { holds: holds, resupply: resupply, KEEP: KEEP, LOAD: LOAD, spot: spot };

  const S = { parts: null, bunk: [], tanks: null, lorries: [], work: null, day: -1, t: 0, seen: 0, stood: 0 };
  function g() { return CBZ.game || {}; }
  function E() { return CBZ.cityEcon || null; }
  function today() { try { return (CBZ.worldDay ? CBZ.worldDay() : CBZ.dayCount ? CBZ.dayCount() : 0) | 0; } catch (e) { return 0; } }
  function note(m) { if (CBZ.city && CBZ.city.note) { try { CBZ.city.note(m, 2.2); } catch (e) {} } }
  function sfx(n, x, z) { try { if (CBZ.sfxAt && x != null) CBZ.sfxAt(n, x, z, { vol: 0.9 }); else if (CBZ.sfx) CBZ.sfx(n); } catch (e) {} }
  function hidden(x, z) { return CBZ.npcMintSafe ? CBZ.npcMintSafe(x, z, 40) : true; }
  // the save: { bunk: [{ gone: day|0, open, left: [n a pallet] }], fuel: [day|0], day }
  function book() {
    const w = g().cityWorld, host = w && w.version === 2 ? w : g(), all = host.fortStores || (host.fortStores = {}), id = (CBZ.frontier && CBZ.frontier.on ? "frontier:" : "") + "fort-brandt";
    let b = all[id]; if (!b) b = all[id] = { day: today() }; if (!b.bunk) b.bunk = KEEP.map(function (k) { return { gone: 0, open: 0, broke: 0, left: k ? k.map(function () { return 4; }) : [] }; }); if (!b.fuel) b.fuel = [0, 0, 0, 0]; return b;
  }
  function def(id) { const L = CBZ.cityStorage && CBZ.cityStorage.AMMO_CRATES || []; for (let i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function carried() { const e = E(), L = CBZ.cityStorage && CBZ.cityStorage.AMMO_CRATES || []; const out = []; if (e && e.count) for (let i = 0; i < L.length; i++) for (let n = e.count(L[i].label) | 0; n > 0; n--) out.push(L[i]); return out; }
  // (asked from anywhere, by a war three thousand metres off: while the fort does not stand, the days still count)
  function stands() { const o = S.bunk[0] && S.bunk[0].o.group, b = o && o.parent; return !!(b && b.parent); }
  function ammo() { if (!stands()) renew(); const b = book().bunk; let n = 0; for (let i = 0; i < b.length; i++) if (!b[i].gone) n++; return n / b.length; }
  function fuel() { if (!stands()) renew(); const b = book().fuel; let n = 0; for (let i = 0; i < b.length; i++) if (!b[i]) n++; return n / b.length; }

  // ---- the parts the kit handed over (island_military.js host.stores) ------
  function take(parts) {
    S.bunk.forEach(function (k) { if (k.dark && CBZ.nightSight && CBZ.nightSight.noRoom) CBZ.nightSight.noRoom(k.dark); }); S.parts = parts; S.bunk = []; S.tanks = null; S.lorries = S.lorries.filter(function (c) { return c && !c.dead && c.group && c.group.parent; }); const L = CBZ.fuelTanks || (CBZ.fuelTanks = []); for (let i = L.length - 1; i >= 0; i--) if (L[i]._fort) L.splice(i, 1);
    renew(); const b = book();
    parts.forEach(function (o) {
      if (o.kind === "igloo") {
        const i = S.bunk.length, k = { i: i, o: o, x: o.cx + o.x, z: o.cz + o.z, a: 0, open: false, tok: null }; S.bunk.push(k);
        if (CBZ.nightSight && CBZ.nightSight.room) { const R = o.room; k.dark = CBZ.nightSight.room({ dark: true, gone: false, x0: k.x - R.half, x1: k.x + R.half, z0: k.z + R.back, z1: k.z + R.front + 0.5, y0: -1, y1: R.h + 0.4 }); }
        L.push({ _fort: true, kind: "bunker", x: k.x, y: 0, z: k.z, r: 8, h: 5, hp: 1e9, scale: 2.3, leak: false, destroyed: false, holds: function (x, z, q) { return holds({ x: x - k.x, z: z - k.z, open: k.open }, ((q && q.radius) || 6) * ((q && q.power) || 1), o.face); }, blow: function (you) { goUp(k, you); } }); k.t = L[L.length - 1];
        if (b.bunk[i].gone) { k.t.destroyed = true; ruin(k, true); }
        if (b.bunk[i].open && !b.bunk[i].gone) { k.open = true; k.a = 1; leaves(k); }
      } else if (o.kind === "fuel") {
        S.tanks = { o: o, burnt: null, t: [] }; o.tanks.forEach(function (q, i) { const t = { _fort: true, kind: "tank", x: o.cx + o.x + q[0], y: 0, z: o.cz + o.z + q[1], r: o.r, h: o.h, hp: 260, scale: 1.7, leak: true, blow: function () { const B = book(); if (!B.fuel[i]) B.fuel[i] = today() || 1; tank(i, false); stand(o.cx + o.x, o.cz + o.z); } }; L.push(t); S.tanks.t.push(t); if (b.fuel[i]) { t.destroyed = true; tank(i, false); } });
      }
    });
  }
  const M = function () { return new (T().Matrix4)(); };
  function tank(i, on) {
    const K = S.tanks, o = K.o, q = o.tanks[i], TH = T(); o.live.forEach(function (im) { im.setMatrixAt(i, on ? M().makeTranslation(q[0], 0, q[1]) : M().makeScale(0, 0, 0)); im.instanceMatrix.needsUpdate = true; });
    if (!K.burnt) {                                // the torn black shell of one
      if (on) return; const B = new CBZ.baseKit.Batch(), blk = CBZ.cmat(0x1a1a1b), rust = CBZ.cmat(0x3d271c), r = o.r;
      for (let k = 0; k < 22; k++) { const a = k / 22 * Math.PI * 2, h = 1.4 + 4.2 * Math.abs(Math.sin(k * 2.3) * Math.cos(k * 1.1)), lean = 0.16 * Math.sin(k * 1.7); B.box(k % 3 ? blk : rust, Math.sin(a) * r, h / 2, Math.cos(a) * r, r * 0.3, h, 0.07, a, lean); }
      B.add(new TH.CylinderGeometry(r - 0.2, r - 0.2, 0.12, 20), blk, 0, 0.3, 0); B.box(rust, r * 0.3, 0.7, -r * 0.2, r * 1.1, 0.07, r * 0.9, 0.7, 0.22, 0.1);
      K.burnt = B.flush(new TH.Group(), "fort-burnt-tank").map(function (m) { const im = new TH.InstancedMesh(m.geometry, m.material, o.tanks.length); for (let k = 0; k < o.tanks.length; k++) im.setMatrixAt(k, M().makeScale(0, 0, 0)); im.name = "fort-burnt-tank"; im.castShadow = true; im.frustumCulled = false; im.userData.dynamic = true; o.group.parent.add(im); return im; });
    }
    K.burnt.forEach(function (im) { im.setMatrixAt(i, on ? M().makeScale(0, 0, 0) : M().makeRotationY(i * 2.1).setPosition(o.x + q[0], 0, o.z + q[1])); im.instanceMatrix.needsUpdate = true; });
  }

  // ---- a bunker's door ------------------------------------------------------
  function leaves(k) { const L = k.o.leaves; if (L[0]) L[0].rotation.y = -k.a * 1.95; if (L[1]) L[1].rotation.y = k.a * 1.95; const c = k.o.door; if (!c) return; if (k.a > 0.35 && !k.free) { k.free = true; if (CBZ.colliderRemove) CBZ.colliderRemove(c); } else if (k.a <= 0.35 && k.free) { k.free = false; if (CBZ.colliderAdd) CBZ.colliderAdd(c); } }
  function doorAt(k) { return { x: k.x + 0.2, z: k.z + k.o.d / 2 + 0.5 }; }
  function openUp(k, on) { k.open = !!on; book().bunk[k.i].open = on ? today() || 1 : 0; const d = doorAt(k); sfx(on ? "door_open" : "door_close", d.x, d.z); }
  // breaking the lock: he stands to it; blow after blow, and whoever is near looks up
  function workTick(dt) {
    const w = S.work, P = CBZ.player; if (!w) return; const d = doorAt(w.k); if (!P || P.dead || P.driving || Math.hypot(P.pos.x - d.x, P.pos.z - d.z) > 2.4 || w.k.open) { S.work = null; return; }
    w.t += dt; if ((w.hit -= dt) <= 0) { w.hit = 1.3; sfx("metal_hit", d.x, d.z); if (CBZ.shake) { try { CBZ.shake(0.04); } catch (e) {} } if (CBZ.cityPostAlert) { try { CBZ.cityPostAlert(d.x, d.z, 34); } catch (e) {} } }
    if (w.t >= 10) { S.work = null; book().bunk[w.k.i].broke = 1; openUp(w.k, true); if (CBZ.cityCrime) { try { CBZ.cityCrime(70, { type: "burglary", x: d.x, z: d.z }); } catch (e) {} } }
  }
  // the base stands to round (x, z), for four minutes
  function stand(x, z) { const ST = CBZ.cityBaseStandTo; if (!ST || ST.on && ST.on()) return; try { ST(true, { x: x, z: z }); S.stood = 240; } catch (e) {} }
  // a door that stands open: the next man who comes by and can see it
  function openSeen() {
    const A = CBZ.cityMilitaryPersonnel || []; for (let i = 0; i < S.bunk.length; i++) { const k = S.bunk[i]; if (!k.open || k.told || k.t.destroyed) continue; const d = doorAt(k); for (let n = 0; n < A.length; n++) { const q = A[n]; if (!q || q.dead || q.ko > 0 || q._parked || q._propBed || !q.pos || q.pos.z < d.z - 1 || Math.hypot(q.pos.x - d.x, q.pos.z - d.z) > 46) continue; if (CBZ.wallBetween && CBZ.wallBetween(q.pos.x, q.pos.z, d.x, d.z, 1.5)) continue; k.told = true; if (CBZ.citySay) { try { CBZ.citySay(q, "The magazine's open. Guardhouse, somebody's been in the magazine!"); } catch (e) {} } stand(d.x, d.z); return true; } } return false;
  }

  // ---- it goes up -------------------------------------------------------------
  function goUp(k, you) {
    const b = book(), n = b.bunk[k.i].left.reduce(function (a, q) { return a + q; }, 0) + (k.i === 2 ? 60 : 0); b.bunk[k.i].gone = today() || 1; b.bunk[k.i].open = 0; k.t.destroyed = true; ruin(k, true); stand(k.x, k.z);
    // half a minute of it: what was in there goes off as the fire comes to it
    k.pops = []; for (let i = 0; i < Math.min(16, 3 + n / 5); i++) { const u = ((i * 7919 + k.i * 131) % 97) / 97, a = i * 2.4; k.pops.push({ t: 0.8 + i * 1.5 + u * 1.3, x: k.x + Math.sin(a) * (3 + 9 * u), z: k.z + 2 + Math.cos(a) * (3 + 7 * u), big: i % 5 === 0, you: you }); }
  }
  // a lorry burns with something on it
  function lorryLost(c) { const n = c._load.length; c._load = []; lorry(c); const k = { pops: [] }; for (let i = 0; i < Math.min(8, n); i++) k.pops.push({ t: 0.3 + i * 0.9, x: c.pos.x + Math.sin(i * 2.4) * 2.5, z: c.pos.z + Math.cos(i * 2.4) * 2.5, big: i === 0, you: false }); S.loose = k; }
  function popTick(dt) { pops(S.loose, dt); for (let i = 0; i < S.bunk.length; i++) pops(S.bunk[i], dt); }
  function pops(k, dt) { { const L = k && k.pops; if (!L) return; for (let n = L.length - 1; n >= 0; n--) if ((L[n].t -= dt) <= 0) { const q = L.splice(n, 1)[0]; if (CBZ.cityExplosion) { try { CBZ.cityExplosion(q.x, q.z, { radius: q.big ? 6 : 3.5, power: q.big ? 1 : 0.6, byPlayer: q.you, cause: "fuel explosion", dmgMul: 0.7 }); } catch (e) {} } } if (!L.length) k.pops = null; } }
  // THE RUIN: the bunker is gone, a crater is there, and pieces of it all round
  function ruin(k, on) {
    const o = k.o, root = o.group && o.group.parent, TH = T(); if (!root) return; o.leaves.forEach(function (l) { l.visible = !on; }); o.shell.visible = !on; if (k.dark) k.dark.gone = on;
    o.solids.concat([o.door]).forEach(function (c) { if (!c) return; if (on) { if (CBZ.colliderRemove) CBZ.colliderRemove(c); } else if (CBZ.colliderAdd) CBZ.colliderAdd(c); }); k.free = on;
    if (k.crater) { k.crater.visible = on; } else if (on && CBZ.baseKit && CBZ.baseKit.Batch) {
      const B = new CBZ.baseKit.Batch(), soil = CBZ.cmat(0x3a3126), burnt = CBZ.cmat(0x17150f), conc = CBZ.cmat(0x7d7a72), steel = CBZ.cmat(0x33372f), H = function (i) { return ((i * 7919 + k.i * 977 + 31) % 101) / 101; };
      const ring = new TH.RingGeometry(3.4, 13, 40, 5), p = ring.attributes.position; ring.rotateX(-Math.PI / 2); for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(x, z); p.setY(i, 0.04 + 0.75 * Math.max(0, 1 - Math.abs(r - 7.4) / 5) * (0.65 + 0.35 * Math.sin(a * 5 + k.i * 2) * Math.cos(a * 3))); } ring.computeVertexNormals(); B.add(ring, soil, 0, 0, 0);
      const pit = new TH.CircleGeometry(4.6, 26); pit.rotateX(-Math.PI / 2); B.add(pit, burnt, 0, 0.07, 0);
      for (let i = 0; i < 16; i++) { const a = i * 2.39, r = 4.5 + H(i) * 10, w = 0.7 + H(i + 40) * 1.9; B.box(i % 4 ? conc : steel, Math.sin(a) * r, 0.3 + H(i + 9) * 0.3, Math.cos(a) * r + 1, w, 0.28, w * (0.5 + H(i + 3) * 0.6), a, 0.5 * (H(i + 5) - 0.5), 0.9 * (H(i + 7) - 0.4)); }
      B.box(steel, 3.5, 0.12, 15.5, 2.5, 0.12, 3.2, 0.7, 0.05);      // one of the doors, a long way off
      const c = k.crater = new TH.Group(); c.name = "fort-crater"; c.userData.dynamic = true; c.position.set(o.x, 0, o.z); B.fuse(c, "fort-crater"); root.add(c);
    }
    if (on) empty(k);
  }

  // ---- what is in it -------------------------------------------------------------
  function empty(k) { if (k.inside) { k.inside.forEach(function (m) { if (m.parent) m.parent.remove(m); if (m.isInstancedMesh && m.dispose) m.dispose(); }); k.inside = null; } }
  let BOX = null, LID = null, PAL = null, BOMB = null;
  const col = function (h) { return new (T().Color)(h); };
  function crates(list, parent, name) {               // list: [{ id, x, y, z, ry }]
    const TH = T(); if (!BOX) { BOX = new TH.BoxGeometry(1, 1, 1); LID = new TH.MeshLambertMaterial({ color: 0x2f3526 }); }
    const n = Math.max(1, list.length), a = new TH.InstancedMesh(BOX, new TH.MeshLambertMaterial({ color: 0xffffff }), n), b = new TH.InstancedMesh(BOX, LID, n * 3), q = new TH.Quaternion(), up = new TH.Vector3(0, 1, 0), m = M(), v = new TH.Vector3(), s = new TH.Vector3();
    list.forEach(function (c, i) { const d = def(c.id) || { size: [0.56, 0.3, 0.36], tone: 0x4d5a34 }, z = d.size; q.setFromAxisAngle(up, c.ry || 0); a.setMatrixAt(i, m.compose(v.set(c.x, c.y + z[1] / 2, c.z), q, s.set(z[0], z[1], z[2]))); a.setColorAt(i, col(d.tone));
      b.setMatrixAt(i * 3, m.compose(v.set(c.x, c.y + z[1] - 0.05, c.z), q, s.set(z[0] + 0.03, 0.05, z[2] + 0.03))); [-1, 1].forEach(function (e, j) { const o = v.set(e * z[0] * 0.36, 0, 0).applyAxisAngle(up, c.ry || 0); b.setMatrixAt(i * 3 + 1 + j, m.compose(o.set(c.x + o.x, c.y + z[1] / 2, c.z + o.z), q, s.set(0.06, z[1] - 0.02, z[2] + 0.025))); }); });
    a.count = list.length; b.count = list.length * 3; [a, b].forEach(function (x) { x.name = name; x.castShadow = x.receiveShadow = true; x.userData.dynamic = true; parent.add(x); }); return [a, b];
  }
  // the stacks nobody works on: [{ id, back, at: [[x, y, z]] }]. Behind the front row only blocks (their faces are never seen)
  function full3(i) {
    const by = {}, out = []; for (let e = -1; e <= 1; e += 2) for (let c = 0; c < COLS; c++) for (let q = 0; q < 2; q++) { const open = q === 0 && OPEN.indexOf(c) >= 0, id = KEEP[i][(c + (e > 0 ? 5 : 0)) % 10]; for (let h = 0; h < (open ? 1 : 3); h++) { const key = id + q; (by[key] = by[key] || { id: id, back: q === 1, at: [] }).at.push([e * (q ? 2.75 : 1.5), h * HIGH, zOf(c)]); } }
    for (const n in by) out.push(by[n]); return out;
  }
  const LOADS = {};
  function load(id, back) {                          // one pallet with its twelve crates: 1.3 m along the wall, 0.9 deep, 1.02 high
    const n = id + (back ? "b" : ""); if (LOADS[n]) return LOADS[n]; const B = new CBZ.baseKit.Batch(), d = def(id) || { tone: 0x4d5a34 }, wood = CBZ.cmat(0x8a6c45), body = CBZ.cmat(d.tone), rim = CBZ.cmat(0x2f3526), tag = CBZ.cmat(0xb9ad78);
    [-0.32, 0, 0.32].forEach(function (x) { B.box(wood, x, 0.05, 0, 0.1, 0.1, 1.3); }); B.box(wood, 0, 0.12, 0, 0.9, 0.03, 1.28);
    for (let y = 0; y < 3; y++) { if (back) { B.box(body, 0, 0.28 + y * 0.295, 0, 0.8, 0.27, 1.2); B.box(rim, 0, 0.405 + y * 0.295, 0, 0.82, 0.03, 1.22); continue; } for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) { const o = ((y * 3 + a + b * 2 + 6) % 4) * 0.008; B.box(body, a * 0.205 + o, 0.28 + y * 0.295, b * 0.305 - o, 0.385, 0.265, 0.585); B.box(rim, a * 0.205 + o, 0.4 + y * 0.295, b * 0.305 - o, 0.4, 0.028, 0.6); B.box(tag, a * 0.4 + o, 0.27 + y * 0.295, b * 0.305 - o, 0.006, 0.07, 0.26); } }
    return (LOADS[n] = B.fuse(new (T().Group)(), n).geometry);
  }
  function stock(k) {
    if (k.t.destroyed || !k.o.group || !k.o.group.parent) return; empty(k); const TH = T(), o = k.o, g0 = new TH.Group(), left = book().bunk[k.i].left; g0.name = "fort-stock"; g0.userData.dynamic = true; g0.position.set(o.x, 0.04, o.z); o.group.parent.add(g0); const wood = CBZ.cmat(0x8a6c45);
    if (!PAL) { const B = new CBZ.baseKit.Batch(); [-0.32, 0, 0.32].forEach(function (z) { B.box(wood, 0, 0.05, z, 1.3, 0.1, 0.1); }); for (let i = 0; i < 6; i++) B.box(wood, -0.55 + i * 0.22, 0.12, 0, 0.15, 0.03, 0.9); PAL = B.flush(new TH.Group(), "p")[0].geometry; }
    if (KEEP[k.i]) {
      const pal = new TH.InstancedMesh(PAL, wood, 10), L = []; for (let p = 0; p < 10; p++) { const s = spot(p); pal.setMatrixAt(p, M().makeRotationY(Math.PI / 2).setPosition(s.x, s.y, s.z)); for (let n = 0; n < left[p]; n++) { const d = def(KEEP[k.i][p]), h = d ? d.size[1] : 0.3; L.push({ id: KEEP[k.i][p], x: s.x, y: s.y + 0.14 + (n > 1 ? h : 0), z: s.z + (n % 2 ? 0.33 : -0.33), ry: Math.PI / 2 + (n > 1 ? 0.06 : -0.03) }); } } pal.castShadow = false; pal.receiveShadow = true; g0.add(pal); if (L.length) crates(L, g0, "fort-crates");
      full3(k.i).forEach(function (q) { const m = new TH.InstancedMesh(load(q.id, q.back), CBZ.baseKit.fusedMat(), q.at.length); q.at.forEach(function (a, n) { m.setMatrixAt(n, M().makeRotationY(((n * 7) % 5 - 2) * 0.012).setPosition(a[0], a[1], a[2])); }); m.name = "fort-stacks"; m.castShadow = false; m.receiveShadow = true; m.userData.dynamic = true; g0.add(m); });
    } else {                                          // bombs in their racks, three high, nose to the door
      if (!BOMB) { const B = new CBZ.baseKit.Batch(), ol = CBZ.cmat(0x4c5338), y = CBZ.cmat(0xb8a13a), st = CBZ.cmat(0x3a3d3a); const l = new TH.LatheGeometry([[0, -1.5], [0.1, -1.42], [0.16, -1.1], [0.24, -0.4], [0.24, 0.5], [0.17, 1], [0.05, 1.3], [0, 1.34]].map(function (q) { return new TH.Vector2(q[0], q[1]); }), 12); l.rotateX(Math.PI / 2); B.add(l, ol, 0, 0.62, 0); B.add(new TH.CylinderGeometry(0.2, 0.21, 0.08, 12, 1, true), y, 0, 0.62, 0.93, 0, Math.PI / 2); for (let i = 0; i < 4; i++) B.box(ol, 0, 0.62, -1.28, 0.62, 0.02, 0.36, 0, 0, i * Math.PI / 4 + Math.PI / 4); [-0.6, 0.6].forEach(function (z) { B.box(st, 0, 0.3, z, 0.5, 0.18, 0.12); B.box(st, 0, 0.05, z, 1.02, 0.1, 0.14); [-1, 1].forEach(function (e) { B.box(st, e * 0.48, 0.48, z, 0.07, 0.96, 0.09); }); }); BOMB = [B.fuse(new TH.Group(), "b")]; }
      const at = []; for (let c = 0; c < 4; c++) for (let q = 0; q < 4; q++) for (let h = 0; h < 3; h++) if (!(h === 2 && (c * 5 + q * 3) % 7 === 0)) at.push([[-2.75, -1.55, 1.55, 2.75][q], h * 0.96, -3.9 + c * 3.05]);
      BOMB.forEach(function (m) { const im = new TH.InstancedMesh(m.geometry, m.material, at.length); at.forEach(function (a, i) { im.setMatrixAt(i, M().makeTranslation(a[0], a[1], a[2])); }); im.name = "fort-stacks"; im.castShadow = false; im.receiveShadow = true; im.userData.dynamic = true; g0.add(im); });
    }
    k.inside = [g0];
  }

  // ---- a lorry with something on it --------------------------------------------
  function bed(i) { return { x: (i % 2 ? 0.62 : -0.62), y: 1.6 + (i >= 6 ? 0.31 : 0), z: 0.5 - (i % 6 >> 1) * 0.62, ry: 0.04 * (i % 3 - 1) }; }
  function lorry(c, list) {
    if (!c || !c.group) return; if (S.lorries.indexOf(c) < 0) S.lorries.push(c); if (list) c._load = list.slice(0, BED); if (c._loadM) c._loadM.forEach(function (m) { c.group.remove(m); if (m.dispose) m.dispose(); }); c._loadM = c._load && c._load.length ? crates(c._load.map(function (id, i) { return Object.assign({ id: id }, bed(i)); }), c.group, "fort-load") : null;
  }
  function tailOf(c) { const h = c.heading || 0; return { x: c.pos.x - Math.sin(h) * 3.9, z: c.pos.z - Math.cos(h) * 3.9 }; }
  function full() { return carried().length >= ARMS; }
  function lift(id) { const d = def(id), e = E(); if (!d || !e || !e.add) return false; if (full()) { note("You can't carry a third one."); return false; } e.add(d.label, 1); sfx("pickup"); const P = CBZ.player; if (CBZ.cityCrime) { try { CBZ.cityCrime(40, { type: "theft", x: P.pos.x, z: P.pos.z }); } catch (er) {} } return true; }

  // ---- the hands (city/interactions.js) ---------------------------------------
  let wired = false; const TOK = [];
  function list(ctx, px, pz) {
    TOK.length = 0; const y = CBZ.player && CBZ.player.pos ? CBZ.player.pos.y || 0 : 0;
    for (let i = 0; i < S.bunk.length; i++) {
      const k = S.bunk[i]; if (k.t.destroyed || Math.abs(px - k.x) > 12 || Math.abs(pz - k.z) > 16) continue; const d = doorAt(k), K = k.tok || (k.tok = { door: { what: "door", k: k, y: 1.2 }, p: KEEP[i] ? KEEP[i].map(function (id, p) { return { what: "pallet", k: k, p: p, id: id, y: 0.7 }; }) : [] }); K.door.x = d.x; K.door.z = d.z; TOK.push(K.door);
      if (k.open) for (let p = 0; p < K.p.length; p++) { const q = spot(p), t = K.p[p]; if (!(book().bunk[i].left[p] > 0)) continue; t.x = k.x + q.x; t.z = k.z + q.z; t.y = q.y + 0.4; TOK.push(t); }
    }
    for (let i = 0; i < S.lorries.length; i++) { const c = S.lorries[i]; if (!c || c.dead || c._gone || !c.pos || Math.abs(c.v || 0) > 0.6) continue; const q = tailOf(c), t = c._tail || (c._tail = { what: "lorry", c: c, y: 1.6 }), in_ = CBZ.fortLorry && CBZ.fortLorry.inBack && y > 1.2 && Math.hypot(px - c.pos.x, pz - c.pos.z) < 3.6; t.x = in_ ? c.pos.x : q.x; t.z = in_ ? c.pos.z : q.z; TOK.push(t); }
    return TOK.length ? TOK : null;
  }
  function words(s) { const V = CBZ.cityVerbWord; if (V && V.keep) { try { V.keep(s); } catch (e) {} } return s; }
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerFixtures) return; wired = true;
    I.registerFixtures({
      id: "fort-stores", thumb: "armed", kind: "fortstore", prio: 9, list: list, reach: function (t) { return t.what === "door" ? 2.4 : 2.2; }, dot: function () { return 0.35; },
      name: function (t) { const d = t.what === "pallet" ? def(t.id) : null; return t.what === "door" ? "Magazine " + (t.k.i + 1) : d ? d.label : "Army lorry"; },
      verbs: [
        { id: "fort-door-break", slot: "e", prio: 6, bad: true, label: function () { return words("Break the lock"); }, canShow: function (t) { return t.what === "door" && !t.k.open && !S.work && !book().bunk[t.k.i].broke; }, onSelect: function (t) { S.work = { k: t.k, t: 0, hit: 0.2 }; } },
        { id: "fort-door-open", slot: "e", prio: 6, label: function () { return words("Open the doors"); }, canShow: function (t) { return t.what === "door" && !t.k.open && !!book().bunk[t.k.i].broke; }, onSelect: function (t) { openUp(t.k, true); } },
        { id: "fort-door-shut", slot: "e", prio: 5, label: function () { return words("Shut the doors"); }, canShow: function (t) { return t.what === "door" && t.k.open; }, onSelect: function (t) { openUp(t.k, false); } },
        { id: "fort-crate", slot: "e", prio: 7, bad: true, label: function () { return words("Take a crate"); }, canShow: function (t) { return t.what === "pallet" && !full(); }, onSelect: function (t) { const L = book().bunk[t.k.i].left; if (L[t.p] > 0 && lift(t.id)) { L[t.p]--; stock(t.k); } } },
        { id: "fort-lorry-put", slot: "e", prio: 7, label: function () { const c = carried()[0]; return words("Load the " + (c ? c.label : "crate")); }, canShow: function (t) { return t.what === "lorry" && carried().length > 0 && (t.c._load || []).length < BED; }, onSelect: function (t) { const c = carried()[0]; if (c && E().take(c.label, 1)) { (t.c._load = t.c._load || []).push(c.id); lorry(t.c); sfx("pickup"); } } },
        { id: "fort-lorry-take", slot: "q", prio: 5, bad: true, label: function (t) { const L = t.c && t.c._load, d = L && def(L[L.length - 1]); return words("Take the " + (d ? d.label : "crate")); }, canShow: function (t) { return t.what === "lorry" && !!(t.c._load && t.c._load.length) && !full(); }, onSelect: function (t) { const L = t.c._load; if (L.length && lift(L[L.length - 1])) { L.pop(); lorry(t.c); } } },
      ],
    });
  }

  // ---- the clock ------------------------------------------------------------------
  // the book alone: what has been brought back since. { fuel: [i...], bunk: [i...] }
  function renew() {
    const b = book(), d = today(), N = b.fuel.length, all = resupply(b.fuel.concat(b.bunk.map(function (k) { return k.gone; })), b.day, d), out = { fuel: [], bunk: [] }; if (d - b.day >= DAYS || d < b.day) b.day = d;
    for (let i = 0; i < N; i++) if (b.fuel[i] && !all[i]) { b.fuel[i] = 0; out.fuel.push(i); }
    b.bunk.forEach(function (q, i) { if (q.gone && !all[N + i]) { q.gone = 0; q.open = q.broke = 0; q.left = KEEP[i] ? KEEP[i].map(function () { return 4; }) : []; out.bunk.push(i); } }); return out;
  }
  function newDay() {
    const b = book(), back = renew(); if (S.tanks) back.fuel.forEach(function (i) { S.tanks.t[i].destroyed = false; S.tanks.t[i].detonateQueued = false; S.tanks.t[i].hp = 260; S.tanks.t[i].holes = 0; tank(i, true); });
    for (let i = 0; i < b.bunk.length; i++) { const k = S.bunk[i], q = b.bunk[i]; if (back.bunk.indexOf(i) >= 0 && k) { k.t.destroyed = k.t.detonateQueued = false; k.a = 0; k.open = false; ruin(k, false); leaves(k); } else if (k && !q.gone) { if (q.open) { openUp(k, false); k.a = 0; leaves(k); } k.told = false; q.broke = 0; if (KEEP[i]) for (let p = 0; p < q.left.length; p++) if (q.left[p] < 4) { q.left[p]++; break; } empty(k); } }
  }
  function tick(dt) {
    if (g().mode !== "city") return; const parts = CBZ.fortStoreParts, P = CBZ.player; if (!parts || !parts.length || !CBZ._militaryBase || !P || !P.pos) return; if (parts !== S.parts) { if (!parts.ready) return; take(parts); S.day = today(); }
    if (S.stood > 0 && (S.stood -= dt) <= 0 && CBZ.cityBaseStandTo) { try { CBZ.cityBaseStandTo(false); } catch (e) {} }
    workTick(dt); popTick(dt);
    for (let i = 0; i < S.bunk.length; i++) { const k = S.bunk[i], to = k.open ? 1 : 0; if (k.a !== to && !k.t.destroyed) { k.a = to ? Math.min(1, k.a + dt / 1.6) : Math.max(0, k.a - dt / 1.2); leaves(k); } }
    if ((S.t -= dt) > 0) return; S.t = 0.5; wire();
    for (let i = 0; i < S.bunk.length; i++) { const k = S.bunk[i], d = Math.hypot(P.pos.x - k.x, P.pos.z - k.z); if (!k.t.destroyed && k.open && !k.inside && d < 110) stock(k); else if (k.inside && (d > 160 || !k.open && k.a === 0)) empty(k); }
    openSeen(); for (let i = 0; i < S.lorries.length; i++) { const c = S.lorries[i]; if (c && c.dead && c._load && c._load.length) lorryLost(c); }
    if (today() !== S.day && S.bunk.length && hidden(S.bunk[1].x, S.bunk[1].z) && Math.hypot(P.pos.x - S.bunk[1].x, P.pos.z - S.bunk[1].z) > 130) { S.day = today(); newDay(); }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.74, tick);
  CBZ.fortStores = { rules: rules, ammo: ammo, fuel: fuel, book: book, lorry: lorry, LOAD: LOAD, open: function (i, on) { if (S.bunk[i]) openUp(S.bunk[i], on !== false); }, blow: function (i, you) { const k = S.bunk[i]; if (k && !k.t.destroyed && CBZ.fuelHazards && CBZ.fuelHazards.detonateTank) return CBZ.fuelHazards.detonateTank(k.t, { byPlayer: you !== false }); return false; },
    audit: function () { return { ammo: ammo(), fuel: fuel(), bunkers: S.bunk.map(function (k) { return { open: k.open, a: +k.a.toFixed(2), gone: !!k.t.destroyed, stock: !!k.inside, left: book().bunk[k.i].left.join("") }; }), work: S.work ? +S.work.t.toFixed(1) : null, lorries: S.lorries.map(function (c) { return (c._load || []).length; }), carried: carried().length }; } };
})();
