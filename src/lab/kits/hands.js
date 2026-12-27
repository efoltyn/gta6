/* lab kit "hands": people's hands, bare and gloved, empty and on every gun.
   The guns are held through the game's own door (CBZ.actorReadyPose), so a
   frame here is the hold the street shows.

   params: guns   comma list of weapon ids, one person each (or "none")
           who    comma list of sex[-skin hex][-age][-physique]: m, f-f0c39a, m-3e271b-70
           fit    tee (default) | long | an outfits.js catalog id
           glove  hex: everybody gloved in that colour
           on     body (default) | fire | sup | both: what the camera frames
           focus  whose hands (index, default 0)
           pitch  the aim up or down, radians
           shoot  a round every so many seconds, the first at 0.5 s
           lod    the hands' level of detail (0 near, 1, 2 far)
           pose   a finger pose (open, relaxed, fist, ...): the right forearm is held up to show it,
                  the palm to his left (+X), the back of the hand to his right
           door   1: a door in front of each, his right hand on its lever (the game's own touch)
           gap    metres between bodies (default 1.4)
   cams:   from the hand's own box, e.g. --cam orbit:-90:5,orbit:90:5 (a person faces +Z,
           his right hand is at -X)
   probe:  triangles in the first person's hands, and how far his palms are off the gun. */
CBZ.lab.kit("hands", {
  about: "hands on every gun, bare and gloved, on men, women, old people and children",
  files: ["src/entities/character.js", "src/entities/heritage.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/dutykit.js",
    "src/city/clothes.js", "src/city/outfits.js", "src/weapons/weapon-data.js", "src/weapons/weapon-scale.js", "src/weapons/appearances/*.js", "src/systems/actorweapons.js", "src/systems/gunhands.js", "src/systems/gunfx.js", "src/systems/verbs_pickup.js"],
  symbols: ["human", "animChar", "actorReadyPose", "gunHold"],
  params: { guns: "carbine", who: "m", fit: "tee", on: "body", gap: 1.4 },
  duration: 0.7,
  frameMin: 0.06,
  setup: function (W, P) {
    const guns = String(P.guns).split(","), who = String(P.who).split(","), n = Math.max(guns.length, who.length);
    W.people = [];
    for (let i = 0; i < n; i++) {
      const f = who[i % who.length].split("-"), id = guns[i % guns.length], c = { build: f[0] === "f" ? "f" : "m", hairStyle: f[0] === "f" ? "pony" : "short", hair: 0x2a2018,
        physique: f[3] || "average", skin: f[1] ? parseInt(f[1], 16) : f[0] === "f" ? 0xf0c39a : 0xd9a47a, age: f[2] ? +f[2] : null, stature: 1,
        torso: 0x3a4654, collar: 0x3a4654, arms: 0x3a4654, legs: 0x39414f, shoes: 0x2b2b2b, shortSleeve: P.fit === "tee" };
      const ch = CBZ.human.build(c);
      ch.group.position.set((i - (n - 1) / 2) * +P.gap, 0, 0);
      W.scene.add(ch.group);
      if (P.fit !== "tee" && P.fit !== "long") CBZ.human.dress(ch, P.fit);
      if (P.glove && CBZ.charGloves) CBZ.charGloves(ch, parseInt(P.glove, 16));
      if (P.door) {
        const steel = new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }), put = function (geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(ch.group.position.x + x, y, z); W.scene.add(m); return m; };
        put(new THREE.BoxGeometry(0.95, 2.05, 0.045), new THREE.MeshLambertMaterial({ color: 0x6b4a32 }), 0.22, 1.025, 0.66);
        put(new THREE.CylinderGeometry(0.0105, 0.0105, 0.13, 14), steel, -0.14, 1.03, 0.585).rotation.z = Math.PI / 2;
        put(new THREE.CylinderGeometry(0.009, 0.009, 0.055, 12), steel, -0.20, 1.03, 0.612).rotation.x = Math.PI / 2;
        put(new THREE.CylinderGeometry(0.026, 0.026, 0.008, 20), steel, -0.20, 1.03, 0.635).rotation.x = Math.PI / 2;
      }
      W.people.push({ ch: ch, gun: id, actor: { char: ch, group: ch.group, pos: ch.group.position, armed: id !== "none", weapon: id, hp: 100, maxHp: 100 } });
    }
    let next = 0.5, from = new THREE.Vector3(), to = new THREE.Vector3(0, 1.4, 60);
    // (the game's order: a body is posed, then a hand is put on what it touches, 91.6)
    CBZ.onUpdate(60, function (dt) {
      const now = +P.shoot && W.t() >= next;
      if (now) next += +P.shoot;
      for (const p of W.people) {
        CBZ.animChar(p.ch, 0, dt);
        if (P.pose) {
          const ra = p.ch.parts.ra; ra.rotation.set(-0.35, 0, -0.12); ra.userData.low.rotation.set(-2.15, 0, 0);
          p.ch.setHandPose("r", P.pose);
        }
        if (p.gun !== "none") {
          CBZ.actorReadyPose(p.actor);
          if (+P.pitch && CBZ.gunHold && CBZ.gunHold.pitchNpc) CBZ.gunHold.pitchNpc(p.ch, p.actor._weaponProp, +P.pitch);
          if (now) { CBZ.actorMuzzle(p.actor, from); to.x = from.x; CBZ.tracer(from, to, { shooter: p.actor, weapon: p.gun, muzzleScale: 0.9 }); }
        }
        if (P.door) CBZ.verbs.touch(p.actor, { point: { x: p.ch.group.position.x - 0.13, y: 1.03, z: 0.585 }, normal: { x: 0, y: 0, z: -1 }, axis: { x: 1, y: 0, z: 0 }, kind: "handle", sustain: true, key: "door", step: false, arm: "r" });
        if (P.lod != null && p.ch.setHandLod) p.ch.setHandLod(+P.lod);
      }
    });
  },
  frame: function (W) {
    const P = W.P || {}, p = W.people[+P.focus || 0], R = p.ch.parts.ra.userData.cap, L = p.ch.parts.la.userData.cap;
    if (P.on === "fire") return [R];
    if (P.on === "sup") return [L];
    if (P.on === "both") return [R, L];
    if (!W.boxes) W.boxes = W.people.map(function (q) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.5), new THREE.MeshBasicMaterial());
      b.position.set(q.ch.group.position.x, 1.3, 0.2); b.visible = false; W.scene.add(b); return b;
    });
    return P.focus != null ? [W.boxes[+P.focus]] : W.boxes;
  },
  probe: function (W) {
    const p = W.people[0], cap = p.ch.parts.ra.userData.cap, g = cap.geometry, C = p.actor._weaponProp && p.actor._weaponProp.userData._ready;
    const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    // (where to point an at: cam to see each of them: right hand/left hand)
    const at = (W.people || []).map(function (q) {
      return ["ra", "la"].map(function (k) { return q.ch.parts[k].userData.cap.localToWorld(new THREE.Vector3(0, 0, -0.09)).toArray().map(function (v) { return v.toFixed(2); }).join(","); }).join("/");
    }).join(" ");
    return { ok: true, summary: "hands at " + at + "; " + W.people.length + " people; a hand is " + Math.round(tris) + " triangles" + (C ? "; support palm " + ((C.supGap || 0) * 1000).toFixed(0) + " mm off" : "") };
  },
});
