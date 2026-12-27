/* ============================================================
   city/wildlife/reef_animals.js: two animals that live in Shark Sim's sea and
   nowhere else, as species ROWS that are not in the shared bestiary.

   A row in CBZ.WILDLIFE_SPECIES is drawn into every seeded sea on the map, and
   one more row shifts every spawn after it. So these two are handed to
   CBZ.cityWildlifeSpawnAt as objects (CBZ.reefAnimals.seal / .stingray), and
   their lives are written in modes/shark_life.js.

     HARBOR SEAL  the body city/wildlife/aquatic.js already had, with bones in
                  the fore flippers (it steers with them, scratches with them
                  and heaves itself up a rock on them).
     STINGRAY     a southern stingray: a flat diamond of a disc, sand-colored
                  on top and white below, eyes standing up out of the crown, a
                  whip of a tail longer than the disc with the spine a third of
                  the way down it.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.reefAnimals || !CBZ.marineBodyKit || !CBZ.marineBuild) return;
  const MB = CBZ.marineBodyKit;

  // ---- the seal: the same fat spindle, its fore flippers on bones ----------
  const SRC = CBZ.harborSealSpec;
  const SEAL = Object.assign({}, SRC, {
    id: "harbor_seal_reef",
    fins: SRC.fins.map(function (f) {
      return f.name === "foreR" ? Object.assign({}, f, { boneName: "pecR", span: 0.15 })
        : f.name === "foreL" ? Object.assign({}, f, { boneName: "pecL", span: 0.15 }) : Object.assign({}, f);
    }),
  });
  delete SEAL._tpl; delete SEAL.boneIx; delete SEAL.chain;

  // ---- the stingray ---------------------------------------------------------
  const wing = function (name, s) {
    return {
      name: name, role: "paired", boneNames: s > 0 ? ["wR1", "wR2", "wR3"] : ["wL1", "wL2", "wL3"], boneAt: [0.05, 0.40, 0.74],
      at: 0.010, root: 0.395, span: 0.205, dir: [-0.10, -0.03, s], chordDir: [1, 0, 0], phi: s > 0 ? Math.PI / 2 : 1.5 * Math.PI,
      sweep: 0.12, bow: 0.10, tipC: 0.20, conc: -0.04, rear: 0, rearH: 0, round: 0.55, tc: 0.085, tcTip: 0.05, embed: 0.35,
    };
  };
  const RAY = {
    id: "stingray", plan: "flap", profileName: "stingray",
    L: 2.55, xNose: 0.52, axisY: 0.0, noseRound: 0.004, tubeEnd: 0.995, headEnd: 0.16,
    profile: {
      half: [[0, 0], [0.006, 0.030], [0.03, 0.062], [0.08, 0.085], [0.14, 0.095], [0.22, 0.092], [0.30, 0.070], [0.37, 0.040], [0.42, 0.020], [0.47, 0.011], [0.60, 0.008], [0.80, 0.005], [1.0, 0.0015]],
      top: [[0, 0], [0.006, 0.008], [0.03, 0.020], [0.08, 0.036], [0.13, 0.043], [0.20, 0.042], [0.30, 0.030], [0.37, 0.019], [0.42, 0.012], [0.47, 0.009], [0.60, 0.006], [0.80, 0.004], [1.0, 0.0012]],
      bot: [[0, 0], [0.006, 0.006], [0.03, 0.011], [0.08, 0.016], [0.14, 0.019], [0.22, 0.019], [0.30, 0.016], [0.37, 0.012], [0.42, 0.009], [0.47, 0.007], [0.60, 0.005], [0.80, 0.0035], [1.0, 0.0012]],
      nS: [[0, 2.4], [0.2, 2.0]],
    },
    mouth: {
      front: 0.045, corner: 0.075, alphaF: 1.30, alphaC: 1.50, shape: 0.8, snoutBlend: 0.003,
      palate: 0.4, floor: 0.4, throat: 0.4, pharynx: 0.03, lipDrop: 0.0005, chinInset: 0.0008,
    },
    eye: { s: 0.085, up: 1.05, r: 0.0085, out: 0.75, socket: 0.15, fwd: 0.05, fixed: true },
    gills: { n: 5, s0: 0.11, s1: 0.17, lo0: -1.40, hi0: -1.05, lo1: -1.40, hi1: -1.08, depth: 0.0025, flap: 0.0006, gap: 0.0030, slant: 0 },
    bones: { head: 0.05, neck: 0.11, root: 0.22, tail: [0.44, 0.56, 0.68, 0.82] },
    extraBones: function (add, k) {
      add("wR1", "root", k.finPoint("wingR", 0.04)); add("wR2", "wR1", k.finPoint("wingR", 0.38)); add("wR3", "wR2", k.finPoint("wingR", 0.72));
      add("wL1", "root", k.finPoint("wingL", 0.04)); add("wL2", "wL1", k.finPoint("wingL", 0.38)); add("wL3", "wL2", k.finPoint("wingL", 0.72));
    },
    fins: [
      wing("wingR", 1), wing("wingL", -1),
      { name: "pelvicR", role: "median", originS: 0.375, originDy: -0.006, originDz: 0.028, root: 0.050, span: 0.055, dir: [-0.75, 0, 0.66], chordDir: [1, 0, 0], sweep: 0.1, tipC: 0.6, conc: 0, rear: 0, rearH: 0, round: 0.5, tc: 0.12, tcTip: 0.08, embed: 0.3 },
      { name: "pelvicL", role: "median", originS: 0.375, originDy: -0.006, originDz: -0.028, root: 0.050, span: 0.055, dir: [-0.75, 0, -0.66], chordDir: [1, 0, 0], sweep: 0.1, tipC: 0.6, conc: 0, rear: 0, rearH: 0, round: 0.5, tc: 0.12, tcTip: 0.08, embed: 0.3 },
      // the spine: a flat blade laid back along the top of the tail
      { name: "barb", role: "median", at: 0.560, root: 0.012, span: 0.060, dir: [-0.985, 0.17, 0], chordDir: [0, 0, 1], phi: Math.PI, sweep: 0, tipC: 0.10, conc: 0, rear: 0, rearH: 0, round: 0.1, tc: 0.35, tcTip: 0.3, embed: 0.2 },
    ],
    jaw: { lift: 0, drop: 0.30, protrude: [0, 0], gap: 0.02 },
    wave: { lambda: 1.1, amp: 0.045, env: [0.0, 0.0, 1.0], f0: 0.35, fK: 0.6, fMax: 1.4 },
    finColor: 0x5d4e38, dorsalName: "none", caudalName: "none",
    lod: [
      { M: 22, ds: 0.022, headK: 0.6, noseRings: 3, eyeRings: true, gills: true, teeth: false, finSpan: 10, finChord: 9, eyeSeg: 8, eyeRing: 6, pharynx: 2 },
      { M: 10, ds: 0.070, headK: 0.7, noseRings: 2, eyeRings: false, gills: false, teeth: false, finSpan: 5, finChord: 4, eyeSeg: 6, eyeRing: 4, pharynx: 2 },
    ],
  };
  RAY.makePaint = function (EY) {
    const roles = {};
    RAY.fins.forEach(function (f, i) { roles[i + 1] = f.role; });
    const pale = MB.hexc(0xe4dfd2), rim = MB.hexc(0x7c6c50), dark = MB.hexc(0x3a3124), sand = MB.hexc(0x8b7a5a);
    return CBZ.marinePaint({
      L: RAY.L, eyes: EY, finRole: roles,
      back: 0x5f5039, belly: 0xe4dfd2, fin: 0x5f5039, gum: 0x8f7d74, gumDeep: 0x4a3c36, throat: 0x181210,
      line: [[0, -0.10], [0.45, -0.15], [1, -0.9]], rag: 0.02, specBack: 0.16, specBelly: 0.2, specFin: 0.14,
      iris: 0x6d5c33, sclera: 0x2b261c, orbit: 0x2e271b,
      skin: function (c, col, up) {
        if (!up) return col;
        // sand grain and darker freckles on the crown
        const n = MB.vn(c.p[0] * 9, c.p[2] * 9, 0.5, 83), m = MB.vn(c.p[0] * 34, c.p[2] * 34, 1.5, 84);
        return MB.mixc(MB.mixc(col, sand, 0.55 * n), dark, m > 0.72 ? 0.35 : 0);
      },
      finHook: function (c, col, role) {
        if (role !== "paired") return role === "median" ? MB.mixc(col, dark, 0.3) : col;
        if (c.f(0) < 0) return c.m[1] > 0.9 || c.m[0] > 0.9 ? MB.mixc(pale, rim, 0.6) : pale;
        const n = MB.vn(c.p[0] * 9, c.p[2] * 9, 0.5, 83), m = MB.vn(c.p[0] * 34, c.p[2] * 34, 1.5, 84);
        return MB.mixc(MB.mixc(col, sand, 0.55 * n + 0.2 * c.m[0]), dark, m > 0.72 ? 0.3 : 0);
      },
    });
  };

  CBZ.reefAnimals = {
    seal: {
      id: "harbor_seal", name: "Harbor Seal", biome: "water", rarity: "common", hp: 55, meal: 6,
      fur: "Seal Hide", furValue: 60, meat: "Fish Fillet", meatValue: 14,
      herd: [2, 8], spd: 2.4, danger: 0, aquatic: true, scale: 1.0, sizeVary: 0.12, color: 0x3c4246,
      clearance: 5, swimDepth: 0.55, motion: "pelagic",
      build: function () { return CBZ.marineBuild(SEAL); },
    },
    stingray: {
      id: "stingray", name: "Southern Stingray", biome: "water", rarity: "common", hp: 38, meal: 3,
      fur: "Ray Hide", furValue: 40, meat: "Fish Fillet", meatValue: 10,
      herd: [1, 2], spd: 1.6, danger: 0, aquatic: true, scale: 1.0, sizeVary: 0.14, color: 0x5f5039,
      clearance: 4, swimDepth: 2.0, motion: "ray", swimStyle: "flap",
      build: function () { return CBZ.marineBuild(RAY); },
    },
  };
})();
