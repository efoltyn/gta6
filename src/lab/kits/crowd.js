/* lab kit "crowd": the same people twice, as whole bodies and as rows of the
   GPU crowd (entities/crowdgpu.js), standing beside each other, so a change to
   the body, the head or the skin that the crowd does not follow is seen.

   params: n    how many people
   probe:  how many the crowd drew, a form each. */
CBZ.lab.kit("crowd", {
  about: "each person twice: the whole body (left) and the crowd's own drawing of him (right), at a distance",
  files: ["src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js", "src/entities/gait.js", "src/entities/poses.js", "src/entities/heritage.js", "src/systems/fphands.js",
    "src/entities/footwear.js", "src/entities/headwear.js", "src/entities/crowdgpu.js"],
  symbols: ["human", "animChar", "crowdGPU"],
  params: { n: 5 },
  duration: 1.0,
  setup: function (W, P) {
    const CBZ = window.CBZ, C = CBZ.crowdGPU, n = Math.max(1, P.n | 0);
    const L = C.layer({ name: "lab-crowd", cap: 64, parent: W.scene, maxDraw: 64 }), idle = C.clip("idle");
    const HER = ["black", "white", "eastasian", "latino", "southasian", "mideast", "caribbean", "easteuro", "seasian", "islander"], CLOTH = [0x2c3e5c, 0x6e2b33, 0xe8e6e0, 0x33573b, 0x23262b], LEG = [0x2a3446, 0x3b3f47, 0x4a4036];
    W.rigs = []; W.looks = [];
    for (let i = 0; i < n; i++) {
      const f = i & 1, H = CBZ.heritageRoll(HER[i % HER.length], "crowd|" + i, { build: f ? "f" : "m" }), shirt = CLOTH[i % CLOTH.length], sleeve = i % 3 === 1 ? H.skin : shirt;
      const id = C.look({ build: f ? "f" : "m", skin: H.skin, hair: H.hair, shirt: shirt, pants: LEG[i % LEG.length], shoes: 0x2b2b2b, sleeve: sleeve });
      const ch = CBZ.human.build(Object.assign({}, H, { build: f ? "f" : "m", torso: shirt, collar: shirt, arms: shirt, legs: LEG[i % LEG.length], shoes: 0x2b2b2b, shortSleeve: sleeve !== shirt, hairStyle: f ? "long" : "short", bald: false, beard: null })), x = (i - (n - 1) / 2) * 1.5;
      ch.group.position.set(x - 0.36, 0, 0); W.scene.add(ch.group); W.rigs.push(ch); W.looks.push([x + 0.36, id]);
      CBZ.animChar(ch, 0, 0);
    }
    W.crowd = L; W.cut = function () { L.begin(); for (const q of W.looks) L.add(q[0], 0, 0, 0, q[1], idle.index, 0, 0); L.commit(); };
    W.every(W.cut);
  },
  frame: function (W) { return W.rigs.map(function (ch) { return ch.group; }); },
  probe: function (W) { return { ok: !!W.crowd, summary: "drawn " + W.crowd.drawn.join(" "), drawn: W.crowd.drawn.slice(), forms: W.crowd.forms.slice() }; },
});
