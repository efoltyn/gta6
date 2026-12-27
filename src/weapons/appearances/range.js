/* City originals. Draw profiles [forward, up], point the barrel along -Z.
   The three factories serve the viewmodel, remote hands, racks and icons.
   gunKit caches the profiles and batches static parts on handless copies. */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const builds = CBZ.weaponAppearance = CBZ.weaponAppearance || {};

  function muzzle(ctx, g, y, tip, r) {
    const bore = ctx.cyl(g, r, 0.005, ctx.mat.bore || ctx.mat.black, 0, y, 0.0025 - tip, Math.PI / 2);
    bore.userData.weaponBore = true;
    g.userData.muzzle = new ctx.THREE.Vector3(0, y, -tip);
  }

  // Compact two-tone slide, scalloped dust cover and a flared magazine pad.
  builds.kestrel = function (ctx) {
    const { THREE, box, cyl, mat } = ctx, K = CBZ.gunKit(ctx), g = new THREE.Group();
    const steel = K.fin("stainless"), frame = K.fin("royalBlue"), black = mat.black;
    const R = 0.229, k = 2.30, tip = 0.35;
    const slide = m => K.tag(m, "part_slide");
    slide(K.prof(g, "k9.slide", [[-0.048, 0.008], [0.331, 0.008], [0.344, 0.020], [0.344, 0.053],
      [0.316, 0.064], [-0.038, 0.064], [-0.048, 0.057]], 0.061, steel, { bevel: 0.005 }));
    const cuts = [];
    for (const start of [-0.027, 0.254]) {
      for (let i = 0; i < 5; ++i) {
        const f = start + 0.012 * i;
        cuts.push([[f, 0.016], [f + 0.005, 0.016], [f + 0.016, 0.057], [f + 0.011, 0.057]]);
      }
    }
    slide(K.prof(g, "k9.flutes", cuts, 0.063, K.fin("parker")));
    slide(box(g, 0.04, 0.046, 0.085, K.fin("blued"), 0.012, 0.047, -0.146));
    K.tube(g, 0.017, 0.017, 0.215, 16, K.fin("blued"), 0, 0.034, -0.2425);
    muzzle(ctx, g, 0.034, tip, 0.0105);
    K.prof(g, "k9.lower", [[-0.060, -0.013], [-0.050, 0.006], [0.306, 0.006], [0.289, -0.021],
      [0.191, -0.028], [0.178, -0.084], [0.159, -0.097], [0.052, -0.097], [-0.035, -0.034]],
      0.059, frame, { bevel: 0.003,
        holes: [[[0.086, -0.032], [0.171, -0.032], [0.161, -0.079], [0.150, -0.083], [0.076, -0.083]]] });
    K.prof(g, "k9.trigger", [[0.112, -0.023], [0.136, -0.023], [0.120, -0.058], [0.126, -0.076],
      [0.113, -0.069], [0.106, -0.055]], 0.016, black, { bevel: 0.001 });
    K.prof(g, "k9.grip", K.grip(0.093, -0.042, 0.114, 0.204, R, { swellB: 0.008, grooves: 3 }),
      0.068, frame, { bevel: 0.004 });
    K.prof(g, "k9.panel", [[0.050, -0.112], [0.027, -0.219], [-0.048, -0.199], [-0.024, -0.080]],
      0.070, K.fin("rubber"), { bevel: 0.002 });
    cyl(g, 0.009, 0.073, steel, 0, -0.055, -0.044, 0, 0, Math.PI / 2);
    K.tag(K.prof(g, "k9.base", [[-0.070, -0.212], [0.060, -0.241], [0.050, -0.259],
      [-0.072, -0.232]], 0.076, black, { bevel: 0.002 }), "part_mag");
    // Rear notch with two white dots and a contrasting front blade.
    for (const side of [-1, 1]) {
      slide(box(g, 0.018, 0.019, 0.036, black, side * 0.017, 0.077, 0.012));
      slide(box(g, 0.006, 0.006, 0.002, K.fin("whiteDot"), side * 0.015, 0.080, 0.0305));
    }
    slide(box(g, 0.010, 0.019, 0.022, black, 0, 0.077, -0.300));
    slide(box(g, 0.006, 0.009, 0.002, K.fin("redInsert"), 0, 0.081, -0.289));
    if (K.fine) {
      K.prof(g, "k9.stop", [[0.112, -0.004], [0.196, -0.002], [0.202, -0.010], [0.194, -0.016], [0.112, -0.016]], 0.0060, black, { bevel: 0.0012, x: -0.0310 });
      K.prof(g, "k9.catch", [[0.066, -0.076], [0.084, -0.072], [0.082, -0.058], [0.064, -0.062]], 0.0064, black, { bevel: 0.0012, x: -0.0350 });
      K.heads(g, "k9", [[0.090, -0.012, 0.0048, 0.0295], [0.218, -0.012, 0.0048, 0.0295]], K.fin("parker"));
      box(g, 0.0540, 0.006, 0.100, black, 0, -0.012, -0.246);
    }
    K.hand(g, { at: [-0.030, -0.037], rake: R, gripW: 0.068, gripD: 0.114, trigger: [-0.060, -0.117] });
    const down = t => [0, -0.029 - Math.cos(R) * t, -0.037 + Math.sin(R) * t];
    g.userData.grips = { support: new THREE.Vector3(-0.084, -0.148, -0.020),
      mag: new THREE.Vector3(...down(0.192)), charge: new THREE.Vector3(0, 0.035, 0), style: "mag" };
    K.anchors(g, { k, grip: { pos: down(0.09), rake: R }, trigger: [0, -0.060, -0.121],
      support: { pos: [-0.034, down(0.09)[1], down(0.09)[2]], kind: "cup", len: 0 },
      mag: { pos: down(0.102), well: down(0.192), rake: R }, charge: [0, 0.035, 0],
      sight: { rear: [0, 0.0865, 0.012], front: [0, 0.0865, -0.300], eyeRelief: 0.52, type: "iron" },
      optic: { type: "iron", mag: 1 } });
    return g;
  };

  const BORE = 0.045, K_LONG = 1.80, RAKE = 0.34;
  // The rifles share a trigger group, ejection port and side charging latch.
  function action(ctx, g, K, finish) {
    const { mat, cyl, box } = ctx;
    K.prof(g, "range.lower", [[-0.059, 0.006], [0.373, 0.006], [0.369, -0.068],
      [0.376, -0.086], [0.218, -0.095], [0.206, -0.106], [0.083, -0.106],
      [0.066, -0.065], [-0.028, -0.046]], 0.061, finish, { bevel: 0.003,
        holes: [[[0.095, -0.032], [0.193, -0.032], [0.193, -0.091], [0.098, -0.091], [0.086, -0.065]]] });
    K.prof(g, "range.trigger", [[0.118, -0.024], [0.147, -0.024], [0.130, -0.060], [0.140, -0.082],
      [0.125, -0.076], [0.118, -0.056]], 0.013, mat.black, { bevel: 0.001 });
    K.prof(g, "range.grip", K.grip(0.077, -0.05, 0.078, 0.182, RAKE, { grooves: 3, swellB: 0.006 }),
      0.054, K.fin("rubber"), { bevel: 0.004 });
    K.prof(g, "range.upper", [[-0.075, 0.003], [0.415, 0.003], [0.415, 0.076],
      [-0.052, 0.076], [-0.075, 0.062]], 0.065, finish, { bevel: 0.004 });
    K.prof(g, "range.port", [[0.123, 0.025], [0.302, 0.025], [0.302, 0.059], [0.138, 0.059]],
      0.005, mat.black, { x: 0.032, bevel: 0.001 });
    K.tag(box(g, 0.003, 0.021, 0.123, mat.steel, 0.034, 0.044, -0.212), "part_charge");
    box(g, 0.004, 0.016, 0.169, mat.black, -0.033, 0.046, -0.144);
    K.tag(cyl(g, 0.012, 0.043, K.fin("blued"), -0.052, 0.046, -0.08, 0, 0, Math.PI / 2), "part_charge");
    cyl(g, 0.009, 0.066, mat.black, 0, -0.024, -0.216, 0, 0, Math.PI / 2);
    cyl(g, 0.011, 0.069, mat.steel, 0, -0.017, -0.045, 0, 0, Math.PI / 2);
    box(g, 0.01, 0.013, 0.049, mat.black, -0.036, -0.023, -0.031, -0.42);
    if (K.fine) {
      K.heads(g, "range", [[0.352, -0.012, 0.0062, 0.0305], [-0.040, -0.010, 0.0062, 0.0305], [0.106, -0.016, 0.0046, 0.0305], [0.166, -0.010, 0.0046, 0.0305]], K.fin("blued"));
      K.prof(g, "range.panel", K.panel(K.grip(0.077, -0.05, 0.078, 0.182, RAKE, { grooves: 3, swellB: 0.006 }), 1, 7, 0.16, 0.84), 0.0552, K.fin("checkered"), { bevel: 0.0008 });
    }
  }

  function rifleRig(ctx, g, K, o) {
    const V = ctx.THREE.Vector3, mag = [0, -0.17, -o.mag], charge = [-0.055, 0.046, -0.08];
    K.hand(g, { long: true, at: [-0.037, -0.040], rake: RAKE, gripW: 0.054, gripD: 0.078, trigger: [-0.060, -0.127] });
    g.userData.grips = {
      support: new V(0, -0.023, -o.support),
      hold: { kind: "guard", y: 0.035, z: -o.support, w: 0.085, h: 0.090, rc: 0.043, len: o.len },
      mag: new V(0, -0.205, -o.mag), charge: new V(...charge), style: "mag",
    };
    K.anchors(g, { k: K_LONG, grip: { pos: [0, -0.114, -0.013], rake: RAKE },
      trigger: [0, -0.060, -0.130], support: { pos: [0, 0.035, -o.support], kind: "guard", len: o.len },
      mag: { pos: mag, well: [0, -0.040, -0.294] }, stock: [0, -0.009, o.pad], charge,
      optic: o.sight ? { type: "iron", mag: 1 } : { type: "scope", mag: 4 }, sight: o.sight });
    return g;
  }

  builds.tempest = function (ctx) {
    const { THREE, mat, box } = ctx, K = CBZ.gunKit(ctx), g = new THREE.Group();
    const green = K.fin("odStock"), dark = K.fin("parker"), tip = 0.855;
    action(ctx, g, K, green);
    // Open folding frame with a padded comb and exposed hinge.
    K.prof(g, "tmp.frame", [[-0.061, 0.056], [-0.399, 0.064], [-0.399, -0.103], [-0.342, -0.097],
      [-0.142, -0.012], [-0.061, -0.010]], 0.045, dark, { bevel: 0.003,
        holes: [[[-0.349, 0.023], [-0.167, 0.023], [-0.184, -0.004], [-0.349, -0.062]]] });
    box(g, 0.058, 0.043, 0.218, green, 0, 0.053, 0.275);
    box(g, 0.065, 0.174, 0.024, K.fin("rubber"), 0, -0.019, 0.407);
    ctx.cyl(g, 0.031, 0.093, mat.black, 0, 0.030, 0.076);
    // Curved magazine with two recessed channels and a dark floorplate.
    K.tag(K.prof(g, "tmp.mag", [[0.234, -0.059], [0.355, -0.059], [0.361, -0.187],
      [0.391, -0.293], [0.272, -0.322], [0.241, -0.202]], 0.046, dark, { bevel: 0.003 }), "part_mag");
    for (const f of [0.261, 0.307]) {
      K.tag(K.prof(g, "tmp.channel", [[0, -0.111], [0.016, -0.111], [0.020, -0.184],
        [0.043, -0.278], [0.027, -0.282], [0.005, -0.188]], 0.048, mat.black, { z: -f }), "part_mag");
    }
    K.tag(box(g, 0.054, 0.018, 0.135, mat.black, 0, -0.309, -0.332, 0.236), "part_mag");
    // Barrel visible through the cutouts in the guard.
    K.tube(g, 0.014, 0.019, 0.425, 14, dark, 0, BORE, -0.61);
    const slots = [];
    for (let j = 0; j < 4; ++j) {
      const f = 0.443 + j * 0.068;
      slots.push([[f, 0.032], [f + 0.045, 0.032], [f + 0.051, 0.056], [f + 0.006, 0.056]]);
    }
    K.prof(g, "tmp.guard", [[0.408, -0.009], [0.688, -0.009], [0.722, 0.013], [0.722, 0.076],
      [0.408, 0.076]], 0.085, green, { holes: slots, bevel: 0.003 });
    K.prof(g, "tmp.rail", K.rail(-0.042, 0.716, 0.078, 0.010, 0.006, 0.026), 0.045, mat.black);
    K.tube(g, 0.022, 0.024, 0.073, 10, dark, 0, BORE, -0.8185);
    muzzle(ctx, g, BORE, tip, 0.008);
    // Peep aperture behind a narrow blade.
    K.prof(g, "tmp.aperture", [[-0.027, 0.090], [0.027, 0.090], [0.018, 0.141],
      [-0.018, 0.141]], 0.019, dark, { axis: "z", z: 0.019, bevel: 0.001, holes: [K.arc(0, 0.128, 0.009, 0, Math.PI * 2, 12)] });
    box(g, 0.009, 0.039, 0.014, dark, 0, 0.1085, -0.686);
    box(g, 0.006, 0.007, 0.002, K.fin("whiteDot"), 0, 0.124, -0.679);
    return rifleRig(ctx, g, K, { mag: 0.302, support: 0.538, len: 0.281, pad: 0.419,
      sight: { rear: [0, 0.128, 0.019], front: [0, 0.128, -0.686], eyeRelief: 0.12, type: "iron" } });
  };

  builds.ranger = function (ctx) {
    const { THREE, mat, box } = ctx, K = CBZ.gunKit(ctx), g = new THREE.Group();
    const wood = K.fin("akWood"), steel = K.fin("parker"), dark = K.fin("blued"), tip = 1.395;
    action(ctx, g, K, steel);
    // Thumbhole stock with a cheek riser and a checkered inset.
    K.prof(g, "dmr.stock", [[-0.425, 0.066], [-0.176, 0.064], [-0.060, 0.042], [-0.019, -0.026],
      [-0.040, -0.178], [-0.052, -0.202], [-0.121, -0.180], [-0.298, -0.105], [-0.426, -0.136]],
      0.059, wood, { bevel: 0.004, holes: [[[-0.196, 0.004], [-0.096, -0.003], [-0.064, -0.049],
        [-0.082, -0.141], [-0.133, -0.135], [-0.199, -0.069]]] });
    K.prof(g, "dmr.inlay", [[-0.388, 0.022], [-0.244, 0.020], [-0.230, -0.048],
      [-0.311, -0.077], [-0.386, -0.083]], 0.061, K.fin("walnut"), { bevel: 0.002 });
    box(g, 0.067, 0.210, 0.029, K.fin("rubber"), 0, -0.035, 0.4375);
    K.prof(g, "dmr.comb", [[-0.400, 0.049], [-0.169, 0.05], [-0.194, 0.089], [-0.378, 0.089]],
      0.074, dark, { bevel: 0.004 });
    K.tag(K.prof(g, "dmr.mag", [[0.230, -0.052], [0.361, -0.052], [0.371, -0.242],
      [0.239, -0.249]], 0.049, mat.steel, { bevel: 0.003 }), "part_mag");
    K.tag(box(g, 0.054, 0.012, 0.141, dark, 0, -0.244, -0.305, 0.054), "part_mag");
    for (const f of [0.26, 0.297, 0.334]) {
      K.tag(box(g, 0.051, 0.114, 0.016, steel, 0, -0.165, -f, -0.050), "part_mag");
    }
    K.prof(g, "dmr.guard", [[0.404, -0.008], [0.796, -0.006], [0.889, 0.012],
      [0.889, 0.056], [0.861, 0.071], [0.404, 0.075]], 0.085, wood, { bevel: 0.004 });
    const vents = [];
    for (let j = 0; j < 6; ++j) {
      const f = 0.454 + 0.064 * j;
      vents.push([[f, 0.036], [f + 0.038, 0.036], [f + 0.048, 0.056], [f + 0.010, 0.056]]);
    }
    K.prof(g, "dmr.vents", vents, 0.086, K.fin("walnutCheck"));
    K.tube(g, 0.019, 0.027, 0.470, 16, steel, 0, BORE, -1.10);
    K.tube(g, 0.032, 0.037, 0.036, 16, dark, 0, BORE, -0.891);
    K.lathe(g, "dmr.crown", [[0.019, 1.291], [0.026, 1.302], [0.026, 1.317], [0.023, 1.317],
      [0.023, 1.329], [0.026, 1.329], [0.026, 1.387], [0.023, tip], [0.010, tip]], 16, dark, 0, BORE, 0);
    muzzle(ctx, g, BORE, tip, 0.010);
    K.prof(g, "dmr.rail", K.rail(-0.032, 0.387, 0.078, 0.010, 0.006, 0.025), 0.045, mat.black);
    if (CBZ.createWeaponOptic) {
      g.add(CBZ.createWeaponOptic({ name: "_baseOptic", y: 0.158, z: -0.142,
        length: 0.35, radius: 0.026, objectiveRadius: 0.041, ocularRadius: 0.035, mountDrop: 0.065,
        highMag: false, mag: 4, k: K_LONG, tint: "#94cecd", materials: { dark, steel: mat.steel } }));
    } else {
      // Standalone asset viewers can load appearances without the optic factory.
      const sc = new THREE.Group();
      sc.name = "_baseOptic";
      sc.position.set(0, 0.158, -0.142);
      K.tube(sc, 0.041, 0.035, 0.35, 16, dark, 0, 0, 0);
      box(sc, 0.04, 0.052, 0.140, steel, 0, -0.044, 0);
      K.opticAnchors(sc, { type: "scope", mag: 4, rear: [0, 0, 0.175], front: [0, 0, -0.175],
        lensR: 0.03, eyeRelief: 0.08, k: K_LONG });
      g.add(sc);
    }
    return rifleRig(ctx, g, K, { mag: 0.30, support: 0.614, len: 0.39, pad: 0.452 });
  };
})();
