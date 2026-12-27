/* ============================================================
   src/deadwater/wrecks.js: the five ships, and what is worth raising.

   Shallow to deep: a charter boat, a tug, a trawler on her side, a boxship in
   two halves, a liner with her stern over the trench. Each can be read from
   outside (what took her down) and gone into (who was aboard).

   load: a thing to raise. `hand` ones are carried; the rest go up on the wire
   or on a bag. gate: what stands in the way (pry, cut, net). Frame: +z bow,
   +x port, y up from the keel.
============================================================ */
DW.def(function () {
  "use strict";
  const { lerp, sm, c01 } = DW, Wreck = DW.Wreck;

  // ---- things to raise, drawn once each at their own origin -----------------
  const T = DW.things = {
    compass: { name: "compass", say: "a binnacle compass", kg: 7, make(m) { m.cyl([0, 0, 0], [0, 0.10, 0], 0.13, 0.11, 14, 0x9a7a38); m.cyl([0, 0.10, 0], [0, 0.15, 0], 0.105, 0.105, 14, 0xb8924a); m.lump(0, 0.15, 0, 0.09, 0.07, 0.09, 0x23303a, 3, 2); m.pipe([[-0.14, 0.05, 0], [-0.16, 0.16, 0], [-0.10, 0.2, 0]], 0.012, 0xa5843e, 5); m.pipe([[0.14, 0.05, 0], [0.16, 0.16, 0], [0.10, 0.2, 0]], 0.012, 0xa5843e, 5); } },
    tackle: { name: "tackle case", say: "a tackle case", kg: 6, make(m) { m.box(0.52, 0.17, 0.26, 0, 0.085, 0, 0x4b5a3c); m.box(0.54, 0.05, 0.28, 0, 0.19, 0, 0x3f4c33); for (const x of [-0.16, 0.16]) m.box(0.05, 0.07, 0.02, x, 0.16, 0.145, 0xa89a6a); m.pipe([[-0.09, 0.21, 0], [-0.07, 0.27, 0], [0.07, 0.27, 0], [0.09, 0.21, 0]], 0.012, 0x2c2a26, 5); } },
    prop: { name: "propeller", say: "a bronze wheel", kg: 140, make(m) { m.cyl([0, 0.0, 0], [0, 0.26, 0], 0.14, 0.10, 12, 0xa8823c); for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283, c = Math.cos(a), s = Math.sin(a), P = (r, w, y) => [c * r - s * w, y, s * r + c * w]; m.quad(P(0.10, -0.10, 0.06), P(0.34, -0.22, 0.02), P(0.34, 0.20, 0.20), P(0.10, 0.08, 0.18), 0xb08a42); m.quad(P(0.34, -0.22, 0.02), P(0.58, -0.10, 0.05), P(0.56, 0.12, 0.17), P(0.34, 0.20, 0.20), 0xa07a36); } } },
    bell: { name: "bell", say: "her bell", kg: 22, make(m) { m.cyl([0, 0, 0], [0, 0.05, 0], 0.17, 0.15, 16, 0xa8863e); m.cyl([0, 0.05, 0], [0, 0.22, 0], 0.15, 0.10, 16, 0xb08e46, false); m.cyl([0, 0.22, 0], [0, 0.27, 0], 0.10, 0.03, 16, 0xa8863e); m.pipe([[-0.04, 0.26, 0], [-0.04, 0.33, 0], [0.04, 0.33, 0], [0.04, 0.26, 0]], 0.014, 0x8f7132, 5); m.lump(0, -0.02, 0, 0.035, 0.04, 0.035, 0x4a3a22, 2, 1); } },
    telegraph: { name: "telegraph", say: "an engine telegraph", kg: 28, make(m) { m.cyl([0, 0, 0], [0, 0.62, 0], 0.10, 0.06, 10, 0xa07c38); m.cyl([-0.09, 0.80, 0], [0.09, 0.80, 0], 0.19, 0.19, 18, 0xb28d44); m.cyl([-0.095, 0.80, 0], [0.095, 0.80, 0], 0.15, 0.15, 18, 0xdcd6c2); m.box(0.03, 0.32, 0.04, 0.12, 0.94, 0.02, 0x8b6a2e, 0.3); m.lump(0.12, 1.1, 0.07, 0.035, 0.035, 0.035, 0x5a2d22, 4, 1); } },
    towhook: { name: "tow hook", say: "a tow hook", kg: 210, make(m) { m.box(0.24, 0.24, 0.7, 0, 0.2, 0, 0x5d5148); m.pipe([[0, 0.2, 0.32], [0, 0.22, 0.6], [0, 0.42, 0.72], [0, 0.56, 0.55], [0, 0.5, 0.42]], 0.075, 0x6a5b4e, 8); m.cyl([-0.2, 0.2, -0.28], [0.2, 0.2, -0.28], 0.06, 0.06, 8, 0x8b7a58); } },
    genset: { name: "generator", say: "a generator", kg: 260, make(m) { m.box(0.62, 0.12, 1.2, 0, 0.06, 0, 0x4a4d48); m.cyl([0, 0.42, -0.58], [0, 0.42, -0.02], 0.27, 0.27, 14, 0x56705e); m.box(0.46, 0.5, 0.56, 0, 0.38, 0.28, 0x4f6756); for (let i = 0; i < 4; i++) m.box(0.5, 0.03, 0.05, 0, 0.66, 0.1 + i * 0.12, 0x6c7a68); m.cyl([0, 0.42, -0.6], [0, 0.42, -0.66], 0.10, 0.10, 10, 0xa8823c); } },
    sextant: { name: "sextant", say: "a sextant, in its box", kg: 4, make(m) { m.box(0.30, 0.13, 0.28, 0, 0.065, 0, 0x6d4526); m.box(0.305, 0.05, 0.285, 0, 0.155, 0, 0x7a4e2c); m.box(0.05, 0.05, 0.02, 0, 0.13, 0.148, 0xb8954a); m.pipe([[-0.05, 0.18, 0], [-0.04, 0.22, 0], [0.04, 0.22, 0], [0.05, 0.18, 0]], 0.009, 0xb8954a, 5); } },
    strongbox: { name: "strongbox", say: "a skipper's strongbox", kg: 24, make(m) { m.box(0.46, 0.26, 0.32, 0, 0.13, 0, 0x3c4a44); m.box(0.48, 0.04, 0.34, 0, 0.27, 0, 0x35423c); m.box(0.08, 0.09, 0.02, 0, 0.19, 0.17, 0xa08a52); for (const x of [-1, 1]) m.pipe([[x * 0.235, 0.16, -0.06], [x * 0.27, 0.2, -0.05], [x * 0.27, 0.2, 0.05], [x * 0.235, 0.16, 0.06]], 0.011, 0x8b7a52, 5); } },
    gypsy: { name: "winch gear", say: "a bronze winch gear", kg: 320, make(m) { m.cyl([0, 0.0, 0], [0, 0.22, 0], 0.46, 0.46, 20, 0xa57f3c); for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283; m.box(0.09, 0.2, 0.07, Math.cos(a) * 0.49, 0.11, Math.sin(a) * 0.49, 0x98742f, 0, -a, 0); } m.cyl([0, -0.03, 0], [0, 0.34, 0], 0.14, 0.14, 12, 0x8a6a2c); } },
    whisky: { name: "case of whisky", say: "a case of old whisky", kg: 15, make(m) { m.box(0.46, 0.05, 0.34, 0, 0.025, 0, 0x80633e); for (const z of [-0.16, 0.16]) m.box(0.46, 0.24, 0.025, 0, 0.14, z, 0x80633e); for (const x of [-0.22, 0.22]) m.box(0.025, 0.24, 0.34, x, 0.14, 0, 0x80633e); for (let i = 0; i < 6; i++) m.cyl([-0.14 + (i % 3) * 0.14, 0.05, i < 3 ? -0.075 : 0.075], [-0.14 + (i % 3) * 0.14, 0.34, i < 3 ? -0.075 : 0.075], 0.042, 0.018, 8, 0x5b4a24); } },
    copper: { name: "copper", say: "a drum of copper", kg: 520, make(m) { for (const z of [-0.36, 0.36]) m.cyl([0, 0.55, z - 0.03], [0, 0.55, z + 0.03], 0.55, 0.55, 20, 0x77603f); m.cyl([0, 0.55, -0.33], [0, 0.55, 0.33], 0.42, 0.42, 20, 0xa5602f); for (let i = 0; i < 9; i++) m.cyl([0, 0.55, -0.29 + i * 0.072 - 0.02], [0, 0.55, -0.29 + i * 0.072 + 0.02], 0.445, 0.445, 18, 0xb4703a); } },
    outboards: { name: "outboards", say: "a crate of outboards", kg: 240, make(m) { m.box(1.3, 0.08, 0.8, 0, 0.04, 0, 0x7b6243); for (const x of [-0.6, 0.6]) for (const z of [-0.36, 0.36]) m.box(0.07, 0.8, 0.07, x, 0.44, z, 0x6f573a); for (const y of [0.35, 0.75]) for (const z of [-0.38, 0.38]) m.box(1.3, 0.09, 0.025, 0, y, z, 0x80663f); for (const x of [-0.3, 0.3]) { m.lump(x, 0.55, 0, 0.18, 0.2, 0.26, 0xb6b9b4, 6, 2); m.cyl([x, 0.45, 0.02], [x, 0.12, 0.06], 0.06, 0.05, 8, 0x3c4348); } } },
    blade: { name: "propeller blade", say: "a blade off her wheel", kg: 610, make(m) { const P = [[-0.34, 0.0], [-0.5, 0.5], [-0.42, 1.1], [-0.05, 1.65], [0.34, 1.3], [0.46, 0.7], [0.3, 0.0]]; for (let i = 1; i + 1 < P.length; i++) { const a = P[0], b = P[i], c = P[i + 1], th = 0.06; m.quad([a[0], th + 0.05, a[1]], [b[0], th + 0.02, b[1]], [c[0], th + 0.1, c[1]], [c[0], th + 0.1, c[1]], 0xb18a42); m.quad([a[0], 0, a[1]], [c[0], 0.05, c[1]], [b[0], 0, b[1]], [b[0], 0, b[1]], 0x9a7634); } m.cyl([-0.3, 0.06, 0.0], [0.3, 0.06, 0.0], 0.16, 0.16, 12, 0xa07c38); } },
    silver: { name: "silver service", say: "a silver service", kg: 12, make(m) { m.box(0.56, 0.06, 0.4, 0, 0.03, 0, 0xbfc0b8); m.cyl([-0.12, 0.06, 0], [-0.12, 0.2, 0], 0.08, 0.1, 12, 0xd2d3cb); m.cyl([-0.12, 0.2, 0], [-0.12, 0.27, 0], 0.09, 0.02, 12, 0xc6c7bf); m.pipe([[-0.2, 0.1, 0], [-0.27, 0.17, 0], [-0.29, 0.22, 0]], 0.016, 0xc6c7bf, 6); m.pipe([[-0.04, 0.2, 0], [0.02, 0.17, 0], [-0.03, 0.1, 0]], 0.01, 0xc6c7bf, 5); m.cyl([0.12, 0.06, 0.07], [0.12, 0.16, 0.07], 0.05, 0.065, 10, 0xd2d3cb); m.cyl([0.15, 0.06, -0.09], [0.15, 0.13, -0.09], 0.05, 0.06, 10, 0xd2d3cb); } },
    aurorabell: { name: "the Aurora's bell", say: "the Aurora's own bell", kg: 95, make(m) { const s = 1.9; m.cyl([0, 0, 0], [0, 0.05 * s, 0], 0.17 * s, 0.15 * s, 18, 0xb08c40); m.cyl([0, 0.05 * s, 0], [0, 0.22 * s, 0], 0.15 * s, 0.10 * s, 18, 0xb99548, false); m.cyl([0, 0.22 * s, 0], [0, 0.27 * s, 0], 0.10 * s, 0.03 * s, 18, 0xb08c40); m.pipe([[-0.08, 0.5, 0], [-0.08, 0.64, 0], [0.08, 0.64, 0], [0.08, 0.5, 0]], 0.025, 0x8f7132, 6); } },
    gold: { name: "the gold", say: "the purser's gold", kg: 330, make(m) { m.box(0.78, 0.36, 0.46, 0, 0.18, 0, 0x54402a); for (const x of [-0.28, 0.28]) m.box(0.06, 0.38, 0.48, x, 0.185, 0, 0x4a4a46); for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) m.box(0.125, 0.06, 0.2, -0.28 + i * 0.14, 0.375, -0.105 + j * 0.21, 0xd9ab3c); for (const x of [-1, 1]) m.pipe([[x * 0.39, 0.24, -0.08], [x * 0.45, 0.28, -0.06], [x * 0.45, 0.28, 0.06], [x * 0.39, 0.24, 0.08]], 0.016, 0x8f8a7a, 6); } },
  };
  for (const k in T) T[k].key = k;

  const boatPlan = (t) => (t < 0.18 ? lerp(0.84, 1, t / 0.18) : t > 0.5 ? 1 - ((t - 0.5) / 0.5) ** 2.3 : 1);
  const shipPlan = (t) => (t < 0.16 ? 0.42 + 0.58 * Math.sin(t / 0.16 * 1.5708) : t > 0.7 ? 1 - ((t - 0.7) / 0.3) ** 2.1 : 1);
  const band = (a, b, c) => (h) => (h < 0.44 ? a : h < 0.5 ? b : c);

  // ---- 1. REEF RUNNER: a charter boat that found the reef she was named for --------
  (function () {
    const w = new Wreck("reef", { list: 0.40, trim: 0.05, sink: 0.25, growth: 60, age: { rust: 0.35, silt: 0.6 } }), W0 = 0xd8d4c4;
    w.room(-2.1, 0.3, 1.0, 2.1, 2.2, 6.8); w.hole(-1.3, 1.1, 4.7, 0.95); w.hole(0.5, 2.1, 1.1, 0.4);
    w.hull({ L: 14.5, B: 4.5, n: 11, sheer: (t) => 1.95 + 0.75 * sm(0.45, 1, t), plan: boatPlan, vee: (t) => 0.45 + 0.55 * sm(0.5, 0.95, t), col: band(0x7a3a30, 0xd9d4c2, 0xcfd2cb), dent: 0.03, gone: (t, h, sd) => sd < 0 && t > 0.72 && t < 0.92 && h < 0.7 });
    w.deck(0.98, -7.2, 0.9, [], 0xb9b09a); w.deck(0.45, 1.0, 6.2, [], 0x8b8371); w.bulkhead(1.0, 0.1, 2.0, [[-0.45, 0.5, 0.55, 1.95]], 0xb3ab98); w.deck(2.12, 1.0, 7.1, [[-0.5, 1.05, 0.6, 2.2]], 0xbdb6a2);
    w.sheet([-1.9, 0.98, -7.15], [1, 0, 0], [0, 1, 0], 3.8, 0.95, [[0.5, 0.35, 1.3, 1.0]], W0, 0.08);
    w.house({ x0: -1.45, x1: 1.45, z0: -1.9, z1: 1.9, y: 0.98, h: 2.05, hex: W0, aft: [[0.85, 0, 1.95, 1.9]], fore: [[0.25, 1.05, 1.35, 1.85], [1.55, 1.05, 2.65, 1.85], [0.9, 0, 2.0, 0.95]], port: [[0.4, 0.95, 1.6, 1.8], [2.0, 0.95, 3.2, 1.8]], star: [[0.4, 0.95, 1.6, 1.8], [2.0, 0.95, 3.2, 1.8]], roof: [] });
    w.P.wheel(0.65, 0.98, 1.1, 0, 0.3); w.box(1.3, 0.75, 0.4, -0.7, 1.35, 1.55, 0x6f5638); w.P.chair(0.62, 0.98, 0.1, Math.PI); w.P.coat(-1.32, 0.98, -0.9, 1.57);
    w.P.bunk(1.15, 0.45, 4.0, 0, 1); w.P.boots(0.5, 0.47, 3.4, 0.7); w.P.case_(-0.2, 0.47, 2.0, 0.4); w.P.bottle(0.45, 0.47, 5.2, 1, true); w.P.shelf(1.55, 0.45, 2.2, -1.57, 0.9);
    w.P.crate(0.9, 0.98, -4.6, 0.3, 0.8); w.P.coil(-0.9, 1.0, -5.7, 0); w.box(1.2, 0.5, 0.55, -0.9, 1.24, -3.4, 0x9a9484);
    // the flying bridge rail, her rod holders, the aerial gone over the side
    w.rails([[-1.4, 3.05, -1.9], [-1.4, 3.05, 1.7], [1.4, 3.05, 1.7], [1.4, 3.05, -1.9]], 0.7, 1.2, 0xb9bab2); w.rails([[1.75, 2.35, 3.0], [0.9, 2.6, 5.6], [0.05, 2.75, 7.0]], 0.7, 1.1, 0xb9bab2); w.m.pipe([[1.2, 3.1, -1], [1.9, 4.6, -1.8], [3.0, 4.9, -3.0]], 0.02, 0xc9c9c0, 5);
    // where the wheel came off: the shaft and the strut, the rudder hanging
    w.m.cyl([0, 0.35, -5.0], [0, 0.05, -7.6], 0.045, 0.045, 7, 0x8e8468); w.m.box(0.05, 0.75, 0.42, 0, 0.1, -7.75, 0x7c7564, 0, 0.5, 0); w.m.cyl([0, 0.7, -6.6], [0, 0.12, -7.1], 0.03, 0.04, 5, 0x7f775f);
    w.name("REEF RUNNER", 0, 1.55, -7.215, Math.PI, 2.3, 0.42, "#27333a");
    w.load({ id: "reef1", thing: "prop", val: 160, x: -2.5, z: -9.2, bed: true, ry: 0.6, rz: 0.2 });
    w.load({ id: "reef2", thing: "compass", val: 90, x: 0.1, y: 1.76, z: 1.55, hand: true });
    w.load({ id: "reef3", thing: "tackle", val: 60, x: 0.25, y: 0.5, z: 5.5, ry: 0.4, hand: true });
    w.done();
  })();

  // ---- 2. PELICAN: a harbor tug, holed in the engine room, down where she stopped ---
  (function () {
    const w = new Wreck("pelican", { list: -0.13, trim: -0.04, sink: -0.5, growth: 110 }), H = 0xb7ab92, D = 2.75;
    w.room(-3.6, 0.6, -8.2, 3.6, D, 3.6); w.hole(3.3, 1.5, -1.8, 1); w.hole(-1.2, D, -2.3, 0.5);
    w.hull({ L: 26, B: 7.6, n: 15, sheer: (t) => 3.55 + 1.7 * sm(0.55, 1, t) + 0.25 * sm(0.2, 0, t), plan: (t) => (t < 0.2 ? 0.55 + 0.45 * Math.sin(t / 0.2 * 1.57) : t > 0.62 ? 1 - ((t - 0.62) / 0.38) ** 2.3 : 1), vee: (t) => Math.max(sm(0.6, 1, t), 0.6 * sm(0.25, 0, t)), col: band(0x6b3028, 0x9c9684, 0x34383a), gone: (t, h, sd) => sd > 0 && t > 0.38 && t < 0.49 && h > 0.3 && h < 0.68 });
    w.deck(D, -12.4, 12.2, [[-1.75, -2.9, -0.65, -1.7]], 0x7d6e58); w.deck(0.75, -8.2, 3.5, [], 0x655a4a); w.bulkhead(-8.2, 0.2, D, []); w.bulkhead(3.55, 0.2, D, []);
    // the house on deck: galley and mess, the ladder down to the engine, the ladder up to the bridge
    w.house({ x0: -2.3, x1: 2.3, z0: -3.4, z1: 5.2, y: D, h: 2.25, hex: H, aft: [[1.8, 0, 2.85, 1.95]], fore: [[0.6, 1.1, 1.4, 1.7], [3.2, 1.1, 4.0, 1.7]], port: [[1.2, 1.1, 1.9, 1.75], [3.4, 1.1, 4.1, 1.75], [6.0, 0.02, 7.0, 1.95]], star: [[3.4, 1.1, 4.1, 1.75], [5.6, 1.1, 6.3, 1.75]], roof: [[0.5, 1.6, 1.7, 2.8]] });
    w.wall(-2.3, 0.1, 2.3, 0.1, D, 2.25, [[2.5, 0, 3.5, 1.95]], H); w.house({ x0: -1.75, x1: 1.75, z0: 0.9, z1: 4.9, y: D + 2.32, h: 2.15, hex: H, aft: [[0.3, 0, 1.3, 1.9]], fore: [[0.2, 1.0, 1.15, 1.75], [1.3, 1.0, 2.2, 1.75], [2.35, 1.0, 3.3, 1.75]], port: [[0.5, 1.0, 1.7, 1.75], [2.1, 1.0, 3.5, 1.75]], star: [[0.5, 1.0, 1.7, 1.75], [2.1, 1.0, 3.5, 1.75]], roof: [], roofHex: 0xa89c84 });
    w.P.ladder(-1.2, 0.75, -2.85, 0, 2.0); w.P.ladder(1.1, D, 2.85, Math.PI, 2.3); w.P.table(-1.2, D, -1.6 + 3.4, 1.57, 1.5); w.P.chair(-0.3, D, 2.4, 0.6, true); w.P.stove(1.75, D, -2.6, -1.57); w.P.mug(-1.2, D + 0.77, 2.1, 0.3); w.P.mug(-1.15, D + 0.77, 1.4, 1.3); w.P.bunk(-1.8, D, 4.0, 0, 2); w.P.boots(-1.1, D + 0.02, 3.5, 1.2); w.P.frame(-0.4, D + 1.5, 0.14, 0); w.P.coat(1.9, D, -0.4, -1.57); w.P.locker(0.2, D, 4.85, Math.PI, true);
    w.P.engine(0.0, 0.78, -2.6, 0, 7); w.P.pipes(-2.6, 2.1, -3, 0, 8, 4); w.P.pipes(2.4, 2.2, -5.0, 0, 5, 3); w.P.drum(-2.5, 0.78, 2.4, 0.3); w.P.drum(-1.9, 0.78, 2.9, 1.1, true); w.P.shelf(1.4, 0.78, 3.3, Math.PI, 1.4);
    w.P.wheel(0, D + 2.35, 3.8, 0, 0.55); w.box(3.0, 0.95, 0.4, 0, D + 2.8, 4.6, 0x7a6244); w.P.chair(-1.1, D + 2.35, 2.2, 1.0);
    // funnel, mast gone over, tow gear, the big rope fender on her nose
    w.m.cyl([0, D + 2.3, -1.6], [0.15, D + 4.8, -1.9], 0.72, 0.68, 14, 0x3a3a38, false); w.solid(0.05, D + 3.5, -1.75, 1.2, 2.5, 1.2); w.m.cyl([0.13, D + 4.3, -1.85], [0.14, D + 4.6, -1.88], 0.71, 0.70, 14, 0xa8553a, false);
    w.m.cyl([0, D + 4.5, 1.6], [3.6, D + 2.6, -2.8], 0.09, 0.05, 7, 0x8d8468); w.P.winch(0, D, -5.6, 0, 1.9); for (const x of [-2.6, 2.6]) for (const z of [-9.5, 7.6]) { w.m.cyl([x * (z > 0 ? 0.75 : 1), D, z], [x * (z > 0 ? 0.75 : 1), D + 0.7, z], 0.14, 0.17, 9, 0x4b4a44); }
    { const P = []; for (let i = 0; i <= 10; i++) { const a = -1.15 + 2.3 * i / 10; P.push([Math.sin(a) * 2.35, 4.7 - 0.25 * Math.abs(a), 9.5 + Math.cos(a) * 3.2]); } w.m.pipe(P, 0.24, 0x4d4538, 8); }
    w.rails([[-2.3, D + 2.32, -3.3], [-2.3, D + 2.32, 0.8]], 0.95, 1.3); w.rails([[2.3, D + 2.32, -3.3], [2.3, D + 2.32, 0.8]], 0.95, 1.3);
    w.name("PELICAN", 2.32, D + 1.98, -1.4, 1.571, 2.2, 0.4); w.name("PELICAN", 1.85, 4.5, 10.35, 0.98, 1.9, 0.4, null, -0.14);
    w.hang({ w: 1.5, h: 0.06, d: 1.7, x: 1.5, y: D + 1.9, z: -1.5, rz: 0.5, hex: 0x8a7a62, near: 1.7 });
    w.load({ id: "pel1", thing: "bell", val: 140, x: 0, y: D + 2.05, z: 5.42, hand: true, gate: "pelBell" });
    w.load({ id: "pel2", thing: "telegraph", val: 170, x: 1.05, y: D + 2.35, z: 3.7, hand: true });
    w.load({ id: "pel3", thing: "towhook", val: 230, x: 0, y: D + 0.03, z: -7.6, ry: Math.PI });
    w.load({ id: "pel4", thing: "genset", val: 280, x: 2.0, y: 0.8, z: -6.4, ry: 0.2, roomy: true, gate: "pelDoor" });
    w.gate({ id: "pelBell", kind: "pry", x: 0, y: D + 1.95, z: 5.25, nx: 0, ny: 0, nz: 1, need: 5 });
    // the watertight door across the after engine room, warped into its frame
    w.gate({ id: "pelDoor", kind: "pry", x: 2.3, y: 1.6, z: -5.02, nx: 0, ny: 0, nz: 1, need: 9, door: { w: 1.0, h: 1.75, y: 0.8, hinge: 1, hex: 0x6f7568 } });
    w.wall(-3.7, -5.05, 3.7, -5.05, 0.78, 1.95, [[5.5, 0, 6.5, 1.75]], 0x6d6455);
    w.done();
  })();

  // ---- 3. TRAWLER 7: her own nets took her over; she lies on her side in them -------
  (function () {
    const w = new Wreck("trawler", { list: 1.28, trim: 0.03, sink: 3.35, growth: 120, age: { silt: 0.8 } }), D = 3.6, H = 0xa9b0a6;
    w.room(-3.9, 0.4, -6.5, 3.9, D, 9.5); w.hole(0, D, -3.6, 1); w.hole(1.2, D, 6.2, 0.4);
    w.hull({ L: 32, B: 8.4, n: 17, sheer: (t) => 4.5 + 2.2 * sm(0.5, 1, t), plan: (t) => (t < 0.12 ? lerp(0.7, 1, t / 0.12) : t > 0.6 ? 1 - ((t - 0.6) / 0.4) ** 2.2 : 1), vee: (t) => Math.max(sm(0.55, 1, t), 0.55 * sm(0.3, 0, t)), col: band(0x4a5a4e, 0xb3ac98, 0x2f4d5a), gone: (t, h, sd) => sd > 0 && t > 0.55 && t < 0.62 && h > 0.45 && h < 0.7 });
    w.deck(D, -15.5, 15.0, [[-1.3, -4.9, 1.3, -2.3], [0.6, 5.6, 1.8, 6.8]], 0x7a705c); w.deck(0.9, -6.5, 9.5, [], 0x5f574a); w.bulkhead(-6.5, 0.3, D, []); w.bulkhead(1.5, 0.3, D, [[0.4, 1.0, 1.5, 2.9]]); w.bulkhead(9.5, 0.3, D, []);
    w.house({ x0: -2.6, x1: 2.6, z0: 3.4, z1: 9.4, y: D, h: 2.3, hex: H, aft: [[3.2, 0, 4.25, 1.95]], fore: [[0.5, 1.1, 1.5, 1.75], [2.1, 1.1, 3.1, 1.75], [3.7, 1.1, 4.7, 1.75]], port: [[0.8, 1.0, 1.7, 1.75], [3.6, 1.0, 4.6, 1.75]], star: [[0.8, 1.0, 1.7, 1.75]], roof: [[-1.9, 4.2, -0.8, 5.3]] });
    w.wall(-2.6, 6.9, 0.5, 6.9, D, 2.3, [[1.0, 0, 2.0, 1.95]], H);
    w.house({ x0: -2.1, x1: 2.1, z0: 3.9, z1: 8.4, y: D + 2.36, h: 2.15, hex: H, aft: [[0.4, 0, 1.4, 1.9]], fore: [[0.2, 0.95, 1.3, 1.75], [1.5, 0.95, 2.7, 1.75], [2.9, 0.95, 4.0, 1.75]], port: [[0.6, 0.95, 1.8, 1.75], [2.4, 0.95, 3.8, 1.75]], star: [[0.6, 0.95, 1.8, 1.75], [2.4, 0.95, 3.8, 1.75]], roof: [] });
    // six men lived below the house
    for (const z of [3.4, 5.6, 7.8]) { w.P.bunk(-2.6, 0.93, z, 0, 2); w.P.bunk(2.9, 0.93, z, 0, 2); } w.P.boots(0.4, 0.95, 7.4, 1); w.P.boots(-0.8, 0.95, 4.4, 2.2); w.P.case_(-1.4, 0.95, 6.6, 1.3, 0x3f4a55); w.P.frame(1.0, 2.2, 9.44, Math.PI); w.P.coat(0.3, 1.15, 9.42, Math.PI); w.P.coat(1.7, 1.15, 9.42, Math.PI); w.P.locker(-0.6, 0.93, 9.2, Math.PI, true); w.P.doll(0.6, 0.95, 5.0, 0.5); w.P.ladder(1.2, 0.93, 6.9, Math.PI, 2.7); w.P.table(0, 0.93, 3.2, 0, 1.3); w.P.mug(-1.5, 0.96, 3.0, 0);
    // the fish hold: pen boards, ice, boxes
    for (const z of [-5.4, -3.2, -1.0]) w.box(0.08, 1.5, 1.7, z < -3 ? -1.7 : 1.8, 1.65, z, 0x7b6a4e); for (let i = 0; i < 7; i++) w.P.crate(-2.7 + (i % 3) * 0.75, 0.93 + (i > 3 ? 0.42 : 0), -5.6 + (i * 1.3) % 4, i, 0.62);
    w.P.table(-1.9, D, 5.0, 1.57, 1.3); w.P.stove(-2.1, D, 8.6, 1.57); w.P.desk(1.7, D, 8.0, -1.57); w.P.shelf(0.9, D, 9.2, Math.PI, 1.2); w.P.wheel(0, D + 2.4, 7.4, 0, 0.45); w.box(3.6, 0.9, 0.42, 0, D + 2.82, 8.1, 0x6a5a40); w.P.chair(-0.9, D + 2.4, 6.0, 0.4, true);
    // gantry, net drum, trawl doors, boom, the mast with its lamps
    for (const x of [-2.9, 2.9]) { w.m.cyl([x, D, -13.6], [x * 0.85, D + 4.6, -14.4], 0.16, 0.13, 8, 0x8a5a38); w.solid(x * 0.93, D + 2.3, -14.0, 0.34, 4.6, 0.34); } w.m.cyl([-2.6, D + 4.6, -14.4], [2.6, D + 4.6, -14.4], 0.14, 0.14, 8, 0x8a5a38); w.box(5.2, 0.3, 0.3, 0, D + 4.6, -14.4, 0x7f5434);
    w.m.cyl([-1.9, D + 0.95, -11.0], [1.9, D + 0.95, -11.0], 0.55, 0.55, 14, 0x4e6a58); w.solid(0, D + 0.95, -11, 3.8, 1.0, 1.0); for (const x of [-1.95, 1.95]) w.m.cyl([x - 0.04, D + 0.95, -11], [x + 0.04, D + 0.95, -11], 0.95, 0.95, 16, 0x7a5338); w.box(1.7, 1.1, 0.12, 3.6, D + 0.9, -13.0, 0x7b5a3c, 0, 1.4, 0); w.P.winch(0, D, 1.6, 0, 2.2);
    w.m.cyl([0, D + 4.6, 5.0], [0, D + 10.0, 5.0], 0.16, 0.08, 8, 0x8b8272); w.m.cyl([0, D + 1.0, 2.8], [0.8, D + 6.4, -4.2], 0.13, 0.09, 8, 0x8b8272); w.solid(0.4, D + 3.7, -0.7, 0.3, 0.3, 8.6, -0.65, -0.11, 0); w.rails([[-3.4, D + 1.6, 9.6], [-1.6, D + 2.6, 13.6]], 0.8, 1.1);
    w.name("TRAWLER 7", 3.3, 5.0, 11.6, 0.87, 2.6, 0.5, null, -0.16); w.name("T 7", 0, D + 4.2, 8.52, 0, 1.4, 0.42, "#2b3a3f");
    // net over everything: the drum's end of it, and a curtain across the wheelhouse door
    w.net({ a: [-2.2, D + 1.4, -11.2], b: [2.4, D + 1.0, -10.4], c: [4.8, D - 1.6, -4.5], d: [4.6, D + 2.4, -6.6], n: 12 }); w.net({ a: [4.4, D + 5.2, 3.4], b: [4.4, D + 0.3, 2.8], c: [4.5, 0.6, -4.0], d: [4.9, 2.8, -4.4], n: 12 }); w.net({ a: [2.7, D + 0.1, 2.9], b: [-1.2, D + 0.2, 3.0], c: [-1.0, D + 2.5, 3.1], d: [2.7, D + 2.7, 3.0], n: 8, gate: "trNet" });
    w.gate({ id: "trNet", kind: "net", x: 0.9, y: D + 1.1, z: 2.9, nx: 0, ny: 0, nz: -1, need: 5, net: 2 });
    w.hang({ w: 1.6, h: 0.07, d: 1.5, x: 2.2, y: 2.5, z: -1.2, rz: 0.2, hex: 0x6f6350, near: 1.8 });
    w.load({ id: "trw1", thing: "gypsy", val: 330, x: 0.0, y: D + 0.05, z: -1.0, ry: 0.3, lie: true });
    w.load({ id: "trw2", thing: "sextant", val: 240, x: 1.95, y: D + 0.78, z: 8.4, ry: -1.4, hand: true, gate: "trNet" });
    w.load({ id: "trw3", thing: "strongbox", val: 290, x: -2.05, y: 1.05, z: 9.1, ry: 0.4, hand: true, gate: "trBox" });
    w.gate({ id: "trBox", kind: "pry", x: -2.05, y: 1.1, z: 8.9, nx: 0, ny: 0, nz: -1, need: 8 });
    w.done();
  })();

  // ---- 4. THE BOXSHIP: broke her back on a swell; two halves and what she carried ---
  function can(w, x, y, z, ry, rx, rz, hex, open) {     // a twenty-foot box, ribbed, its doors at -z
    const m = w.m, own = m.m, THREE = window.THREE; m.m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, "YXZ")), new THREE.Vector3(1, 1, 1));
    const M0 = m.m, W = 2.44, H = 2.6, L = 6.06, q = new THREE.Quaternion().setFromRotationMatrix(M0), so = (px, py, pz, a, b, c) => { const p = new THREE.Vector3(px, py, pz).applyMatrix4(M0); w.sol.push({ p: p.toArray(), q, h: [a / 2, b / 2, c / 2] }); };
    const N = 20; for (const s of [-1, 1]) for (let i = 0; i < N; i++) { const a = -L / 2 + i * L / N, b = a + L / N, i0 = i % 2 ? 0.05 : 0, i1 = i % 2 ? 0 : 0.05; m.quad([s * (W / 2 - i0), 0.1, a], [s * (W / 2 - i1), 0.1, b], [s * (W / 2 - i1), H - 0.08, b], [s * (W / 2 - i0), H - 0.08, a], hex); }
    m.occ = open ? 0.2 : 0.1; m.box(W, 0.12, L, 0, 0.06, 0, 0x5b4a38); m.occ = 1; m.quad([-W / 2, H - 0.06, -L / 2], [W / 2, H - 0.06, -L / 2], [W / 2, H - 0.06, L / 2], [-W / 2, H - 0.06, L / 2], hex); m.quad([-W / 2, 0.1, L / 2 - 0.05], [W / 2, 0.1, L / 2 - 0.05], [W / 2, H - 0.05, L / 2 - 0.05], [-W / 2, H - 0.05, L / 2 - 0.05], hex);
    for (const s of [-1, 1]) { for (const e of [-1, 1]) { m.box(0.14, H, 0.14, s * (W / 2 - 0.05), H / 2, e * (L / 2 - 0.05), hex); } m.box(0.1, 0.12, L, s * (W / 2 - 0.04), H - 0.06, 0, hex); }
    if (!open) for (const s of [-1, 1]) { m.box(W / 2 - 0.02, H - 0.2, 0.06, s * W / 4, H / 2, -L / 2 + 0.03, hex); for (const k of [0.3, 0.75]) m.cyl([s * W / 2 * k, 0.15, -L / 2 - 0.05], [s * W / 2 * k, H - 0.15, -L / 2 - 0.05], 0.025, 0.025, 6, 0x9a9484); }
    else if (open !== 2) for (const s of [-1, 1]) m.box(W / 2 - 0.02, H - 0.2, 0.06, s * (W / 2 + 0.45), H / 2, -L / 2 - 0.42, hex, 0, s * 0.85, 0);
    m.m = own;
    so(0, 0.06, 0, W, 0.14, L); so(0, H - 0.05, 0, W, 0.12, L); so(W / 2, H / 2, 0, 0.12, H, L); so(-W / 2, H / 2, 0, 0.12, H, L); so(0, H / 2, L / 2, W, H, 0.12); if (!open) so(0, H / 2, -L / 2, W, H, 0.12);
  }
  const PAINT = [0x9c4a34, 0x3d6272, 0x7d7c46, 0x6d6f6c, 0xa9713a, 0x4b6a52];
  (function () {
    const D = 8.2, plan = shipPlan, vee = (t) => Math.max(sm(0.74, 1, t), 0.7 * sm(0.2, 0, t)), col = band(0x6a2d26, 0xa39c88, 0x2e4a5c), O = { L: 72, B: 13, sheer: (t) => D + 2.6 * sm(0.84, 0.97, t), plan, vee, col, dent: 0.12, sub: 1 };
    // the after half: house, engine casing, one hold open at the break
    const w = new Wreck("boxship", { dx: -2.5, dz: -1.5, yaw: 0.05, list: 0.10, trim: -0.03, sink: -1.2, growth: 150 });
    w.room(-6.4, 1.0, -21.5, 6.4, D, 0.5); w.hole(0, 4.5, 1.2, 1); w.hole(0, D, -7, 1); w.hole(0, D, -13, 1); w.room(-6, 0.8, -32, 6, D, -21.5); w.hole(-3.3, D, -24.2, 0.5);
    const tear = (t, h, sd) => t > 0.47 - 0.035 * Math.sin(h * 9 + sd) - (h > 0.6 ? 0.03 : 0);
    w.hull(Object.assign({ n: 17, z: [-36, 2], gone: tear }, O)); w.deck(1.15, -21.4, 0.4, [], 0x5c5144); w.deck(D, -35.8, -20.6, [[-4.0, -25.0, -2.6, -23.6]], 0x74684f); w.bulkhead(-21.4, 0.8, D, [[-5.2, 1.3, -4.0, 3.3]], 0x6d5f4c); for (const s of [-1, 1]) w.deck(D, -20.6, -0.8, [], 0x74684f, (x) => x * s > 4.9); w.bulkhead(-10.4, 0.8, D - 0.1, [[-6.6, 0, 6.6, 2.2], [-3, 2, 3, 6]], 0x6d5f4c);
    // four storeys of house over the engine
    for (let i = 0; i < 4; i++) { const y = D + i * 2.62, r = i === 3 ? 4.0 : 5.4, win = []; for (let k = 0; k < 4; k++) win.push([0.9 + k * 1.45, 1.05, 1.7 + k * 1.45, 1.8]); w.house({ x0: -r, x1: r, z0: -32.6, z1: -26.4, y, h: 2.55, hex: 0xc3bfae, aft: [[r - 0.55, 0, r + 0.55, 2.0]], fore: i === 3 ? [[0.3, 0.9, 1.7, 1.9], [1.9, 0.9, 3.9, 1.9], [4.1, 0.9, 6.1, 1.9], [6.3, 0.9, 7.7, 1.9]] : [[0.7, 1.0, 1.5, 1.8], [2.6, 1.0, 3.4, 1.8], [r * 2 - 3.4, 1.0, r * 2 - 2.6, 1.8], [r * 2 - 1.5, 1.0, r * 2 - 0.7, 1.8]], port: win, star: i === 0 ? win.concat([[0.02, 0, 0.0, 0]]) : win, roof: i < 3 ? [[-0.7, -28.4, 0.7, -26.9]] : [], roofHex: 0xb0ab98 }); if (i < 3) { w.P.ladder(0, y, -26.62, Math.PI, 2.6); w.wall(-r, -29.3, r, -29.3, y, 2.55, [[r - 0.6, 0, r + 0.6, 2.0]], 0xb5b09e); w.P.bunk(-r + 0.6, y, -31.2, 0, 1); w.P.bunk(r - 0.6, y, -31.2, 0, 1); w.P.locker(-2.0, y, -32.2, 0, i === 1); w.P.desk(2.2, y, -32.0, 0); w.P.chair(2.3, y, -31.0, 3, i === 2); w.P.boots(-r + 1.5, y + 0.02, -30.6, 0.6); if (i === 1) { w.P.frame(2.2, y + 1.5, -32.53, 0); w.P.table(-2.6, y, -27.8, 0, 2.0); w.P.chair(-2.6, y, -26.9, 3.1); w.P.stove(3.6, y, -27.2, -1.57); w.P.mug(-3.0, y + 0.77, -27.7, 1); } } }
    w.box(5.4, 0.95, 0.5, 0, D + 3 * 2.62 + 0.5, -26.95, 0x6b6a5e); w.P.wheel(0, D + 3 * 2.62, -27.8, 0, 0.3); w.m.cyl([2.6, D + 7.9, -33.6], [2.6, D + 14.0, -34.0], 1.1, 1.0, 14, 0x2e4a5c, false); w.solid(2.6, D + 11, -33.8, 1.8, 6.2, 1.8); w.m.cyl([0, D + 10.5, -30], [0, D + 15, -30], 0.12, 0.08, 7, 0xb3ad9a); w.rails([[-6.2, D, -35], [-6.4, D, -21]], 1.05, 1.5); w.rails([[6.2, D, -35], [6.4, D, -21]], 1.05, 1.5);
    w.P.engine(0, 1.1, -27.6, 0, 9); w.P.pipes(3.8, 4.2, -27, 0, 9, 4); w.P.ladder(-3.3, 1.2, -24.9, 0, 7.1); w.box(9, 0.08, 1.4, 0, 4.4, -24.0, 0x6d6450); w.name("ORION TRADER", 0, D + 2.0, -32.68, Math.PI, 3.6, 0.55, "#2c3a40");
    // boxes still in her hold, one hanging in its lashings over the break
    can(w, -3.6, 1.25, -15.6, 0, 0, 0, PAINT[0]); can(w, -3.6, 3.9, -15.6, 0, 0, 0.02, PAINT[1]); can(w, 3.4, 1.25, -15.8, 0.05, 0, 0, PAINT[3]); can(w, -0.1, 1.25, -15.6, 0, 0, 0, PAINT[2]); can(w, 3.5, 1.25, -6.0, 0.12, 0, 0.0, PAINT[4], 1); can(w, -3.7, 1.25, -5.6, -0.1, 0, 0, PAINT[5]); can(w, -3.2, 3.95, -5.0, 0.3, 0.12, 0.1, PAINT[0]);
    w.hang({ w: 2.44, h: 2.6, d: 6.06, x: -0.6, y: 7.9, z: -4.6, rx: 0.42, rz: 0.12, hex: PAINT[1], near: 3.0, can: true, cables: [[-4.9, D + 0.1, -7.6], [4.9, D + 0.1, -7.6]] });
    w.load({ id: "box1", thing: "whisky", val: 320, x: 3.6, y: 1.4, z: -4.2, ry: 0.3, hand: true });
    w.load({ id: "box4", thing: "blade", val: 760, x: 5.4, z: -40.5, bed: true, ry: 2.4 });
    // what is left of her wheel, and the rudder
    w.m.cyl([0, 1.9, -34.6], [0, 1.9, -36.6], 0.42, 0.34, 12, 0x8f7338); for (let i = 0; i < 4; i++) { if (i === 1) continue; const a = i / 4 * 6.283 + 0.4, c = Math.cos(a), s = Math.sin(a), P = (r, k, z) => [c * r - s * k, 1.9 + s * r + c * k, -36.2 + z]; w.m.quad(P(0.3, -0.2, -0.2), P(1.6, -0.5, -0.3), P(1.7, 0.35, 0.2), P(0.3, 0.2, 0.2), 0x9c7c3c); } w.box(0.3, 4.4, 1.8, 0, 2.6, -37.9, 0x5a3a30, 0, 0.35, 0);
    w.done();

    // the fore half, slewed off and listing the other way
    const f = new Wreck("boxship", { dx: 6.5, dz: 7.0, yaw: -0.34, list: -0.30, trim: 0.05, sink: -0.4, growth: 130 });
    f.room(-6.4, 1.0, 3.5, 6.4, D, 26); f.hole(0, 4.5, 3.2, 1); f.hole(0, D, 10, 1); f.hole(0, D, 19, 1); f.room(-5, 3.5, 26, 5, D + 2.4, 34); f.hole(2.2, D + 0.6, 26.0, 0.4);
    const tear2 = (t, h, sd) => t < 0.555 + 0.03 * Math.sin(h * 11 - sd * 2) + (h < 0.4 ? 0.02 : 0);
    f.hull(Object.assign({ n: 17, z: [2, 36], gone: tear2 }, O)); f.deck(1.15, 4.0, 26, [], 0x5c5144); f.bulkhead(26.0, 0.8, D + 2.3, [[1.6, 7.1, 2.8, 8.9]], 0x6d5f4c); for (const s of [-1, 1]) f.deck(D, 5.2, 26, [], 0x74684f, (x) => x * s > 4.9); f.deck(D + 2.35, 26, 35.4, [], 0x74684f); f.deck(6.9, 26, 34, [], 0x685c48); f.bulkhead(15.2, 0.8, D - 0.1, [[-6.6, 0, 6.6, 2.4], [-2, 2.2, 5, 6]], 0x6d5f4c);
    can(f, 3.5, 1.25, 9.8, 0, 0, 0, PAINT[4]); can(f, -3.5, 1.25, 9.6, 0.04, 0, 0, PAINT[1], 1); can(f, 0.1, 1.3, 9.0, 0.5, 0.05, 0.15, PAINT[3]); can(f, 3.4, 1.25, 20.8, 0, 0, 0, PAINT[2]); can(f, 3.4, 3.9, 20.6, 0.04, 0, 0, PAINT[0]); can(f, -3.4, 1.25, 20.4, 0, 0, 0, PAINT[5]);
    f.P.winch(0, D + 2.4, 30.5, 1.57, 1.8); f.P.coil(-1.6, D + 2.42, 28.4, 0); f.m.cyl([-0.9, D + 2.4, 33.4], [-0.9, D + 3.1, 33.4], 0.16, 0.2, 9, 0x4b4a44); f.m.cyl([0.9, D + 2.4, 33.4], [0.9, D + 3.1, 33.4], 0.16, 0.2, 9, 0x4b4a44); f.P.shelf(-2.8, 6.95, 27, 1.57, 1.6); f.P.coil(0.4, 7.0, 30, 0); f.P.drum(-1.5, 6.95, 31, 1); f.name("ORION TRADER", 3.75, D + 0.6, 31.2, 0.95, 4.4, 0.75, null, -0.12); f.rails([[-5.6, D + 2.35, 27.5], [-3.0, D + 2.35, 32.5], [-0.5, D + 2.35, 35.4]], 1.05, 1.4);
    // spilled down her side on the sand
    const g = f, B0 = (x, z) => { const p = g.W(x, 0, z); return DW.bedY(p.x, p.z); }; const spill = (x, z, ry, rx, rz, c, open) => { const y = g.L(new window.THREE.Vector3(g.W(x, 0, z).x, B0(x, z), g.W(x, 0, z).z)); can(g, y.x, y.y - 0.3, y.z, ry, (rx || 0) - 0.05, (rz || 0) + 0.30, c, open); return y; };
    spill(-13.5, 11, 1.1, 0.06, 0.05, PAINT[0]); spill(-15.2, 18, 0.3, -0.10, 0, PAINT[2], 1); const S1 = spill(-11.2, 3.4, 2.3, 0.02, 0, PAINT[4], 2);
    // the sealed box: its bars are cut through with the torch, and the copper is inside
    { const ry = 2.3, p = S1, back = 3.0; const n = [Math.sin(ry) * -1, 0, Math.cos(ry) * -1]; f.gate({ id: "boxSeal", kind: "cut", x: p.x + n[0] * back, y: p.y + 1.0, z: p.z + n[2] * back, nx: n[0], ny: 0.0, nz: n[2], w: 1.7, h: 1.7, need: 14, plate: { w: 2.36, h: 2.4, hex: PAINT[4] } }); f.load({ id: "box2", thing: "copper", val: 640, x: p.x + n[0] * 0.6, y: p.y - 0.1, z: p.z + n[2] * 0.6, ry: ry, gate: "boxSeal", drag: [n[0] * 3.6, 0, n[2] * 3.6] }); }
    f.load({ id: "box3", thing: "outboards", val: 560, x: 0.4, y: 1.25, z: 17.6, ry: 0.2 });
    f.done();
  })();

  // ---- 5. THE AURORA: a liner, bow to the shore she never reached -----------------
  (function () {
    const D = 9.2, L = 92, B = 13.4, plan = (t) => (t < 0.14 ? 0.35 + 0.65 * Math.sin(t / 0.14 * 1.57) : t > 0.66 ? 1 - ((t - 0.66) / 0.34) ** 2.2 : 1), vee = (t) => Math.max(sm(0.68, 1, t), 0.75 * sm(0.2, 0, t)), col = (h) => (h < 0.36 ? 0x5e2a24 : h < 0.40 ? 0xb8b09a : h < 0.86 ? 0x23272b : 0xbcb6a4), O = { L, B, sheer: (t) => D + 1.7 * sm(0.72, 1, t) + 0.7 * sm(0.2, 0, t), plan, vee, col, dent: 0.10 };
    const crack = -14, H1 = 2.55, X = 4.7, PALE = 0xc9c3b0;
    const w = new Wreck("aurora", { list: 0.09, trim: -0.02, sink: -1.6, growth: 220 });
    w.room(-6.5, 5.5, -13.5, 6.5, D, 30); w.hole(0, 7.2, -14, 1); w.hole(5.9, 7.2, 21, 0.9); w.room(-2.4, D - 2.7, 9.5, 2.4, D, 15.5);
    w.hull(Object.assign({ n: 25, z: [crack, 46], gone: (t, h, sd) => (t < 0.365 + 0.02 * Math.sin(h * 12 + sd * 2)) || (sd > 0 && t > 0.69 && t < 0.755 && h > 0.45 && h < 0.8) }, O));
    // decks: C below, A with the saloon, B with the boats
    w.deck(D - 2.75, -13.4, 30, [], 0x6b5a48); w.deck(D, -13.6, 43.8, [[-1.6, 10.2, 1.6, 14.6], [-3.2, 36.0, -0.8, 38.4]], 0x7c6a50); w.bulkhead(30, D - 4, D, []);
    const win = (z0, z1, step) => { const o = []; for (let z = z0; z + 0.95 < z1; z += step) o.push([z + 13, 0.75, z + 0.95 + 13, 1.95]); return o; };
    w.house({ x0: -X, x1: X, z0: -13, z1: 30, y: D, h: H1, hex: PALE, aft: [[X - 0.75, 0, X + 0.75, 2.1]], fore: [[X - 0.7, 0, X + 0.7, 2.05], [1.2, 0.8, 2.4, 1.8], [7.0, 0.8, 8.2, 1.8]], port: win(-11.6, 29.4, 1.95).filter((q, i) => i !== 7).concat([[22.6, 0, 23.7, 2.0]]), star: win(-11.6, 29.4, 1.95).filter((q, i) => i !== 12).concat([[22.6, 0, 23.7, 2.0]]), roof: [[-1.9, 9.6, 1.9, 15.2], [0.8, 23.4, 2.6, 25.4]] });
    w.house({ x0: -3.6, x1: 3.6, z0: -9, z1: 27, y: D + H1 + 0.06, h: 2.45, hex: PALE, aft: [[2.9, 0, 4.3, 2.0]], fore: [[0.4, 0.9, 2.0, 1.8], [2.4, 0.9, 4.8, 1.8], [5.2, 0.9, 6.8, 1.8]], port: [[2, 0, 3.1, 2.0], [6, 0.8, 7, 1.7], [10, 0.8, 11, 1.7], [28, 0.8, 29.4, 1.8], [32, 0.8, 33.4, 1.8]], star: [[2, 0, 3.1, 2.0], [6, 0.8, 7, 1.7], [10, 0.8, 11, 1.7], [28, 0.8, 29.4, 1.8], [32, 0.8, 33.4, 1.8]], roof: [[-1.8, 9.9, 1.8, 14.9]] });
    // the stair under the dome: light comes down it
    w.wall(-X, 8.6, X, 8.6, D, H1, [[X - 0.75, 0, X + 0.75, 2.1]], 0x7b5a3c); w.wall(-X, 16.2, X, 16.2, D, H1, [[X - 1.1, 0, X + 1.1, 2.15]], 0x7b5a3c); w.P.stair(0, D - 2.72, 10.4, 0, 9, 2.6, 0.3, 0.48, 0x6b4c32); w.P.stair(-3.4, D, 10.2, 0, 9, 1.5, 0.29, 0.5, 0x6b4c32);
    for (const x of [-1.95, 1.95]) for (const z of [9.7, 15.1]) { w.m.cyl([x, D, z], [x, D + 5.0, z], 0.13, 0.13, 10, 0x8a6a42); w.solid(x, D + 2.5, z, 0.24, 5, 0.24); } w.rails([[-1.95, D + H1 + 0.06, 9.7], [-1.95, D + H1 + 0.06, 15.1], [1.95, D + H1 + 0.06, 15.1], [1.95, D + H1 + 0.06, 9.7]], 0.9, 0.9, 0x9a7a44);
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; w.m.pipe([[Math.cos(a) * 1.9, D + 5.1, 12.4 + Math.sin(a) * 2.6], [Math.cos(a) * 1.4, D + 6.0, 12.4 + Math.sin(a) * 1.9], [0, D + 6.5, 12.4]], 0.04, 0xa79a78, 5); }
    // the dining saloon
    for (let i = 0; i < 6; i++) { const x = i % 2 ? 2.6 : -2.6, z = 18.2 + ((i / 2) | 0) * 3.6; w.P.table(x + (w.rnd() - 0.5), D, z, w.rnd() * 0.6, 1.5, 1.0); for (let k = 0; k < 3; k++) w.P.chair(x + (w.rnd() - 0.5) * 2.4, D, z + (w.rnd() - 0.5) * 2.6, w.rnd() * 6, w.rnd() < 0.6); } w.P.piano(2.9, D, 27.9, 2.6); w.P.chandelier(0, D + H1 - 0.05, 21.5, 0); w.P.lamp(-2.6, D + H1, 18, 0); w.P.lamp(2.6, D + H1, 25, 0); w.P.bottle(1.2, D + 0.01, 19.4, 0.4, true); w.P.bottle(-1.7, D + 0.01, 26.2, 2.4, true); w.P.shelf(-4.3, D, 28.4, 1.57, 1.8); for (const z of [19.5, 24.5]) for (const x of [-1.3, 1.3]) { w.m.cyl([x, D, z], [x, D + H1, z], 0.10, 0.10, 8, 0xa38f66); w.solid(x, D + 1.27, z, 0.2, H1, 0.2); }
    // the passage aft, cabins either hand, somebody's in each
    const doorsP = [], doorsS = []; for (let k = 0; k < 6; k++) { const z = -12.2 + k * 3.5; doorsP.push([z + 13 + (k ? 0.7 : 1.9), 0, z + 13 + (k ? 1.7 : 2.9), 2.0]); doorsS.push([z + 13 + 1.6, 0, z + 13 + 2.6, 2.0]); }
    w.wall(0.85, -13, 0.85, 8.6, D, H1, doorsP, PALE); w.wall(-0.85, -13, -0.85, 8.6, D, H1, doorsS, PALE);
    for (let k = 1; k < 6; k++) { const z = -12.2 + k * 3.5; w.wall(0.85, z, X, z, D, H1, k === 3 ? [[1.4, 0, 2.5, 2.0]] : [], PALE); w.wall(-X, z, -0.85, z, D, H1, k === 4 ? [[1.2, 0, 2.3, 2.0]] : [], PALE); }
    for (let k = 0; k < 6; k++) for (const s of [1, -1]) { if (k === 0 && s > 0) continue; const z = -12.2 + k * 3.5, r = w.rnd(); w.P.bunk(s * 4.15, D, z + 1.9, 0, k % 2 ? 2 : 1); if (r < 0.4) w.P.locker(s * 1.7, D, z + 3.2, Math.PI, r < 0.2); else w.P.desk(s * 2.3, D, z + 0.42, 0); w.P[r < 0.3 ? "case_" : r < 0.65 ? "boots" : "chair"](s * 2.6, D + 0.02, z + 2.2, r * 6, r > 0.8 || undefined); w.P.frame(s * 2.8, D + 1.5, z + 0.05, 0); if (k === 2 && s > 0) w.P.doll(3.3, D + 0.02, z + 1.4, 1.1); if (k === 4) w.P.bath(s * 3.4, D, z + 1.2, 1.57); }
    // the purser: his counter, his shelves, and the safe
    w.P.desk(2.2, D, -10.0, 0); w.P.chair(2.2, D, -11.2, 0.3, true); w.P.shelf(4.45, D, -10.4, -1.57, 1.8); w.P.mug(2.5, D + 0.79, -9.9, 0); w.P.coat(1.4, D, -8.76, Math.PI);
    w.box(1.15, 1.3, 0.08, 3.3, D + 0.68, -12.86, 0x3a4440); w.box(0.08, 1.3, 0.9, 2.74, D + 0.68, -12.42, 0x3a4440); w.box(0.08, 1.3, 0.9, 3.86, D + 0.68, -12.42, 0x3a4440); w.box(1.2, 0.08, 0.95, 3.3, D + 1.36, -12.42, 0x3a4440);
    w.gate({ id: "safe", kind: "cut", x: 3.3, y: D + 0.68, z: -11.93, nx: 0, ny: 0, nz: 1, w: 0.62, h: 0.7, need: 24, plate: { w: 1.06, h: 1.24, hex: 0x46524c, dial: true } });
    w.load({ id: "aur3", thing: "gold", val: 2600, x: 3.3, y: D + 0.08, z: -12.4, ry: 1.5708, gate: "safe", drag: [0, 0, 1.3], gold: true, roomy: true });
    w.load({ id: "aur1", thing: "silver", val: 620, x: -4.2, y: D + 0.08, z: 27.2, ry: 0.3, hand: true });
    // foredeck, mast, the bell on it, ventilators, winches, boats half gone from their falls
    w.box(2.4, 0.7, 2.4, -2.0, D + 0.3, 40.8, 0x6f5a40); for (const s of [-1, 1]) { w.P.winch(s * 2.0, D, 33.4, 0, 1.2); w.m.cyl([s * 3.4, D, 31.6], [s * 3.4, D + 1.7, 31.6], 0.26, 0.26, 10, 0xb8b09a); w.m.cyl([s * 3.4, D + 1.6, 31.5], [s * 3.4, D + 2.0, 32.1], 0.3, 0.46, 10, 0xb8b09a, false); }
    w.m.cyl([0, D, 35.0], [0.4, D + 13, 33.6], 0.30, 0.18, 10, 0x8c7248); w.solid(0.2, D + 6.5, 34.3, 0.5, 13, 0.5, -0.11, 0, -0.03); w.m.cyl([0.1, D + 4.4, 34.55], [0.1, D + 4.4, 35.35], 0.05, 0.05, 6, 0x8c7248); w.load({ id: "aur2", thing: "aurorabell", val: 820, x: 0.12, y: D + 3.62, z: 35.3, ry: 0, gate: "aurBell", hung: true }); w.gate({ id: "aurBell", kind: "pry", x: 0.1, y: D + 4.3, z: 35.3, nx: 0, ny: 0, nz: 1, need: 11 });
    const rl = []; for (let z = 31; z < 45.5; z += 2.4) rl.push(z); for (const s of [-1, 1]) { w.rails(rl.map((z) => [s * (w.hb(z, w.rail(z) - 0.05) - 0.08), w.rail(z), z]), 1.0, 1.4); w.rails([[s * 6.45, D, -12.5], [s * 6.5, D, 28]], 1.0, 1.7); w.rails([[s * 4.8, D + H1 + 0.1, -12], [s * 4.8, D + H1 + 0.1, 28]], 1.0, 2.0); for (let z = -10; z < 28; z += 4.4) { w.m.cyl([s * 6.4, D, z], [s * 6.4, D + H1, z], 0.06, 0.06, 6, 0xb8b09a); } w.floor(s > 0 ? X : -6.6, -13, s > 0 ? 6.6 : -X, 28.4, D + H1, s > 0 ? [[4.9, -3, 6.5, 3], [4.8, 18, 6.0, 21]] : [[-6.5, 5, -5.2, 9.5]], 0x8a7a5e); }
    for (const [s, z, lost] of [[1, -4, 0], [1, 6, 1], [1, 18, 0], [-1, -4, 1], [-1, 6, 0], [-1, 18, 1]]) { const y = D + H1; for (const e of [-2.4, 2.4]) w.m.pipe([[s * 5.6, y, z + e], [s * 5.6, y + 2.5, z + e], [s * 6.1, y + 3.1, z + e], [s * 6.9, y + 3.0, z + e]], 0.06, 0xb8b09a, 6); if (!lost) { const bx = s * 6.2, by = y + 1.5, m = w.m; for (let i = 0; i < 6; i++) { const u0 = i / 6, u1 = (i + 1) / 6, z0 = z - 3.2 + u0 * 6.4, z1 = z - 3.2 + u1 * 6.4, b0 = 0.95 * Math.sin(Math.max(0.06, u0) * 3.1416) ** 0.6, b1 = 0.95 * Math.sin(Math.min(0.94, u1) * 3.1416) ** 0.6; for (const q of [-1, 1]) m.quad([bx, by - 0.75, z0], [bx, by - 0.75, z1], [bx + q * b1, by, z1], [bx + q * b0, by, z0], 0xb9b19c); } w.solid(bx, by - 0.35, z, 1.7, 0.8, 5.8); } }
    // funnels: one stands, one lies across the boat deck
    w.m.cyl([0, D + 5.1, 2.5], [-0.3, D + 11.6, 1.7], 1.7, 1.6, 18, 0x9c4a30, false); w.solid(-0.15, D + 8.3, 2.1, 3.0, 6.5, 3.0); w.m.cyl([-0.27, D + 10.4, 1.85], [-0.3, D + 11.62, 1.7], 1.64, 1.62, 18, 0x24211f, false); w.m.cyl([2.6, D + 6.6, 19.5], [8.2, D + 1.4, 24.0], 1.7, 1.6, 18, 0x9c4a30, false); w.solid(5.4, D + 4.0, 21.7, 8.6, 2.6, 2.6, 0.0, -0.68, -0.68);
    w.name("AURORA", 3.05, D + 0.55, 40.4, 0.98, 4.2, 0.85, "#d8c68e", -0.20); w.name("AURORA", -3.05, D + 0.55, 40.4, -0.98, 4.2, 0.85, "#d8c68e", -0.20);
    // what is coming down
    w.hang({ w: 1.6, h: 0.10, d: 2.2, x: 0, y: D + 2.35, z: -4.0, rz: 0.12, hex: 0x8b7d66, near: 1.9, blocks: true }); w.hang({ w: 1.7, h: 0.07, d: 1.5, x: 2.9, y: D + 2.3, z: 20.8, rz: -0.3, hex: 0x8b7d66, near: 1.8 }); w.hang({ w: 1.4, h: 0.07, d: 1.4, x: 0, y: D + 2.35, z: 5.6, rz: 0.2, hex: 0x8b7d66, near: 1.6, quiet: true });
    w.done();

    // her stern, bent down over the edge and still going
    const s = new Wreck("aurora", { list: 0.16, trim: -0.26, sink: -5.6, growth: 60 }), sx = 0;
    s.room(-6, D - 2.7, -40, 6, D, -14.5); s.hole(0, D - 1.2, -14.2, 1);
    s.hull(Object.assign({ n: 13, z: [-46, crack], gone: (t, h, sd) => t > 0.335 - 0.02 * Math.sin(h * 10 - sd * 3) }, O)); s.deck(D, -45, -15.6, [[-1.2, -24, 1.2, -21.5]], 0x7c6a50); s.deck(D - 2.75, -40, -15.4, [], 0x6b5a48); s.bulkhead(-40, D - 4, D, []);
    s.house({ x0: -3.6, x1: 3.6, z0: -36, z1: -26, y: D, h: 2.4, hex: PALE, aft: [[3, 0, 4.2, 2.0]], fore: [[3, 0, 4.2, 2.0]], port: [[1, 0.8, 2.2, 1.7], [4, 0.8, 5.2, 1.7], [7, 0.8, 8.2, 1.7]], star: [[1, 0.8, 2.2, 1.7], [4, 0.8, 5.2, 1.7], [7, 0.8, 8.2, 1.7]], roof: [[-1, -33, 1, -31]] }); s.rails([[-4.6, D + 0.3, -43], [0, D + 0.7, -45.8], [4.6, D + 0.3, -43]], 1.0, 1.2); s.P.wheel(0, D, -41, Math.PI, 0.6); s.m.cyl([0, D, -20], [-0.4, D + 9, -21], 0.24, 0.14, 9, 0x8c7248); s.solid(-0.2, D + 4.5, -20.5, 0.4, 9, 0.4, 0.11, 0, 0.04); s.name("AURORA", 0, D - 1.1, -45.75, Math.PI, 3.4, 0.7, "#d8c68e", 0.18);
    for (const q of [-1, 1]) { s.m.cyl([q * 2.6, 2.0, -38], [q * 2.6, 2.0, -42.4], 0.22, 0.22, 9, 0x5e4a38); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283, c = Math.cos(a), n = Math.sin(a); s.m.quad([q * 2.6 + c * 0.25, 2 + n * 0.25, -42.0], [q * 2.6 + c * 1.6 - n * 0.4, 2 + n * 1.6 + c * 0.4, -42.2], [q * 2.6 + c * 1.6 + n * 0.4, 2 + n * 1.6 - c * 0.4, -41.8], [q * 2.6 + c * 0.25, 2 + n * 0.25, -41.8], 0x9c7c3c); } } s.box(0.3, 5.0, 2.0, 0, 3.4, -45.4, 0x4c2c26);
    s.done();
  })();

  DW.loads = []; DW.wrecks.forEach((w) => DW.loads.push(...w.loads));
});
