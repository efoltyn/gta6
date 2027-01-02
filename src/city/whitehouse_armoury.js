/* city/whitehouse_armoury.js: THE ARMORY OF THE WHITE HOUSE.

   The room behind the State Dining Room, where the detail waits for its shift, was nineteen metres of tile with two
   wooden shelves in it. It is where the Secret Service keeps its arms now, and every one of them can be taken:

     the long wall     a steel rack down the whole of it: carbines, submachine guns, shotguns, two machine guns, two
                       marksman's rifles, each in its own rest, and the handguns on the rail over them
     across from it    plate carriers on their hooks and helmets on the shelf above; what you put on is what you wear
     under the window  the bench: a mat, a rifle being cleaned on it, cans of ammunition
     at the end        riot shields in their rack, and two forms dressed the way a man goes out

   The President helps himself, and so does whoever works there. Anybody else is a thief in the worst possible house.
   What is gone is replaced by the next day. The shapes are those people carry and wear (city/gunstore.js gunWall,
   world/armorykit.js); it stands while somebody is near enough to see it.

   AND WHEN A CROWD HAS THE HOUSE (city/president_storm.js armUp) it is the first room it asks for: whoever came with empty
   hands takes a gun off the wall, then a vest, and what he took is gone from it.

     CBZ.whArmoury { room(F, o)   the house says where the room is (city/interior_programs.js progStateHall)
                     state()      { at, guns: [...], armour: [...], built } }
   LOAD: after gunstore.js, armorykit.js, armor.js; before the house is built */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const g = CBZ.game || {}, PI = Math.PI, NEAR = 46, FAR = 80, FLOOR = 0.012;
  // down the wall from the door end: [what, how many]
  const LONG = [["Rifle", 10], ["SMG", 6], ["Shotgun", 6], ["Sniper", 3], ["LMG", 3], ["Rifle", 6]];
  const SIDE = ["Pistol", "Pistol", "Pistol", "Pistol", "Pistol", "Pistol", "Kestrel", "Kestrel", "Tempest", "Tempest", "Revolver", "Revolver", "Desert Eagle", "Desert Eagle", "Uzi", "Uzi"];
  let R = null, built = null, making = null, wanted = 0;      // (wanted: a crowd is on its way to it: it stands, however far off you are)
  const clock = function () { return (CBZ.now || 0) / 1000; };
  const taken = {};                                            // slot -> the day it went
  const day = function () { return CBZ.paceDay ? CBZ.paceDay() : CBZ.dayCount ? CBZ.dayCount() : 0; };

  function room(F, o) {
    if (R && R.b !== F.b) clear();
    // the room's own frame: u out from the long wall, v along it from the door's end to the back of the house
    const A = F.P(o.door, o.l1), B = F.P(o.door + 1, o.l1), C = F.P(o.door, o.l1 - 1), h = F.h;
    R = { b: F.b, y: F.Y + FLOOR, x: h.ox + A.x, z: h.oz + A.z, vx: B.x - A.x, vz: B.z - A.z, ux: C.x - A.x, uz: C.z - A.z,
      back: o.d1 - o.door, front: o.d0 - o.door, wide: o.l1 + F.half, core: o.core ? { v0: o.core.d0 - o.door, v1: o.core.d1 - o.door, u: o.l1 - o.core.l1 } : null };
  }
  const at = function (u, v) { return { x: R.x + R.ux * u + R.vx * v, z: R.z + R.uz * u + R.vz * v }; };
  const face = function (u, v) { return Math.atan2(R.ux * u + R.vx * v, R.uz * u + R.vz * v); };

  function clear() {
    if (making && making.drop) making.drop(); making = null;
    if (!built) return; const S = built; built = null;
    if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(S.cols); else if (CBZ.colliderRemove) S.cols.forEach(function (c) { CBZ.colliderRemove(c); });
    if (S.group.parent) S.group.parent.remove(S.group);
    S.group.traverse(function (o) { if (o.isMesh && o.geometry && !o.geometry._shared) o.geometry.dispose(); });
  }

  function* build() {
    const AK = CBZ.armoryKit, KIT = CBZ.storeFixtureKit, GW = CBZ.gunWall, root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root; if (!AK || !KIT || !GW || !GW.bank || !root) return;
    const S = { group: new THREE.Group(), slots: [], cols: [], bank: GW.bank() }, G = S.group, bin = AK.bin(), had = CBZ.colliders ? CBZ.colliders.length : 0;
    G.name = "white-house-armory"; G.position.y = R.y; G.userData.transient = true; root.add(G);
    const pen = function (u, v, yaw) { const p = at(u, v); return new AK.Pen(bin, AK.yawM(p.x, 0, p.z, yaw), true); };
    const solid = function (u0, u1, v0, v1, h) { const a = at(u0, v0), b = at(u1, v1); S.cols.push({ minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z), y0: R.y, y1: R.y + h, noBreach: true, rack: true }); };
    const STEEL = 0x3b424b, DARK = 0x1b1e22, PAD = 0x14161a, WALL = 0x59636d, WOOD = 0x6e4a2c, out = face(1, 0), inn = face(-1, 0);
    // in a pen turned `out`, +z comes off the wall and +x runs along it: which way along is that?
    const along = Math.sin(out + PI / 2) * R.vx + Math.cos(out + PI / 2) * R.vz > 0 ? 1 : -1;

    // ---- the long wall
    const n = LONG.reduce(function (s, q) { return s + q[1]; }, 0), v0 = 1.15, v1 = R.back - 0.75, run = v1 - v0, mid = (v0 + v1) / 2, W = pen(0, mid, out);
    W.box(0, 1.24, 0.012, run, 2.10, 0.024, WALL);                                        // the steel behind them, in sheets
    for (let i = 0; i <= Math.round(run / 1.5); i++) W.box(-run / 2 + i * run / Math.round(run / 1.5), 1.24, 0.026, 0.012, 2.10, 0.006, DARK);
    W.box(0, 0.10, 0.20, run, 0.20, 0.40, STEEL); W.box(0, 0.206, 0.20, run - 0.04, 0.012, 0.36, PAD);      // the base they stand on, its rubber
    W.box(0, 0.225, 0.392, run, 0.05, 0.016, STEEL);                                      // its lip
    W.box(0, 0.98, 0.075, run, 0.05, 0.10, STEEL); W.box(0, 0.98, 0.13, run, 0.03, 0.012, PAD);             // the barrel rail
    W.box(0, 2.315, 0.11, run, 0.05, 0.20, STEEL); W.box(0, 2.28, 0.205, run - 0.06, 0.02, 0.03, 0xfff3d6);  // the hood over them, and the light under it
    for (const e of [-1, 1]) W.box(e * (run / 2 - 0.02), 1.26, 0.11, 0.04, 2.12, 0.20, STEEL);
    W.box(0, 1.60, 0.075, run - 0.1, 0.025, 0.13, STEEL); W.box(0, 1.6155, 0.075, run - 0.12, 0.006, 0.11, PAD); W.box(0, 1.625, 0.137, run - 0.1, 0.04, 0.006, STEEL);      // the handguns' ledge, its rubber and lip
    solid(0, 0.41, v0, v1, 2.3);
    yield;
    let i = 0;
    for (const q of LONG) for (let k = 0; k < q[1]; k++, i++) {
      const s = { id: "l" + i, name: q[0], gun: true }, lx = -run / 2 + (i + 0.5) * run / n, v = mid + lx * along, raw = yield* GW.model(q[0]); if (!raw) continue;
      for (const e of [-1, 1]) W.box(lx + e * 0.034, 0.98, 0.155, 0.012, 0.03, 0.05, PAD);      // its rest
      const H = KIT.seat(raw, function (t, m) { m.rotation.set(PI / 2, -PI / 2, 0, "YXZ"); }, "min"), p = at(0.19, v), P = new THREE.Group();
      H.rotation.x = -0.05; H.position.y = 0.212; P.add(H); P.position.set(p.x, 0, p.z); P.rotation.y = out; put(S, s, P, at(0.24, v), 0.95, at(0.98, v)); yield;
    }
    for (let j = 0; j < SIDE.length; j++) {
      const s = { id: "p" + j, name: SIDE[j], gun: true }, lx = -run / 2 + (j + 0.5) * run / SIDE.length, v = mid + lx * along, raw = yield* GW.model(SIDE[j]); if (!raw) continue;
      const H = KIT.seat(raw, function (t) { t.rotation.y = PI / 2; }, "min"), p = at(0.075, v), P = new THREE.Group(), z = H.userData.size || { x: 0.2 };
      H.position.y = 1.619; P.add(H); P.position.set(p.x, 0, p.z); P.rotation.y = out; for (const e of [-1, 1]) W.box(lx + e * (z.x / 2 + 0.05), 1.65, 0.07, 0.008, 0.07, 0.11, DARK);
      put(S, s, P, at(0.10, v), 1.70, at(0.94, v)); yield;
    }

    // ---- across from it, on the wall of the stairs: what one wears
    const K = R.core;
    if (K && K.v1 - K.v0 > 4) {
      const a = K.v0 + 0.75, b = Math.min(K.v1, R.back) - 1.3, N = Math.max(3, Math.min(7, Math.floor((b - a) / 0.78))), Q = pen(K.u, (a + b) / 2, inn), L = b - a + 0.5;
      Q.box(0, 1.80, 0.010, L, 0.14, 0.020, WOOD); Q.box(0, 2.02, 0.15, L, 0.025, 0.30, STEEL); for (let k = 0; k <= 4; k++) Q.box(-L / 2 + 0.04 + k * (L - 0.08) / 4, 1.95, 0.13, 0.012, 0.14, 0.26, STEEL);
      for (let k = 0; k < N; k++) {
        const v = a + (b - a) * (N > 1 ? k / (N - 1) : 0.5), swat = k % 3 === 1, p = at(K.u - 0.02, v), h = at(K.u - 0.16, v), by = at(K.u - 0.62, v);
        const vest = { id: "v" + k, kit: swat ? "swatVest" : "plateCarrier", name: swat ? "SWAT plate" : "plate carrier" }, lid = { id: "h" + k, kit: "helmet", name: "ballistic helmet" };
        own(S, vest, p, 1.45, function (B) { AK.hungCarrier(B, p.x, 1.80, p.z, inn, { loadout: swat ? "swat" : "rifleman" }); }, by); yield;
        own(S, lid, h, 2.15, function (B) { AK.helmet(B, h.x, 2.035, h.z, inn, { kind: "ballistic", variant: "swat", color: 0x1b1e24 }); }, by); yield;
      }
    }

    // ---- under the window: the bench
    {
      const v = Math.min(K ? K.v0 - 1.9 : 4, 3.9), u = R.wide - 0.40, Q = pen(u, v, out + PI), L = 2.3; Q.box(0, 0.90, 0, L, 0.05, 0.74, WOOD); Q.box(0, 0.86, 0, L - 0.06, 0.04, 0.68, DARK); Q.box(0, 0.22, 0, L - 0.1, 0.02, 0.62, STEEL);
      for (const e of [-1, 1]) for (const f of [-1, 1]) Q.box(e * (L / 2 - 0.05), 0.43, f * 0.31, 0.05, 0.86, 0.05, STEEL);
      Q.box(-0.35, 0.929, 0.03, 1.15, 0.008, 0.48, 0x2c4a3a);                              // the mat
      Q.cyl(0.42, 0.985, -0.2, 0.03, 0.03, 0.12, 0x9a7a2a, 12); Q.cyl(0.50, 0.975, -0.14, 0.024, 0.024, 0.10, 0x2a2c30, 12); Q.box(0.36, 0.935, 0.16, 0.20, 0.02, 0.14, 0xd8d4c8);      // oil, solvent, patches
      solid(u - 0.38, u + 0.38, v - L / 2, v + L / 2, 0.95); yield;
      const raw = yield* GW.model("Rifle"); if (raw) { const H = KIT.seat(raw, function (t) { t.rotation.set(0, PI / 2, PI / 2); }, null), p = at(u, v + 0.35 * along), P = new THREE.Group(); H.position.y = 0.935; H.rotation.y = 0.14; P.add(H); P.position.set(p.x, 0, p.z); P.rotation.y = out + PI; put(S, { id: "b0", name: "Rifle", gun: true }, P, p, 1.0); }
      const cans = []; for (let k = 0; k < 3; k++) { const p = at(u + 0.08, v - (0.72 + k * 0.17) * along); cans.push(p); AK.ammoCan(bin, p.x, 0.925, p.z, out, {}); } for (let k = 0; k < 7; k++) { const p = at(u, v + (-0.85 + k * 0.28)); AK.ammoCan(bin, p.x, 0.23, p.z, out, {}); }
      const c = cans[1]; S.slots.push({ id: "ammo", ammo: true, name: "ammunition", x: c.x, y: R.y + 1.05, z: c.z });
    }
    yield;
    // ---- two forms, out of everybody's way: at the corner of the stairs, and at the far end
    for (const k of [0, 1]) { if (!k && !K) continue; const p = k ? at(1.15, R.back - 0.42) : at(K.u + 0.62, K.v0 - 0.36); AK.mannequin(bin, p.x, p.z, face(0, -1), { loadout: k ? "swat" : "rifleman", helmet: { kind: "ballistic", variant: "swat", color: 0x1b1e24 } }); yield; }
    if (AK.shieldRack && CBZ.riotShield) { const p = at(K ? K.u - 1.0 : 2.4, R.back - 0.42); try { AK.shieldRack(bin, p.x, p.z, face(0, -1), 4, G); } catch (e) { console.warn("[armory] shields", e); } yield; }
    // what the kit filed by itself stands on this floor, not on the ground's
    if (CBZ.colliders) for (let k = had; k < CBZ.colliders.length; k++) { const c = CBZ.colliders[k]; if (c.rack && c.y0 == null) { c.y0 = R.y; c.y1 = R.y + 1.9; S.cols.push(c); } }
    const mine = S.cols.filter(function (c) { return CBZ.colliders.indexOf(c) < 0; }); if (CBZ.colliderAddMany) CBZ.colliderAddMany(mine); else mine.forEach(function (c) { CBZ.colliders.push(c); }); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    bin.flush(G); yield; yield* S.bank.buildSteps(G);
    for (const s of S.slots) if (taken[s.id] != null) show(S, s, false);
    built = S;
  }
  function put(S, s, P, p, y, by) { s.by = by || null; s.x = p.x; s.z = p.z; s.y = R.y + y; S.slots.push(s); S.bank.add(s, P); }
  // a thing that is a mesh of its own: it goes when it is taken
  function own(S, s, p, y, f, by) { s.by = by || null; const B = CBZ.armoryKit.bin(), H = new THREE.Group(); f(B); B.flush(H); S.group.add(H); s.mesh = H; s.x = p.x; s.z = p.z; s.y = R.y + y; S.slots.push(s); }
  function show(S, s, on) { if (s.mesh) s.mesh.visible = on; else if (s.gun) S.bank.show(s, on); }

  // whose it is to take: the President's, and theirs who work for the house
  const allowed = function () { try { const c = CBZ.presidency && CBZ.presidency.current && CBZ.presidency.current(); if (c && c.kind === "player") return true; } catch (e) {} return false; };
  function take(s) {
    if (typeof s === "string") s = built && built.slots.find(function (q) { return q.id === s; }); if (!s) return false;
    if (!built || taken[s.id] != null && !s.ammo) return false;
    if (s.ammo) { if (s.t && (CBZ.now || 0) - s.t < 1500) return false; s.t = CBZ.now || 0; if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(90); }
    else if (s.gun) { if (!CBZ.cityGiveWeapon) return false; CBZ.cityGiveWeapon(s.name); }
    else if (!CBZ.cityEquipArmor || !CBZ.cityEquipArmor(s.kit)) return false;
    if (!s.ammo) { taken[s.id] = day(); show(built, s, false); told([s.id]); }
    if (CBZ.sfx) CBZ.sfx(s.kit ? "equip" : "pickup");
    if (!allowed() && CBZ.cityCrime) CBZ.cityCrime(s.ammo ? 30 : 70, { x: s.x, z: s.z, type: "theft", instant: true });
    if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return true;
  }
  // what one of the room's players, or the crowd on its host's machine, has taken is off everybody's wall
  function told(ids) { const n = CBZ.net; if (n && n.active && n.sendEv && ids.length) n.sendEv({ e: "wharm", ids: ids }); }
  function heard(m) { for (const id of Array.isArray(m.ids) ? m.ids.slice(0, 120) : []) if (/^[lpvhb]\d+$/.test(id) && taken[id] == null) { taken[id] = day(); const s = built && built.slots.find(function (q) { return q.id === id; }); if (s) show(built, s, false); } }
  let wired = false;
  function wire() { const n = CBZ.net; if (wired || !n || !n.onEv) return; wired = true; n.onEv("wharm", heard); n.on("join", function () { if (!(n.noSim && n.noSim())) told(Object.keys(taken)); }); }
  // ---- for somebody who is not you: what hangs nearest him that nobody else reaches for (kit: a vest or a helmet), and his hand on it
  const free = function (s) { return !!s.by && taken[s.id] == null && !(s.who && s.whoT > clock()); };
  function left(kit) { let n = 0; if (built) for (const s of built.slots) if (!!s.kit === !!kit && s.by && taken[s.id] == null) n++; return n; }
  function claim(p, kit) {
    if (!built) return null; let best = null, bd = 1e9;
    for (const s of built.slots) {
      if (!s.ammo && !!s.kit === !!kit && free(s)) {
        if (built.slots.some(function (q) { return q.who && q.who !== p && q.whoT > clock() && Math.hypot(q.by.x - s.by.x, q.by.z - s.by.z) < 0.7; })) continue;      // (shoulder to shoulder, not in one another)
        const d = Math.hypot(s.by.x - p.pos.x, s.by.z - p.pos.z) + (s.id[0] === "p" ? 1.5 : 0); if (d < bd) { bd = d; best = s; }
      }
    }
    if (best) { best.who = p; best.whoT = clock() + 10; } return best;
  }
  function loot(s, p) {
    if (!built || !s || taken[s.id] != null || !p || p.dead) return false;
    taken[s.id] = day(); s.who = null; show(built, s, false); told([s.id]);
    if (s.gun) { p.armed = true; p.weapon = s.name; p.ammo = 120; p._holstered = false; if (CBZ.gunDiscipline) CBZ.gunDiscipline.trigger(p, "order"); if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p); }
    else if (CBZ.cityArmorDressPed) CBZ.cityArmorDressPed(p, (p._armorKit || []).concat([s.kit]));
    if (CBZ.sfxAt) CBZ.sfxAt(s.kit ? "equip" : "pickup", s.x, s.z, { vol: 0.5 }); return true;
  }
  const inHouse = function () { return !!(CBZ.presStorm && CBZ.presStorm.crowdOn && CBZ.presStorm.crowdOn()); };
  if (CBZ.interactions && CBZ.interactions.registerFixtures) CBZ.interactions.registerFixtures({
    id: "wh-armory", kind: "wh-armory", prio: 11, thumb: true,
    list: function (ctx, px, pz) {
      if (!built || CBZ.player.driving || Math.abs((CBZ.player.pos.y || 0) - R.y) > 1.5) return null; const o = [];
      for (const s of built.slots) if (taken[s.id] == null && Math.abs(s.x - px) < 2.4 && Math.abs(s.z - pz) < 2.4 && (!s.kit || !CBZ.cityArmorUpgrade || CBZ.cityArmorUpgrade(s.kit))) o.push(s);
      return o.length ? o : null;
    },
    reach: function () { return 2.1; }, dot: function () { return 0.55; }, name: function (s) { return s.ammo ? "Ammunition" : s.name.charAt(0).toUpperCase() + s.name.slice(1); },
    verbs: [{ id: "wh-take", slot: "e", prio: 12, label: function (s) { return s.ammo ? "Take ammo" : s.kit ? (s.kit === "helmet" ? "Put on helmet" : "Put on vest") : "Take " + s.name; }, onSelect: function (s) { take(s); } }],
  });

  let t = 0;
  CBZ.onUpdate(47.66, function (dt) {
    if ((t -= dt) > 0) return; t = 0.2;
    const P = CBZ.player && CBZ.player.pos;
    wire(); if (!R) return;
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (g.mode !== "city" || !P || !root || built && built.group.parent !== root) { if (built || making) clear(); return; }
    const d = Math.hypot(P.x - R.x, P.z - R.z);
    if (built) {
      if (d > FAR && wanted < clock()) { clear(); return; }
      const c = CBZ.camera; built.bank.look(c ? { x: c.position.x, y: c.position.y - R.y, z: c.position.z } : null, 1);
      if (d > 14 && !inHouse()) { const now = day(); for (const s of built.slots) if (taken[s.id] != null && now - taken[s.id] >= 1) { delete taken[s.id]; show(built, s, true); } }
    } else if ((d < NEAR || wanted > clock()) && !making) { making = CBZ.inPieces(build(), { name: "the White House armory", near: true, ms: function () { const P = CBZ.player && CBZ.player.pos; return !P ? 2 : Math.hypot(P.x - R.x, P.z - R.z) < 16 ? 8 : 3; } }); }
    if (making && !making.done && (d < 18 || wanted > clock()) && making.first) making.first(6, -1);      // he is at the door: before the clothes and the far cars
    if (making && making.done) { making = null; if (!built) t = 4; }              // (something it needs is not there yet: asked again)
  });
  CBZ.whArmoury = { room: room, take: take, want: function (secs) { wanted = Math.max(wanted, clock() + secs); }, claim: claim, loot: loot, left: left,
    inside: function (q) { if (!R) return false; const o = at(0, 0), a = at(1, 0), c = at(0, 1), dx = q.x - o.x, dz = q.z - o.z, u = dx * (a.x - o.x) + dz * (a.z - o.z), v = dx * (c.x - o.x) + dz * (c.z - o.z); return u > 0 && u < R.wide && v > 0.25 && v < R.back && Math.abs((q.y || 0) - R.y) < 1.4; },
    // where somebody stands who has just come in, clear of the racks
    place: function () { if (!R) return null; const p = at(1.9, Math.min(3.4, R.back / 2)); return { x: p.x, y: R.y, z: p.z }; },
    hurry: function () { if (making) making.finish(); }, state: function () { return { at: R && { x: R.x, z: R.z, y: R.y, back: R.back, wide: R.wide }, built: !!built, slots: built ? built.slots.map(function (s) { return { id: s.id, name: s.name, x: s.x, y: s.y, z: s.z, gone: taken[s.id] != null, kit: s.kit, ammo: !!s.ammo }; }) : [] }; } };
})();
