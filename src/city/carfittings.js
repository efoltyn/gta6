/* ============================================================
   city/carfittings.js — THE SMALL THINGS A CHOP SHOP BOLTS ON.

   Each is a thing on the car with a weight, and each changes one honest number:

     RAM BAR      steel tube in front of the grille. The nose folds less and what
                  is behind it (lamps, radiator, hood) lives longer; it bends, and
                  at the end it is off. (The ram WEDGE is the same idea with a
                  blade: city/modshop.js draws it; what it does to the car it gets
                  under is vehicles.js takeHit and crashphys.js scoop)
     RUN-FLATS    a ring inside the tyre. Shot, it still carries: a third of the
                  loss (crashphys.js drive)
     LIFT         the body on longer springs over bigger, knobbly tyres, two
                  stages. Mud, sand, snow and grass hold better and kerbs matter
                  less; the car stands higher and goes over sooner (rollOf)
     SILENCER     a big can under the tail. loud(car) is how far off a car can be
                  heard, in metres: whoever listens for one can ask

   The lights switch is the driver's own (carlamps.js: L). Paint is chopshop.js;
   to a policeman a car of another colour is another car, if he did not see it
   done (wayout.js).

   car.mods.bar { hp }  .runflat true  .lift 1 | 2  .quiet true
   PUBLIC  CBZ.carFittings = { bent(car, face, depth), front(car) -> 0..1.4 steel on its nose,
                               grip(car, kind) -> times, high(car) metres, loud(car), dress(car) }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const KG = { bar: 42, wedge: 210, runflat: 26, lift: [0, 46, 84], quiet: 14, pods: 54, rocket: 3 }, RISE = [0, 0.07, 0.14], TYRE = [1, 1.09, 1.18];
  const bodyOf = (c) => (c.group && c.group.userData && c.group.userData.carVisual) || c.group, M = (c) => (c && c.mods) || {};
  function weigh(car) { const m = M(car), w = (m.bar ? KG.bar : 0) + (m.wedge ? KG.wedge : 0) + (m.runflat ? KG.runflat : 0) + KG.lift[m.lift | 0] + (m.quiet ? KG.quiet : 0) + (m.launcher ? KG.pods + KG.rocket * (m.launcher.ammo | 0) : 0); car.loadKg = Math.max(0, (car.loadKg || 0) - (car._fitKg || 0) + w); car._fitKg = w; }

  // ---- WHAT THEY DO -------------------------------------------------------------
  const front = (car) => { const m = M(car); return m.wedge ? 1.4 * (m.wedge.hp == null ? 1 : Math.max(0.3, m.wedge.hp)) : m.bar ? 0.8 * Math.max(0.3, m.bar.hp) : 0; };
  const grip = (car, kind) => { const l = M(car).lift | 0; return l && kind !== "asphalt" ? 1 + 0.16 * l : l ? 1 - 0.03 * l : 1; };      // (knobs squirm on tarmac)
  const high = (car) => RISE[M(car).lift | 0] + (TYRE[M(car).lift | 0] - 1) * 0.33;
  function loud(car) { const m = M(car); if (CBZ.carRocket && CBZ.carRocket.burning(car)) return 110; const e = CBZ.carEngine ? CBZ.carEngine(car) : null, ev = e && e.ev, hp = car.engineHp == null ? 100 : car.engineHp; return Math.round((ev ? 9 : 34) + (ev ? 0 : (m.perf | 0) * 9) + (hp < 45 && !ev ? 14 : 0)) * (m.quiet && !ev ? 0.45 : 1) + (car._flats ? 12 : 0); }
  // it bends with the nose it stands in front of, and gives in the end
  function bent(car, face, depth) {
    if (face !== "front" || depth < 0.03) return; const m = M(car), id = m.wedge ? "wedge" : m.bar ? "bar" : null; if (!id) return; if (m[id] === true) m[id] = { hp: 1 };
    m[id].hp -= depth / (id === "wedge" ? 0.85 : 0.45); const g = car._modFx && car._modFx[id]; if (g) { g.rotation.x = -(1 - Math.max(0, m[id].hp)) * 0.22; g.rotation.z = (1 - Math.max(0, m[id].hp)) * 0.05; } if (m[id].hp > 0) return;
    if (g && g.parent && CBZ.debris && CBZ.debris.adopt) { try { g.updateWorldMatrix(true, true); CBZ.debris.adopt(g, { whole: "all", kind: "metal", owner: "wreck", velocity: new THREE.Vector3((car.vx || 0) * 0.5, 2, (car.vz || 0) * 0.5), angular: new THREE.Vector3(3, 1, 0.6) }); } catch (e) {} if (g.parent) g.parent.remove(g); car._modFx[id] = null; }
    delete m[id]; weigh(car); if (CBZ.sfx) CBZ.sfx("armor_hit", { volume: 0.9, pitch: 0.55 });
  }

  // ---- WHAT YOU SEE --------------------------------------------------------------
  function buildBar(root, f, T, S) {
    const zb = f.front + 0.15, y0 = f.base + 0.05, y1 = Math.max(f.noseTop, f.base + 0.58) + 0.03, w = f.hw, g = new THREE.Group(), R = (a, b, r) => S.rod(g, T.metal, a, b, r);
    for (const s of [-1, 1]) { R([s * w * 0.52, y0, zb], [s * w * 0.52, y1 - 0.06, zb], 0.036); R([s * w * 0.52, y1 - 0.06, zb], [s * w * 0.26, y1, zb + 0.015], 0.036); R([s * w * 0.52, y0 + 0.10, zb], [s * w * 0.52, y0 + 0.10, zb - 0.24], 0.03); R([s * w * 0.52, y1 - 0.16, zb], [s * w * 0.92, y1 - 0.24, zb - 0.10], 0.028); R([s * w * 0.92, y1 - 0.24, zb - 0.10], [s * w * 0.90, y0 + 0.12, zb - 0.08], 0.028); }
    R([-w * 0.26, y1, zb + 0.015], [w * 0.26, y1, zb + 0.015], 0.036); R([-w * 0.90, y0 + 0.12, zb - 0.08], [-w * 0.52, y0 + 0.12, zb + 0.01], 0.03); R([w * 0.90, y0 + 0.12, zb - 0.08], [w * 0.52, y0 + 0.12, zb + 0.01], 0.03); R([-w * 0.52, y0 + 0.12, zb + 0.01], [w * 0.52, y0 + 0.12, zb + 0.01], 0.036); R([-w * 0.52, (y0 + y1) / 2, zb], [w * 0.52, (y0 + y1) / 2, zb], 0.024);
    S.RBX(g, T.plate, -w * 0.62, w * 0.62, y0 - 0.03, y0, f.front - 0.32, zb + 0.03, 0.008); root.add(g); return g;
  }
  function buildCan(root, f, T, S) { const g = new THREE.Group(), z = f.rear + 0.34, y = f.base - 0.02; S.CYLX(g, T.metal, 0.095, 0.62, 0, y, z, "x", 18); for (const e of [-1, 1]) S.CYLX(g, T.plateE, 0.1, 0.02, e * 0.29, y, z, "x", 18); S.rod(g, T.metal, [0.24, y, z], [0.40, y + 0.01, f.rear - 0.02], 0.028); S.CYLX(g, T.soot, 0.022, 0.02, 0.405, y + 0.01, f.rear - 0.025, "z", 10); S.rod(g, T.metal, [-0.24, y, z], [-0.1, y + 0.02, z + 0.7], 0.026); root.add(g); return g; }
  /* THE BODY GOES UP, THE WHEELS STAY ON THE ROAD: the visual's rest height, and
     every wheel's by the same less what its bigger tyre makes up (vehicles.js
     bodyAttitude keeps both from there). */
  function raise(car) {
    const v = bodyOf(car); if (!v || !v.userData) return; const u = v.userData, l = M(car).lift | 0, was = u._lift || 0; if (l === was) return; let list = u.playerWheels; if (!list || !list.length) { list = []; v.traverse((o) => { if (o.userData && o.userData.playerWheel) list.push(o); }); } if (!list.length) return; u._lift = l;
    const dy = RISE[l] - RISE[was]; let grow = 0; const k = TYRE[l] / TYRE[was];
    for (const w of list) { const r = (w.geometry && w.geometry.parameters && w.geometry.parameters.radiusTop) || w.userData.wheelR || 0.33, dr = r * (TYRE[l] - TYRE[was]); grow = dr; w.scale.x *= k; w.scale.z *= k; w.scale.y *= 1 + (k - 1) * 0.8; w.position.y -= dy; }
    const up = dy + grow; v.position.y += up; if (u._suspY0 != null) u._suspY0 += up;
  }
  function dress(car) { raise(car); weigh(car); }

  // ---- WHAT THE SHOP DOES WITH THEM -------------------------------------------------
  const SHOP = CBZ.chopShop, KIT = CBZ.carMods, set = (car, id, v) => { (car.mods || (car.mods = {}))[id] = v; redo(car); }, redo = (car) => { if (CBZ.cityApplyCarModsRebuild) CBZ.cityApplyCarModsRebuild(car); dress(car); }, off = (id) => (car) => { const v = M(car)[id]; if (!v) return null; delete car.mods[id]; redo(car); return { v: v }; }, back = (id) => (car, s) => set(car, id, s.v), has = (id) => (car) => !!M(car)[id];
  const alone = (fn) => (car) => { const S = KIT && KIT.shape && KIT.shape(); if (!S) return null; const g = new THREE.Group(); fn(g, KIT.fitOf(car), KIT.assets(), S); return g; };
  if (SHOP) {
    SHOP.fits({ id: "bar", name: "ram bar", place: "front", sec: 14, kg: KG.bar, over: ["bump"], when: (c) => !M(c).wedge, rows: (c) => (M(c).bar && M(c).bar.hp > 0.7 ? [] : [{ label: M(c).bar ? "A straight ram bar" : "Ram bar", price: 2400 }]), put: (c) => set(c, "bar", { hp: 1 }), piece: alone(buildBar), has: has("bar"), off: off("bar"), back: back("bar"), worth: (c) => 1300 * (M(c).bar ? M(c).bar.hp : 1) });
    SHOP.fits({ id: "runflat", name: "run-flat tyres", place: "side", at: "wheel:0", sec: 22, kg: KG.runflat, rows: (c) => (M(c).runflat ? [] : [{ label: "Run-flat tyres", price: 4200 }]), put: (c) => { set(c, "runflat", true); if (CBZ.cityTyresMend) CBZ.cityTyresMend(c); }, has: has("runflat"), off: off("runflat"), back: back("runflat"), worth: () => 2100 });
    SHOP.fits({ id: "lift", name: "lift kit", place: "side", at: "wheel:0", sec: 30, kg: 46, rows: (c) => { const l = M(c).lift | 0; return l >= 2 ? [] : [{ label: l ? "Lift it again" : "Lift and mud tyres", price: l ? 5200 : 3800, tier: l + 1 }]; }, put: (c, t) => { set(c, "lift", t); if (CBZ.cityTyresMend) CBZ.cityTyresMend(c); }, has: has("lift"), off: off("lift"), back: back("lift"), worth: (c) => 1900 * (M(c).lift | 0) });
    SHOP.fits({ id: "quiet", name: "silencer", place: "rear", sec: 12, kg: KG.quiet, when: (c) => !(CBZ.carEngine && CBZ.carEngine(c).ev), rows: (c) => (M(c).quiet ? [] : [{ label: "Silencer", price: 1800 }]), put: (c) => set(c, "quiet", true), piece: alone(buildCan), has: has("quiet"), off: off("quiet"), back: back("quiet"), worth: () => 900 });
  }

  CBZ.carFittings = { bent: bent, front: front, grip: grip, high: high, loud: loud, dress: dress, weigh: weigh, buildBar: buildBar, buildCan: buildCan, KG: KG };
})();
