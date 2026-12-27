/* ============================================================
   weapons/appearances/deagle.js — the .50 Desert Eagle (Mk XIX, 6in).

   The flex handgun. It reads as a Deagle because of: a full-length flat
   top rail, the fixed barrel's TRIANGULAR cross-section (narrow at the top,
   wide at the bottom) running the front half, a slide of the same profile
   behind it with rear serrations and an exposed hammer, the long frame
   rounding off under the muzzle, the squared trigger guard with a hooked
   front, a big raked grip in black rubber, and a yawning .50 bore. Finish:
   brushed stainless with black grips, sights and hammer.
   Real proportions (265 mm long, 32 mm wide) at 2.4x.
   Built on CBZ.gunKit (sidearm.js).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  CBZ.weaponAppearance = CBZ.weaponAppearance || {};

  CBZ.weaponAppearance.deagle = function (ctx) {
    const { THREE, box, cyl, mat } = ctx;
    const K = CBZ.gunKit(ctx);
    const ss = K.fin("stainless"), rubber = K.fin("rubber");
    const g = new THREE.Group();
    const BORE = 0.042;

    // SLIDE (rear) and fixed BARREL (front): both the tapering triangle-ish
    // section, split by a dark seam; the full-length rail on top
    K.tag(K.prof(g, "de.slide", [[-0.041, 0], [0.041, 0], [0.022, 0.088], [-0.022, 0.088]], 0.312, ss,
      { axis: "z", bevel: 0.004, z: -0.126 }), "part_slide");
    K.prof(g, "de.barrel", [[-0.039, 0], [0.039, 0], [0.016, 0.088], [-0.016, 0.088]], 0.322, ss,
      { axis: "z", bevel: 0.004, z: -0.446 });
    box(g, 0.080, 0.098, 0.004, mat.black, 0, 0.044, -0.296, 0.42);    // slide/barrel seam, raked
    K.prof(g, "de.rail", K.rail(-0.020, 0.600, 0.088, 0.006, 0.008, 0.024), 0.030, ss, { bevel: 0.0015 });
    // rear serrations, low on the flanks where the slide is widest
    // one rib set per flank, leaned in to lie on the tapered side
    const ribs = [];
    for (let i = 0; i < 7; i++) {
      const f = 0.000 + i * 0.013;
      ribs.push([[f, 0.010], [f + 0.006, 0.010], [f + 0.006, 0.066], [f, 0.066]]);
    }
    const lean = Math.atan2(0.019, 0.088);
    K.tag(K.prof(g, "de.serr", ribs, 0.006, mat.black, { bevel: 0, x: 0.0425, rz: lean }), "part_slide");
    K.tag(K.prof(g, "de.serr", ribs, 0.006, mat.black, { bevel: 0, x: -0.0425, rz: -lean }), "part_slide");
    // exposed HAMMER, safety lever, sights
    K.prof(g, "de.hammer", [[-0.030, 0.030], [-0.052, 0.050], [-0.058, 0.082], [-0.046, 0.090], [-0.032, 0.072]],
      0.022, mat.black, { bevel: 0.003 });
    box(g, 0.012, 0.018, 0.040, mat.black, -0.042, 0.062, 0.010);
    K.tag(K.prof(g, "de.rear", [[-0.024, 0], [0.024, 0], [0.024, 0.020], [0.007, 0.020], [0.005, 0.009],
      [-0.005, 0.009], [-0.007, 0.020], [-0.024, 0.020]], 0.022, mat.black, { axis: "z", bevel: 0.002, y: 0.100, z: 0.004 }), "part_slide");
    // front post on the rail's nose: square rear face to the eye, ramped front
    K.prof(g, "de.front", [[0.568, 0.096], [0.596, 0.096], [0.582, 0.122], [0.568, 0.122]],
      0.010, mat.black, { bevel: 0.0015 });
    // the .50 BORE, low in the barrel's wide base
    const bore = cyl(g, 0.017, 0.006, mat.bore || mat.black, 0, BORE, -0.606, Math.PI / 2);
    bore.userData.weaponBore = true;

    // FRAME: long dust cover rounding under the muzzle, hooked square guard
    K.prof(g, "de.frame", [
      [-0.050, -0.020], [-0.030, 0.004], [0.575, 0.004], [0.584, -0.022], [0.574, -0.050],
      [0.556, -0.060], [0.262, -0.060], [0.272, -0.146], [0.262, -0.160], [0.238, -0.162],
      [0.102, -0.162], [0.084, -0.140], [0.076, -0.080], [-0.030, -0.072], [-0.050, -0.042],
    ], 0.068, ss, { bevel: 0.004,
      holes: [[[0.244, -0.070], [0.252, -0.146], [0.110, -0.146], [0.096, -0.126], [0.092, -0.070]]] });
    K.prof(g, "de.trigger", K.trigger(0.142, -0.096, -0.062), 0.014, mat.black, { bevel: 0.0014 });
    // big raked GRIP in black rubber + mag baseplate
    const R = 18 * Math.PI / 180;
    // (0.250 was a 10.4 cm grip: 3.7 cm of it bare under a life-size hand's
    // little finger; 0.195 is the Eagle's own ~8 cm under the guard)
    const gp = K.grip(0.084, -0.070, 0.142, 0.195, R, { grooves: 3, swellB: 0.008 });
    K.prof(g, "de.grip", gp, 0.086, rubber, { bevel: 0.006 });
    const b0 = gp[8], b1 = gp[9];
    K.tag(box(g, 0.090, 0.018, 0.150, ss, 0, (b0[1] + b1[1]) / 2 - 0.006, -(b0[0] + b1[0]) / 2, -R), "part_mag");

    if (K.fine) {
      K.prof(g, "de.panel", K.panel(gp, 1, 7, 0.12, 0.86), 0.0874, K.fin("checkered"), { bevel: 0.0008 });
      // left: the slide stop and the magazine catch; through the frame, its pins and the grip's screws
      K.prof(g, "de.stop", [[0.142, -0.008], [0.262, -0.004], [0.270, -0.012], [0.262, -0.022], [0.190, -0.020], [0.176, -0.026], [0.142, -0.022]], 0.0066, mat.black, { bevel: 0.0014, x: -0.0358 });
      K.prof(g, "de.catch", [[0.052, -0.106], [0.074, -0.100], [0.071, -0.082], [0.050, -0.088]], 0.0070, ss, { bevel: 0.0014, x: -0.0440 });
      K.heads(g, "de", [[0.110, -0.036, 0.0062, 0.0340], [0.216, -0.034, 0.0062, 0.0340], [0.352, -0.018, 0.0078, 0.0340, 0.7]], K.fin("edge"));
      K.heads(g, "de.g", [[-0.006, -0.164, 0.0068, 0.0437, 0.5]], ss);
      // the parting line down the dust cover, the barrel's steel round the bore, the rail's two locking lugs
      K.prof(g, "de.line", [[0.300, -0.0360], [0.556, -0.0360], [0.560, -0.0385], [0.300, -0.0385]], 0.0684, mat.black, { bevel: 0 });
      K.tube(g, 0.0232, 0.0232, 0.004, 18, K.fin("edge"), 0, BORE, -0.6060);
    }
    // the firing hand on the grip
    K.hand(g, { at: [-0.062, -0.012], rake: R, gripW: 0.086, gripD: 0.142, trigger: [-0.096, -0.126] });

    g.userData.muzzle = new THREE.Vector3(0, BORE, -0.609);
    // WHERE THE HANDS GO — see systems/gunhands.js.
    g.userData.grips = {
      support: new THREE.Vector3(-0.110, -0.180, 0.000),
      mag: new THREE.Vector3(0, -0.268, 0.053),
      charge: new THREE.Vector3(0, 0.050, -0.040),     // rear slide serrations
      style: "mag",
    };
    // THE ANCHORS (contract: sidearm.js). The grip's top centre (z -0.016,
    // y -0.048) run down the raked axis: a palm down = the hand's centre; the
    // 7-round mag rides that axis inside the grip, its well at the foot.
    const down = (t) => [0, -0.048 - Math.cos(R) * t, -0.016 + Math.sin(R) * t];
    K.anchors(g, {
      k: 2.4,
      grip: { pos: down(0.100), rake: R },
      trigger: [0, -0.098, -0.136],
      support: { pos: [-0.043, down(0.100)[1], down(0.100)[2]], kind: "cup", len: 0 },
      mag: { pos: down(0.112), well: down(0.181), rake: R },
      stock: null,
      charge: [0, 0.050, -0.040],
      // rear notch (ears' top line) -> front post top
      sight: { rear: [0, 0.119, 0.004], front: [0, 0.122, -0.570], eyeRelief: 0.52, type: "iron" },
      optic: { type: "iron", mag: 1 },
    });
    return g;
  };
})();
