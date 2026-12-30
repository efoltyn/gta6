/* lab kit "taser": the shock, the ride, and the gun that comes out after it.

   An officer with a pistol on the belt draws his taser on a man (or on you), the
   man locks and goes over like a plank, rides the cycle on the floor, goes loose,
   and gets up; the officer puts the taser back and draws the pistol, holds it on
   him, and puts that back too.

   params: who   npc (default) | player     who is shot
           from  front | back | side        which way the shot comes
           run   m/s he is running at when it lands (npc)
           gun   the pistol the officer carries
           then  s after the shot the pistol comes out (0: never)
   probe:  the lowest his knees fold on the way down (a taser does not fold them),
           and the officer's gun hand: how far the pistol's grip is from the palm. */
const THREE = window.THREE;
CBZ.lab.kit("taser", {
  about: "an officer tases a man (npc or you), then draws his pistol on him: the lock, the topple, the ride, the get-up, and both guns in the right hands",
  uses: ["person", "gun", "player"],
  files: ["src/entities/character.js", "src/entities/spine.js", "src/entities/gait.js", "src/entities/heritage.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/headwear.js",
    "src/entities/moves.js", "src/systems/facial.js", "src/city/clothes.js", "src/city/outfits.js", "src/entities/dutykit.js", "src/entities/officerbody.js", "src/entities/handcuffs.js",
    "src/systems/grapple.js", "src/systems/verbs.js", "src/entities/verbposes.js", "src/entities/meleeposes.js", "src/systems/verbs_strike.js", "src/systems/bodyfall.js", "src/systems/reactions.js",
    "src/systems/arrest.js", "src/systems/taserfx.js", "src/systems/vitals.js", "src/systems/holsterprops.js", "src/systems/actorweapons.js", "src/systems/gunhands.js", "src/city/hipguns.js",
    "src/weapons/weapon-data.js", "src/weapons/weapon-scale.js", "src/weapons/appearances/*.js"],
  symbols: ["human", "animChar", "cityOutfitCatalog", "cityApplyClothes", "verbs", "vitals", "gunHold"],
  mode: "city", depth: 0,
  params: { who: "npc", from: "front", gun: "Pistol", then: 2.2, run: 0 },
  duration: 12,
  films: {
    "tased-front": { q: "from=front&then=0", t: [0.5, 0.62, 0.8, 1.0, 1.2, 1.4, 1.6, 2.4, 4.0, 5.2, 6.2, 7.2, 8.0, 9.0], cam: "kit:man", size: [420, 420], cols: 7 },
    "tased-back": { q: "from=back&then=0", t: [0.5, 0.62, 0.8, 1.0, 1.2, 1.4, 1.6, 2.4, 4.0, 5.2, 6.2, 7.2, 8.0, 9.0], cam: "kit:man", size: [420, 420], cols: 7 },
    "tased-side": { q: "from=side&then=0", t: [0.9, 1.1, 1.3, 1.5, 1.8, 2.6, 5.4, 7.4], cam: "kit:man", size: [420, 420], cols: 4 },
    "tased-run": { q: "from=back&then=0&run=5", t: [0.8, 1.0, 1.2, 1.4, 1.7, 2.6, 5.4, 7.4], cam: "kit:man", size: [420, 420], cols: 4 },
    "lie-back": { q: "from=front&then=0", t: [2.6], cam: "kit:floor", size: [900, 460], cols: 1 },
    "lie-face": { q: "from=back&then=0", t: [2.6], cam: "kit:floor", size: [900, 460], cols: 1 },
    "lie-soft": { q: "from=front&then=0", t: [5.0], cam: "kit:floor", size: [900, 460], cols: 1 },
    "pistol-first": { q: "from=front&then=1.6&first=1", t: [0.3, 0.5, 0.9, 1.3, 1.5, 1.7, 1.9, 2.1, 2.3, 2.6, 3.2, 4.2], cam: "kit:officer", size: [420, 480], cols: 6 },
    "low-ready": { q: "from=front&then=1&low=1&tase=0", t: [1.9, 2.4, 3.2, 4.2], cam: "kit:officer", size: [420, 480], cols: 4 },
    "low-hand": { q: "from=front&then=1&low=1&tase=0", t: [1.9, 2.4, 3.2], cam: "kit:hand", size: [420, 420], cols: 3 },
    "aim-hand": { q: "from=front&then=1&tase=0", t: [1.42, 2.2, 4.2], cam: "kit:hand", size: [420, 420], cols: 3 },
    "taser-to-pistol": { q: "from=front&then=1.4", t: [0.3, 0.5, 0.6, 0.8, 1.2, 1.9, 2.05, 2.2, 2.35, 2.5, 2.6, 2.7, 2.85, 3.3], cam: "kit:officer", size: [420, 480], cols: 7 },
    "stow": { q: "from=front&then=1&low=1&tase=0", t: [1.42, 1.5, 1.58, 1.66, 1.8, 2.2, 5.5, 5.65, 5.8, 5.9, 6.05, 6.2, 6.4, 7], cam: "kit:right", size: [420, 480], cols: 7 },
    "draw-close": { q: "from=front&then=1&tase=0", t: [1.42, 1.46, 1.5, 1.54, 1.58, 1.62, 1.66, 1.7, 1.74, 1.78, 1.82, 1.86, 1.92, 2.0], cam: "kit:draw", size: [420, 420], cols: 7 },
    "draw-low": { q: "from=front&then=1&low=1&tase=0", t: [1.46, 1.54, 1.58, 1.62, 1.66, 1.7, 1.74, 1.78, 1.82, 1.86, 1.9, 2.0, 5.55, 5.75], cam: "kit:draw", size: [420, 420], cols: 7 },
    "hip-front": { q: "from=front&then=0&tase=0", t: [0.3], cam: "kit:hip", size: [620, 620], cols: 1 },
    "hip-side": { q: "from=front&then=0&tase=0", t: [0.3], cam: "kit:hipside", size: [620, 620], cols: 1 },
    "hip-left": { q: "from=front&then=0&tase=0", t: [0.3], cam: "kit:left", size: [620, 620], cols: 1 },
  },
  setup: function (W, P) {
    CBZ.cityPeds = CBZ.cityPeds || []; CBZ.cityCops = CBZ.cityCops || [];
    const D = 3.4, you = P.who === "player", yaw = P.from === "back" ? 180 : P.from === "side" ? 90 : 0;
    W.add("player", { name: "player", at: you ? [0, 0] : [-9, -9], yaw: you ? yaw : 0 });
    const man = you ? null : W.add("person", { name: "man", at: [0, 0], yaw: yaw, role: P.role || "civilian", brain: false, weapon: "none" });
    if (man) { man.actor.kind = "civ"; CBZ.cityPeds.push(man.actor); }
    const cop = W.add("person", { name: "officer", at: [0, D], yaw: 180, role: "cop", brain: false, weapon: P.gun });
    const c = cop.actor; c.kind = "cop"; c.job = "police officer"; c.weapon = c._beltGun = P.gun; c.armed = false; c._holstered = false; CBZ.cityCops.push(c);
    if (CBZ.dutyKit) CBZ.dutyKit.wear(c.char, { duty: "police", colors: { torso: 0x24407a } });
    W.taser = { man: man ? man.actor : null, cop: c, ch: () => man ? man.actor.char : CBZ.playerChar, minKnee: 0 };
    if (CBZ.verbs && CBZ.verbs.playerActor && !CBZ.city) CBZ.city = {};
    W.every(function () {
      // the draw, picture by picture: how far the off hand is from its place on the gun, how far the muzzle has swung off his front (deg)
      const pr = c._weaponProp, gd = c._gd; if (pr && gd && gd.hipT != null && gd.hipT > 0.17 && pr.visible && CBZ.gunHold.paired(pr)) {
        const m = new THREE.Vector3(0, 0, -1).applyQuaternion(pr.getWorldQuaternion(new THREE.Quaternion())), b = new THREE.Vector3(0, 0, 1).applyQuaternion(c.char.body.getWorldQuaternion(new THREE.Quaternion()));
        (W.taser.draw = W.taser.draw || []).push([+(gd.hipT).toFixed(2), Math.round(CBZ.gunHold.last.supGap * 1000), Math.round((Math.atan2(m.x, m.z) - Math.atan2(b.x, b.z)) * 57.3)]); }
      const f = W.taser.ch() && W.taser.ch().fall, low = W.taser.ch().low;
      if (f && f.on && f.phase === "fall" && low) W.taser.minKnee = Math.max(W.taser.minKnee, low.ll.rotation.x, low.rl.rotation.x);
      if (W.taser.hold && P.low && CBZ.gunDiscipline) CBZ.gunDiscipline.trigger(c, "order", 2);
      else if (W.taser.hold && c.char) { c.curTarget = c.npcTarget = W.taser.man || CBZ.player; c.sees = true; }
    });
  },
  cams: {
    hip: function (W, cam) { const p = W.taser.cop.group.position; cam.fov = 26; cam.position.set(p.x + 1.7, p.y + 1.15, p.z - 1.3); cam.lookAt(p.x, p.y + 1.0, p.z); cam.updateProjectionMatrix(); },
    draw: function (W, cam) { const p = W.taser.cop.group.position; cam.fov = 26; cam.position.set(p.x + 0.9, p.y + 1.5, p.z - 3.1); cam.lookAt(p.x, p.y + 1.18, p.z - 0.15); cam.updateProjectionMatrix(); },
    hipside: function (W, cam) { const p = W.taser.cop.group.position; cam.fov = 26; cam.position.set(p.x + 2.1, p.y + 1.15, p.z + 0.3); cam.lookAt(p.x, p.y + 1.0, p.z); cam.updateProjectionMatrix(); },
    left: function (W, cam) { const p = W.taser.cop.group.position; cam.fov = 26; cam.position.set(p.x - 1.7, p.y + 1.15, p.z - 1.3); cam.lookAt(p.x, p.y + 1.0, p.z); cam.updateProjectionMatrix(); },
    right: function (W, cam) { const p = W.taser.cop.group.position; cam.fov = 30; cam.position.set(p.x + 2.6, p.y + 1.45, p.z - 2.4); cam.lookAt(p.x, p.y + 1.02, p.z); cam.updateProjectionMatrix(); },
    hand: function (W, cam) { const ch = W.taser.cop.char, v = new THREE.Vector3(); ch.group.updateMatrixWorld(true); ch.sockets.rightHand.getWorldPosition(v); cam.fov = 26; cam.position.set(v.x - 1.1, v.y + 0.35, v.z - 0.75); cam.lookAt(v.x, v.y, v.z); cam.updateProjectionMatrix(); },
    front: function (W, cam) { const p = W.taser.cop.group.position; cam.fov = 30; cam.position.set(p.x - 0.5, p.y + 1.5, p.z - 3.4); cam.lookAt(p.x, p.y + 1.1, p.z); cam.updateProjectionMatrix(); },
    floor: function (W, cam) { const ch = W.taser.ch(), v = new THREE.Vector3(); ch.body.getWorldPosition(v); cam.fov = 26; cam.position.set(v.x - 4.2, 0.28, v.z); cam.lookAt(v.x, 0.22, v.z); cam.updateProjectionMatrix(); },
    officer: function (W, cam) { const p = W.taser.cop.group.position; cam.fov = 30; cam.position.set(p.x - 2.6, p.y + 1.45, p.z - 2.4); cam.lookAt(p.x, p.y + 1.02, p.z); cam.updateProjectionMatrix(); },
    man: function (W, cam) { const p = W.taser.ch().group.position; cam.fov = 34; cam.position.set(p.x - 4.4, p.y + 1.2, p.z + 0.6); cam.lookAt(p.x, p.y + 0.7, p.z - 0.2); cam.updateProjectionMatrix(); },
  },
  frame: function (W) { return [W.taser.ch().group]; },
  script: function (W, P) {
    const T = W.taser, L = [];
    if (+P.run > 0 && T.man) L.push([0.05, function () { T.man._vz = -P.run; T.man.speed = +P.run; }, "he runs"]);
    if (P.tase !== "0") L.push([0.4, function () { CBZ.arrest.tase(T.cop, { target: T.man || undefined, chance: 1 }); }, "tase"]);
    if (P.first) L.unshift([0.02, function () { T.hold = true; T.cop.armed = true; T.cop._holstered = false; }, "pistol out already"]);
    if (+P.then > 0) {
      L.push([0.4 + +P.then, function () { T.hold = true; T.cop.armed = true; T.cop._holstered = false; if (CBZ.gunDiscipline) CBZ.gunDiscipline.trigger(T.cop, P.low ? "order" : "target", P.low ? 2 : 3); }, "pistol out, on him"]);
      L.push([0.4 + +P.then + 4, function () { T.hold = false; T.cop.curTarget = T.cop.npcTarget = null; if (CBZ.npcDrawReason) CBZ.npcDrawReason(T.cop, null); }, "stand down"]);
    }
    return L;
  },
  probe: function (W) {
    const T = W.taser, c = T.cop, p = c._weaponProp;
    // how far his lowest skin is off the floor, part by part of his length (a stiff man must LIE on it)
    const low = {}, V = new THREE.Vector3(), g = T.ch().group; g.updateMatrixWorld(true);
    g.traverse(function (o) {
      const a = o.isMesh && o.visible && o.geometry && o.geometry.attributes.position; if (!a) return;
      let q = o, on = true; while (q && q !== g) { if (!q.visible) on = false; q = q.parent; } if (!on) return;
      let m = 9; for (let i = 0; i < a.count; i += 3) { if (o.getVertexPosition) o.getVertexPosition(i, V); else V.fromBufferAttribute(a, i); V.applyMatrix4(o.matrixWorld); if (V.y < m) m = V.y; }
      const n = o.name || (o.parent && o.parent.name) || "mesh"; low[n] = Math.min(low[n] == null ? 9 : low[n], +m.toFixed(3));
    });
    const lowest = Math.min.apply(null, Object.values(low));
    return { ok: T.minKnee < 0.9, summary: (T.draw ? "draw [s, off hand mm, muzzle deg] " + JSON.stringify(T.draw.filter((q, i) => i % 2 === 0)) + "; " : "") + "knees folded to " + T.minKnee.toFixed(2) + " rad on the way down; the officer holds " + (p && p.visible ? p.userData.weaponId : "nothing") + "; lowest skin " + lowest.toFixed(3) + " m " + JSON.stringify(low).slice(0, 400), data: { knee: T.minKnee, low: lowest } };
  },
});
