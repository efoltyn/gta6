/* lab kit "carry": a person holding each thing, and the things by themselves.

   things  a comma list of the ids below (a person holding it), worn_<kind> (on him), arm_<name> (a club or a blade in his fist),
           item_<kind> (any item of the game), m_<model> for a thing on its own
   act     stand | walk | run (the bodies really move) | take: it lies before him (away, yaw, on = how high), he
           takes it up at `up` and sets it down at `down` s | off: at `up` s it comes off his back into his hand (to) | fall, hit, draw: at `up` s he goes over (going at `speed`),
           is struck, takes aim | give: at `up` s he gives it to somebody who stands before him (apart: metres)
   from, till   when he has the telephone out (phoneear, phoneread, phonefilm, phonewide, phonelamp)
   eyes    with take: the first of them is the player, in first person (W.eyes(i, pitch) looks out of a man's head)
   gap     metres between them; phys, sex, outfit: whose hands
   probe   for each: the handle's middle to the middle of the closed fist (cm), how plumb it hangs (deg), the nearest it
           comes to the body (cm), its triangles */
(function () {
  const MODELS = {
    briefcase: ["briefcase"], hardcase: ["stashcase"], hardopen: ["stashcase", { open: true }], attache: ["stashcase", { metal: 1, W: 0.33, L: 0.45, HB: 0.085, HL: 0.045 }], suitcase: ["suitcase"], suitup: ["suitcase", { up: 1, h: 0.72, hex: 0x8a2f2f }],
    duffel: ["duffel"], duffelup: ["duffel", { up: 1, fill: 1, hex: 0x3a4030 }], duffelflat: ["duffel", { fill: 0.1 }], medbag: ["medbag"], toolbag: ["toolbag"], backpack: ["backpack"], backpackflat: ["backpack", { fill: 0.15, hex: 0x7a2f2f }], backbare: ["backpack", { bare: 1, hex: 0x26292d }],
    cardbox: ["cardbox"], cardopen: ["cardbox", { open: 1, seed: 3 }], cardsmall: ["cardbox", { w: 0.28, d: 0.20, h: 0.16, seed: 4 }], crate: ["crate"], cratebottles: ["crate", { fill: "bottles", seed: 2 }], parcel: ["parcel"], parceloop: ["parcel", { loop: 1, w: 0.26, d: 0.12, h: 0.19 }],
    paperbag: ["paperbag"], boutique: ["paperbag", { brand: 1 }], grocer: ["paperbag", { grocer: 1 }], plasticbag: ["plasticbag"], handbag: ["handbag"], handbagdown: ["handbag", { up: false, hex: 0x23242a }], clipboard: ["clipboard"], notebook: ["notebook"], photo: ["photo"], portrait: ["portrait"],
    beer: ["beer"], wine: ["wine"], whisky: ["whisky"], mug: ["mug"], tray: ["tray"], meal: ["tray", { fill: "meal" }], phone: ["phone"], phoneback: ["phone", { hand: 1 }], bullhorn: ["bullhorn"], fishrod: ["fishrod"], pen: ["pen"],
    gascan: ["gascan"], guitarcase: ["guitarcase"], guitaropen: ["guitarcase", { open: true }], aguitar: ["aguitar"], umbrella: ["umbrella", { hex: 0x6a1f26 }], toolbox: ["toolbox"], coffeecup: ["coffeecup"], waterbottle: ["waterbottle"], moneybag: ["moneybag"], firstaid: ["firstaid"], medkit: ["medkit"],
  };
  /* who holds what: his outfit, the thing's kind and options, how (else as the thing itself says) */
  const C = (o, kind, opts, how, x) => Object.assign({ o, kind, opts, how }, x);
  const HELD = {
    case: C("exec_suit", "stashcase", { metal: 1, W: 0.33, L: 0.45, HB: 0.085, HL: 0.045 }), briefcase: C("exec_navy", "briefcase", null, null, { side: "l" }), jobbag: C("hoodie", "toolbag"), parcel: C("street", "parcel"), parceloop: C("street", "parcel", { loop: 1, w: 0.26, d: 0.12, h: 0.2 }),
    handbag: C("sundress", "handbag", null, null, { s: "f" }), notebook: C("police", "notebook"), photo: C("blouse", "photo", null, null, { s: "f", side: "r" }), portrait: C("blouse", "portrait", null, null, { s: "f" }),
    // (the robbers' own bag, as full as the number says: on its strap, by its handles)
    mbag0: C("hoodie", "moneybag", { fill: 0, worn: "slung" }), mbag5: C("hoodie", "moneybag", { fill: 0.52, worn: "slung" }), mbag1: C("hoodie", "moneybag", { fill: 1, worn: "slung" }), mbagh0: C("hoodie", "moneybag", { fill: 0, worn: "hung" }, "hang"), mbagh5: C("hoodie", "moneybag", { fill: 0.52, worn: "hung" }, "hang"), mbagh1: C("hoodie", "moneybag", { fill: 1, worn: "hung" }, "hang"),
    duffel: C("hoodie", "moneybag", { fill: 0.76, worn: "slung" }), dufhang: C("hoodie", "duffel", { up: 1 }), dufsling: C("hoodie", "duffel", { bare: 1 }, "sling"), sack: C("puffer", "banksack"), crate: C("farmer", "crate"), carton: C("coveralls", "cardbox"), cardsmall: C("street", "cardbox", { w: 0.28, d: 0.20, h: 0.16, seed: 4 }), cratesh: C("farmer", "crate", { fill: "none", w: 0.4, d: 0.28, h: 0.24, kg: 6 }, "shoulder", { side: "r" }),
    tray: C("waiter", "tray", null, null, { side: "r" }), meal: C("street", "tray", { fill: "meal" }), beer: C("denim_jacket", "beer", null, null, { side: "r" }), wine: C("blouse", "wine", null, null, { s: "f" }), mug: C("coveralls", "mug", null, null, { side: "r" }), coffee: C("exec_navy", "coffeecup", null, null, { side: "r" }), can: C("street", "sodacan", null, null, { side: "r" }),
    suitcase: C("street", "suitcase", null, null, { side: "r" }), suitpull: C("blouse", "suitcase", { h: 0.72, up: 1, hex: 0x8a2f2f }, "pull", { s: "f", side: "r" }), shopping: C("sundress", "paperbag", { brand: 1 }, null, { s: "f", side: "r" }), plastic: C("street", "plasticbag"), grocer: C("street", "paperbag", { grocer: 1 }, null, { s: "f" }), gascan: C("coveralls", "gascan"), toolbox: C("coveralls", "toolbox"),
    ammobox: C("street", "crate", { w: 0.52, d: 0.38, h: 0.30, hex: 0x5b5d3c, fill: "lid", kg: 16 }),
    backpack: C("street", "backpack"), clipboard: C("exec_navy", "clipboard"), bullhorn: C("denim_jacket", "bullhorn", null, null, { side: "r" }), rod: C("fisherman", "fishrod", null, null, { side: "r" }), card: C("street", "keycard", null, null, { side: "r" }), torch: C("police", "flashlight", null, null, { side: "r" }), medkit: C("ems", "medkit"),
    // (asked for on every step: a telephone; a pose with a thing in it)
    phoneear: { o: "street", s: "f", ask: ["ear"] }, phonecall: { o: "exec_navy", ask: ["ear"] }, phoneread: { o: "street", ask: ["read"] }, phonefilm: { o: "denim_jacket", ask: ["film"] }, phonewide: { o: "blouse", s: "f", ask: ["film", { both: true }] }, phonelamp: { o: "street", ask: ["lamp"] },
    guitarcase: C("denim_jacket", "guitarcase", null, null, { side: "r" }), guitar: C("denim_jacket", "aguitar", null, "play", { side: "r" }), eguitar: C("hoodie", "eguitar", null, "play", { side: "r" }),
    umbrella: { o: "blouse", s: "f", ask: ["umbrella", 0x6a1f26] }, brolly: { o: "exec_navy", ask: ["umbrella", 0x1d2026] },
    smoke: { o: "denim_jacket", pose: "smoke" },
    // (a protest's: city/president_public.js makes them, the pose seats them)
    placard: { o: "street", s: "f", pose: "pubPlacard", prop: "sign" }, flag: { o: "street", pose: "pubFlag", prop: "flag" }, flaglow: { o: "street", pose: "pubFlagCarry", prop: "flag" }, horn: { o: "denim_jacket", pose: "pubBullhorn", prop: "bullhorn" },
    // (what the player holds to use: act=use, he uses it at `up` and lets go at `down`)
    frag: { o: "hoodie", use: "grenade" }, smokecan: { o: "hoodie", use: "smoke" }, c4: { o: "hoodie", use: "c4" }, mine: { o: "hoodie", use: "mine" }, detonator: { o: "hoodie", use: "detonator" }, gauze: { o: "hoodie", use: "bandage" },
  };
  // things other files make: car parts, a drum (box: its size, x y z; hold: as the caller gives it)
  const ink = (h) => (CBZ.cmat ? CBZ.cmat(h) : new THREE.MeshLambertMaterial({ color: h }));
  const block = (L) => { const G = new THREE.Group(); for (const [w, h, d, c, x, y, z] of L) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ink(c)); m.position.set(x || 0, y || 0, z || 0); G.add(m); } return G; };
  const disc = (L) => { const G = new THREE.Group(); for (const [r, h, c, y] of L) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), ink(c)); m.position.y = y || 0; G.add(m); } return G; };
  const PROP = {
    sign: () => { const G = block([[0.03, 1.35, 0.018, 0xc7a067, 0, 0.425, 0], [0.72, 0.50, 0.012, 0xf2ead8, 0, 0.84, 0.026]]); G.position.set(0, 1.23, 0.34); return G; },
    flag: () => { const G = new THREE.Group(), s = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.3, 6), ink(0x3a3a3a)), c = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.95), new THREE.MeshLambertMaterial({ color: 0x6e2b33, side: THREE.DoubleSide })); s.position.y = 0.75; c.position.set(-0.71, 1.4, 0); G.add(s, c); return G; },
    bullhorn: null,
  };
  const MADE = {
    part: ["coveralls", () => { const G = disc([[0.32, 0.21, 0x17181a], [0.205, 0.215, 0x9aa0a6]]), U = new THREE.Group(); G.rotation.z = Math.PI / 2; U.add(G); return U; }, "arms", { kg: 19, box: [0.21, 0.64, 0.64], mid: [0, 0, 0], disc: 1 }],
    door: ["coveralls", () => block([[0.10, 0.62, 1.06, 0x7a2f2f, 0, -0.2], [0.05, 0.44, 0.05, 0x7a2f2f, 0, 0.33, -0.5], [0.05, 0.05, 0.86, 0x7a2f2f, 0, 0.54, -0.1], [0.012, 0.42, 0.84, 0x8fa3ad, 0, 0.32, -0.1]]), "sheet", { kg: 22, box: [0.10, 1.08, 1.06], mid: [0, 0.03, 0] }],
    hood: ["coveralls", () => block([[1.38, 0.05, 1.02, 0x2f4a63, 0, 0, 0]]), "sheet", { kg: 16, box: [1.38, 0.05, 1.02], mid: [0, 0, 0] }],
    bumper: ["coveralls", () => block([[1.66, 0.22, 0.12, 0x2f4a63, 0, 0, 0], [0.12, 0.22, 0.30, 0x2f4a63, -0.77, 0, -0.12], [0.12, 0.22, 0.30, 0x2f4a63, 0.77, 0, -0.12]]), "shoulder", { kg: 8, box: [1.66, 0.22, 0.36], mid: [0, 0, -0.10] }],
    drum: ["farmer", () => disc([[0.195, 0.36, 0x2f5a8c, 0.18], [0.203, 0.022, 0x244669, 0.02], [0.203, 0.022, 0x244669, 0.24], [0.203, 0.022, 0x244669, 0.355]]), "arms", { kg: 24, box: [0.40, 0.37, 0.40], disc: 1 }],
  };
  /* HIS OWN EYES: fpsmode.js's hands and arms (its rest pose, its scale), under the lab's camera at this man's eyes. */
  let LENS = null; const HK = 1.9;
  function eyes(r, pitch) {
    const F = CBZ.fpHands, cam = CBZ.camera, ch = r.ch; CBZ.playerChar = ch;
    if (!LENS) { const M = (c) => { const m = new THREE.MeshLambertMaterial({ color: c }); m.transparent = true; return m; }, skin = M(0xd6a57e), fore = M(0x3a4048), up = M(0x3a4048), g = new THREE.Group(); LENS = { g, skin, fore, up, hand: [F.makeHand(1, "relaxed", skin), F.makeHand(-1, "relaxed", skin)], arm: [F.makeArm({ fore, upper: up }, 1), F.makeArm({ fore, upper: up }, -1)], T: [{}, {}] }; g.add(...LENS.hand, ...LENS.arm); for (const A of LENS.arm) A.userData.order = 1000; g.traverse((o) => { o.frustumCulled = false; if (!o.isGroup) o.renderOrder = 1000; }); const dc = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(9), 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, transparent: true })); dc.frustumCulled = false; dc.renderOrder = 999; dc.onBeforeRender = (R) => R.clearDepth(); g.add(dc); cam.add(g); }
    const L = LENS, p = ch.group.position, y = ch.group.rotation.y, eye = F.bodyShoulder(1, ch), B = CBZ.carry.measure(ch), ey = p.y + B.sh - eye[1] - CBZ.verbs.fpDip(), a = [p.x + Math.sin(y) * eye[2], ey, p.z + Math.cos(y) * eye[2]], b = [a[0] + Math.sin(y) * Math.cos(pitch), a[1] + Math.sin(pitch), a[2] + Math.cos(y) * Math.cos(pitch)];
    cam.position.set(a[0], a[1], a[2]); cam.lookAt(b[0], b[1], b[2]); cam.updateMatrixWorld(true); cam.fov = 75; ch.group.visible = false; L.g.visible = true; L.g.position.set(0.12, -0.30, -0.66); L.g.rotation.set(0, 0, 0); L.g.updateMatrix();
    const d = F.dressOf(ch, { skin: 0xd6a57e, sleeve: 0x3a4048 }), Z = HK * F.bodyHandK(ch), T = L.T; L.skin.color.setHex(d.hand); L.fore.color.setHex(d.fore); L.up.color.setHex(d.upper);
    Object.assign(T[0], { x: 0.26, y: -0.26, z: 0.04, roll: 0.95, bend: -0.2, vis: true, curl: "relaxed", hook: 0, handW: 0 }); Object.assign(T[1], { x: -0.30, y: -0.60, z: 0.10, roll: 0.95, bend: -0.2, vis: false, curl: "relaxed", hook: 0, handW: 0 }); L.hand.forEach((h) => h.scale.setScalar(Z));
    const pk = CBZ.verbs.fpPickup(L.g, T, L.hand[0], L.hand[1], false); if (!pk) { CBZ.carry.fp(L.g, T, L.hand[0], L.hand[1], null, null); CBZ.heldItem.fpHold(L.g, T, L.hand[0], L.hand[1]); }
    const inv = new THREE.Matrix4().copy(L.g.matrix).invert(), W = new THREE.Vector3(), E = new THREE.Vector3(), S = new THREE.Vector3(), A = new THREE.Vector3();
    for (let i = 0; i < 2; i++) {
      const t = T[i], sd = i ? -1 : 1, h = L.hand[i], sh = F.bodyShoulder(sd, ch), len = F.bodyArmLens(HK, ch, sd); h.visible = L.arm[i].visible = t.vis; if (!t.vis) continue;
      F.setPose(h, t.curl); F.wearBody(h); W.set(t.x, t.y, t.z); S.set(sh[0] * HK, sh[1] * HK, sh[2] * HK).applyMatrix4(inv); const e = F.math.solveElbow(S.toArray(), W.toArray(), [sd * 0.45, -1, 0.15], len[0], len[1]); E.fromArray(e); A.subVectors(W, E);
      F.orientAlong(sd, A, t.roll, t.bend, h.quaternion); if (t.handW > 0) h.quaternion.slerp(t.handQ, t.handW); h.position.copy(W); F.poseArm(L.arm[i], W, E, S, h.quaternion, HK, d.sleeved);
    }
    return "at:" + a.map((v) => v.toFixed(4)) + ":" + b.map((v) => v.toFixed(4));
  }
  function eyesOff(r) { if (LENS) LENS.g.visible = false; if (r.ch) r.ch.group.visible = true; CBZ.camera.fov = 50; }
  // the player with one of these to use, before him a wall (wall: how far) or the ground
  function use(W, ch, kind, P) {
    CBZ.game = Object.assign(CBZ.game || {}, { mode: "city", state: "playing" }); CBZ.playerChar = ch; CBZ.player = { isPlayer: true, pos: ch.group.position, vel: { vx: 0, vz: 0 } }; CBZ.modeHas = () => true; CBZ.economyMode = () => true; if (P.eyes) CBZ.fps = Object.assign(CBZ.fps || {}, { active: true });
    CBZ.cityC4Count = () => 2; CBZ.cityMineCount = () => 2; CBZ.cityMinePlanted = () => 0; CBZ.cityMineMaxPlanted = () => 4; CBZ.cityC4Planted = () => (kind === "detonator" ? 1 : 0); CBZ.cityGrenadeCount = () => 3; CBZ.citySmokeCount = () => 3; CBZ.citySmokeColour = () => "red"; let wrap = -1; CBZ.vitals = { bandages: () => 2, bandaging: () => wrap, bandage: () => { wrap = 0; }, cancelBandage: () => { wrap = -1; } };
    CBZ.cityC4Throw = CBZ.cityMineThrow = CBZ.cityThrowFromInventory = () => true; CBZ.cityC4Detonate = () => 0; const put = (pl) => { const m = CBZ.heldItem.thing(kind); m.position.set(pl.pos.x, pl.pos.y, pl.pos.z); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(pl.normal.x, pl.normal.y, pl.normal.z)); W.scene.add(m); return true; }; CBZ.cityC4PlantAt = CBZ.cityMinePlantAt = put;
    const d = +P.wall || 0; if (d) { const m = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 0.2), new THREE.MeshLambertMaterial({ color: 0x9a948a })); m.position.set(ch.group.position.x, 1.3, d + 0.1); W.scene.add(m); const c = { minX: m.position.x - 1.2, maxX: m.position.x + 1.2, minZ: d, maxZ: d + 0.2, y0: 0, y1: 2.6 }; CBZ.queryCollidersNear = (x, z, r, out) => { out.length = 0; out.push(c); return out; }; }
    const i = CBZ.always.findIndex((e) => e.order === 51.9), e = CBZ.always.splice(i, 1)[0];             // (his eyes are not the lab's: below)
    W.use = { kind, ch, n: 0, tick: e.fn }; e.fn(0); CBZ.heldItem.select(kind);
  }
  const SK = [0xd4a07a, 0xe8b996, 0x9a6648, 0xf3d2bd, 0x7a4c34];
  const _v = new THREE.Vector3(), _g = new THREE.Vector3();
  CBZ.lab.kit("carry", {
    about: "a person holding each thing anybody in the game can hold, and the things themselves",
    files: ["src/entities/character.js", "src/entities/gait.js", "src/entities/heritage.js", "src/systems/fphands.js", "src/entities/poses.js", "src/entities/carry.js", "src/entities/footwear.js", "src/entities/headwear.js", "src/entities/eyewear.js",
      "src/entities/dutykit.js", "src/entities/wornkit.js", "src/city/clothes.js", "src/city/outfits.js", "src/city/itemicons.js", "src/city/itemassets.js", "src/city/carryitems.js", "src/entities/meleeposes.js", "src/systems/verbs_strike.js", "src/systems/verbs_pickup.js", "src/weapons/munitions.js", "src/weapons/appearances/c4.js", "src/weapons/appearances/grenade.js", "src/systems/helditem_model.js", "src/systems/helditems.js",
      "src/weapons/weapon-data.js", "src/weapons/weapon-scale.js", "src/weapons/appearances/shank.js", "src/weapons/appearances/handtools.js", "src/systems/actorweapons.js", "src/systems/gunhands.js"],
    symbols: ["human", "animChar", "carry", "cityOutfitCatalog", "cityApplyClothes", "charPoses", "charArmTo", "itemAssetBaked", "wornKit", "fpHands", "verbs", "debris", "meleePoses"],
    params: { things: "m_briefcase", act: "stand", gap: 3 },
    duration: 1.2,
    setup: function (W, P) {
      W.rigs = []; W.takes = []; if (CBZ.playerChar) CBZ.playerChar.group.removeFromParent();      // (the convict entities/player.js brings along)
      String(P.things).split(",").forEach(function (id, i) {
        const x = i * (+P.gap || 3);
        if (id.slice(0, 2) === "m_") {
          const M = MODELS[id.slice(2)] || [id.slice(2)]; let o = null, err = null; try { o = CBZ.itemAssetBaked(null, null, null, Object.assign({ kind: M[0] }, M[1])); } catch (e) { err = String(e && e.stack || e); }
          if (!o) { W.rigs.push({ id, obj: new THREE.Group(), err: err || "no model" }); return; } o.position.set(x, 0, 0); if (o.geometry.boundingBox) o.position.y = -o.geometry.boundingBox.min.y; W.scene.add(o); W.rigs.push({ id, obj: o, err });
          return;
        }
        const K = MADE[id], t = HELD[id] || (K && { o: K[0], make: K[1], how: K[2], hold: K[3] }) || (id.slice(0, 5) === "worn_" ? { o: { medbag: "ems", satchel: "mailman", handbag: "blouse", airtank: "firefighter" }[id.slice(5)] || "street", s: id === "worn_handbag" ? "f" : "m", worn: id.slice(5) } : id.slice(0, 4) === "arm_" ? { o: "hoodie", arm: id.slice(4) } : id.slice(0, 5) === "item_" ? { o: "hoodie", kind: id.slice(5) } : null); if (!t) return; const sex = P.sex || t.s || "m";
        const ch = CBZ.human.build({ build: sex, physique: P.phys || "average", skin: SK[i % SK.length], hair: [0x1a1410, 0x3a2418, 0x0e0c0a, 0x6a4a2a][i % 4], longHair: sex === "f", hairStyle: sex === "f" ? "bob" : "short", age: 32 });
        ch.group.position.set(x, 0, 0); W.scene.add(ch.group); CBZ.human.dress(ch, P.outfit || t.o); CBZ.animChar(ch, 0, 1 / 60);
        let obj = null, err = null, H = null, to = null;
        try {
          if (t.use) { if (P.act === "use") use(W, ch, t.use, P); else { obj = CBZ.heldItem.thing(t.use === "smoke" ? "smoke:red" : t.use); H = CBZ.carry(ch, obj, { side: "r", keep: true, now: true }); if (!H) err = "not held"; } }
          else if (t.pose) { ch._pubPh = 0; if (t.prop) { if (PROP[t.prop]) { obj = PROP[t.prop](); ch.group.add(obj); } else CBZ.carry(ch, obj = CBZ.carry.model(t.prop), { side: "r", now: true }); ch._pubProp = obj; ch._pubPropKind = t.prop; ch._pubPh = 1.3; } CBZ.setCharPose(ch, t.pose); } else if (t.ask) { /* (below) */ }
          else if (t.arm) { const a = { char: ch, group: ch.group, pos: ch.group.position, armed: true, weapon: t.arm }; ch.arms = a; CBZ.syncActorWeapon(a); obj = a._weaponProp; }
          else if (t.worn) CBZ.wornKit.wear(ch, t.worn, t.worn === "handbag" ? 0x5a2f2a : 0x38424e);
          else { obj = t.make ? t.make() : CBZ.itemAssetBaked(null, null, null, Object.assign({ kind: t.kind }, t.opts)); const t0 = performance.now(), o = { how: P.how || t.how || undefined, side: P.side || t.side || undefined, hold: t.hold, now: P.now !== 0 };
            if (P.act === "take") { const b = new THREE.Box3().setFromObject(obj), y = (+P.on || 0) - b.min.y; obj.position.set(x + (+P.dx || 0), y, P.away != null ? +P.away : 0.85); obj.rotation.y = P.yaw != null ? +P.yaw : 0.35; W.scene.add(obj); W.takes.push({ r: W.rigs.length, ch, obj, o, y: +P.on || 0 }); if (+P.on > 0.1) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.05, 0.6), new THREE.MeshLambertMaterial({ color: 0x6b5a48 })); m.position.set(x, +P.on - 0.025, obj.position.z + 0.10); W.scene.add(m); } }
            else H = CBZ.carry(ch, obj, o); if (H && P.act === "give") { const f = sex === "m", b = CBZ.human.build({ build: f ? "f" : "m", physique: "average", skin: SK[(i + 1) % SK.length], hair: 0x3a2418, longHair: f, hairStyle: f ? "bob" : "short", age: 30 }); b.group.position.set(x, 0, +P.apart || 1.7); b.group.rotation.y = Math.PI; W.scene.add(b.group); CBZ.human.dress(b, f ? "blouse" : "exec_navy"); CBZ.animChar(b, 0, 1 / 60); to = b; }
            if (H && P.open) CBZ.carry.open(ch, obj, 1); W.ms = (W.ms || 0) + performance.now() - t0; if (!H && P.act !== "take") err = "not held"; }
        } catch (e) { err = String(e && e.stack || e); }
        W.rigs.push({ id, ch, obj, H, err, to, how: t.how || undefined, ask: t.ask || null });
      });
      const v = P.speed != null ? +P.speed : P.act === "walk" ? 1.35 : P.act === "run" ? 4.4 : 0; W.speed = v; const falls = { fall: 1, hit: 1, draw: 1 }[P.act];
      W.eyes = (i, pitch) => eyes(W.rigs[i], pitch || 0); W.eyesOff = (i) => eyesOff(W.rigs[i]);
      const V = CBZ.verbs, t1 = +P.up || 0.2, t2 = +P.down || 2.4; let t = 0;
      // (before the takes and the hand-overs, as in the game: systems/verbs_pickup.js, entities/carry.js)
      CBZ.onUpdate(34, (dt) => {
        t += dt;
        for (const r of W.rigs) if (r.ch && r.ch.arms) CBZ.syncActorWeapon(r.ch.arms);
        for (const r of W.rigs) if (r.ch) { const s = (W.gone && P.act === "fall" ? 0 : v) * CBZ.gait.loadMul(r.ch), q = r.ask; if (q && t >= (+P.from || 0) && !(t >= +P.till)) { const rain = q[0] === "umbrella"; r.obj = rain ? CBZ.carry.umbrella(r.ch, q[1]) : CBZ.carry.phone(r.ch, P.how || q[0], Object.assign({ side: P.side }, q[1])); r.H = rain ? r.ch._brolly && r.ch._brolly.H : r.ch._phone && r.ch._phone.H; if (!r.obj) r.err = "no phone"; } r.ch.group.position.z += s * dt; CBZ.animChar(r.ch, s, dt); if (P.tip && r.H && t > (+P.from || 0.4)) CBZ.carry.sway(r.ch, r.obj, { pitch: -P.tip * Math.min(1, (t - (+P.from || 0.4)) / 0.4), y: 0.1 * P.tip }, !!P.eyes); }
        if (P.act === "give") { for (const r of W.rigs) if (r.to) { CBZ.animChar(r.to, 0, dt); if (!r.gives && t >= t1) { r.gives = 1; CBZ.carry.give({ char: r.ch, pos: r.ch.group.position }, { char: r.to, pos: r.to.group.position }, r.obj, { how: r.how, onTaken: (H) => { r.got = t; if (!H) r.err = "not taken"; } }); } } }
        if (P.act === "off" && !W.gone && t >= t1) { W.gone = 1; for (const r of W.rigs) if (r.H) CBZ.carry.as(r.ch, r.obj, P.to || "hang", { side: P.side }); }
        if (falls && !W.gone && t >= t1) { W.gone = 1; for (const r of W.rigs) if (r.ch) { if (P.act === "draw") r.ch.aimingPose = true; else if (P.act === "hit") V.react({ ch: r.ch, pos: r.ch.group.position, group: r.ch.group }, { zone: "head", kind: "hook", power: 0.8, stagger: true, dir: { x: 0.3, z: -1 } }); else CBZ.meleePoses.startFall(r.ch, { variant: P.variant || "back", ko: true, hold: true }); } }
        if (W.use) { const u = W.use, a = +P.up || 0.5, b = +P.down || 1.1; if (u.n === 0 && t >= a) { u.n = 1; CBZ.heldItem.use(true); } if (u.n === 1 && t >= b) { u.n = 2; CBZ.heldItem.use(false); }
          const p = u.ch.group.position, look = CBZ.camera, was = [look.position.clone(), look.quaternion.clone()]; look.position.set(p.x - 0.12, 1.62, p.z); look.lookAt(p.x - 0.12, +P.at || 1.35, +P.wall || 1); look.updateMatrixWorld(true); u.tick(dt); look.position.copy(was[0]); look.quaternion.copy(was[1]); look.updateMatrixWorld(true); }
        if (!W.takes.length) return;
        // taken up from where it lies, held, set down again there
        for (const q of W.takes) { const a = q.a || (q.a = P.eyes ? (CBZ.player = { isPlayer: true, pos: q.ch.group.position, speed: 0 }) : { ch: q.ch, pos: q.ch.group.position }); if (P.eyes) { CBZ.playerChar = q.ch; CBZ.fpsActive = () => true; }
          if (!q.up && t >= t1) { q.up = 1; V.pickup(a, q.obj, { carry: q.o, onTaken: () => { q.got = t; } }); }
          if (q.up && !q.dn && t >= t2) { q.dn = 1; V.putDown(a, q.obj, { x: q.obj.userData.x0 || q.ch.group.position.x + 0.05, y: q.y, z: q.ch.group.position.z + (P.away != null ? +P.away : 0.62), yaw: P.yaw != null ? +P.yaw : 0.35, root: W.scene }, { carry: true, onPlaced: () => { q.set = t; } }); } }
        for (const q of W.takes) { const p = V.pickupOf(q.a); if (p && p.C) q.last = p; }
      });
    },
    probe: function (W) {
      const bad = W.rigs.filter((r) => r.err), far = [];
      // how far the handle is from the middle of the closed fist; how far a wrist is bent
      for (const r of W.rigs) if (r.H) { const c = r.ch, a = []; for (const k of ["la", "ra"]) { const A = r.H.on[k]; if (!A) continue; const cap = c.parts[k].userData.cap; if (A.hang) { CBZ.fpHands.contactOf(A.pose, _g); cap.updateWorldMatrix(true, false); _g.x *= cap.userData.side < 0 ? -1 : 1; _g.applyMatrix4(cap.matrixWorld); r.obj.updateWorldMatrix(true, false); _v.fromArray(r.H.live.G).applyMatrix4(r.obj.matrixWorld); a.push("grip " + (_v.distanceTo(_g) * 100).toFixed(1) + "cm"); } else if (A.bend != null) a.push(k + " " + Math.round(A.bend * 57.3)); } far.push(r.id + " " + a.join(" ")); }
      const tris = W.rigs.map((r) => r.obj && r.obj.geometry ? r.id.slice(2) + " " + r.obj.geometry.attributes.position.count / 3 : "").filter(Boolean);
      return { ok: !bad.length, summary: W.rigs.length + " things; " + (far.length ? "solved in " + (W.ms || 0).toFixed(1) + " ms; " + far.join(", ") : "") + (tris.length ? "; triangles " + tris.join(", ") : "") + bad.map((r) => " | " + r.id + ": " + r.err.slice(0, 300)).join("") };
    },
  });
})();
