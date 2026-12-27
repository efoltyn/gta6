/* lab kit "shieldhand": YOU with a riot shield (systems/shieldhand.js), before your own eyes and from outside, with
   the real first person (systems/fpsmode.js), the real cell and the real reload.

   params: kind   clear (default) | ballistic        gun   a weapon id | none (default: sidearm)
           do     calm | up (default) | crouch | ads | fire | reload | sling | down (set it down) | take (it lies before you)
           blow   shieldFace | shieldEdge | shieldSweep | shieldCharge | shieldDrop: at 0.7 s, on the air
           worn   0..100, what it can still take    hits  n rounds that met it
           view   fp (default) | tp                  walk  1: he walks
   cams:   game = the player's own view; any other lab cam from outside
   times:  all is up at 0.6 s; what `do` says starts at 0.7 s */
CBZ.lab.kit("shieldhand", {
  about: "your own riot shield: first person, with a pistol, reload, bash (systems/shieldhand.js)",
  uses: ["player"],
  files: ["src/entities/character.js", "src/entities/carry.js", "src/entities/riotshield.js", "src/entities/shieldarm.js", "src/entities/poses.js", "src/entities/meleeposes.js", "src/systems/verbs.js", "src/systems/verbs_strike.js", "src/systems/melee.js", "src/systems/verbs_pickup.js", "src/systems/armour.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/watch.js", "src/city/clothes.js", "src/city/outfits.js",
    "src/weapons/weapon-data.js", "src/weapons/weapon-scale.js", "src/weapons/appearances/*.js", "src/systems/actorweapons.js", "src/systems/fpsmode.js", "src/systems/holsterprops.js", "src/systems/gunhands.js", "src/systems/sights.js", "src/systems/shieldhand.js"],
  symbols: ["fpHands", "holds", "gunReload", "sights", "riotShield", "shieldHand", "carry"],
  params: { kind: "clear", gun: "sidearm", do: "up", view: "fp" },
  duration: 1.6,
  frameMin: 0.12,
  setup: function (W, P) {
    W.add("player", { name: "you", at: [0, 0] }); const old = CBZ.playerChar, ch = CBZ.human.build({ build: "m", physique: "average", stature: 1, skin: 0xd9a47a, hair: 0x2a2018, hairStyle: "short", torso: 0x3a4654, collar: 0x3a4654, arms: 0x3a4654, legs: 0x39414f, shoes: 0x2b2b2b, shortSleeve: true });
    ch.group.position.copy(old.group.position); ch.group.rotation.y = old.group.rotation.y; if (old.group.parent) { old.group.parent.add(ch.group); old.group.parent.remove(old.group); }
    CBZ.playerChar = ch; if (CBZ.player) CBZ.player.char = ch; const G = CBZ.game, name = P.kind === "ballistic" ? "Ballistic Shield" : "Riot Shield"; G.state = "playing"; G.mode = "city"; G.cityInv = {}; G.cityInv[name] = P.do === "take" ? 0 : 1; const y0 = ch.group.rotation.y; if (P.do === "take") CBZ.riotShield.put(CBZ.riotShield.model(P.kind, { word: "POLICE", seed: 3 }), W.scene, ch.group.position.x + Math.sin(y0) * 0.75, 0, ch.group.position.z + Math.cos(y0) * 0.75, y0);
    const gun = P.gun !== "none"; if (gun && CBZ.unlockWeapon) CBZ.unlockWeapon(P.gun, { select: true }); G.cityHolstered = !gun; const tp = P.view === "tp";
    if (tp) W.every(function () { const y = CBZ.cam.yaw, p = CBZ.playerChar.group.position, c = CBZ.camera, s = Math.sin(y), k = Math.cos(y); c.position.set(p.x + 2.4 * s + 0.45 * k, p.y + 1.75, p.z + 2.4 * k - 0.45 * s); c.lookAt(c.position.x - s, c.position.y - 0.06, c.position.z - k); c.updateMatrixWorld(true); });
    W.every(function () { if (P.walk) CBZ.player.speed = 1.4; CBZ.animChar(CBZ.playerChar, P.walk ? 1.4 : 0, 1 / 60); }); if (P.do === "crouch") W.every(function () { CBZ.player.crouch = true; CBZ.playerChar.crouch = true; }); if (CBZ.setFPS) CBZ.setFPS(!tp); W.name = name;
  },
  script: function (W, P) {
    const RS = CBZ.riotShield, S = function () { return RS.of(CBZ.player); }, out = [[0.02, function () { if (P.do !== "take") CBZ.shieldHand.select(W.name); }, "on his arm"], [0.05, function () { CBZ.fpsSetAim(/up|ads|fire/.test(P.do)); if (P.hits && S()) for (let i = 0; i < +P.hits; i++) RS.hit(S(), { s: Math.sin(i * 2.4) * 0.2, y: Math.cos(i * 1.7) * 0.32, round: P.round || "9mm", dir: { x: 0, y: 0, z: 1 } }); if (P.worn != null) RS.wearTo(S(), +P.worn); }, "ready"]];
    if (P.blow) out.push([0.7, function () { CBZ.fpsSetAim(false); CBZ.verbs.strike(CBZ.player, null, { kind: P.blow, lunge: false }); }, P.blow]);
    if (P.do === "fire") out.push([0.7, function () { CBZ.fpsFire(); }, "fire"]);
    if (P.do === "reload") out.push([0.65, function () { const r = CBZ.fps.rounds; if (r) r[CBZ.fps.weapon] = 1; }, "nearly empty"], [0.7, function () { CBZ.fpsReload(); }, "reload"]);
    if (P.do === "take") out.push([0.7, function () { CBZ.riotShieldTake(); }, "take"]);
    if (P.do === "sling") out.push([0.7, function () { CBZ.shieldHand.select(W.name); }, "on his back"]); if (P.do === "down") out.push([0.7, function () { CBZ.shieldHand.setDown(); }, "set down"]);
    return out;
  },
  frame: function () { const p = CBZ.playerChar.parts; return [p.ra.userData.cap, p.la.userData.cap]; },
  probe: function () { const s = CBZ.shieldHand.state(); const H = CBZ.riotShield.of(CBZ.player); return { ok: !!s, summary: JSON.stringify(s) + (H ? " cr " + H.cr.toFixed(2) + " up " + H.up.toFixed(2) : "") + " first person " + !!CBZ.fps.active + ", gun " + CBZ.fpsArmed() }; },
});
