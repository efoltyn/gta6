/* ============================================================
   city/refugees.js: THE ONES WHO CAME FROM THE BORDER.

   A war has a road, and there are houses on it. From the second day of a war of
   this country (city/polwar.js) people stand before the office of every motel with
   what they could carry: four of them, two sitting on their suitcases. The light
   under the motel's name is off, the cheap room is one family's and the good one
   costs double (city/motel.js, city/lodging.js ask full()). Four days after the
   peace they have gone home.

   ONE OF THEM HAS A CAR, with a mattress tied on its roof, and no money. He sells
   it for a third of what it is worth, once in a war. There is not much in the tank.

   Cost: four people and one car while you are within a hundred and thirty metres
   of a motel in a war; else a look a second.
   PUBLIC: CBZ.refugees = { full(), state(), step(dt) }
   LOAD: after city/motel.js, city/polwar.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ, THREE = typeof window !== "undefined" && window.THREE;
  if (!CBZ || CBZ.refugees) return;
  const NEAR = 130, FAR = 190, AFTER = 4, THIRD = 0.33, SAY = 7;
  const CAMP = { at: null, G: null, people: [], car: null, mat: null, seller: null, said: 0 };
  let acc = 0, T = 0, sayT = 0;

  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function you() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function day() { return CBZ.worldDay ? CBZ.worldDay() : 0; }
  function home() { return CBZ.warroom && CBZ.warroom.home ? CBZ.warroom.home() : "republic"; }
  // the war they came from: on for a day, or over for less than four
  function war() {
    const W = CBZ.polwar, id = home(), now = day(); if (!W || !W.allWars) return null; const w = W.activeWarFor ? W.activeWarFor(id) : null;
    // (in Frontier the next town's war fills this town's motel)
    if (!w && CBZ.frontier && CBZ.frontier.on && CBZ.frontier.realm) { const A = W.allWars(); for (let i = 0; i < A.length; i++) if (now - A[i].startedDay >= 1) return A[i]; }
    if (w) return now - w.startedDay >= 1 ? w : null;
    const L = W.allWars({ all: true }); let best = null; for (const k in L) { const q = L[k]; if (q && q.ended && q.sides.indexOf(id) >= 0 && q.endedDay - q.startedDay >= 1 && now - q.endedDay < AFTER) best = q; } return best;
  }
  let fullAt = -9, fullV = false;
  function full() { if (T - fullAt > 1 || T < fullAt) { fullAt = T; fullV = !!war(); } return fullV; }
  function rnd(k) { return CBZ.hash01 ? CBZ.hash01(CAMP.at.x, CAMP.at.z, 0x5e10 + k) : (k * 0.37) % 1; }
  function unseen(x, z, r) { const P = you(); return !P || Math.hypot(P.x - x, P.z - z) > r && (!CBZ.npcMintSafe || safe(function () { return CBZ.npcMintSafe(x, z, r); }, true)); }
  function floor(x, z) { return CBZ.floorAt ? +safe(function () { return CBZ.floorAt(x, z, 80); }, 0) || 0 : 0; }
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  function gone(p) { return !p || p.dead || p.ko > 0; }
  const _q = [];
  function free(x, z, r) { const y = floor(x, z); _q.length = 0; const a = CBZ.queryCollidersNear ? safe(function () { return CBZ.queryCollidersNear(x, z, r, _q); }, _q) : _q; for (let i = 0; i < a.length; i++) if (a[i].y1 == null || a[i].y1 > y + 0.4) return false; return true; }

  // ---- the place: along the wall beside the office door, on the side that is free ------------------------
  function site(M) {
    const O = M && M.office; if (!O || !O.door || !O.inside) return null; let nx = O.door.x - O.inside.x, nz = O.door.z - O.inside.z; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const at = function (side, a, o) { return { x: O.door.x - nz * side * a + nx * o, z: O.door.z + nx * side * a + nz * o }; }; let best = null, bn = 0;
    for (const side of [1, -1]) { let n = 0; for (let i = 0; i < 4; i++) { const q = at(side, 2.1 + i * 1.05, 1.0); if (free(q.x, q.z, 0.34)) n++; } if (n > bn) { bn = n; best = side; } }
    return best && bn >= 3 ? { at: at, side: best, nx: nx, nz: nz, h: Math.atan2(nx, nz) } : null;
  }
  // ---- what they carried ----------------------------------------------------------------------------------
  function ink(h) { return CBZ.cmat ? CBZ.cmat(h) : new THREE.MeshLambertMaterial({ color: h }); }
  function box(G, w, h, d, x, y, z, ry, hex) { const g = CBZ.roundedBoxGeom ? CBZ.roundedBoxGeom(w, h, d, Math.min(w, h, d) * 0.12) : new THREE.BoxGeometry(w, h, d), o = new THREE.Mesh(g, ink(hex)); o.position.set(x, y, z); o.rotation.y = ry || 0; o.castShadow = o.receiveShadow = true; G.add(o); return o; }
  const CASES = [0x5b3a26, 0x3d4a5c, 0x6b6250, 0x7a2f2a], BAGS = [0x20242b, 0x3b5a45, 0x8a7a5a];
  const SAYS = ["We heard the guns for two nights. Then we drove.", "They're on our road now. This is what we could carry.", "The man in there wants double. Since the war.", "My brother stayed with the animals. He doesn't answer."];

  function come(M, w) {
    const S = site(M), A = CBZ.city && CBZ.city.arena; if (!S || !A || !A.root || !THREE || !CBZ.cityPostNpc) return; const c = S.at(S.side, 3.7, 0.9); if (!unseen(c.x, c.z, 34)) return;
    CAMP.at = { x: c.x, z: c.z }; CAMP.M = M; CAMP.w = w; CAMP.people = []; CAMP.said = 0; const y = floor(c.x, c.z), G = CAMP.G = new THREE.Group(); G.name = "war-luggage";
    for (let i = 0; i < 4; i++) {
      const sits = i === 1 || i === 2, q = S.at(S.side, 2.1 + i * 1.05, sits ? 0.75 : 1.0), woman = i % 2 === 0, b = S.at(S.side, 2.1 + i * 1.05, sits ? 0.62 : 0.55); if (!free(q.x, q.z, 0.3)) continue;
      if (sits) box(G, 0.66, 0.42, 0.26, b.x, y + 0.21, b.z, S.h + (rnd(i) - 0.5) * 0.12, CASES[i]); else { box(G, 0.42, 0.6, 0.24, b.x, y + 0.3, b.z, S.h + (rnd(i) - 0.5) * 0.7, CASES[i]); box(G, 0.4, 0.3, 0.34, b.x + S.nx * 0.05, y + 0.75, b.z + S.nz * 0.05, S.h, BAGS[i % 3]); }
      const o = { src: "war:border", parent: A.root, job: "from the border", archetype: "resident", kind: "civilian", gender: woman ? "f" : "m", wealth: 0.25, aggr: 0.05, armed: false, face: S.h + (rnd(i + 9) - 0.5) * 0.6, pin: !sits };
      if (sits) o.attach = { parent: A.root, x: b.x, y: y, z: b.z, yaw: S.h, pose: "sit", state: "sit", cushionH: 0.42, floorBelow: 0 };
      const p = safe(function () { return CBZ.cityPostNpc(q.x, q.z, o); }, null); if (p) { p._campaignTarget = true; CAMP.people.push(p); if (!woman && !sits) CAMP.seller = p; }
    }
    A.root.add(G); park(M, w, A);
  }
  // his car, in the bay nearest the office that is empty
  function sold(w) { const W = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; return !!(W && W.borderCar === w.id); }
  function park(M, w, A) {
    CAMP.car = null; if (sold(w) || !CBZ.cityAddParkedCar || !M.stalls || !CAMP.seller) return; const C = CBZ.cityCars || [];
    const L = M.stalls.filter(function (s) { return !C.some(function (c) { return c && c.pos && Math.hypot(c.pos.x - s.x, c.pos.z - s.z) < 3; }); }).sort(function (a, b) { return Math.hypot(a.x - CAMP.at.x, a.z - CAMP.at.z) - Math.hypot(b.x - CAMP.at.x, b.z - CAMP.at.z); }), s = L[0]; if (!s || !unseen(s.x, s.z, 24)) return;
    const K = (CBZ.cityEcon && CBZ.cityEcon.CARS || []).filter(function (q) { return q.value > 900 && q.value < 6000 && !q.livery && /sedan|wagon|hatch|pickup/.test((q.body || "") + " " + (q.style || "")); }), c = safe(function () { return CBZ.cityAddParkedCar(s.x, s.z, s.heading, K.length ? { model: K[Math.floor(rnd(40) * K.length)] } : {}); }, null); if (!c) return;
    c._border = true; c._persist = true; const F = CBZ.vehicleFuel ? safe(function () { return CBZ.vehicleFuel(c); }, null) : null; if (F) c._fuel = F.capacity * 0.22;
    // the mattress on its roof, and the rope over it
    const h = c.dims && c.dims.height || 1.45, W = Math.min(1.35, (c.dims && c.dims.width || 1.8) * 0.72), m = new THREE.Group(); m.name = "war-mattress"; box(m, W, 0.17, 1.85, 0, h + 0.07, -0.15, 0, 0xc9c1ad); box(m, W + 0.03, 0.03, 0.05, 0, h + 0.16, 0.4, 0, 0x4a3b24); box(m, W + 0.03, 0.03, 0.05, 0, h + 0.16, -0.7, 0, 0x4a3b24); box(m, W * 0.8, 0.24, 0.6, 0, h + 0.27, 0.25, 0.1, 0x55626b);
    if (c.group) c.group.add(m); CAMP.mat = m; CAMP.car = c; wire(CAMP.seller);
  }
  function price() { const c = CAMP.car, v = c && c.model && +c.model.value || 1800; return Math.max(400, Math.round(v * THIRD / 50) * 50); }
  function buys() {
    const c = CAMP.car, p = CAMP.seller, n = price(); if (!c || gone(p) || c.dead || c.player) return; const say = function (s) { if (CBZ.citySay) safe(function () { CBZ.citySay(p, s, null, { force: true, secs: 3.2 }); }); };
    if (!CBZ.city || !CBZ.city.spend || !CBZ.city.spend(n)) { say(money(n) + ". I can't go lower, she has to eat."); return; }
    p.cash = (p.cash | 0) + n; c.owned = true; c.stolen = false; c._persist = true; c._border = false; if (CAMP.mat && CAMP.mat.parent) CAMP.mat.parent.remove(CAMP.mat); CAMP.mat = null; CAMP.car = null;
    const W = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (W) W.borderCar = CAMP.w.id; if (CBZ.sfx) safe(function () { CBZ.sfx("coin"); }); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); say("The key's in it. There's not much in the tank.");
  }
  function wire(p) {
    const I = CBZ.interactions, V = CBZ.cityVerbWord; if (!p || !I || !I.registerFor) return; const label = function () { const s = "Buy his car, " + money(price()); if (V && V.keep) V.keep(s); return s; };
    I.registerFor(p, { id: "border-car", offer: true, slot: "e", prio: 50, campaignSafe: true, label: label, canShow: function () { return !!CAMP.car && !gone(p) && !CAMP.car.dead && !CAMP.car.player && !CAMP.car.stolen; }, onSelect: buys });
  }
  function leave() {
    CAMP.people.forEach(function (p) { if (p && !p.dead && CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); }); CAMP.people = []; CAMP.seller = null;
    if (CAMP.G) { if (CAMP.G.parent) CAMP.G.parent.remove(CAMP.G); CAMP.G.traverse(function (o) { if (o.geometry && !o.geometry._shared) o.geometry.dispose(); }); CAMP.G = null; }
    const c = CAMP.car; if (c && !c.player && !c.owned && !c.stolen) { const i = CBZ.cityCars ? CBZ.cityCars.indexOf(c) : -1; if (i >= 0) CBZ.cityCars.splice(i, 1); if (c.group && c.group.parent) c.group.parent.remove(c.group); } CAMP.car = CAMP.mat = CAMP.at = null;
  }
  // one of them says something when you come by, not twice the same
  function speak(P) {
    if (T < sayT || CAMP.said >= SAYS.length || CBZ.player.driving) return; let b = null, bd = SAY; for (const p of CAMP.people) { if (gone(p) || p.rage || p.state === "flee") continue; const d = Math.hypot(p.pos.x - P.x, p.pos.z - P.z); if (d < bd) { bd = d; b = p; } } if (!b) return;
    const s = SAYS[(CAMP.said + Math.floor(rnd(60) * SAYS.length)) % SAYS.length]; CAMP.said++; sayT = T + 9; if (CBZ.citySay) safe(function () { CBZ.citySay(b, s, null, { force: true, secs: Math.max(2.8, s.length * 0.066) }); });
  }
  function step(dt) {
    T += dt; acc += dt; if (acc < 0.5) return; acc = 0; if (!CBZ.game || CBZ.game.mode !== "city") { if (CAMP.at) leave(); return; } const P = you(); if (!P) return; const w = war();
    if (CAMP.at) { const d = Math.hypot(CAMP.at.x - P.x, CAMP.at.z - P.z); if (d > FAR || (!w || !CAMP.M.group || !CAMP.M.group.parent) && unseen(CAMP.at.x, CAMP.at.z, 30)) { leave(); return; } if (d < 14) speak(P); return; }
    if (!w || !CBZ.cityMotels) return; const L = CBZ.cityMotels(); for (let i = 0; i < L.length; i++) { const M = L[i].M; if (M && M.office && M.group && M.group.parent && Math.hypot(M.x - P.x, M.z - P.z) < NEAR) { come(M, w); return; } }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(46.5, step);
  CBZ.refugees = { step: step, full: full, state: function () { return { war: safe(function () { return war().id; }, null), full: full(), people: CAMP.people.length, at: CAMP.at, car: CAMP.car, price: CAMP.car ? price() : null, seller: CAMP.seller }; } };
})();
