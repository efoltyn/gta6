/* ============================================================
   units/vehicles/m270_mlrs.js — M142 HIMARS, High Mobility Artillery Rocket
   System: a 6x6 FMTV truck carrying ONE six-round GMLRS pod (USA; fielded by
   any nation's army here). The id keeps the census name (m270_mlrs).

   REDRAWN FROM SCRATCH (2026-10-11). What was here: city/mil_armor.js's
   buildMLRS, a box truck with a box on the back, rockets on a 220 m/s
   ballistic lob (an 85-degree climb, ~45 s in the air at 400 m: every man it
   was fired at had walked 100 m before it came down, so in the smoke run it
   killed nothing). What is here, from the vehicle's own numbers:

   THE TRUCK  7.0 m long, 2.4 m wide, 3.2 m over the pod in travel; 16.25 t
              loaded. The FMTV 5-ton chassis: cab-over, the front axle under
              the cab, tandem rear axles (2.55 / -0.95 / -2.30 m from the
              middle: 4.18 m to the tandem's centre), 2.0 m track, six SINGLE
              395/85R20 tyres (1.14 m) on two-piece rims with the central tyre
              inflation hose at every hub. Ladder frame, leaf springs, the
              three differentials. The armoured three-man cab (LSAC): flat
              front with its slatted grille, the split two-pane windscreen
              raked back, armoured door windows, the big mirrors on their
              arms, the roof hatch over the section chief, two whips, the step
              behind the front wheel. Fuel tank left, battery box right, the
              air intake and the exhaust stack behind the cab, stowage boxes
              along the deck, tail lamps, the pintle.
   THE LAUNCHER  the launcher-loader module on the deck: a turntable, the
              base with the hinge at its forward end and the pod's rest posts
              aft, the elevating jack (drawn as two telescoping stages between
              the base and the cage, re-laid every frame), the cage round the
              pod, and the two reload booms that swing up over the back. In
              travel the pod lies fore-and-aft with its six tube mouths
              (frangible caps) at the REAR. To lay, the cage lifts to clear the
              cab, traverses, and takes the elevation; the mouth end rises.
   THE POD    the 227 mm GMLRS launch pod-container: a ribbed 4.1 x 1.06 x 0.84
              m box, two rows of three tubes, a cap per tube mouth that blows
              away with its rocket, the motor vents at the hinge end.

   FIRE MISSION (the known gap, fixed)
              M31A1 GMLRS unitary: a GPS/INS guided 227 mm rocket, 90 kg HE.
              The launcher STOPS, lays (traverse 0.55 rad/s, elevation 0.3
              rad/s, the cage lifts clear of the cab before it swings), and
              ripples the pod one rocket every ~5 s. Each rocket leaves the
              tube along the pod (rig.launched: src/battle/vehicles.js hands the
              rig its round), climbs on its motor, and is GUIDED onto the
              aim point the whole way (fire.js stepRockets `homing`): the aim
              point is the middle of the enemy group round the mark (an area
              fire mission, never one man), corrected by the observer until
              2.5 s out, then held: it falls on a coordinate. CEP ~4 m. The
              warhead: 30 m blast radius (everything inside ~17 m dies, men
              out to ~28 m), a hull inside ~16 m is destroyed.
              Ranges are battle-scaled: the real thing reaches 70+ km and will
              not fire under 15 km; here it engages 250 m - 1.6 km, flight
              ~6-14 s, standing off at ~700 m.
   RELOAD     by pod: the empty pod comes out on the reload booms and a full
              one goes in (150 s, the crew with the resupply truck's pods). It
              carries the pod on the rails plus two from the ammunition
              section: 18 rockets.
   ARMOUR     the cab's add-on armour stops rifle fire and fragments from the
              front and sides; the pod and the launcher are thin sheet. 12 / 9
              / 5 / 5 mm RHA.
   CREW       driver (left), gunner (centre), section chief (right). The chief
              rides head-out of the roof hatch when nothing is in range and he
              has not fired for a while; he gets down for the fire mission.
   DAMAGE     the hull kit's smoke, fire, flat tyre and wreck; a firepower
              kill freezes the launcher where it is; a catastrophic kill
              throws the cage off its hinge, and the caps are gone.

   TACTICS (src/battle/vehicles.js reads standoff; the rest is the
   interface the AI agent reads): artillery. It never closes, it keeps 700 m
   from the mark and backs away from anything inside its minimum range,
   fires a pod, and (the real drill) moves after a salvo.

   Units: metres, m/s, kg, mm RHA. Nose +Z, +X is the vehicle's LEFT.
============================================================ */
(function () {
  "use strict";
  const W = typeof window !== "undefined" ? window : globalThis;
  const CBZ = W.CBZ;
  if (!CBZ || !CBZ.unitKit) return;
  const PI = Math.PI;
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function wrap(a) { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; }

  /* ---------------------------------------------------------- the numbers */
  const L = 7.0, Wd = 2.4, H = 3.2;
  const R = 0.57, TW = 0.40, RIM = 0.27;                      // 395/85R20
  const AXF = 2.55, AXM = -0.95, AXR = -2.30, TRK = 0.98;       // axle z, track half
  const CAB = { zf: 3.40, zr: 1.42, y0: 1.18, roof: 2.92, hw: 1.18 };
  const DECK = { z0: 1.10, z1: -3.42, y: 1.56 };
  // the launcher: turntable centre (hull), hinge in turntable space, the pod
  const TT = { x: 0, y: DECK.y, z: -1.30 };
  const HINGE = { y: 0.81, z: 2.05 };
  const POD = { len: 4.10, hw: 0.53, h: 0.84 };
  const JACK = { b: [0, 0.38, 0.55], a: 1.5 };                 // base clevis (turntable space), cage lug (m from the hinge)
  const TUBES = [];                                            // tube mouths in pod space, firing order
  [0.62, 0.24].forEach(function (y) { [0.335, 0, -0.335].forEach(function (x) { TUBES.push([x, y]); }); });
  const LAY = { trav: 0.55, elev: 0.30, clear: 0.38, max: 1.05 };
  const HATCH = { x: -0.45, z: 2.30 };
  const RELOAD = 150;

  // elevation for a range (battle-scaled GMLRS profile)
  function elFor(d) { return clamp(0.82 + d / 9000, 0.82, 1.0); }

  /* ---------------------------------------------------------- the weapon */
  const GMLRS = {
    id: "m31a1_gmlrs", seat: "gunner", kind: "rockets", mount: "free", indirect: true, guided: true,
    rof: 0.2, salvo: 6, reload: RELOAD, ammo: 18,
    mun: "m31a1", speed: 300, heSpeed: 300, grav: 9.8,
    range: 1600, minRange: 250,
  };

  /* ================================================================ BODY */
  function* bodySteps() {
    const HK = CBZ.hullKit, G = HK.geo();
    // ------------------------------------------------------------ frame + running gear
    G.m("paint").c(0.6);
    [-1, 1].forEach(function (s) {
      G.box(s * 0.47, 1.02, -0.08, 0.09, 0.26, 6.66);
      G.box(s * 0.43, 1.02, -0.08, 0.01, 0.22, 6.66);
    });
    [3.15, 1.6, 0.4, -1.62, -3.30].forEach(function (z) { G.box(0, 1.00, z, 0.86, 0.14, 0.10); });
    G.m("metal").c(0.85);
    [AXF, AXM, AXR].forEach(function (z, k) {
      G.cyl(0, R, z, 0.08, 0.08, 1.66, "x", 10);                                     // axle tube
      G.sphere(k ? 0 : 0.15, R, z, 0.24, 10, 1.0, 0.95, 0.9);                        // the differential
      [-1, 1].forEach(function (s) {
        G.cyl(s * 0.72, R, z, 0.15, 0.15, 0.18, "x", 12);                            // brake drum / hub reduction
        G.tube([s * 0.47, 0.90, z + 0.18], [s * 0.62, R + 0.05, z + 0.12], 0.035, 0.035);   // shock absorber
      });
    });
    // parabolic leaf springs: front on its hangers, the rear bogie
    [-1, 1].forEach(function (s) {
      for (let i = 0; i < 3; i++) G.box(s * 0.47, R + 0.13 + i * 0.03, AXF, 0.08, 0.025, 1.40 - i * 0.30);
      G.box(s * 0.47, R + 0.10, AXF, 0.11, 0.08, 0.18);
      const ZT = (AXM + AXR) / 2;
      G.cyl(s * 0.47, 0.88, ZT, 0.10, 0.10, 0.26, "x", 10);                          // bogie trunnion
      for (let i = 0; i < 4; i++) G.box(s * 0.47, 0.80 - i * 0.026, ZT, 0.08, 0.024, 1.46 - i * 0.22);
      G.box(s * 0.32, R + 0.14, ZT, 0.05, 0.05, 1.28);                               // torque rods
    });
    G.cyl(0, 0.70, 0.9, 0.05, 0.05, 2.9, "z", 6, 0.06, 0, 0);                       // propeller shafts
    G.cyl(0, 0.66, (AXM + AXR) / 2, 0.045, 0.045, 1.3, "z", 6);
    G.box(0, 0.80, -0.2, 0.40, 0.30, 0.50);                                          // transfer case
    G.box(0, 0.92, 2.15, 0.70, 0.46, 1.10);                                          // engine sump/transmission under the cab
    // ------------------------------------------------------------ front end
    G.m("paint").c(0.95);
    G.box(0, 0.95, 3.36, 2.34, 0.38, 0.20);                                          // bumper: the same truck's as the FMTV's, 0.76 to 1.14 m up
    G.m("dark").c(1);
    [-1, 1].forEach(function (s) {
      // tow hooks, lifting shackles
      G.box(s * 0.45, 0.97, 3.47, 0.08, 0.16, 0.06);
      G.cyl(s * 0.45, 0.93, 3.48, 0.05, 0.05, 0.04, "x", 8);
      // headlamp in the bumper end, its brush guard
      G.m("paint").c(0.85).cyl(s * 0.90, 1.00, 3.44, 0.11, 0.11, 0.08, "z", 14);
      G.m("lamp").c(1).cyl(s * 0.90, 1.00, 3.482, 0.09, 0.09, 0.01, "z", 14);
      G.m("amber").c(1).box(s * 0.65, 1.02, 3.462, 0.10, 0.07, 0.02);
      G.m("dark").c(1);
      for (let i = 0; i < 4; i++) G.box(s * (0.79 + i * 0.07), 1.00, 3.50, 0.015, 0.26, 0.015);
      G.box(s * 0.90, 1.13, 3.50, 0.26, 0.015, 0.015); G.box(s * 0.90, 0.87, 3.50, 0.26, 0.015, 0.015);
    });
    // ------------------------------------------------------------ THE CAB (LSAC)
    G.m("paint").c(1);
    HK.cabShell(G, { hw: CAB.hw, zr: CAB.zr, y0: CAB.y0, y1: CAB.roof, belt: 2.02, head: 2.56, wind: [1.82, 2.70],
      edge: [[3.36, CAB.y0], [CAB.zf, 1.62], [3.38, 1.80], [3.20, 2.72], [3.08, CAB.roof]], win: [[1.69, 2.03], [2.31, 2.95]],
      floor: 1.34, seat: 1.80, seats: [0.60, 0, -0.60], seatZ: 2.42, wheel: 0.60 });
    // the grille: slats in a frame on the cab's flat front
    G.m("black").c(1).box(0, 1.40, 3.385, 1.30, 0.40, 0.02);
    G.m("paint").c(0.9);
    for (let i = 0; i < 6; i++) G.box(0, 1.24 + i * 0.064, 3.40, 1.30, 0.022, 0.035);
    G.box(0, 1.62, 3.40, 1.38, 0.04, 0.04); G.box(0, 1.19, 3.40, 1.38, 0.04, 0.04);
    [-1, 1].forEach(function (s) { G.box(s * 0.67, 1.40, 3.40, 0.04, 0.46, 0.04); });
    // marker lamps on the cab front
    G.m("amber").c(1);
    [-1, 1].forEach(function (s) { G.box(s * 1.00, 1.70, 3.40, 0.10, 0.05, 0.02); });
    // windscreen frame on the raked face
    const rk = -Math.atan2(0.18, 0.92);
    G.m("paint").c(0.9);
    G.save().tf(0, 2.26, 3.29, rk, 0, 0);
    G.box(0, 0.44, 0.012, 2.20, 0.07, 0.05); G.box(0, -0.44, 0.012, 2.20, 0.07, 0.05);
    [-1, 0, 1].forEach(function (s) { G.box(s * 1.04, 0, 0.012, s ? 0.10 : 0.08, 0.92, 0.05); });
    G.m("black").c(1);
    [-1, 1].forEach(function (s) { G.box(s * 0.50, -0.36, 0.045, 0.42, 0.016, 0.016, 0, 0, s * 0.35); });   // wipers
    G.restore();
    G.m("glassT").c(1);
    G.save().tf(0, 2.26, 3.29, rk, 0, 0);
    [-1, 1].forEach(function (s) { G.box(s * 0.52, 0, 0.004, 0.94, 0.82, 0.02); });
    G.restore();
    // doors: armoured windows, seams, handles, hinges; the step behind the front wheel
    [-1, 1].forEach(function (s) {
      const x = s * (CAB.hw + 0.004);
      G.m("paint").c(0.88);                                                        // the armour bezel round the window
      [1.985, 2.595].forEach(function (y) { G.box(x + s * 0.01, y, 2.63, 0.03, 0.05, 0.74); }); [2.285, 2.975].forEach(function (z) { G.box(x + s * 0.01, 2.29, z, 0.03, 0.56, 0.05); });
      G.m("black").c(1);
      G.box(x, 1.95, 3.07, 0.01, 1.48, 0.015); G.box(x, 1.95, 2.16, 0.01, 1.48, 0.015);   // door seams
      G.box(x, 2.69, 2.60, 0.01, 0.015, 0.95);
      G.box(x + s * 0.02, 1.86, 2.25, 0.03, 0.05, 0.16);                             // handle
      [1.45, 2.40].forEach(function (y) { G.box(x + s * 0.02, y, 3.05, 0.035, 0.12, 0.06); });   // hinges
      // the step ladder behind the front wheel, the grab handle
      G.m("dark").c(1);
      G.box(s * 1.04, 0.62, 1.78, 0.28, 0.03, 0.26); G.box(s * 1.04, 0.95, 1.78, 0.28, 0.03, 0.26);
      G.box(s * 1.17, 0.85, 1.78, 0.02, 0.62, 0.26);
      G.tube([s * 1.22, 1.55, 2.10], [s * 1.22, 2.45, 2.10], 0.018, 0.018);
      // the front wheel's fender flare (black)
      G.m("black").c(0.55).cyl(s * TRK, R, AXF, 0.66, 0.66, 0.46, "x", 16, 0, 0, 0, { a0: PI * 0.42, a1: PI * 1.58, open: true });
      // mirrors on their arms
      G.m("dark").c(1);
      G.tube([s * 1.18, 2.55, 3.10], [s * 1.46, 2.62, 3.12], 0.018, 0.018);
      G.tube([s * 1.18, 2.05, 3.16], [s * 1.46, 2.30, 3.12], 0.018, 0.018);
      G.box(s * 1.47, 2.45, 3.10, 0.05, 0.42, 0.24);
      G.m("lamp").c(0.45).box(s * 1.47, 2.45, 2.975, 0.04, 0.38, 0.01);
    });
    // the roof: the hatch ring over the section chief, gutters, the whips
    G.m("paint").c(0.92);
    [-1, 1].forEach(function (s) { G.box(s * 1.12, CAB.roof + 0.02, 2.28, 0.04, 0.04, 1.62); });
    G.cyl(HATCH.x, CAB.roof + 0.05, HATCH.z, 0.38, 0.40, 0.10, "y", 18);
    G.m("black").c(1).cyl(HATCH.x, CAB.roof + 0.101, HATCH.z, 0.31, 0.31, 0.01, "y", 18);
    G.m("dark").c(1);
    [-1, 1].forEach(function (s) {
      G.cyl(s * 1.02, CAB.roof + 0.06, 1.58, 0.05, 0.06, 0.12, "y", 8);
      G.cyl(s * 1.02, CAB.roof + 0.20, 1.58, 0.03, 0.03, 0.18, "y", 6);
      G.m("black").c(1).cyl(s * 1.02, CAB.roof + 1.40, 1.58, 0.005, 0.009, 2.30, "y", 4).m("dark").c(1);
    });
    G.m("amber").c(1).box(0.55, CAB.roof + 0.05, 3.02, 0.12, 0.08, 0.06).box(-0.25, CAB.roof + 0.05, 3.02, 0.12, 0.08, 0.06);
    // ------------------------------------------------------------ behind the cab
    G.m("paint").c(0.9);
    // the air intake (right): duct up the cab's back, the mushroom cap
    G.box(-0.88, 2.12, 1.28, 0.30, 1.50, 0.24);
    G.cyl(-0.88, 2.94, 1.28, 0.20, 0.20, 0.10, "y", 14);
    G.m("black").c(1).cyl(-0.88, 2.88, 1.28, 0.15, 0.15, 0.04, "y", 14);
    // exhaust stack (left): pipe, perforated heat shield, the rain cap
    G.m("black").c(1);
    G.cyl(0.92, 2.18, 1.24, 0.06, 0.06, 1.85, "y", 10);
    G.tube([0.92, 3.10, 1.24], [0.92, 3.16, 1.12], 0.06, 0.06);
    G.m("dark").c(1).cyl(0.92, 2.30, 1.24, 0.10, 0.10, 0.90, "y", 12, 0, 0, 0, { open: true });
    // ------------------------------------------------------------ the deck and what hangs under it
    G.m("paint").c(1);
    G.box(0, DECK.y - 0.07, (DECK.z0 + DECK.z1) / 2, 2.40, 0.14, DECK.z0 - DECK.z1);
    G.m("paint").c(0.85);
    [-1, 1].forEach(function (s) {
      G.box(s * 1.19, DECK.y - 0.05, (DECK.z0 + DECK.z1) / 2, 0.03, 0.10, DECK.z0 - DECK.z1);   // edge lip
      for (let z = DECK.z0 - 0.3; z > DECK.z1; z -= 0.9) G.box(s * 1.205, DECK.y - 0.07, z, 0.02, 0.05, 0.08);   // lashing rings
    });
    // stowage boxes (both sides, between the front wheel and the tandem)
    [-1, 1].forEach(function (s) {
      G.m("paint").c(0.95).box(s * 1.04, 1.18, -0.05, 0.30, 0.42, 0.62);
      G.m("black").c(1).box(s * 1.195, 1.18, -0.05, 0.01, 0.38, 0.015).box(s * 1.195, 1.36, -0.05, 0.01, 0.015, 0.58);
      G.m("dark").c(1);
      [-0.22, 0.12].forEach(function (z) { G.box(s * 1.20, 1.30, z, 0.02, 0.05, 0.06); });   // latches
    });
    // fuel tank (left, D-section) on its straps, battery box and air tanks (right)
    G.m("paint").c(0.92);
    G.loft("z", [{ a: 0.30, pts: [[0.78, 0.82], [1.12, 0.82], [1.17, 0.95], [1.17, 1.28], [0.78, 1.28]] }, { a: 1.20, pts: [[0.78, 0.82], [1.12, 0.82], [1.17, 0.95], [1.17, 1.28], [0.78, 1.28]] }]);
    G.m("black").c(1);
    [0.5, 1.0].forEach(function (z) { G.box(0.98, 1.05, z, 0.42, 0.50, 0.04); });
    G.cyl(1.06, 1.30, 0.75, 0.06, 0.06, 0.06, "y", 10);
    G.m("paint").c(0.9).box(-0.98, 1.06, 0.80, 0.38, 0.42, 0.72);
    G.m("dark").c(1).box(-0.98, 1.28, 0.80, 0.30, 0.02, 0.60);
    G.m("metal").c(0.9);
    [-0.70, -0.92].forEach(function (x) { G.cyl(x, 0.82, 0.80, 0.11, 0.11, 0.62, "z", 10); });
    // the tandem's fenders, the mud flaps
    G.m("black").c(0.55);
    [-1, 1].forEach(function (s) {
      G.box(s * TRK, DECK.y - 0.20, (AXM + AXR) / 2, 0.50, 0.03, 2.90);
      G.box(s * TRK, DECK.y - 0.30, AXM + 0.70, 0.50, 0.20, 0.03);
      G.box(s * TRK, 0.86, AXR - 0.66, 0.52, 0.66, 0.025);
    });
    // the rear: bumper, tail lamps, pintle, the step
    G.m("paint").c(0.95).box(0, 0.98, DECK.z1 + 0.04, 2.30, 0.20, 0.16);
    G.m("dark").c(1);
    G.box(0, 0.88, DECK.z1 + 0.06, 0.20, 0.16, 0.20).cyl(0, 0.88, DECK.z1 - 0.07, 0.07, 0.07, 0.05, "y", 10);
    [-1, 1].forEach(function (s) {
      G.box(s * 0.95, 1.18, DECK.z1 - 0.04, 0.26, 0.16, 0.10);
      G.m("tail").c(1).box(s * 1.00, 1.18, DECK.z1 - 0.095, 0.10, 0.10, 0.02);
      G.m("amber").c(1).box(s * 0.88, 1.18, DECK.z1 - 0.095, 0.08, 0.08, 0.02);
      G.m("dark").c(1);
      G.box(s * 0.60, 0.92, DECK.z1 - 0.04, 0.06, 0.14, 0.08);
    });
    const geos = (yield* G.buildSteps({ uv: 2.6, mud: 1.0 }));

    // ============================================================ THE LAUNCHER BASE (turntable space)
    yield 0;
    const B = HK.geo();
    B.m("dark").c(1);
    B.cyl(0, 0.05, 0, 0.92, 0.95, 0.10, "y", 28);                                  // turntable bearing
    B.m("paint").c(0.95);
    B.cyl(0, 0.14, 0, 0.86, 0.90, 0.08, "y", 28);
    // the base frame: two box beams, cross members, the hinge end deeper
    [-1, 1].forEach(function (s) {
      B.box(s * 0.56, 0.28, 0.10, 0.20, 0.24, 4.00);
      B.m("black").c(1);
      for (let i = 0; i < 5; i++) B.cyl(s * 0.665, 0.28, -1.5 + i * 0.75, 0.06, 0.06, 0.01, "x", 10);   // lightening holes
      B.m("paint").c(0.95);
      // hinge brackets at the forward end, the rest posts aft
      B.box(s * 0.50, 0.60, HINGE.z, 0.05, 0.50, 0.34);
      B.box(s * 0.64, 0.60, HINGE.z, 0.05, 0.50, 0.34);
      B.box(s * 0.45, 0.58, -1.75, 0.10, 0.40, 0.12);
      B.m("black").c(1).box(s * 0.45, 0.79, -1.75, 0.16, 0.03, 0.18).m("paint").c(0.95);
    });
    [-1.9, -0.6, 0.7, 1.95].forEach(function (z) { B.box(0, 0.26, z, 1.0, 0.18, 0.14); });
    B.m("metal").c(1).cyl(0, HINGE.y, HINGE.z, 0.05, 0.05, 1.40, "x", 10);           // hinge pin
    // the jack's clevis, the hydraulic power unit (left), the launcher interface unit (right)
    B.m("dark").c(1).box(0, JACK.b[1] - 0.06, JACK.b[2], 0.22, 0.12, 0.18);
    B.m("paint").c(0.9);
    B.box(0.84, 0.34, 0.65, 0.26, 0.40, 0.90);
    B.box(-0.84, 0.34, 0.40, 0.26, 0.44, 1.10);
    B.m("black").c(1);
    B.box(-0.975, 0.36, 0.40, 0.01, 0.30, 0.90).box(0.975, 0.36, 0.65, 0.01, 0.26, 0.70);
    B.m("dark").c(1);
    B.tube([0.84, 0.40, 0.20], [0.30, 0.32, 0.30], 0.02, 0.02); B.tube([0.84, 0.36, 0.20], [0.30, 0.28, 0.40], 0.02, 0.02);   // hydraulic lines
    const baseGeos = HK.grime((yield* B.buildSteps({ uv: 2.6, mud: 0 })), function (x, y, z, ny) { return (ny > 0.8 ? 0.8 : 1) * (1 - 0.3 * clamp(0.35 - y, 0, 0.35) / 0.35); });

    // ============================================================ THE CAGE (elevation space: hinge at 0, pod along -Z)
    yield 0;
    const C = HK.geo();
    C.m("paint").c(0.82);
    const len = POD.len;
    [-1, 1].forEach(function (s) {
      C.box(s * 0.61, 0.04, -len / 2, 0.09, 0.10, len + 0.10);                         // bottom rails
      C.box(s * 0.61, POD.h + 0.02, -len / 2, 0.08, 0.08, len + 0.10);                 // top rails
      [-0.06, -1.40, -2.70, -4.06].forEach(function (z) { C.box(s * 0.61, POD.h / 2 + 0.03, z, 0.08, POD.h, 0.08); });
      C.tube([s * 0.61, 0.08, -0.06], [s * 0.61, POD.h - 0.02, -1.40], 0.022, 0.022);   // diagonal bracing
      C.tube([s * 0.61, 0.08, -2.70], [s * 0.61, POD.h - 0.02, -1.40], 0.022, 0.022);
      C.tube([s * 0.61, 0.08, -2.70], [s * 0.61, POD.h - 0.02, -4.06], 0.022, 0.022);
      // hinge lugs on the cage
      C.box(s * 0.57, 0.0, 0.0, 0.07, 0.16, 0.26);
    });
    C.box(0, -0.02, -0.06, 1.30, 0.10, 0.12);                                          // hinge-end crossmember
    C.box(0, -0.02, -JACK.a, 0.60, 0.10, 0.16);                                        // jack lug beam
    C.m("dark").c(1).box(0, -0.10, -JACK.a, 0.18, 0.10, 0.12);
    C.m("paint").c(0.82).box(0, POD.h + 0.02, -4.06, 1.30, 0.08, 0.08);                // mouth-end top beam
    // (its mouth end stands in the fire of every rocket)
    const soot = function (x, y, z) { const k = clamp((-z - (POD.len - 1.1)) / 1.1, 0, 1); return 1 - 0.62 * k * k * (0.8 + 0.2 * Math.sin(x * 17 + y * 23)); };
    const cageGeos = HK.grime((yield* C.buildSteps({ uv: 2.6, mud: 0 })), soot);

    // the jack: barrel and rod, both along +Z from the clevis
    yield 0;
    const J = HK.geo();
    J.m("paint").c(0.8).cyl(0, 0, 0.22, 0.085, 0.085, 0.44, "z", 12);
    J.m("dark").c(1).cyl(0, 0, 0.0, 0.10, 0.10, 0.08, "z", 12);
    const jackGeos = (yield* J.buildSteps({ uv: 2.6, mud: 0 }));
    yield 0;
    const Jr = HK.geo();
    Jr.m("metal").c(1.0).cyl(0, 0, 0.5, 0.05, 0.05, 1.0, "z", 10);
    const rodGeos = (yield* Jr.buildSteps({ uv: 2.6, mud: 0 }));

    // the reload booms (hoist space: pivot at the cage's mouth end, lying toward the hinge)
    yield 0;
    const Hh = HK.geo();
    Hh.m("paint").c(0.8);
    [-1, 1].forEach(function (s) {
      Hh.box(s * 0.62, 0.06, 0.58, 0.07, 0.10, 1.16);
      Hh.cyl(s * 0.62, 0.0, 0.0, 0.06, 0.06, 0.10, "x", 10);
    });
    Hh.box(0, 0.08, 1.16, 1.30, 0.09, 0.09);
    Hh.m("dark").c(1).box(0, -0.02, 1.16, 0.14, 0.12, 0.10);
    const hoistGeos = (yield* Hh.buildSteps({ uv: 2.6, mud: 0 }));

    // ============================================================ THE POD (pod space = elevation space, lifts on reload)
    yield 0;
    const P = HK.geo();
    P.m("paint").c(0.97);
    const pz = -len / 2, ph = POD.h;
    P.box(0, ph / 2 + 0.02, pz, POD.hw * 2, ph, len - 0.08);
    P.m("paint").c(0.88);
    [-1, 1].forEach(function (s) {
      const x = s * (POD.hw + 0.012);
      [0.18, 0.44, 0.70].forEach(function (y) { P.box(x, y, pz, 0.025, 0.05, len - 0.12); });     // longitudinal channels
      for (let z = -0.25; z > -len + 0.1; z -= 0.48) P.box(x + s * 0.005, ph / 2 + 0.02, z, 0.02, ph - 0.04, 0.04);   // stiffeners
    });
    for (let z = -0.25; z > -len + 0.1; z -= 0.48) P.box(0, ph + 0.032, z, POD.hw * 2 - 0.02, 0.02, 0.04);
    // the end frames (heavier), lifting eyes at the corners
    [-0.04, -len + 0.04].forEach(function (z) {
      P.box(0, ph / 2 + 0.02, z, POD.hw * 2 + 0.04, ph + 0.04, 0.08);
    });
    P.m("dark").c(1);
    [-1, 1].forEach(function (s) {
      [-0.15, -len + 0.15].forEach(function (z) { P.cyl(s * (POD.hw - 0.08), ph + 0.09, z, 0.05, 0.05, 0.02, "x", 10); });
    });
    // tube mouths (aft face, recessed dark bores) and the motor vents at the hinge end
    P.m("black").c(1);
    TUBES.forEach(function (t) {
      P.cyl(t[0], t[1], -len - 0.005, 0.15, 0.15, 0.02, "z", 18);
    });
    P.m("dark").c(0.8);
    TUBES.forEach(function (t) { P.cyl(t[0], t[1], 0.004, 0.09, 0.09, 0.02, "z", 14); });   // the closed end: motor vent plugs
    P.m("paint").c(0.75);
    TUBES.forEach(function (t) { P.cyl(t[0], t[1], -len - 0.02, 0.165, 0.165, 0.012, "z", 18, 0, 0, 0, { open: true }); });
    // the stencilled data plate and the HE band (yellow) on both flanks
    P.m("gear").c(0x6b5b2e);
    [-1, 1].forEach(function (s) { P.box(s * (POD.hw + 0.026), 0.58, -2.6, 0.005, 0.10, 0.90); });
    P.m("black").c(1);
    [-1, 1].forEach(function (s) { P.box(s * (POD.hw + 0.026), 0.32, -1.2, 0.005, 0.18, 0.60); });
    const podGeos = HK.grime((yield* P.buildSteps({ uv: 2.6, mud: 0 })), function (x, y, z, ny) { return soot(x, y, z) * (ny > 0.8 ? 0.86 : 1); });

    // the rocket in its tube (instanced six times): the nose looks out of the
    // mouth, its band and shoulder, black round it; an empty tube is a black hole
    yield 0;
    const Cp = HK.geo();
    Cp.m("gear").c(0.62).cyl(0, 0, -0.01, 0.148, 0.148, 0.02, "z", 18);
    Cp.m("gear").c(0.95).cyl(0, 0, -0.045, 0.108, 0.113, 0.07, "z", 16);
    Cp.c(1.9).cyl(0, 0, -0.09, 0.103, 0.108, 0.02, "z", 16);
    Cp.c(0.95).cyl(0, 0, -0.15, 0.078, 0.103, 0.10, "z", 16).cyl(0, 0, -0.24, 0.040, 0.078, 0.08, "z", 14).cyl(0, 0, -0.305, 0.004, 0.040, 0.05, "z", 12);
    const capGeo = (yield* Cp.buildSteps({ uv: 1, mud: 0 })).gear;

    // ============================================================ wheels
    yield 0;
    const Wg = HK.geo();
    HK.tyre(Wg, R, TW, RIM, { lug: "ndt", lugs: 24, dep: 0.03 });
    const tyreGeo = (yield* Wg.buildSteps({ uv: 1, mud: 0 })).rubber;
    // the two-piece rim: disc, hub reduction, ten nuts, the CTIS hose
    yield 0;
    const Dg = HK.geo();
    Dg.m("paint").c(0.82);
    Dg.cyl(TW * 0.30, 0, 0, RIM, RIM, 0.05, "x", 22);
    Dg.cyl(TW * 0.36, 0, 0, RIM * 0.92, RIM * 0.92, 0.03, "x", 22, 0, 0, 0, { open: true });
    Dg.cyl(TW * 0.40, 0, 0, 0.13, 0.15, 0.10, "x", 16);
    Dg.m("black").c(1);
    for (let i = 0; i < 6; i++) { const a = i * PI / 3 + 0.25; Dg.cyl(TW * 0.335, Math.cos(a) * RIM * 0.68, Math.sin(a) * RIM * 0.68, 0.035, 0.035, 0.02, "x", 8); }
    Dg.m("dark").c(1);
    for (let i = 0; i < 10; i++) { const a = i * PI / 5; Dg.cyl(TW * 0.36, Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.016, 0.016, 0.04, "x", 6); }
    Dg.cyl(TW * 0.46, 0, 0, 0.05, 0.06, 0.06, "x", 10);
    Dg.tube([TW * 0.48, 0, 0], [TW * 0.46, RIM * 0.55, RIM * 0.25], 0.012, 0.012);   // CTIS hose to the valve
    Dg.tube([TW * 0.46, RIM * 0.55, RIM * 0.25], [TW * 0.36, RIM * 0.85, RIM * 0.15], 0.012, 0.012);
    Dg.m("paint").c(0.7).cyl(-TW * 0.36, 0, 0, RIM, RIM, 0.04, "x", 16);
    const rimGeos = (yield* Dg.buildSteps({ uv: 1, mud: 0 }));

    yield 0;
    const Ld = HK.geo();
    Ld.m("paint").c(0.92).cyl(0, 0.03, 0.34, 0.35, 0.35, 0.06, "y", 18);
    Ld.m("dark").c(1).box(0, 0.08, 0.34, 0.20, 0.03, 0.04);
    const lidGeos = (yield* Ld.buildSteps({ uv: 2.6, mud: 0 }));

    return { geos: geos, lidGeos: lidGeos, baseGeos: baseGeos, cageGeos: cageGeos, jackGeos: jackGeos, rodGeos: rodGeos, hoistGeos: hoistGeos,
      podGeos: podGeos, capGeo: capGeo, tyreGeo: tyreGeo, rimGeos: rimGeos, decals: {} };
  }
  const body = CBZ.unitKit.sliced(bodySteps);

  /* ================================================================ THE RIG
     The hull kit's WheeledRig (wheels, springs, body, exhaust, dust, crew,
     damage, wreck) plus the launcher, the fire mission and the reload. */
  function HimarsRig(o) {
    CBZ.hullKit.WheeledRig.call(this, o);
    this.yaw = 0; this.el = 0; this.wantYaw = 0; this.wantEl = 0; this.layT = -99; this.laid = false;
    this.left = TUBES.length; this.reT = 0; this.reTot = RELOAD; this.lastFire = -99; this.hatch = 0; this.u = null;
    this.flights = []; this._aim = { x: 0, y: 0, z: 0 };
    const THREE = W.THREE;
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._d3 = new THREE.Vector3(); this._mm = new THREE.Matrix4();
    this._cq = new THREE.Quaternion(); this._cp = new THREE.Vector3(); this._cs = new THREE.Vector3(1, 1, 1);
    this.capsFull();
  }
  function rigProto() {
    const base = CBZ.hullKit.WheeledRig.prototype;
    if (HimarsRig.prototype._base === base) return;
    HimarsRig.prototype = Object.create(base);
    const P = HimarsRig.prototype;
    P.constructor = HimarsRig;
    P._base = base;

    P.capsFull = function () {
      const im = this.caps;
      if (!im) return;
      for (let i = 0; i < TUBES.length; i++) this.capSet(i, true);
      im.instanceMatrix.needsUpdate = true;
    };
    P.capSet = function (i, on) {
      const t = TUBES[i];
      this._cp.set(t[0], t[1], -POD.len - 0.03);
      this._cs.set(on ? 1 : 0.0001, on ? 1 : 0.0001, on ? 1 : 0.0001);
      this.caps.setMatrixAt(i, this._mm.compose(this._cp, this._cq, this._cs));
      this.caps.instanceMatrix.needsUpdate = true;
    };

    /* the battle hands the mark's bearing off the nose (vehicles.js vehFight);
       the elevation is the fire mission's, for the range */
    P.aimLauncher = function (rel, elMax, dt) {
      const u = this.u, t = u && u.tgt;
      let d = 800;
      if (t && t.pos && u.pos) d = Math.hypot(t.pos.x - u.pos.x, t.pos.z - u.pos.z);
      this.wantYaw = wrap(rel + PI);           // the mouths are the pod's aft face
      this.wantEl = elFor(d);
      this.layT = this.t;
    };
    P.aimTurret = function () {};
    P.aimError = function () { return this.laid ? 0 : 1; };
    P.canFire = function (shot) {
      if (this.dead || this.jammed || this.reT > 0 || this.left <= 0) return false;
      return this.laid;
    };
    // the mouth of the next tube to fire
    P.muzzleWorld = function (out, shot) {
      const i = clamp(TUBES.length - this.left, 0, TUBES.length - 1), t = TUBES[i];
      this.pod.updateWorldMatrix(true, false);
      return out.set(t[0], t[1], -POD.len - 0.1).applyMatrix4(this.pod.matrixWorld);
    };
    /* EVERY ROCKET: it is gone from its tube, and the truck rocks. What it does
       to the air and the ground is every launcher's (weapons/munitions.js) */
    P.fire = function (shot) {
      if (shot && shot.kind && shot.kind !== "rockets") return;
      const i = clamp(TUBES.length - this.left, 0, TUBES.length - 1);
      if (this.left > 0) { this.left--; this.capSet(i, false); }
      this.lastFire = this.t;
      if (this.left <= 0) { this.reT = this.reTot = (shot && shot.w && shot.w.reload) || RELOAD; }
      if (!this.root.parent) return;
      const t = TUBES[i];
      this.pod.updateWorldMatrix(true, false);
      const mo = this._v.set(t[0], t[1], -POD.len - 0.1).applyMatrix4(this.pod.matrixWorld);
      const ve = this._v2.set(t[0], t[1], 0.1).applyMatrix4(this.pod.matrixWorld);
      this.kick(this.yaw - PI, 0.6);
      if (CBZ.munitions) CBZ.munitions.launchBlast(mo, this.tubeDirWorld(this._d3), ve, 1, { gy: this.root.position.y, dust: this.dustCol, dustK: this.dustK });
    };
    // the way the tubes look, world, unit
    P.tubeDirWorld = function (out) { const m = this.pod.matrixWorld.elements; return out.set(-m[8], -m[9], -m[10]).normalize(); };
    // the pod is full again (the battle's reload has finished)
    P.reload = function () { this.left = TUBES.length; this.reT = 0; this.capsFull(); };

    /* THE ROUND (src/battle/vehicles.js vehFireHE hands it over): a guided
       rocket on the lofted path every launcher's round flies (munitions.js
       path; fire.js stepRockets walks it), the warhead is the M31A1's. */
    P.launched = function (rk, shot, tgt) {
      if (!rk || !rk.pos) return;
      const rnd = typeof lcg === "function" ? lcg : Math.random;     // the battle's own stream when there is one
      const u = this.u || rk.by, aim = { x: rk.pos.x + rk.vel.x, y: 0, z: rk.pos.z + rk.vel.z }, MU = CBZ.munitions;
      if (tgt && tgt.pos) areaAim(u, tgt, aim);
      // CEP ~4 m: GPS/INS
      const ex = gauss(rnd) * 3.4, ez = gauss(rnd) * 3.4;
      aim.x += ex; aim.z += ez; aim.y = groundY(u, aim.x, aim.z);
      rk.path = MU.path(rk.pos, this.tubeDirWorld(this._d3), aim, { burn: MU.spec("mlrs").burn });
      rk.life = 60;
      const he = (shot && shot.w && shot.w.he) || CBZ.munitionTable.arm(GMLRS).he;
      rk.w = { blastRadius: he.blast, blastPower: he.power / 0.55, sfx: null };
      if (tgt && tgt.pos) this.flights.push({ r: rk, tgt: tgt, ex: ex, ez: ez, upd: 0.25 });
    };
    // the observer corrects the aim point until the last seconds, then it is a coordinate
    P.stepFlights = function (dt) {
      for (let i = this.flights.length - 1; i >= 0; i--) {
        const fl = this.flights[i], q = fl.r.path, t = fl.tgt;
        if (!q || t.dead || !t.pos || (q.len - q.s) / Math.max(1, q.v) < 2.5) { this.flights.splice(i, 1); continue; }
        if ((fl.upd -= dt) > 0) continue;
        fl.upd = 0.25;
        const a = areaAim(this.u || fl.r.by, t, this._aim), x = a.x + fl.ex, z = a.z + fl.ez;
        if (Math.hypot(x - q.p3.x, z - q.p3.z) > 0.5) CBZ.munitions.pathAim(q, x, groundY(this.u, x, z), z);
      }
    };

    /* THE FRAME */
    P.update = function (dt, v, w, steer, u, ctx) {
      if (!(dt > 0)) return;
      base.update.call(this, dt, v, w, steer, u, ctx);
      this.u = u || this.u;
      this.layLauncher(dt, v, u);
      this.crewLook(dt, v, u);
      this.stepFlights(dt);
    };
    P.layLauncher = function (dt, v, u) {
      if (this.jammed) { this.laid = false; this.pose(); return; }
      const moving = Math.abs(v) > 0.4;
      // you, at the controls: the launcher follows your look and your mark
      if (u && u.you && typeof YOU !== "undefined" && !moving) {
        const lk = YOU.tgt && !YOU.tgt.dead ? YOU.tgt : null;
        const brg = lk ? Math.atan2(lk.pos.x - u.pos.x, lk.pos.z - u.pos.z) : YOU.yaw;
        this.wantYaw = wrap(brg - u.h + PI);
        this.wantEl = elFor(lk ? Math.hypot(lk.pos.x - u.pos.x, lk.pos.z - u.pos.z) : 800);
        this.layT = this.t;
      }
      const engaged = !moving && this.reT <= 0 && this.t - this.layT < 0.8 && this.left > 0;
      let ty = engaged ? this.wantYaw : 0, te = engaged ? this.wantEl : 0;
      if (this.reT > 0) { ty = 0; te = 0; }
      // the cage must be up off the deck before it swings over the cab
      const yErr = wrap(ty - this.yaw);
      const needSwing = Math.abs(yErr) > 0.02 && (Math.abs(this.yaw) > 0.6 || Math.abs(ty) > 0.6);
      if (needSwing) te = Math.max(te, LAY.clear);
      te = clamp(te, 0, LAY.max);
      const you = !!(u && u.you);
      const layElev = you ? LAY.elev * 4.5 : LAY.elev;
      const layTrav = you ? LAY.trav * 4.2 : LAY.trav;
      const tolYaw = you ? 0.09 : 0.035;
      const tolEl = you ? 0.08 : 0.03;
      // five hundred kilos of pod and its rockets: it gathers way and slows before it is there, and the truck feels both ends
      const HK = CBZ.hullKit, m0 = this._moves; let m = HK.glide(this, "el", te, layElev, layElev * 1.6, dt) ? 1 : 0;
      if (!needSwing || this.el >= LAY.clear - 0.02) { this._sw = 0; if (HK.glide(this, "_sw", yErr, layTrav, layTrav * 1.5, dt)) m |= 2; this.yaw = wrap(this.yaw + this._sw); }
      this._moves = m; if ((m & 1) !== (m0 & 1)) this.pv += (m & 1 ? 1 : -1) * 0.05; if ((m & 2) !== (m0 & 2)) this.rv += (m & 2 ? 1 : -1) * Math.sign(yErr || 1) * 0.045;
      this.laid = engaged && Math.abs(wrap(this.wantYaw - this.yaw)) < tolYaw && Math.abs(this.wantEl - this.el) < tolEl;
      if (u && u.tur) u.tur.yaw = wrap(this.yaw - PI);
      // the reload: the booms swing up, the empty pod comes out, the full one goes in
      let boom = 0, lift = 0;
      if (this.reT > 0) {
        this.reT = Math.max(0, this.reT - dt);
        const p = 1 - this.reT / (this.reTot || RELOAD);
        const sm = function (a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
        boom = sm(0.04, 0.14, p) * (1 - sm(0.88, 0.98, p));
        lift = sm(0.16, 0.36, p) * (1 - sm(0.62, 0.84, p));
        if (p > 0.5 && this.left <= 0 && !this.swapped) { this.swapped = true; this.capsFull(); }     // the full pod is on the hook
        if (p < 0.5) this.swapped = false;
      }
      this.boom = boom; this.lift = lift;
      this.pose();
    };
    P.pose = function () {
      this.launcher.rotation.y = this.yaw;
      this.elev.rotation.x = this.el;
      this.hoist.rotation.x = -(this.boom || 0) * 1.95;
      this.pod.position.y = (this.lift || 0) * 0.62;
      // the jack between its clevis and the cage's lug
      const s = Math.sin(this.el), c = Math.cos(this.el);
      const ay = HINGE.y + JACK.a * s, az = HINGE.z - JACK.a * c;
      const dy = ay - JACK.b[1], dz = az - JACK.b[2], l = Math.hypot(dy, dz) || 1e-3;
      const rx = -Math.atan2(dy, dz);
      this.jack.rotation.x = rx; this.rod.rotation.x = rx;
      this.rod.scale.z = Math.max(0.05, l);
    };
    // the section chief rides head-out of the roof hatch when it is quiet
    P.crewLook = function (dt, v, u) {
      const has = this._has || {};
      const quiet = !(u && u.tgt && !u.tgt.dead) && this.t - this.lastFire > 15 && this.reT <= 0;
      const out = !!has.commander && quiet && !this.dead;
      this.hatch += ((out ? 1 : 0) - this.hatch) * Math.min(1, dt * 3);
      this.hatchLid.rotation.x = -this.hatch * 1.9;
      this.chiefUp.visible = out && this.hatch > 0.6;
      this.chiefSeat.visible = !!has.commander && !this.chiefUp.visible && !this.dead;
    };
    P.damage = function (vs, res) {
      base.damage.call(this, vs, res);
      if (vs && vs.firepower) this.jammed = true;
    };
    /* THE WRECK: the hull kit's fire and settling; a catastrophic kill
       throws the cage off its hinge and the caps are gone */
    P.wrecked = function (dt, u) {
      if (!(dt > 0)) return;
      const first = !this.dead;
      base.wrecked.call(this, dt, u);
      if (first) {
        this.chiefUp.visible = false; this.chiefSeat.visible = false;
        this.hatchLid.rotation.x = -1.9;
        if (this.cat) {
          for (let i = 0; i < TUBES.length; i++) this.capSet(i, false);
          this.elev.rotation.set(0.34, 0.08, 0.22);
          this.elev.position.y += 0.18;
          this.hoist.rotation.x = -0.9;
        }
      }
      this.stepFlights(dt);
    };
  }

  // the middle of the enemy group round the mark (an area fire mission),
  // never on top of our own men; else the mark itself
  function areaAim(u, tgt, out) {
    out.x = tgt.pos.x; out.z = tgt.pos.z;
    const M = typeof men !== "undefined" && Array.isArray(men) ? men : null;
    if (!M || !u) return out;
    let sx = 0, sz = 0, n = 0;
    for (let i = 0; i < M.length; i++) {
      const o = M[i];
      if (o.dead || o.fled || o.air || o.team === u.team || !o.pos) continue;
      const dx = o.pos.x - tgt.pos.x, dz = o.pos.z - tgt.pos.z;
      if (dx * dx + dz * dz > 32 * 32) continue;
      sx += o.pos.x; sz += o.pos.z; n++;
    }
    if (n < 2) return out;
    const cx = sx / n, cz = sz / n, keep = (GMLRS.he ? GMLRS.he.blast : CBZ.munitionTable.fx(GMLRS.mun).R) * 0.8;
    for (let i = 0; i < M.length; i++) {
      const o = M[i];
      if (o.dead || o.team !== u.team || o.vehicle || !o.pos) continue;
      const dx = o.pos.x - cx, dz = o.pos.z - cz;
      if (dx * dx + dz * dz < keep * keep) return out;           // danger close: on the mark only
    }
    out.x = cx; out.z = cz;
    return out;
  }
  function groundY(u, x, z) {
    try {
      if (typeof MAP !== "undefined" && MAP && MAP.groundAt) return MAP.groundAt(x, z);
      if (CBZ.floorAt) return CBZ.floorAt(x, z);
    } catch (e) {}
    return 0;
  }
  function gauss(rnd) { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / 0.7071; }

  /* ================================================================ BUILD */
  function build(ctx) {
    const THREE = W.THREE, HK = CBZ.hullKit;
    if (!THREE || !HK) return null;
    rigProto();
    const B = HK.cache("m270_mlrs", body);
    if (CBZ.munitions) CBZ.munitions.geometry("mlrs");              // the round's own shape: made with the truck, not at the shot
    const side = ctx.side || ctx.team || null, ground = ctx.ground || ctx.arena;
    const sc = HK.scheme(ctx.nation, ground, side);
    const M = HK.mats(sc);
    const root = new THREE.Group(); root.name = "himars";
    const bodyG = new THREE.Group(); bodyG.name = "body"; root.add(bodyG);
    HK.meshes(bodyG, B.geos, M, "hull");
    HK.stencils(bodyG, [["B 07", 1.19, 1.40, 2.62, 1, 0, 0, 0.9], ["B 07", -1.19, 1.40, 2.62, -1, 0, 0, 0.9], ["B 07", 0, 0.95, 3.461, 0, 0, 1, 0.6], ["DIESEL ONLY", 1.172, 1.12, 0.75, 1, 0, 0, 0.62], ["BATTERIES", -1.172, 1.12, 0.8, -1, 0, 0, 0.62],
      ["TIRE PRESS 60 PSI", 1.206, 1.485, AXR, 1, 0, 0, 0.8], ["TIRE PRESS 60 PSI", -1.206, 1.485, AXR, -1, 0, 0, 0.8], ["DANGER  STAND CLEAR", 1.206, 1.485, AXM + 0.3, 1, 0, 0, 1.1], ["DANGER  STAND CLEAR", -1.206, 1.485, AXM + 0.3, -1, 0, 0, 1.1],
      ["ROCKET BLAST AREA", 0, 1.0, DECK.z1 - 0.041, 0, 0, -1, 1.3], ["NO STEP", 0.9, DECK.y, 0.9, 0, 1, 0, 0.7], ["MAX HEIGHT 3.2 M", 0.6, 1.93, 3.115, 0, 0, -1, 0.34]]);
    // the roof hatch lid on its hinge (rear edge)
    const lid = new THREE.Group(); lid.name = "hatch"; lid.position.set(HATCH.x, CAB.roof + 0.10, HATCH.z - 0.34); bodyG.add(lid);
    HK.meshes(lid, B.lidGeos, M, "lid");
    // THE LAUNCHER: turntable -> elevation (at the hinge) -> pod (lifts on reload), hoist on the cage
    const launcher = new THREE.Group(); launcher.name = "turret"; launcher.position.set(TT.x, TT.y, TT.z); bodyG.add(launcher);
    HK.meshes(launcher, B.baseGeos, M, "base");
    const elev = new THREE.Group(); elev.name = "gun"; elev.position.set(0, HINGE.y, HINGE.z); launcher.add(elev);
    HK.meshes(elev, B.cageGeos, M, "cage");
    const pod = new THREE.Group(); pod.name = "pod"; elev.add(pod);
    const caps = fillPod(pod, B, M);
    HK.stencils(pod, [["6 ROCKETS 227 MM", POD.hw + 0.03, 0.31, -2.45, 1, 0, 0, 1.25], ["6 ROCKETS 227 MM", -POD.hw - 0.03, 0.31, -2.45, -1, 0, 0, 1.25], ["LIFT HERE", POD.hw + 0.03, 0.57, -0.5, 1, 0, 0, 0.6], ["LIFT HERE", -POD.hw - 0.03, 0.57, -0.5, -1, 0, 0, 0.6]]);
    const hoist = new THREE.Group(); hoist.name = "hoist"; hoist.position.set(0, POD.h + 0.06, -POD.len + 0.08); elev.add(hoist);
    HK.meshes(hoist, B.hoistGeos, M, "hoist");
    const jack = new THREE.Group(); jack.name = "jack"; jack.position.set(JACK.b[0], JACK.b[1], JACK.b[2]); launcher.add(jack);
    HK.meshes(jack, B.jackGeos, M, "jack");
    const rod = new THREE.Group(); rod.name = "jackRod"; rod.position.copy(jack.position); launcher.add(rod);
    HK.meshes(rod, B.rodGeos, M, "rod");
    // the crew: driver left, gunner centre, section chief right (and head-out in the hatch)
    const seed = (ctx.seed | 0) >>> 0;
    const fig = function (kind, k) { return HK.figMesh(kind, sc, (seed + k) % 4, M); };
    const driver = fig("driver", 0); driver.position.set(0.60, 1.80, 2.45); bodyG.add(driver);
    const gunner = fig("bench", 1); gunner.position.set(0.0, 1.80, 2.40); bodyG.add(gunner);
    const chief = fig("bench", 2); chief.position.set(-0.60, 1.80, 2.45); bodyG.add(chief);
    const chiefUp = fig("seated", 3); chiefUp.position.set(HATCH.x, 2.42, HATCH.z); chiefUp.castShadow = true; bodyG.add(chiefUp);
    chiefUp.visible = false;
    // six single wheels
    const wheels = [];
    [[AXF, 1], [AXM, 0], [AXR, 0]].forEach(function (a) {
      wheels.push({ x: TRK, y: R, z: a[0], r: R, steer: a[1] });
      wheels.push({ x: -TRK, y: R, z: a[0], r: R, steer: a[1] });
    });
    const WS = HK.wheelSet(root, B.tyreGeo, B.rimGeos, M, wheels.length, [-1.25, 0, AXR - R, 1.25, 2 * R, AXF + R]);
    const rig = new HimarsRig({
      root: root, body: bodyG, wheels: wheels, tyreIM: WS.tyreIM, rimIMs: WS.rimIMs, wheelbase: AXF - (AXM + AXR) / 2, track: 2 * TRK,
      travel: [0.12, 0.12], scan: false,
      figs: { driver: driver, gunner: gunner },
      exhaust: { p: [0.92, 3.18, 1.08], d: [0, 0.7, -0.35], soot: 0.9 },
      engine: [0, 1.30, 2.30], cabin: [0, 2.10, 2.40], ground: ground, side: side, seed: seed,
      pitchK: 0.008, rollK: 0.006,
      launcher: launcher, elev: elev, pod: pod, caps: caps, hoist: hoist, jack: jack, rod: rod,
      hatchLid: lid, chiefUp: chiefUp, chiefSeat: chief,
      // the nation's flag on both doors and on the stowage boxes
      decal: { parent: bodyG, cache: B.decals, list: [[1.184, 1.62, 2.58, 1, 0, 0.34], [-1.184, 1.62, 2.58, -1, 0, 0.34],
        [1.20, 1.18, -0.05, 1, 0, 0.30], [-1.20, 1.18, -0.05, -1, 0, 0.30]] },
    });
    rig.pose();
    rig.mark(ctx.nation, ground, side);
    return { group: root, rig: rig, footW: Wd, footL: L, height: H };
  }

  // a pod's box and its six rockets, into `pod` (hinge end at 0, mouths at -POD.len)
  function fillPod(pod, B, M) {
    const THREE = W.THREE;
    CBZ.hullKit.meshes(pod, B.podGeos, M, "pod");
    const caps = new THREE.InstancedMesh(B.capGeo, M.gear, TUBES.length), m = new THREE.Matrix4();
    caps.name = "caps"; caps.userData.hkKey = "gear"; caps.castShadow = false;
    if (!B.capGeo._hkBounds) {
      B.capGeo._hkBounds = true;
      B.capGeo.boundingBox = new THREE.Box3(new THREE.Vector3(-0.6, -0.1, -POD.len - 0.4), new THREE.Vector3(0.6, 1.0, -POD.len + 0.1));
      B.capGeo.boundingSphere = new THREE.Sphere(); B.capGeo.boundingBox.getBoundingSphere(B.capGeo.boundingSphere);
    }
    TUBES.forEach(function (t, i) { caps.setMatrixAt(i, m.makeTranslation(t[0], t[1], -POD.len - 0.03)); });
    pod.add(caps);
    return caps;
  }
  // a full pod by itself, as the ammunition truck carries it (city/ammotruck.js)
  function spare(M) {
    const HK = CBZ.hullKit, g = new W.THREE.Group(); g.name = "pod";
    fillPod(g, HK.cache("m270_mlrs", body), M);
    return { group: g, len: POD.len, h: POD.h };
  }

  CBZ.unitKit.register("m270_mlrs", {
    prepare: function (ctx) { return CBZ.hullKit.prepare("m270_mlrs", body, ctx, [["driver", 0], ["bench", 1], ["bench", 2], ["seated", 3]]); },
    spare: spare,
    kind: "vehicle",
    domain: "ground",
    drive: "wheeled",
    // 16.25 t, 290 hp Caterpillar C7: 85 km/h, ~22 m turning circle
    stats: { hp: 300, mass: 16250, speed: 23.6, reverse: 5, accel: 1.3, turn: 0.5, wheelbase: AXF - (AXM + AXR) / 2, maxSteer: 0.38, grip: 0.55,
      length: L, width: Wd, height: H,
      armour: { front: 12, side: 9, rear: 5, top: 5 },
      standoff: 700 },
    launcher: { rate: LAY.trav, elevRate: LAY.elev, elevMin: 0, elevMax: LAY.max },
    crew: [{ seat: "driver", pos: [0.60, 2.25, 2.45] }, { seat: "gunner", pos: [0.0, 2.25, 2.40] }, { seat: "commander", pos: [-0.60, 2.25, 2.45] }],
    passengers: 0,
    weapons: [GMLRS],
    tactics: {
      role: "artillery",
      engage: { soft: 1600, armour: 1600, close: 0 },
      minRange: GMLRS.minRange,
      priorities: ["artillery", "launcher", "group", "vehicle", "men"],
      keepFrom: { men: 700, launcher: 900, armour: 1500 },
      hullDown: false, faceThreat: false, reverseOut: true, lead: false,
      halt: "fire",                       // it stops to fire: the rig holds canFire until laid and still
      shootAndScoot: { after: "salvo", move: 300 },
      screen: { need: "men", behind: 300 },
      withdrawAt: 0.6,
    },
    animate: function (veh, dt, c) {
      const r = veh && veh.rig;
      if (r && r instanceof HimarsRig) {
        if (c && c.dead) r.wrecked(dt, veh);
        else r.update(dt, c ? c.speed : 0, c ? c.yawRate : 0, c ? c.steer : 0, veh, c);
      } else if (CBZ.hullKit) CBZ.hullKit.animate(veh, dt, c);
      else if (c && c.shared) c.shared(dt);
    },
    // a player at the controls: there is one weapon, the pod
    moves: function () { return GMLRS.id; },
    build: build,
  });
})();
