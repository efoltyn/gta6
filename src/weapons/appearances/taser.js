/* ============================================================
   weapons/appearances/taser.js — the TASER X26 with its cartridge.

   THE DEVICE: what makes it read as an X26 and not a yellow toy pistol:
   the one-piece safety-yellow polymer body with the rear housing humped
   over the web of the hand and the grip swept back under it, the long
   closed trigger guard, the deep lower frame in front of it carrying the
   LASER and LED windows, the REPLACEABLE CARTRIDGE — a separate grey block
   in the front bay with ribbed release tabs and a black blast-door face
   with its two stacked probe doors (the upper and lower probe) — the
   ambidextrous SAFETY switch at the top rear, the CID display on the back
   face, and the black extended battery pack (XDPM) forming the base of the
   grip, long enough for the whole hand.
   Drawn one-handed: the other hand stays free for cuffs and radio.

   Authored in real millimetres (185 mm long with the cartridge, 33 mm wide;
   f forward from the rear of the body, y up from its top) at k 2.25 (the
   Glock's) through P(). Built on CBZ.gunKit (sidearm.js).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  CBZ.weaponAppearance = CBZ.weaponAppearance || {};

  const K_REAL = 2.25;
  const S = K_REAL / 1000;
  const F0 = 28, Y0 = 0.0465;          // grip top centre at z 0, y -0.03
  const P = (f, y) => [(f - F0) * S, y * S + Y0];
  const PS = (a) => a.map((p) => P(p[0], p[1]));
  const Z = (f) => -(f - F0) * S;
  const Yb = (y) => y * S + Y0;
  const MM = (a) => a.map((p) => [p[0] * S, p[1] * S]);
  function circ(cx, cy, r, n) {
    const out = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
    return out;
  }

  CBZ.weaponAppearance.taser = function (ctx) {
    const { THREE, mat } = ctx;
    const K = CBZ.gunKit(ctx, true);
    const yellow = K.fin("taserYellow"), grey = K.fin("cartGrey"), rubber = K.fin("rubber"), black = mat.black;
    const g = new THREE.Group();

    // BODY: rear housing, cartridge bay wall, the laser housing under the
    // bay, the long closed trigger guard (a real hole) and the swept grip
    K.prof(g, "x26.body", PS([
      [6, 0], [143, 0], [143, -33], [178, -33], [180, -37], [179, -45], [172, -49], [140, -50], [132, -58],
      [122, -60], [114, -61], [58, -61], [47, -59], [41, -56], [36, -68], [35, -71], [-2, -56], [8, -30],
      [6, -24], [0, -14], [0, -6],
    ]), 33 * S, yellow, { bevel: 2.5 * S, holes: [
      PS([[58, -36], [118, -36], [124, -43], [118, -52], [110, -55], [62, -55], [54, -51], [50, -43]]),
    ] });
    // grip panels (rubberised, both sides) and the battery pack at the base
    K.prof(g, "x26.panel", PS([[44, -38], [37.5, -62], [20, -60], [4, -52], [8, -33]]), 34.2 * S, rubber, { bevel: 0.6 * S });
    K.prof(g, "x26.dpm", PS([[36, -69.5], [-3, -54], [-12.7, -78], [-9.2, -81.5], [23.8, -95], [27.8, -94]]), 34 * S, rubber, { bevel: 1.5 * S });
    // TRIGGER, its face forward
    K.pull(g, "x26.trig", P(78.5, 0)[0], Yb(-42), Yb(-34), 7 * S, black, 0.6 * S);
    // ambidextrous SAFETY switch, top rear, proud of both flanks
    K.prof(g, "x26.safety", PS([[20, -6], [34, -6], [35, -11], [21, -12]]), 35.4 * S, black, { bevel: 0.4 * S });
    // SIGHTS (the X26 has fixed ones moulded on top: a square-notch rear
    // at the back of the hump and a front blade just behind the cartridge
    // bay). Black, so they read against the yellow; the blade's top is
    // level with the notch's shoulders.
    K.prof(g, "x26.rsight", MM([[-7, 0], [7, 0], [7, 5], [1.9, 5], [1.9, 2], [-1.9, 2], [-1.9, 5], [-7, 5]]),
      5 * S, black, { axis: "z", bevel: 0.4 * S, y: Yb(0), z: Z(15) });
    K.prof(g, "x26.fsight", PS([[128, 0], [140, 0], [140, 5], [131, 5], [128, 2.5]]), 3 * S, black, { bevel: 0.3 * S });
    // CID display on the back face of the rear housing
    K.prof(g, "x26.cid", MM([[-9, -6.5], [9, -6.5], [9, -13.5], [-9, -13.5]]), 1 * S, K.fin("lens"), { axis: "z", bevel: 0, y: Y0, z: Z(-2.8) });
    // LASER + LED windows on the front of the lower frame
    K.prof(g, "x26.laser", MM(circ(-5.5, 0, 3, 12)), 1 * S, K.fin("redDot"), { axis: "z", bevel: 0, y: Yb(-41), z: Z(180.4) });
    K.prof(g, "x26.led", MM(circ(6, 0, 3.6, 12)), 1 * S, K.fin("lens"), { axis: "z", bevel: 0, y: Yb(-41), z: Z(180.4) });

    // THE CARTRIDGE: a separate grey block in the bay, ribbed release tabs
    // on both sides, a black blast-door face with two stacked probe doors
    K.tag(K.prof(g, "x26.cart", PS([[143.5, -2.5], [183, -2.5], [185, -5], [185, -31], [183, -33], [143.5, -33]]), 30 * S, grey, { bevel: 1 * S }), "part_mag");
    const tabs = [];
    for (let i = 0; i < 5; i++) { const f = 150 + i * 3.4; tabs.push(PS([[f, -11], [f + 1.6, -11], [f + 1.6, -25], [f, -25]])); }
    K.tag(K.prof(g, "x26.tabs", tabs, 33 * S, black, { bevel: 0 }), "part_mag");
    K.tag(K.prof(g, "x26.face", MM([[-12, -4.5], [12, -4.5], [12, -31], [-12, -31]]), 1 * S, black, { axis: "z", bevel: 0, y: Y0, z: Z(185.6) }), "part_mag");
    K.tag(K.prof(g, "x26.doors", [MM([[-8, -6.5], [8, -6.5], [8, -14.5], [-8, -14.5]]), MM([[-8, -20.5], [8, -20.5], [8, -28.5], [-8, -28.5]])],
      0.8 * S, grey, { axis: "z", bevel: 0, y: Y0, z: Z(186.2) }), "part_mag");

    if (K.fine) {
      const dark = K.fin("cartGrey"), white = K.fin("whiteDot");
      // the shell is two halves screwed together: the parting line round the top and nose, five screws a side
      K.prof(g, "x26.seam", PS([[8, 0.5], [142, 0.5], [142, -0.6], [8, -0.6]]), 0.9 * S, dark, { bevel: 0 });
      K.heads(g, "x26", [[[14, -17]], [[60, -30]], [[136, -52]], [[168, -41]], [[48, -63]]].map(function (q) { const p = P(q[0][0], q[0][1]); return [p[0], p[1], 2.3 * S, 16.2 * S, 0.6]; }), dark);
      // a raised shoulder down each side of the housing, the grip lines at the thumb
      K.prof(g, "x26.flank", PS([[40, -5], [132, -5], [136, -9], [136, -24], [130, -29], [58, -29], [46, -24], [38, -12]]), 34 * S, yellow, { bevel: 0.7 * S });
      const lines = []; for (let i = 0; i < 6; i++) { const f = 4 + i * 2.6; lines.push(PS([[f, -14], [f + 1.2, -14], [f + 4.6, -26], [f + 3.4, -26]])); }
      K.prof(g, "x26.lines", lines, 33.8 * S, dark, { bevel: 0 });
      // the maker's plate and the black-on-white warning on the flank
      K.prof(g, "x26.label", PS([[78, -9], [124, -9], [124, -23], [78, -23]]), 34.5 * S, white, { bevel: 0.1 * S });
      K.prof(g, "x26.print", [[81, -11, 33, 2.6], [81, -15, 40, 1.2], [81, -17.4, 36, 1.2], [81, -19.8, 28, 1.2]].map(function (q) { return PS([[q[0], q[1]], [q[0] + q[2], q[1]], [q[0] + q[2], q[1] - q[3]], [q[0], q[1] - q[3]]]); }), 34.7 * S, black, { bevel: 0 });
      // the grip: a cut panel within its border; the battery's catch and the lanyard loop at its heel
      K.prof(g, "x26.checks", PS([[41, -41], [35.5, -59.5], [21, -57.5], [8, -50.5], [11, -36.5]]), 34.9 * S, K.fin("checkered"), { bevel: 0.3 * S });
      K.prof(g, "x26.dpmCatch", PS([[14, -66], [22, -69], [20.5, -73], [12.5, -70]]), 35.4 * S, dark, { bevel: 0.5 * S });
      K.prof(g, "x26.lanyard", PS([[-4, -57], [-12, -60], [-13, -66], [-6, -66]]), 6 * S, rubber, { bevel: 0.5 * S, holes: [PS([[-6, -60], [-10, -61.5], [-10.5, -64], [-7, -64]])] });
      // the two tabs that let the cartridge go, thumb and finger; the bay's black lip
      K.prof(g, "x26.release", PS([[140, -12], [147, -13], [147, -23], [140, -24]]), 35 * S, black, { bevel: 0.8 * S });
      K.prof(g, "x26.lip", PS([[141.6, 0.4], [143.4, 0.4], [143.4, -33.4], [141.6, -33.4]]), 33.6 * S, black, { bevel: 0.2 * S });
      K.prof(g, "x26.guardRib", PS([[118, -63.5], [122, -62], [130, -54], [128, -53], [120.5, -60.5]]), 14 * S, black, { bevel: 0.3 * S });
    }

    // the firing hand closed on the swept grip
    const R = 0.384, gTop = P(28, -34), trig = P(79.4, -42);
    K.hand(g, { at: [gTop[1], -gTop[0]], rake: R, gripW: 33 * S, gripD: 40 * S, trigger: [trig[1], -trig[0]] });

    const muzzle = [0, Yb(-18), Z(186.6)];
    g.userData.muzzle = new THREE.Vector3(muzzle[0], muzzle[1], muzzle[2]);
    const cart = [0, Yb(-18), Z(164)];
    // WHERE THE HANDS GO — see systems/gunhands.js. A taser is the one
    // firearm-shaped thing in the game that is drawn ONE-HANDED (the other
    // hand stays free for cuffs/radio), so it publishes no support grip and
    // the off arm keeps its ordinary swing.
    g.userData.grips = {
      support: null,
      mag: new THREE.Vector3(cart[0], cart[1], cart[2]),       // spent cartridge
      charge: null,
      style: "mag",
    };
    // the two probe doors (upper and lower probe) on the blast-door face
    g.userData.taserContacts = [
      new THREE.Vector3(0, Yb(-10.5), Z(186.6)),
      new THREE.Vector3(0, Yb(-24.5), Z(186.6)),
    ];
    const gc = P(28 - 18 * Math.sin(R), -34 - 18 * Math.cos(R));
    K.anchors(g, {
      k: K_REAL,
      grip: { pos: [0, gc[1], -gc[0]], rake: R },
      trigger: [0, trig[1], -trig[0]],
      support: { pos: [-16.8 * S, gc[1], -gc[0]], kind: "cup", len: 40 * S },
      muzzle: muzzle,
      mag: { pos: cart, well: [0, Yb(-18), Z(143.5)],
        quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)) },
      stock: null, bolt: null,
      charge: [16.9 * S, Yb(-9), Z(27)],
      // irons, held out at the arms like a pistol (it had no sight at all:
      // aiming did nothing, the device stayed at the hip)
      sight: { rear: [0, Yb(5), Z(15)], front: [0, Yb(5), Z(138)], eyeRelief: 0.42, type: "iron" },
      optic: { type: "iron", mag: 1 },
    });
    return g;
  };
})();
