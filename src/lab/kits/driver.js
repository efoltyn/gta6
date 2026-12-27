/* lab kit "driver": the player at the wheel of a real car. The cabin, the rim, the arms and the seat are the
   game's (city/vehicles.js carSeatPlayer, city/playercars.js carCabinHands); the lens is the driver's own.

   params: model  any city/economy.js catalog name (default Bison Vista)
           view   fp (default: his own eyes) | tp (the body at the wheel, seen from outside)
           look   how far down he looks, radians (default 0.42)
           who    m (default) | f          skin  hex          glove  hex
           fit    tee (default) | long | an outfits.js catalog id
   cams:   play = the driver's eyes; any other lab cam looks at his hands
   times:  the wheel is straight until 0.6 s, then goes over to the left and back to the right (3 s a turn) */
CBZ.lab.kit("driver", {
  about: "the player's hands on a car's steering wheel, through his own eyes or from outside",
  uses: ["car", "player"],
  files: ["src/entities/character.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/watch.js", "src/city/clothes.js", "src/city/outfits.js", "src/city/carseats.js"],
  symbols: ["fpHands", "carSeatPlayer", "carCabinHands"],
  params: { model: "Bison Vista", view: "fp", look: 0.42, who: "m", fit: "tee" },
  duration: 2.4,
  frameMin: 0.14,
  setup: function (W, P) {
    const car = W.add("car", { name: "car", at: [0, 0], heading: 0, model: P.model }).car, pl = W.add("player", { name: "you", at: [0, 0] });
    const f = P.who === "f", c = { build: f ? "f" : "m", physique: "average", stature: 1, skin: P.skin ? parseInt(P.skin, 16) : f ? 0xf0c39a : 0xd9a47a, hair: 0x2a2018, hairStyle: f ? "pony" : "short",
      torso: 0x3a4654, collar: 0x3a4654, arms: 0x3a4654, legs: 0x39414f, shoes: 0x2b2b2b, shortSleeve: P.fit === "tee" };
    const old = CBZ.playerChar, ch = CBZ.human.build(c);
    if (old.group.parent) { old.group.parent.add(ch.group); old.group.parent.remove(old.group); }
    CBZ.playerChar = ch; CBZ.player.char = ch;
    if (P.fit !== "tee" && P.fit !== "long") CBZ.human.dress(ch, P.fit);
    if (P.glove && CBZ.charGloves) CBZ.charGloves(ch, parseInt(P.glove, 16));
    pl.actor.driving = true; pl.actor._vehicle = car;
    for (const s of (car.occ && car.occ.seats) || []) if (s.blob) s.blob.visible = false;      // (nobody else is in it)
    const fp = P.view !== "tp", q = new THREE.Quaternion(), e = new THREE.Euler();
    CBZ.carFpActive = function () { return fp; };
    W.driver = { car: car, ch: ch };
    W.every(function (dt) {
      const t = W.t() - 0.6;
      car._steerInput = t > 0 ? Math.sin(t * Math.PI * 2 / 3) : 0;
      CBZ.carSeatPlayer(car, dt);
      const vis = (car.group.userData && car.group.userData.carVisual) || car.group, eye = CBZ.carPlayerSeat(car).eye, cam = CBZ.camera;
      vis.updateWorldMatrix(true, false);
      cam.position.set(eye.x, eye.y, eye.z).applyMatrix4(vis.matrixWorld);
      cam.quaternion.copy(car.group.getWorldQuaternion(q)).multiply(q.clone().setFromEuler(e.set(-P.look, Math.PI, 0, "YXZ")));
      if (cam.fov !== 74) { cam.fov = 74; cam.updateProjectionMatrix(); }
    });
  },
  frame: function (W) {
    const D = W.driver, out = [];
    if (CBZ.carFpActive()) D.car.group.traverse(function (o) { if (o.name === "cabin_hands") out.push(o); });
    return out.length ? out : [D.ch.parts.ra.userData.cap, D.ch.parts.la.userData.cap];
  },
  probe: function (W) {
    let n = 0; W.driver.car.group.traverse(function (o) { if (o.name === "cabin_hands" && o.visible) n = o.children.length; });
    return { ok: true, summary: (CBZ.carFpActive() ? n + " hands on the rim, through his eyes" : "seen from outside") };
  },
});
