/* lab kit "fpgun": the player's own eyes on his own hands. The real
   first-person mode (systems/fpsmode.js, whole) with a gun in it: at the hip,
   down the sights, firing, reloading. Or the same man from outside.

   params: gun    a weapon id (carbine, sidearm, shotgun, ... ), a comma list of them, or "none" (bare hands)
           do     hip (default) | ads | fire | reload | adsfire | tour (hip, then the sights)
           who    m (default) | f          skin  hex          age  years
           glove  hex: gloves on           fit   tee (default) | long | an outfits.js catalog id
           view   fp (default) | tp: third person, the gun, blade or club in the body's own hands
           walk   1: he walks (view=tp)
   cams:   game = the player's view (what the game itself drew the camera at);
           any other lab cam looks at the hands from outside
   times:  the gun is up at 0.6 s; what `do` says starts at 0.7 s. Each gun of a list
           has 1.6 s (3 s to reload): gun i is at the hip at 1.6 i + 0.65, at its sights at 1.6 i + 1.5.
   probe:  the hands drawn, their triangles, and the milliseconds a frame costs. */
CBZ.lab.kit("fpgun", {
  about: "the player's own hands on a gun, first person: hip, sights, firing, reload (the real fpsmode.js)",
  uses: ["player"],
  files: ["src/entities/character.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/watch.js", "src/city/clothes.js", "src/city/outfits.js",
    "src/weapons/weapon-data.js", "src/weapons/weapon-scale.js", "src/weapons/appearances/*.js", "src/systems/actorweapons.js", "src/systems/fpsmode.js", "src/systems/holsterprops.js", "src/systems/gunhands.js", "src/systems/sights.js"],
  symbols: ["fpHands", "holds", "gunReload", "sights"],
  params: { gun: "carbine", do: "hip", who: "m", fit: "tee" },
  duration: 1.6,
  frameMin: 0.12,
  setup: function (W, P) {
    W.add("player", { name: "you", at: [0, 0] });
    const f = P.who === "f", c = { build: f ? "f" : "m", physique: "average", stature: 1, skin: P.skin ? parseInt(P.skin, 16) : f ? 0xf0c39a : 0xd9a47a, hair: 0x2a2018, hairStyle: f ? "pony" : "short",
      age: P.age ? +P.age : null, torso: 0x3a4654, collar: 0x3a4654, arms: 0x3a4654, legs: 0x39414f, shoes: 0x2b2b2b, shortSleeve: P.fit === "tee" };
    const old = CBZ.playerChar, ch = CBZ.human.build(c);
    ch.group.position.copy(old.group.position); ch.group.rotation.y = old.group.rotation.y;
    if (old.group.parent) { old.group.parent.add(ch.group); old.group.parent.remove(old.group); }
    CBZ.playerChar = ch; if (CBZ.player) CBZ.player.char = ch;
    if (P.fit !== "tee" && P.fit !== "long") CBZ.human.dress(ch, P.fit);
    if (P.glove && CBZ.charGloves) CBZ.charGloves(ch, parseInt(P.glove, 16));
    CBZ.game.state = "playing";
    W.guns = P.gun === "none" ? [] : String(P.gun).split(",");
    // (some guns are sold in the city only)
    if (W.guns.some(function (id) { const w = CBZ.weaponById(id); return w && w.cityOnly; })) CBZ.game.mode = "city";
    const tp = P.view === "tp", first = CBZ.weaponById(W.guns[0]), club = tp && first && first.melee;
    if (W.guns.length && CBZ.unlockWeapon && !club) CBZ.unlockWeapon(W.guns[0], { select: true });
    CBZ.game.cityHolstered = CBZ.game.prisonHolstered = !!club || P.gun === "none";
    if (tp) {
      CBZ.game.mode = "city";
      if (club) CBZ.game.cityMeleeWeapon = W.guns[0];
      // (his gun goes where the lens looks: over his right shoulder, as the game has it)
      W.every(function () {
        const y = CBZ.cam.yaw, p = CBZ.playerChar.group.position, c = CBZ.camera, s = Math.sin(y), k = Math.cos(y);
        c.position.set(p.x + 2.4 * s + 0.45 * k, p.y + 1.75, p.z + 2.4 * k - 0.45 * s); c.lookAt(c.position.x - s, c.position.y - 0.06, c.position.z - k); c.updateMatrixWorld(true);
      });
      if (P.walk) W.every(function () { CBZ.player.speed = 1.4; });
    }
    if (CBZ.setFPS) CBZ.setFPS(!tp);
    W.ms = []; W.t0 = 0;
    W.every(function () { const t = performance.now(); if (W.t0) W.ms.push(t - W.t0); W.t0 = t; });
  },
  script: function (W, P) {
    const out = [], span = P.do === "reload" ? 3 : 1.6, n = Math.max(1, W.guns.length);
    for (let i = 0; i < n; i++) {
      const t = i * span, id = W.guns[i];
      out.push([t + 0.01, function () { CBZ.fpsSetAim(/^ads/.test(P.do)); if (i && id) CBZ.unlockWeapon(id, { select: true }); }, id || "bare hands"]);
      if (P.do === "tour") out.push([t + 0.7, function () { CBZ.fpsSetAim(true); }, "sights"]);
      if (P.do === "reload") out.push([t + 0.65, function () { const r = CBZ.fps.rounds; if (r) r[CBZ.fps.weapon] = r[CBZ.fps.weapon] > 1 ? 1 : 0; }, "nearly empty"], [t + 0.7, function () { CBZ.fpsReload(); }, "reload"]);
      if (/fire$/.test(P.do)) out.push([t + 0.7, function () { CBZ.fpsFire(); }, "fire"]);
    }
    return out;
  },
  frame: function (W) {
    if (W.P && W.P.view === "tp") { const p = CBZ.playerChar.parts; return [p.ra.userData.cap, p.la.userData.cap]; }
    const m = CBZ.fpsWeaponModels && CBZ.fpsWeaponModels[CBZ.fps.weapon], u = m && m.userData;
    return u ? [u.fpFire, u.fpSupport].filter(function (o) { return o && o.visible; }) : [];
  },
  probe: function (W) {
    const m = CBZ.fpsWeaponModels && CBZ.fpsWeaponModels[CBZ.fps.weapon], u = (m && m.userData) || {}, tri = function (o) { const g = o && o.geometry; return g ? Math.round((g.index ? g.index.count : g.attributes.position.count) / 3) : 0; };
    const ms = W.ms.slice(10).sort(function (a, b) { return a - b; }), A = W.P.view === "tp" && CBZ.gunHandAudit && CBZ.gunHandAudit();
    return { ok: !!CBZ.fps.active !== (W.P.view === "tp"), summary: "first person " + !!CBZ.fps.active + ", " + (CBZ.currentGun() ? CBZ.currentGun().id || CBZ.currentGun().key : "no gun") + "; firing hand " + tri(u.fpFire) + " triangles, support " + (u.fpSupport && u.fpSupport.visible ? tri(u.fpSupport) : "away") + "; a frame " + (ms[ms.length >> 1] || 0).toFixed(1) + " ms" + (A && A.gap != null ? "; " + (A.why || "both hands on it, the support palm " + (A.holdGap * 1000).toFixed(0) + " mm off") : "") };
  },
});
