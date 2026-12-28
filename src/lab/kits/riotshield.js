/* lab kit "riotshield": the riot shield (entities/riotshield.js, entities/shieldarm.js).

   show = object   the shields alone: new, marked
          hold     people with one: `who`, a comma list of  <kind>-<way>, way = low up walk walkup run crouch gun lowgun sling back
          hits     what hits it, one after another (round = 9mm ...), on a man who holds it up
          bash     a man hit with it: blow = face edge sweep charge drop seq, apart (m), more=1 two beside him, his=clear he has one too
          fall     let go of at 0.3 s
   kind   clear | ballistic for hits, fall
   t      the sheets are the same every time */
(function () {
  const SK = [0xd4a07a, 0xe8b996, 0x9a6648, 0x7a4c34], RS = () => CBZ.riotShield;
  function man(W, i, x, outfit, sex) {
    const ch = CBZ.human.build({ build: sex || "m", physique: W.phys || "average", skin: SK[i % 4], hair: 0x1a1410, hairStyle: "short", age: 32 }); ch.group.position.set(x, 0, 0); W.scene.add(ch.group); CBZ.human.dress(ch, outfit || "police"); CBZ.animChar(ch, 0, 1 / 60);
    const a = { char: ch, group: ch.group, pos: ch.group.position, speed: 0, name: "p" + i, team: i, hp: 100, maxHp: 100 }; ch._labA = a; W.men.push(a); return a;
  }
  CBZ.lab.kit("riotshield", {
    about: "the riot shield: the object, held, hit, broken, dropped",
    files: ["src/entities/character.js", "src/entities/gait.js", "src/entities/heritage.js", "src/systems/fphands.js", "src/entities/poses.js", "src/entities/carry.js", "src/entities/riotshield.js", "src/entities/shieldarm.js", "src/entities/footwear.js", "src/entities/headwear.js", "src/entities/dutykit.js", "src/entities/wornkit.js",
      "src/city/clothes.js", "src/city/outfits.js", "src/entities/meleeposes.js", "src/systems/verbs.js", "src/systems/verbs_strike.js", "src/systems/humancontact.js", "src/systems/reactions.js", "src/systems/bodyfall.js", "src/systems/melee.js", "src/weapons/weapon-data.js", "src/weapons/weapon-scale.js", "src/weapons/appearances/*.js", "src/systems/actorweapons.js", "src/systems/gunhands.js", "src/systems/armour.js", "src/systems/debris.js"],
    symbols: ["human", "animChar", "carry", "riotShield", "cityOutfitCatalog", "cityApplyClothes", "charPoses", "charArmTo", "fpHands", "meleePoses", "verbs", "wornKit"],
    params: { show: "object", who: "clear-low,clear-up", outfit: "police", gap: 1.6, kind: "clear", round: "9mm" },
    duration: 1.2,
    setup: function (W, P) {
      if (CBZ.playerChar) CBZ.playerChar.group.removeFromParent();
      W.men = []; W.objs = []; W.phys = P.phys; const R = RS();
      if (P.show === "object") ["clear", "ballistic", "clear", "ballistic"].forEach(function (k, i) {
        const o = R.model(k, { word: i > 1 && k === "clear" ? "CERT" : undefined }); o.position.set((i - 1.5) * 0.9, 1, 0); W.scene.add(o); W.objs.push(o); if (i < 2) return;
        const S = R.rec(o); [[0.12, 0.2, 0], [-0.1, -0.05, 1], [0.05, -0.25, 2], [-0.2, 0.3, 0]].forEach(function (q) { R.mark(S, q[0], q[1], k === "clear" ? 0.16 : 0.08, k === "clear" ? q[2] : 4 + (q[2] ? 1 : 0), q[0] * 9); });
        if (k === "clear") { R.mark(S, 0, 0.02, 0.5, 3, 0.7, 1); R.mark(S, 0.1, -0.3, 0.2, 7, 0); R.mark(S, -0.1, 0.1, 0.3, 6, -0.6); }
      });
      if (P.show === "hold") String(P.who).split(",").forEach(function (id, i) {
        const q = id.split("-"), way = q[1], a = man(W, i, i * +P.gap, P.outfit, q[2]), gun = /gun/.test(way); a.way = way;
        if (gun) { a.armed = true; a.weapon = P.gun || "sidearm"; a.char.arms = a; CBZ.syncActorWeapon(a); }
        R.take(a.char, q[0], { now: true, up: /up|crouch|^gun/.test(way), sling: way === "back", seed: 5 }); a.speed = /walk/.test(way) ? 1.4 : way === "run" ? 4.6 : 0; W.objs.push(a.group);
      });
      if (P.show === "bash") {
        const a = man(W, 0, 0, P.outfit); R.take(a.char, P.kind, { now: true, up: true, seed: 5 }); W.objs.push(a.group); const D = +P.apart || 1.25, n = P.more ? 3 : 1;
        if (P.gun) { a.armed = true; a.weapon = P.gun; a.char.arms = a; CBZ.syncActorWeapon(a); a.way = "gun"; }
        for (let i = 0; i < n; i++) { const b = man(W, i + 1, i === 1 ? 0.62 : i === 2 ? -0.62 : 0, ["hoodie", "street", "denim_jacket"][i]); b.pos.z = D + (i ? 0.12 : 0); b.group.rotation.y = Math.PI; W.objs.push(b.group); if (P.his) R.take(b.char, P.his, { now: true, up: true, seed: 9 }); if (P.blow === "drop") CBZ.verbs.knockdown(b, { dir: { x: 0, z: 1 }, ko: true, dur: 9, power: 0.7 }); }
        CBZ.npcs = W.men;
      }
      if (P.show === "hits" || P.show === "fall") { const a = man(W, 0, 0, P.outfit); R.take(a.char, P.kind, { now: true, up: P.show === "hits", seed: 5 }); W.objs.push(a.group); }
      W.clock = 0; CBZ.onUpdate(22, function (dt) { W.clock += dt;
        for (const a of W.men) { const ch = a.char; if (/crouch/.test(a.way)) ch.crouch = true; if (P.show === "bash" && a === W.men[0] && P.blow === "charge" && W.clock < 0.36) { a.pos.z += 4.6 * dt; a.speed = 4.6; } else if (P.show === "bash") a.speed = 0; CBZ.animChar(ch, a.speed, dt); if (a.weapon) { if (a.way === "gun") CBZ.gunHold.ready(ch, a._weaponProp, true); else CBZ.gunHold.ready(ch, a._weaponProp, false); } if (a.way === "sling" && W.clock > 0.4) R.sling(ch, true); }
      });
    },
    script: function (W, P) {
      const R = RS();
      if (P.show === "fall") return [[0.3, function () { R.drop(W.men[0].char); }, "let go"]];
      if (P.show === "bash") {
        const go = function (k, heavy) { return function () { const V = CBZ.verbs, a = W.men[0]; W.S = V.strike(a, null, { kind: "shield" + k, heavy: !!heavy, candidates: function (out) { for (let i = 1; i < W.men.length; i++) out.push(W.men[i]); }, onLand: function (r) { (W.log = W.log || []).push(k + ":" + r.zone + " " + r.reaction + " F" + r.force.toFixed(2)); }, onBlocked: function (r) { (W.log = W.log || []).push(k + ": on his shield F" + r.force.toFixed(2)); } }); }; };
        return P.blow === "seq" ? [[0.15, go("Face"), "face"], [0.75, go("Edge"), "edge"], [1.35, go("Sweep"), "sweep"]] : [[P.blow === "charge" ? 0.22 : P.blow === "drop" ? 1.3 : 0.15, go({ face: "Face", edge: "Edge", sweep: "Sweep", charge: "Charge", drop: "Drop" }[P.blow || "face"], P.blow === "charge"), P.blow || "face"]];
      }
      if (P.show !== "hits") return [];
      const L = [], n = +P.n || 6; for (let i = 0; i < n; i++) L.push([0.2 + i * 0.22, function () { const H = R.of(W.men[0].char); if (!H) return; const s = [0.02, -0.16, 0.17, 0.1, -0.09, 0.2, -0.2, 0.05][i % 8], y = [0.12, 0.25, 0.3, -0.12, -0.28, -0.3, 0.02, 0.34][i % 8]; W.thru = R.hit(H, P.melee ? { s, y, melee: P.melee } : { s, y, round: P.round, pellets: +P.pellets || 1, dir: new THREE.Vector3(0, 0, -1) }); }, "hit " + i]); return L;
    },
    frame: function (W) { return W.objs; },
    probe: function (W) {
      const R = RS(), out = W.men.map(function (a) { const H = R.of(a.char); if (!H) return "none"; const B = CBZ.carry.measure(a.char); let pen = 0; const v = new THREE.Vector3(); a.group.updateMatrixWorld(true); for (let i = 0; i <= 8; i++) for (let j = 0; j <= 10; j++) { R.at(H.K, (i / 8 - 0.5) * H.K.w, (j / 10 - 0.5) * H.K.h, -0.01, v).applyMatrix4(H.obj.matrixWorld); a.char.body.worldToLocal(v); pen = Math.max(pen, CBZ.charArmTo.bodyPen(a.char, v, 0.004, B.V) * B.k); } return a.way + " hp " + H.S.hp.toFixed(0) + " stage " + H.S.stage + " in the body " + (pen * 100).toFixed(1) + " cm"; });
      if (W.log) out.push(W.log.join("; "));
      return { ok: !CBZ.lab.runtimeErrors.length, summary: out.join(" | ") || W.objs.length + " shields" };
    },
  });
})();
