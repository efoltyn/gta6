/* ============================================================
   units/vehicles/patriot_launcher.js — the Patriot M903 launching station
   on its M860A1 semitrailer, towed by an M983 HEMTT 8x8 tractor (USA;
   fielded by any nation's army here).

   REDRAWN FROM SCRATCH (2026-10-11). What was here: city/mil_armor.js's
   buildPatriot, a generic 6x6 truck with a box of four tubes on its back.
   What is here, from the system's own numbers:

   THE TRACTOR  M983A4 HEMTT: 8x8, two steered front axles 1.52 m apart, the
             rear tandem on walking beams, 16.00R20 tyres (1.24 m) on big
             disc wheels, all singles. The cab hangs AHEAD of both front
             axles: the two-pane screen leans out to the nose, the chin is
             raked back under it with the grille in it; doors cut to that
             line, windows, steps, mirrors on their arms, the commander's roof
             hatch with a ring mount and an M2. Behind the cab the engine
             house with its louvres, the air intake stack (right) and the
             exhaust stack (left), fuel tank, tool and battery boxes, the
             catwalk, a spare wheel, and the fifth wheel over the tandem.
   THE TRAILER  M860A1 two-axle semitrailer, ARTICULATED at the kingpin: it
             follows the tractor through a turn on the real trailer
             kinematics (no side-slip at its axles), it rides the ground on
             its own wheels and pitches about the hitch. On the gooseneck the
             15 kW 400 Hz generator in its louvred housing, the data link
             mast; on the deck the launcher electronics, the fibre-optic
             cable reel, four outriggers (two a side) with screw jacks.
   THE LAUNCHER  M903 launching station: a turntable mid-deck, the launcher
             frame hinged at its front, two erecting rams. Twelve PAC-3 MSE
             canisters in three rows of four (the M903's MSE load), banded,
             their frangible covers facing the trailer's tail. It ERECTS to a
             fixed 38 degree launch angle and trains +/-110 degrees in
             azimuth; it fires over the trailer's rear. A cover blows off
             with every launch and the empty cell stays open.
   EMPLACE   a real sequence, on the battle clock: stop, outriggers out and
             down (4 s), the mast up, the launcher up to 38 degrees (about
             7 s), slew onto the bearing (20 deg/s), fire. March order is the
             reverse: back to the travel lock, down, jacks up, drive.
   WEAPONS   PAC-3 MSE: hit-to-kill interceptor, Mach 5 class (1,600 m/s
             here), 35 km against aircraft; it engages aircraft and
             helicopters only, fired as a two-round ripple (shoot-shoot) and
             not reloaded in battle (a reload is an hour with the transporter
             crane). An M2HB .50 on the cab's ring for close defence.
   ARMOUR    the HEMTT A4's armoured cab kit stops rifle ball from the front
             (10 mm); everything else is a truck, a trailer and aluminium
             canisters: rifle fire goes through the sides and the back.
   DAMAGE    the kit's smoke, fire and burnt-off tyres; a wreck's paint
             burns black, the launcher frame slumps off its rams, and a
             catastrophic kill cooks off the missiles still in their cells
             one by one and throws the launcher off its turntable.
   CREW      driver and launcher chief (commander) in the cab. Calm: the
             chief rides head-out of the roof hatch. A ground fight: he
             stands up on the .50. A launch: he is buttoned up inside.

   TACTICS   a Patriot launcher never leads and never chases. The runtime's
             default is to drive a hull to its stand-off from its mark (a
             launcher would drive under the jet it is shooting at, or at the
             enemy infantry): this file keeps its own site instead, through
             veh.target in animate. On the first tick it turns round (the
             launcher covers the REAR 220 degrees, so a crew puts its tail
             to the threat), goes some 20-60 m, stops and emplaces; it holds
             that site for the battle. A ground threat inside 450 m makes it
             march-order and displace 300 m away from it, then emplace again.
             def.tactics says all of this for the AI layer (src/battle/ai/*):
             role "air-defence", emplace, faceThreat "rear", displaceAt.

   Units: metres, m/s, kg, mm RHA. Nose +Z, +X is the vehicle's left.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.unitKit) return;
  const PI = Math.PI;

  // ---------------------------------------------------------- the numbers
  const L = 17.0, Wd = 2.50, H = 4.05;
  const R = 0.62, TW = 0.40, RIM = 0.27, TX = 1.00;          // 16.00R20 on a 20 in. rim, track half
  const A1 = 6.70, A2 = 5.18, A3 = 2.10, A4 = 0.58;          // tractor axles, 60 in. apart in each pair, 181 in. between them
  /* THE CAB HANGS AHEAD OF BOTH STEER AXLES, engine behind it (the Army's side view of the truck, MTMCTEA
     Pam 55-20): back wall 0.36 m before the first axle, the screen leaning out to a nose at 1.8 m, the chin
     raked back under it. It stood on top of the first axle before, like a road tractor's. */
  const CB = A1 + 0.36, CF = A1 + 1.80, ROOF = 2.72, SEAT = 1.81, SEATZ = A1 + 0.80, STACK = CB - 0.60;
  const KPZ = 1.45, KPY = 1.58;                               // the kingpin on the fifth wheel
  const RC = (A3 + A4) / 2;                                   // the tractor's rear tandem centre
  const T1 = -7.55, T2 = -8.85, TREAR = -9.75;                // trailer axles and tail, kingpin space
  const L2 = -(T1 + T2) / 2;                                  // kingpin to the trailer tandem centre
  const DECK = -0.18;                                         // trailer deck top, kingpin space
  const HZ = -3.60, HY = 0.32;                                // launcher hinge (turntable), kingpin space
  const BOXL = 5.95;                                          // launcher frame length from the hinge
  const COLS = [0.87, 0.29, -0.29, -0.87], ROWS = [0.53, 1.14, 1.75], CW = 0.56, CH = 0.59;
  const ELEV = 38 * PI / 180, TRAV = 110 * PI / 180;
  const RATE = { trav: 0.35, elev: 0.09, jack: 0.25, mast: 0.4 };
  const JACKS = [[1, -2.75], [-1, -2.75], [1, -9.25], [-1, -9.25]];   // side, z (kingpin space)
  const RING = { x: -0.52, y: ROOF + 0.14, z: CB + 0.56, r: 0.42 };
  const DISPLACE = 450;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function wrap(a) { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; }
  function toward(cur, want, step) { return cur + clamp(want - cur, -step, step); }

  /* ================================================================ THE BODY */
  function* tractorBody(HK) {
    yield 0;
    const G = HK.geo();
    // ------------------------------------------------ frame and running gear
    G.m("paint").c(0.6);
    [-1, 1].forEach(function (s) {
      G.box(s * 0.47, 1.06, 3.80, 0.10, 0.30, 8.20);
      G.box(s * 0.43, 1.06, 3.80, 0.02, 0.26, 8.20);
    });
    [7.8, 6.2, 4.6, 3.0, 1.45, -0.1].forEach(function (z) { G.box(0, 1.02, z, 0.86, 0.18, 0.12); });
    G.m("metal").c(0.85);
    [A1, A2, A3, A4].forEach(function (z) {
      G.cyl(0, R, z, 0.085, 0.085, 1.70, "x", 10);
      G.sphere(0, R, z, 0.24, 9, 0.9, 1.0, 1.0);
      [-1, 1].forEach(function (s) { G.cyl(s * 0.74, R, z, 0.15, 0.15, 0.18, "x", 12); });
    });
    // front: taper-leaf springs on both steer axles, the steering drag links
    [A1, A2].forEach(function (z) {
      [-1, 1].forEach(function (s) {
        for (let i = 0; i < 4; i++) G.box(s * 0.47, R + 0.13 + i * 0.03, z, 0.08, 0.025, 1.20 - i * 0.2);
        G.box(s * 0.47, R + 0.10, z, 0.12, 0.08, 0.18);
      });
    });
    G.tube([0.62, R + 0.12, A1], [0.62, R + 0.12, A2], 0.03, 0.03);
    // rear: walking beams on the tandem, the torque rods
    [-1, 1].forEach(function (s) {
      G.box(s * 0.58, R + 0.02, RC, 0.12, 0.22, A3 - A4 + 0.3);
      G.cyl(s * 0.50, R + 0.30, RC, 0.12, 0.12, 0.22, "x", 10);
      G.box(s * 0.47, R + 0.38, RC, 0.10, 0.12, 0.6);
      G.tube([s * 0.30, R + 0.2, A3], [s * 0.30, R + 0.38, RC + 0.2], 0.03, 0.03);
      G.tube([s * 0.30, R + 0.2, A4], [s * 0.30, R + 0.38, RC - 0.2], 0.03, 0.03);
    });
    G.cyl(0, 0.80, (A2 + A3) / 2, 0.05, 0.05, A2 - A3, "z", 8);           // propeller shafts
    G.box(0, 0.85, 3.9, 0.42, 0.34, 0.55);                                 // transfer case
    // ------------------------------------------------ the cab (side profile loft)
    HK.cabShell(G, { hw: 1.21, zr: CB, y0: 1.05, y1: ROOF, belt: 1.92, head: 2.48, wind: [1.92, 2.50], heel: [CB + 0.36, 1.36],
      edge: [[CF - 0.54, 1.05], [CF - 0.02, 1.50], [CF, 1.88], [CF - 0.31, 2.50], [CF - 0.33, ROOF]], win: [[CB + 0.26, CB + 0.90]],
      floor: 1.33, seat: SEAT, seats: [0.55, -0.55], seatZ: SEATZ, wheel: 0.55 });
    G.m("paint").c(0.8).box(0, 1.56, CB + 0.42, 0.44, 0.42, 0.78);                // the engine's tunnel between them
    G.m("dark").c(1).box(0, 1.80, CB + 0.42, 0.36, 0.08, 0.5).box(0, 1.89, CB + 0.52, 0.28, 0.1, 0.22, -0.4);   // on it the chief's panel
    G.m("lamp").c(0.7).box(0, 1.94, CB + 0.50, 0.2, 0.01, 0.14, -0.4).m("paint");
    G.c(0.92).box(0, ROOF + 0.012, CB + 0.54, 2.30, 0.03, 0.98);
    [-1, 1].forEach(function (s) { G.box(s * 1.215, ROOF - 0.07, CB + 0.54, 0.03, 0.03, 1.02); });
    // ------------------------------------------------ the front: lamps, guard bar, grille, tow eyes
    G.m("paint").c(0.85).box(0, 1.84, CF + 0.02, 2.36, 0.05, 0.06);               // the sill over the grille
    G.m("black").c(1).box(0, 1.66, CF + 0.005, 1.08, 0.30, 0.02);
    const chin = Math.atan2(0.52, 0.45), cz = CF - 0.28, cy = 1.275;               // the raked chin: its slope, its middle
    G.save().tf(0, cy, cz, chin, 0, 0);
    G.m("black").c(1).box(0, 0, 0.01, 1.08, 0.60, 0.02);
    G.m("paint").c(0.85); for (let i = 0; i < 9; i++) G.box(0, -0.27 + i * 0.0675, 0.025, 1.06, 0.014, 0.03);
    G.restore();
    for (let i = 0; i < 5; i++) G.box(0, 1.54 + i * 0.062, CF + 0.02, 1.06, 0.014, 0.03);
    [-1, 1].forEach(function (s) {
      G.m("paint").c(0.9).box(s * 0.89, 1.63, CF + 0.02, 0.44, 0.22, 0.06);        // lamp boxes at the corners
      G.m("lamp").c(1).cyl(s * 0.98, 1.63, CF + 0.055, 0.08, 0.08, 0.012, "z", 14);
      G.m("lamp").c(0.6).box(s * 0.82, 1.67, CF + 0.055, 0.09, 0.05, 0.01);        // blackout marker
      G.m("amber").c(1).box(s * 0.82, 1.59, CF + 0.055, 0.09, 0.05, 0.01);
      // the guard before each pair of lamps
      G.m("dark").c(1);
      [1.50, 1.78].forEach(function (y) { G.tube([s * 0.66, y, CF + 0.12], [s * 1.12, y, CF + 0.12], 0.016, 0.016, 6).tube([s * 1.12, y, CF + 0.12], [s * 1.12, y, CF], 0.016, 0.016, 6).tube([s * 0.66, y, CF + 0.12], [s * 0.66, y, CF], 0.016, 0.016, 6); });
      [0.66, 0.89, 1.12].forEach(function (x) { G.tube([s * x, 1.50, CF + 0.12], [s * x, 1.78, CF + 0.12], 0.014, 0.014, 6); });
      G.box(s * 0.47, 0.99, CF - 0.55, 0.10, 0.14, 0.16).cyl(s * 0.47, 0.97, CF - 0.45, 0.07, 0.07, 0.03, "x", 10);   // tow eyes on the frame's ends
    });
    G.m("paint").c(0.7).box(0, 1.02, CF - 0.62, 1.20, 0.20, 0.10);
    // windscreen: two panes leaning out towards the foot, the frame, wipers
    G.save().tf(0, 2.21, CF - 0.165, -0.464, 0, 0);
    G.m("glassT").c(1);
    [-1, 1].forEach(function (s) { G.box(s * 0.56, 0, 0.0, 1.04, 0.62, 0.02); });
    G.m("paint").c(0.8).box(0, 0, 0.0, 0.07, 0.70, 0.04);
    G.m("black").c(1);
    [-1, 1].forEach(function (s) { G.box(s * 0.56, -0.24, 0.025, 0.42, 0.015, 0.015, 0, 0, s * 0.25); });
    G.restore();
    // doors: seams, handles, hinges; the step under each and the grab handles
    [-1, 1].forEach(function (s) {
      const x = s * 1.215;
      G.m("black").c(1);
      const door = [[CB + 0.20, 2.58], [CB + 0.20, 1.24], [CB + 0.40, 1.10], [CF - 0.62, 1.10], [CF - 0.24, 1.42], [CF - 0.24, 2.10], [CF - 0.44, 2.58]];
      door.forEach(function (p, i) { const q = door[(i + 1) % door.length]; G.tube([x, p[1], p[0]], [x, q[1], q[0]], 0.009, 0.009, 4); });
      G.box(x + s * 0.01, 1.80, CB + 0.34, 0.03, 0.04, 0.14);
      [1.50, 1.80].forEach(function (y) { G.box(x + s * 0.01, y, CF - 0.22, 0.03, 0.12, 0.05); });
      G.m("paint").c(0.8);
      G.box(s * 1.10, 0.86, CB + 0.62, 0.28, 0.03, 0.26).box(s * 1.10, 0.56, CB + 0.62, 0.28, 0.03, 0.26);
      [-0.13, 0.13].forEach(function (d) { G.box(s * 1.22, 0.80, CB + 0.62 + d, 0.02, 0.52, 0.03); });
      G.m("dark").c(1).tube([s * 1.24, 1.40, CB + 0.10], [s * 1.24, 2.45, CB + 0.10], 0.018, 0.018);
      // mirrors on their arms off the front corners
      G.tube([s * 1.21, 2.45, CF - 0.36], [s * 1.52, 2.50, CF - 0.42], 0.018, 0.018);
      G.tube([s * 1.21, 1.90, CF - 0.10], [s * 1.52, 2.06, CF - 0.42], 0.018, 0.018);
      G.box(s * 1.54, 2.26, CF - 0.42, 0.05, 0.46, 0.24);
      G.m("lamp").c(0.45).box(s * 1.54, 2.26, CF - 0.545, 0.04, 0.42, 0.005);
      // the flat fenders over both steer axles, their mud flaps
      G.m("paint").c(1);
      G.box(s * 1.01, 1.45, (A2 + CB) / 2 - 0.36, 0.46, 0.04, CB - A2 + 0.70);
      G.box(s * 1.23, 1.38, (A2 + CB) / 2 - 0.36, 0.03, 0.14, CB - A2 + 0.70);
      G.m("black").c(1).box(s * 1.01, 0.92, A2 - 0.70, 0.42, 0.90, 0.02);
    });
    // the roof hatch and ring (commander's side)
    G.m("paint").c(0.9).cyl(RING.x, ROOF + 0.06, RING.z, RING.r + 0.06, RING.r + 0.08, 0.10, "y", 20);
    G.m("dark").c(1);
    for (let i = 0; i < 24; i++) {
      const a0 = i * PI / 12, a1 = (i + 1) * PI / 12;
      G.tube([RING.x + Math.sin(a0) * RING.r, RING.y, RING.z + Math.cos(a0) * RING.r], [RING.x + Math.sin(a1) * RING.r, RING.y, RING.z + Math.cos(a1) * RING.r], 0.03, 0.03, 6);
    }
    G.m("paint").c(0.9).box(RING.x - 0.30, RING.y - 0.01, RING.z - 0.42, 0.50, 0.04, 0.42, 0, 0.4, -0.9);   // hatch lid, open
    // antennas: two whips on the cab's back corners
    G.m("black").c(1);
    [-1, 1].forEach(function (s) {
      G.cyl(s * 1.05, ROOF + 0.08, CB + 0.08, 0.04, 0.05, 0.12, "y", 8);
      G.cyl(s * 1.05, ROOF + 1.08, CB + 0.08, 0.005, 0.008, 1.9, "y", 4);
    });
    // ------------------------------------------------ behind the cab
    G.m("paint").c(1);
    G.prof(-0.78, 0.78, [[5.30, 1.20], [CB - 0.03, 1.20], [CB - 0.03, 2.34], [5.60, 2.40], [5.30, 2.24]]);    // the engine house
    G.m("black").c(1);
    [-1, 1].forEach(function (s) {
      for (let i = 0; i < 12; i++) G.box(s * 0.785, 1.88, 5.48 + i * 0.12, 0.012, 0.6, 0.04, 0, 0, s * 0.3);
    });
    // air intake stack (right) with its rain cap; exhaust stack (left) with heat shield
    G.m("paint").c(0.95);
    G.cyl(-0.98, 2.14, CB - 0.45, 0.17, 0.17, 1.35, "y", 16);
    G.cyl(-0.98, 2.86, CB - 0.45, 0.22, 0.20, 0.12, "y", 16);
    G.m("dark").c(1).cyl(-0.98, 2.94, CB - 0.45, 0.16, 0.16, 0.06, "y", 14);
    G.m("black").c(1);
    G.cyl(0.98, 2.22, STACK, 0.07, 0.07, 1.55, "y", 10);
    G.tube([0.98, 2.99, STACK], [0.98, 3.08, STACK - 0.12], 0.07, 0.07);
    G.m("dark").c(1).cyl(0.98, 2.37, STACK, 0.11, 0.11, 0.80, "y", 12, 0, 0, 0, { open: true });
    // between the axle pairs: the fuel tank (left), battery box and tool box (right)
    G.m("paint").c(0.9);
    G.cyl(1.0, 0.98, 3.84, 0.30, 0.30, 1.10, "z", 16);
    G.m("dark").c(1).cyl(1.0, 1.28, 4.04, 0.06, 0.06, 0.04, "y", 10);
    G.m("paint").c(0.85).box(-1.0, 0.98, 3.03, 0.42, 0.44, 0.44);
    G.box(-1.0, 0.98, 3.86, 0.42, 0.44, 1.12);
    G.m("black").c(1).box(-1.215, 0.98, 3.86, 0.01, 0.30, 0.94);
    // the catwalk with tread plate, the spare wheel lying on it
    G.m("paint").c(0.8).box(0, 1.24, 3.55, 2.20, 0.04, 1.80).box(0, 1.24, 4.88, 1.56, 0.04, 0.88);
    G.m("dark").c(1);
    for (let i = 0; i < 12; i++) G.box(0, 1.265, 2.75 + i * 0.22, i > 7 ? 1.50 : 2.16, 0.012, 0.04);
    // the fifth wheel: mounting brackets, the plate with its throat and ramps
    G.m("metal").c(0.8);
    [-1, 1].forEach(function (s) { G.box(s * 0.40, KPY - 0.28, KPZ, 0.14, 0.30, 0.70); });
    G.cyl(0, KPY - 0.08, KPZ, 0.62, 0.62, 0.10, "y", 20);
    G.m("dark").c(1).box(0, KPY - 0.02, KPZ - 0.42, 0.18, 0.02, 0.50);
    [-1, 1].forEach(function (s) { G.box(s * 0.40, KPY - 0.20, KPZ - 0.75, 0.20, 0.06, 0.50, -0.35, 0, 0); });
    // rear mudguards over the tandem, the light bar, the pintle
    G.m("paint").c(0.95);
    [-1, 1].forEach(function (s) {
      G.box(s * 1.00, 1.36, RC, 0.50, 0.04, A3 - A4 + 1.45);
      G.box(s * 1.24, 1.28, RC, 0.03, 0.16, A3 - A4 + 1.45);
      G.save().m("black").c(1).box(s * 1.00, 0.85, A4 - 0.82, 0.46, 0.70, 0.02).restore();
    });
    G.box(0, 1.00, -0.28, 2.30, 0.12, 0.12);
    [-1, 1].forEach(function (s) {
      G.save().m("tail").c(1).box(s * 0.95, 1.00, -0.35, 0.14, 0.08, 0.02).restore();
      G.save().m("amber").c(1).box(s * 0.78, 1.00, -0.35, 0.08, 0.06, 0.02).restore();
    });
    G.m("dark").c(1).box(0, 0.90, -0.36, 0.20, 0.14, 0.14).cyl(0, 0.90, -0.46, 0.07, 0.07, 0.04, "y", 10);
    return (yield* G.buildSteps({ uv: 2.6, mud: 1.15 }));
  }

  // the spare wheel on the catwalk (tyre + disc), in tractor space
  function spareInto(HK, G) {
    G.save().tf(0.45, 1.26 + TW / 2, 3.30, 0, 0, PI / 2);
    HK.tyre(G, R, TW, RIM, { lug: "ndt", lugs: 20, dep: 0.03 });
    G.m("paint").c(0.8).cyl(0, 0, 0, RIM, RIM, 0.10, "x", 18);
    G.restore();
  }

  function* trailerBody(HK) {
    yield 0;
    const G = HK.geo();
    // ------------------------------------------------ the gooseneck, upper deck
    G.m("paint").c(1);
    G.box(0, 0.22, -0.525, 2.44, 0.36, 2.95);
    G.c(0.9).box(0, 0.05, -0.40, 0.80, 0.10, 2.5);
    G.m("dark").c(1).cyl(0, -0.04, 0, 0.05, 0.05, 0.10, "y", 10);           // the kingpin
    G.m("paint").c(0.95);
    G.sect([[-2.00, [[-1.22, 0.40], [1.22, 0.40], [1.22, 0.02], [-1.22, 0.02]]], [-2.45, [[-1.22, DECK], [1.22, DECK], [1.22, DECK - 0.42], [-1.22, DECK - 0.42]]]]);
    // landing legs (cranked up), the crank
    G.m("paint").c(0.8);
    [-1, 1].forEach(function (s) {
      G.box(s * 0.85, -0.48, -1.70, 0.14, 0.80, 0.14);
      G.box(s * 0.85, -0.98, -1.70, 0.10, 0.30, 0.10);
      G.m("dark").c(1).box(s * 0.85, -1.15, -1.70, 0.30, 0.04, 0.30).m("paint").c(0.8);
    });
    G.box(0, -0.62, -1.70, 1.60, 0.06, 0.06);
    G.m("dark").c(1).tube([1.0, -0.40, -1.70], [1.18, -0.55, -1.70], 0.015, 0.015);
    // ------------------------------------------------ the generator housing on the gooseneck
    G.m("paint").c(1);
    G.box(0, 1.00, -0.02, 2.24, 1.20, 1.70);
    G.c(0.9).box(0, 1.62, -0.02, 2.30, 0.05, 1.76);
    G.m("black").c(1);
    [-1, 1].forEach(function (s) {
      for (let i = 0; i < 9; i++) G.box(s * 1.122, 1.05, -0.60 + i * 0.075, 0.012, 0.55, 0.03, 0, 0, s * 0.35);   // louvres
      G.box(s * 1.122, 1.00, 0.45, 0.012, 1.0, 0.012); G.box(s * 1.122, 1.00, -0.70, 0.012, 1.0, 0.012);
      G.box(s * 1.13, 0.80, 0.55, 0.02, 0.05, 0.10);
    });
    G.box(0, 1.00, 0.832, 1.6, 0.9, 0.012);                                   // the front access panel
    G.m("dark").c(1);
    G.cyl(0.85, 1.85, -0.65, 0.05, 0.05, 0.42, "y", 8);                       // generator exhaust
    G.tube([0.85, 2.05, -0.65], [0.85, 2.10, -0.78], 0.05, 0.05);
    G.cyl(-0.85, 1.67, 0.55, 0.06, 0.06, 0.05, "y", 10);                      // fuel filler
    // ------------------------------------------------ the main deck
    const zc = (-2.45 + TREAR) / 2, zl = -2.45 - TREAR;
    G.m("paint").c(1);
    G.box(0, DECK - 0.05, zc, 2.44, 0.10, zl);
    G.m("paint").c(0.7);
    [-1, 1].forEach(function (s) {
      G.box(s * 0.50, DECK - 0.35, zc, 0.10, 0.50, zl);                        // main I-beams
      G.box(s * 0.50, DECK - 0.58, zc, 0.24, 0.04, zl);
      G.c(0.95).box(s * 1.20, DECK - 0.10, zc, 0.04, 0.22, zl);                 // side rails
      G.c(0.7);
      for (let z = -3.0; z > TREAR + 0.2; z -= 0.9) {
        G.save().m("dark").c(1).box(s * 1.23, DECK - 0.12, z, 0.03, 0.06, 0.10).restore();   // tie-down rings
      }
    });
    for (let z = -2.6; z > TREAR; z -= 0.75) G.box(0, DECK - 0.22, z, 2.30, 0.12, 0.08);   // outriggers of the deck
    // trailer running gear: spring hangers, axles, mud flaps
    G.m("metal").c(0.85);
    [T1, T2].forEach(function (z) {
      G.cyl(0, R - KPY, z, 0.08, 0.08, 1.70, "x", 10);
      [-1, 1].forEach(function (s) { G.cyl(s * 0.74, R - KPY, z, 0.14, 0.14, 0.18, "x", 12); });
    });
    [-1, 1].forEach(function (s) {
      for (let i = 0; i < 5; i++) G.box(s * 0.50, R - KPY + 0.16 + i * 0.028, (T1 + T2) / 2, 0.08, 0.024, 1.9 - i * 0.25);
      G.box(s * 0.50, R - KPY + 0.40, T1 + 0.55, 0.10, 0.36, 0.08); G.box(s * 0.50, R - KPY + 0.40, T2 - 0.55, 0.10, 0.36, 0.08);
      G.save().m("black").c(1).box(s * 1.00, -0.95, T2 - 0.80, 0.46, 0.60, 0.02).restore();
    });
    // the rear: bumper / under-ride bar, lamps, reflectors
    G.m("paint").c(0.9);
    G.box(0, -0.70, TREAR + 0.10, 2.30, 0.16, 0.14);
    [-1, 1].forEach(function (s) {
      G.box(s * 0.60, -0.45, TREAR + 0.12, 0.10, 0.40, 0.10);
      G.save().m("tail").c(1).box(s * 0.95, -0.36, TREAR - 0.01, 0.16, 0.10, 0.02).restore();
      G.save().m("amber").c(1).box(s * 0.75, -0.36, TREAR - 0.01, 0.08, 0.08, 0.02).restore();
    });
    // ------------------------------------------------ on the deck: electronics, cable reel, outrigger housings
    G.m("paint").c(0.95);
    G.box(-0.80, DECK + 0.45, -2.85, 0.70, 0.90, 0.80);                         // launcher electronics module
    G.m("black").c(1);
    G.box(-0.80, DECK + 0.50, -2.445, 0.56, 0.70, 0.012);
    G.box(-0.80, DECK + 0.72, -2.44, 0.30, 0.18, 0.02);
    [-0.65, -0.95].forEach(function (x) { G.cyl(x, DECK + 0.25, -2.43, 0.035, 0.035, 0.04, "z", 8); });
    G.m("paint").c(0.85);
    G.cyl(0.78, DECK + 0.48, -2.85, 0.42, 0.42, 0.48, "x", 18);                // fibre-optic cable reel
    G.m("dark").c(1).cyl(0.78, DECK + 0.48, -2.85, 0.30, 0.30, 0.44, "x", 16);
    G.m("paint").c(0.8);
    [-1, 1].forEach(function (s) { G.box(0.78 + s * 0.26, DECK + 0.22, -2.85, 0.04, 0.44, 0.60); });
    JACKS.forEach(function (j) {
      G.m("paint").c(0.85).box(j[0] * 1.10, DECK - 0.30, j[1], 0.26, 0.24, 0.40);   // outrigger hinge boxes
    });
    return (yield* G.buildSteps({ uv: 2.6, mud: 1.0 }));
  }

  // the turntable and the launcher's base frame (launcher space: hinge at 0)
  function* mountBody(HK) {
    yield 0;
    const G = HK.geo(), dy = DECK - HY;
    G.m("metal").c(0.8);
    G.cyl(0, dy + 0.08, -0.6, 0.95, 1.0, 0.16, "y", 24);
    G.m("paint").c(0.9);
    // base frame rails back under the launcher, the travel lock post at the tail end
    [-1, 1].forEach(function (s) {
      G.box(s * 0.75, dy + 0.24, -1.6, 0.14, 0.18, 3.0);
      // the A-frames carrying the hinge bearings
      G.prof(s * 1.08, s * 0.92, [[0.25, dy + 0.16], [-1.30, dy + 0.16], [-0.25, -0.05], [0.12, -0.05]]);
      G.save().m("dark").c(1).cyl(s * 1.12, 0, 0, 0.13, 0.13, 0.12, "x", 14).restore();
    });
    G.box(0, dy + 0.24, -0.1, 1.64, 0.18, 0.18);
    G.box(0, dy + 0.24, -3.0, 1.64, 0.18, 0.18);
    G.box(0, dy + 0.40, -5.20, 0.30, 0.42, 0.20);                            // the travel-lock post
    G.m("dark").c(1).box(0, dy + 0.63, -5.20, 0.42, 0.04, 0.26);
    // ram anchors
    [-1, 1].forEach(function (s) { G.box(s * 0.70, dy + 0.34, -1.20, 0.16, 0.20, 0.24); });
    // umbilical harness from the turntable to the launcher's hinge end
    G.m("black").c(1);
    G.tube([0.35, dy + 0.18, 0.05], [0.35, 0.05, 0.25], 0.05, 0.05);
    G.tube([0.35, 0.05, 0.25], [0.35, 0.25, 0.10], 0.05, 0.05);
    return (yield* G.buildSteps({ uv: 2.6, mud: 0.6 }));
  }

  // the launcher frame and its twelve canisters (cradle space: hinge at 0, tail -Z)
  function* launcherBody(HK) {
    yield 0;
    const G = HK.geo(), z0 = -0.25, z1 = -5.85, zc = (z0 + z1) / 2, zl = z0 - z1;
    // the canisters: banded aluminium boxes
    G.m("gear").c(1);
    COLS.forEach(function (x, ci) {
      ROWS.forEach(function (y, ri) {
        G.c(0.92 + ((ci + ri) % 3) * 0.04);
        G.box(x, y, zc, CW, CH, zl);
        G.c(0.8);
        for (let z = z0 - 0.35; z > z1; z -= 0.72) G.box(x, y, z, CW + 0.012, CH + 0.012, 0.05);
        G.box(x, y, z1 + 0.04, CW + 0.02, CH + 0.02, 0.08);                    // forward flange round the cover
        // the open mouth behind the cover (seen once it has gone)
        G.save().m("black").c(1).box(x, y, z1 + 0.005, CW - 0.06, CH - 0.06, 0.012).restore();
        G.c(1);
      });
    });
    // the launcher frame: bottom beams, side trusses, top bars, end frames
    G.m("paint").c(0.95);
    [-1, 1].forEach(function (s) {
      G.box(s * 1.13, 0.17, -2.95, 0.14, 0.14, 6.0);
      G.box(s * 1.21, 2.10, -2.95, 0.06, 0.08, 6.0);
      [-0.15, -2.0, -3.9, -5.85].forEach(function (z) { G.box(s * 1.21, 1.13, z, 0.07, 1.94, 0.10); });
      // diagonal truss bracing between the posts
      [[-0.15, -2.0], [-2.0, -3.9], [-3.9, -5.85]].forEach(function (p, k) {
        const a = k % 2 ? [s * 1.21, 0.25, p[0]] : [s * 1.21, 2.05, p[0]], b = k % 2 ? [s * 1.21, 2.05, p[1]] : [s * 1.21, 0.25, p[1]];
        G.tube(a, b, 0.03, 0.03, 6);
      });
      // lifting eyes on the top corners
      G.save().m("dark").c(1).box(s * 1.18, 2.18, -0.2, 0.04, 0.10, 0.12).box(s * 1.18, 2.18, -5.8, 0.04, 0.10, 0.12).restore();
    });
    [-0.15, -2.0, -3.9, -5.85].forEach(function (z) { G.box(0, 2.13, z, 2.40, 0.06, 0.08); G.box(0, 0.17, z, 2.40, 0.10, 0.10); });
    // the hinge end: bulkhead with the connector boxes and the hinge lugs
    G.box(0, 1.13, -0.06, 2.36, 1.98, 0.06);
    G.m("dark").c(1);
    [-0.6, 0, 0.6].forEach(function (x) { G.box(x, 1.30, 0.0, 0.34, 0.26, 0.10); });
    G.box(0, 0.75, 0.0, 1.4, 0.10, 0.08);
    [-1, 1].forEach(function (s) {
      G.box(s * 1.00, 0.06, 0.0, 0.16, 0.22, 0.30);
      G.cyl(s * 1.00, 0, 0, 0.10, 0.10, 0.20, "x", 12);
      G.box(s * 0.70, 0.08, -2.60, 0.18, 0.14, 0.24);                          // ram lugs
    });
    return HK.grime((yield* G.buildSteps({ uv: 2.6, mud: 0.3 })), function (x, y, z, ny) { const k = Math.max(0, Math.min(1, (-z - 5.0) / 0.9)); return (1 - 0.5 * k * k * (0.75 + 0.25 * Math.sin(x * 9 + y * 14))) * (ny > 0.8 ? 0.85 : 1); });
  }

  // a ram: barrel along +Z from its anchor, the rod slides out of it
  function* ramBody(HK) {
    yield 0;
    const B = HK.geo();
    B.m("paint").c(0.85).cyl(0, 0, 0.50, 0.075, 0.085, 1.0, "z", 10);
    B.m("dark").c(1).cyl(0, 0, 0.0, 0.09, 0.09, 0.12, "x", 10);
    yield 0;
    const Rd = HK.geo();
    Rd.m("metal").c(1.0).cyl(0, 0, 0.55, 0.042, 0.042, 1.1, "z", 8);
    Rd.m("dark").c(1).cyl(0, 0, 1.1, 0.07, 0.07, 0.12, "x", 10);
    return { barrel: (yield* B.buildSteps({ uv: 1, mud: 0 })), rod: (yield* Rd.buildSteps({ uv: 1, mud: 0 })) };
  }

  // an outrigger: the arm along +Z from its hinge, the screw jack at its tip
  function* jackBody(HK) {
    yield 0;
    const A = HK.geo();
    A.m("paint").c(0.9).box(0, 0, 0.55, 0.16, 0.16, 1.10);
    A.m("dark").c(1).cyl(0, 0, 0, 0.09, 0.09, 0.26, "y", 10);
    A.m("paint").c(0.9).cyl(0, -0.15, 1.12, 0.09, 0.09, 0.46, "y", 10);        // the jack housing
    A.m("dark").c(1).cyl(0, 0.14, 1.12, 0.03, 0.03, 0.14, "y", 6);             // the crank head
    yield 0;
    const Lg = HK.geo();
    Lg.m("metal").c(1).cyl(0, -0.3, 0, 0.06, 0.06, 0.6, "y", 8);               // inner leg, top at 0
    Lg.m("dark").c(1).cyl(0, -0.6, 0, 0.24, 0.26, 0.05, "y", 14);              // the pad
    return { arm: (yield* A.buildSteps({ uv: 1.6, mud: 0.2 })), leg: (yield* Lg.buildSteps({ uv: 1, mud: 0 })) };
  }

  // the data link mast: folds up from the gooseneck (pivot at its foot, +Y up)
  function* mastBody(HK) {
    yield 0;
    const G = HK.geo();
    G.m("paint").c(0.85).cyl(0, 0.60, 0, 0.05, 0.06, 1.2, "y", 8);
    G.c(0.8).cyl(0, 1.75, 0, 0.035, 0.04, 1.1, "y", 8);
    G.m("dark").c(1).box(0, 2.35, 0, 0.30, 0.04, 0.04);
    G.box(0, 2.36, 0, 0.04, 0.04, 0.30);
    G.m("black").c(1).cyl(0, 2.95, 0, 0.006, 0.012, 1.2, "y", 4);
    G.m("dark").c(1).cyl(0, 0, 0, 0.07, 0.07, 0.16, "x", 10);
    return (yield* G.buildSteps({ uv: 1, mud: 0 }));
  }

  function* wheelBody(HK) {
    yield 0;
    const Wg = HK.geo();
    HK.tyre(Wg, R, TW, RIM, { lug: "ndt", lugs: 20, dep: 0.03 });
    const tyreGeo = (yield* Wg.buildSteps({ uv: 1, mud: 0 })).rubber;
    // the HEMTT's big steel disc wheel: dished disc, the CTIS hub, the nuts
    yield 0;
    const Dg = HK.geo();
    Dg.m("paint").c(0.85);
    Dg.cyl(TW * 0.30, 0, 0, RIM, RIM, 0.06, "x", 22);
    Dg.cyl(TW * 0.36, 0, 0, RIM * 0.62, RIM * 0.78, 0.06, "x", 20);
    Dg.cyl(TW * 0.44, 0, 0, 0.11, 0.13, 0.10, "x", 14);
    Dg.m("black").c(1);
    for (let i = 0; i < 8; i++) { const a = i * PI / 4 + 0.2; Dg.cyl(TW * 0.335, Math.cos(a) * RIM * 0.80, Math.sin(a) * RIM * 0.80, 0.035, 0.035, 0.02, "x", 8); }
    Dg.m("dark").c(1);
    for (let i = 0; i < 10; i++) { const a = i * PI / 5; Dg.cyl(TW * 0.40, Math.cos(a) * 0.155, Math.sin(a) * 0.155, 0.015, 0.015, 0.04, "x", 6); }
    Dg.tube([TW * 0.48, 0, 0], [TW * 0.48, 0.20, 0.06], 0.012, 0.012);         // the CTIS line
    Dg.m("paint").c(0.7).cyl(-TW * 0.36, 0, 0, RIM, RIM, 0.04, "x", 18);
    return { tyreGeo: tyreGeo, rimGeos: (yield* Dg.buildSteps({ uv: 1, mud: 0 })) };
  }

  function* bodySteps() {
    const HK = CBZ.hullKit;
    const tr = (yield* tractorBody(HK));
    yield 0;
    const Sp = HK.geo(); spareInto(HK, Sp);
    yield 0;
    const C = HK.geo();
    C.m("gear").c(0.86).box(0, 0, 0, CW - 0.03, CH - 0.03, 0.025);
    C.c(0.74).cyl(0, 0, -0.016, 0.20, 0.20, 0.012, "z", 18);
    C.c(0.95).cyl(0, 0, -0.024, 0.12, 0.14, 0.03, "z", 16);
    C.m("black").c(1).box(0, 0.21, -0.017, 0.30, 0.035, 0.005);
    const w = (yield* wheelBody(HK)), ram = (yield* ramBody(HK)), jack = (yield* jackBody(HK));
    // the M2 on the ring: the carriage that runs on the ring, the pintle, the gun
    yield 0;
    const Rg = HK.geo();
    Rg.m("dark").c(1).box(0, 0.02, RING.r, 0.22, 0.08, 0.16).cyl(0, 0.13, RING.r, 0.035, 0.04, 0.20, "y", 8);
    yield 0;
    const Gg = HK.geo(); HK.m2(Gg);
    return {
      tractor: tr, spare: (yield* Sp.buildSteps({ uv: 1, mud: 0.3 })), trailer: (yield* trailerBody(HK)), mount: (yield* mountBody(HK)), launcher: (yield* launcherBody(HK)),
      cover: (yield* C.buildSteps({ uv: 1, mud: 0 })), ram: ram, jack: jack, mast: (yield* mastBody(HK)),
      tyreGeo: w.tyreGeo, rimGeos: w.rimGeos, ring: (yield* Rg.buildSteps({ uv: 2.6, mud: 0 })), m2: (yield* Gg.buildSteps({ uv: 2.6, mud: 0 })), decals: {},
    };
  }
  const body = CBZ.unitKit.sliced(bodySteps);

  /* ================================================================ THE RIG */
  // shared non-scheme materials, made once per THREE
  let BURNT = null, MATTHREE = null;
  function extraMats(THREE) {
    if (MATTHREE !== THREE) {
      MATTHREE = THREE;
      BURNT = new THREE.MeshLambertMaterial({ color: 0x2b2826, vertexColors: true });
    }
  }

  let RIGC = null, RIGBASE = null;
  function rigClass(HK) {
    if (RIGC && RIGBASE === HK.WheeledRig) return RIGC;
    const Base = HK.WheeledRig, BP = Base.prototype;
    const lin = HK.lin;
    const C = { flash: lin(0xffc070), white: lin(0xe9e6e0), grey: lin(0xb8b4ac), dust: lin(0xb4a68a), fire: lin(0xffb050), black: lin(0x1e1d1c) };
    function PR(o) { Base.call(this, o); }
    PR.prototype = Object.create(BP);
    PR.prototype.constructor = PR;
    const P = PR.prototype;
    P.isPatriot = true;

    P.initPatriot = function (o) {
      const THREE = window.THREE;
      Object.assign(this, o.pat);
      this.phi = 0;                 // hitch angle: trailer yaw off the tractor
      this.tPitch = 0; this.tRoll = 0;
      this.jack = 0; this.elev = 0; this.trav = 0; this.mast = 0;
      this.travWant = 0; this.inArc = false; this.lAimT = -99;
      this.stillT = 0; this.stowReq = false; this.slant = 0;
      this.loaded = []; for (let i = 0; i < 12; i++) this.loaded.push(true);
      this.left = 12;
      this.cook = 0; this.cookT = 0;
      this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._e3 = new THREE.Vector3();
      this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
      this._c = [0, 0, 0]; this._d = [0, 0, 0];
      this.ai = null;
      this.poseLauncher();
      this.poseTrailer(0, null);
    };
    P.settle = function () {
      BP.settle.call(this);
      if (this.trailer) { this.poseTrailer(0, null); this.poseLauncher(); }
    };
    /* ---------------------------------------------- the launcher's pose */
    P.poseLauncher = function () {
      this.launcher.rotation.y = this.trav;
      this.cradle.rotation.x = this.elev + (this.slump || 0);
      // the rams: from their anchors to the lugs under the frame
      const e = this.cradle.rotation.x, ce = Math.cos(e), se = Math.sin(e);
      for (let k = 0; k < this.rams.length; k++) {
        const r = this.rams[k];
        const ay = 0.08 * ce + 2.60 * se, az = 0.08 * se - 2.60 * ce;    // the lug (0.08, -2.60) rotated by e
        const dy = ay - r.by, dz = az - r.bz, len = Math.hypot(dy, dz);
        r.g.rotation.x = Math.atan2(-dy, dz);
        r.rod.position.z = Math.max(0, len - 1.1);
      }
      // outriggers: swing out, then the jacks go down
      const sw = clamp(this.jack * 2, 0, 1), dn = clamp(this.jack * 2 - 1, 0, 1);
      for (let k = 0; k < this.jacks.length; k++) {
        const j = this.jacks[k];
        j.g.rotation.y = j.stow + (j.out - j.stow) * sw;
        j.leg.position.y = -dn * j.reach;
      }
      this.mastG.rotation.z = (1 - this.mast) * (PI / 2) * 0.98;
    };
    /* ---------------------------------------------- the trailer follows the tractor */
    P.poseTrailer = function (dt, ctx) {
      const tg = this.trailer;
      tg.position.set(0, KPY + (this.body ? this.body.position.y - this.body0 : 0), KPZ);
      tg.rotation.set(this.tPitch, this.phi, this.tRoll, "YXZ");
      // the trailer's wheels: spin, ride their springs inside the trailer
      const ws = this.twheels, m = this._m, q = this._q, e = this._e, p = this._p, s = this._s;
      for (let i = 0; i < ws.length; i++) {
        const w = ws[i];
        e.set(w.x < 0 ? -w.spin : w.spin, w.x < 0 ? PI : 0, 0, "YXZ");
        q.setFromEuler(e);
        p.set(w.x, w.y + w.off - (w.sq < 1 ? R * (1 - w.sq) : 0), w.z);
        s.set(1, w.sq, w.sq < 1 ? 1.04 : 1);
        m.compose(p, q, s);
        this.tTyre.setMatrixAt(i, m);
        s.set(1, 1, 1); m.compose(p, q, s);
        for (let k = 0; k < this.tRims.length; k++) this.tRims[k].setMatrixAt(i, m);
      }
      this.tTyre.instanceMatrix.needsUpdate = true;
      for (let k = 0; k < this.tRims.length; k++) this.tRims[k].instanceMatrix.needsUpdate = true;
    };
    P.stepTrailer = function (dt, v, w, ctx) {
      // hitch kinematics: the kingpin sits c ahead of the tractor's rear
      // tandem; the trailer's axles do not slip sideways
      const c = KPZ - RC;
      const dphi = (-v * Math.sin(this.phi) + c * w * Math.cos(this.phi)) / L2 - w;
      this.phi = clamp(this.phi + dphi * dt, -1.25, 1.25);
      // the trailer's wheels ride the ground; it pitches on the hitch, rolls on its springs
      const ground = (ctx && ctx.groundAt) || CBZ.floorAt, live = !!this.root.parent;
      const ws = this.twheels, a = this._c, cp = Math.cos(this.phi), sp = Math.sin(this.phi);
      let sum = 0, dsum = 0, lr = 0;
      for (let i = 0; i < ws.length; i++) {
        const wh = ws[i];
        wh.spin = (wh.spin + v * Math.cos(this.phi) * dt / R) % (2 * PI);
        let want = 0;
        if (ground && live) {
          // the wheel's foot in tractor space (trailer yawed about the kingpin)
          const x = KPZ, lx = wh.x * cp + wh.z * sp, lz = -wh.x * sp + wh.z * cp;
          const e = this.root.matrixWorld.elements, px = lx, pz = x + lz;
          a[0] = e[0] * px + e[8] * pz + e[12]; a[1] = e[1] * px + e[9] * pz + e[13]; a[2] = e[2] * px + e[10] * pz + e[14];
          let gy = a[1];
          try { gy = ground(a[0], a[2]); } catch (er) {}
          want = clamp(gy - a[1], -0.25, 0.30);
        }
        wh.want = want;
        sum += want; dsum += -wh.z; lr += want * (wh.x > 0 ? 1 : -1);
      }
      const n = ws.length, mean = sum / n, dmean = dsum / n;
      const pt = Math.atan2(mean, dmean), rl = clamp(lr / n / TX, -0.08, 0.08);
      this.tPitch += (pt - this.tPitch) * Math.min(1, dt * 8);
      this.tRoll += (-rl - this.tRoll) * Math.min(1, dt * 6);
      for (let i = 0; i < n; i++) {
        const wh = ws[i];
        const res = clamp(wh.want - (-wh.z) * Math.tan(this.tPitch) - (wh.x > 0 ? -1 : 1) * this.tRoll * TX, -0.12, 0.12);
        wh.off += (res - wh.off) * Math.min(1, dt * 14);
      }
      this.poseTrailer(dt, ctx);
    };
    /* ---------------------------------------------- the crew: who shows where */
    P.crew = function (u) {
      BP.crew.call(this, u);
      const on = !!this._has.commander;
      const t = u.tgt, engaged = !!(t && !t.dead && u.sees);
      let mode = "seat";
      if (on && engaged && !t.air) mode = "gun";                     // a ground fight: up on the .50
      else if (on && !engaged && this.left > 0) mode = "head";       // calm: head out of the hatch
      if (on && engaged && t.air) mode = "seat";                     // a launch: buttoned up
      if (on && !engaged && this.left <= 0) mode = "head";
      const F = this.cdr;
      F.seated.visible = on && mode === "seat";
      F.stand.visible = on && mode !== "seat";
      const want = mode === "head" ? F.standY - 0.62 : F.standY;
      F.stand.position.y += (want - F.stand.position.y) * Math.min(1, (this.dt || 0.05) * 3);
    };
    /* ---------------------------------------------- the emplacement sequence */
    P.stepLauncher = function (dt, v, u) {
      this._you = !!(u && u.you);
      this.stillT = Math.abs(v) < 0.35 ? this.stillT + dt : 0;
      let crewOk = false;
      const seats = u.seats || [];
      for (let i = 0; i < seats.length; i++) if (seats[i].crew && (seats[i].man || seats[i].implicit)) { crewOk = true; break; }
      if (u.vs && u.vs.firepower) crewOk = false;
      const stillWait = this._you ? 0.2 : 1.5;
      let deploy = crewOk && !this.stowReq && this.stillT > stillWait;
      let k = 1;
      if (this.loading) k = 2.5;
      if (u.you && Math.abs(v) > 0.5) { deploy = false; k = 4; }   // you drove off: the crew rushes the march order
      const mul = this._you ? 5.0 : 1.0;
      if (deploy) {
        this.mast = toward(this.mast, 1, RATE.mast * mul * dt);
        // Always finish deploying outriggers first (previous elev/trav guard
        // could deadlock if jack < 1 while elev > 0).
        if (this.jack < 1) CBZ.hullKit.glide(this, "jack", 1, RATE.jack * mul * 1.15, RATE.jack * mul * 1.6, dt);
        if (this.jack >= 1) CBZ.hullKit.glide(this, "elev", ELEV, RATE.elev * mul * 1.12, RATE.elev * mul * 0.8, dt);
        if (this.elev >= ELEV - 1e-4) {
          const aiming = this.t - this.lAimT < 1.2;
          if (this._you) {
            const dTrav = wrap((aiming ? this.travWant : 0) - this.trav);
            this.trav = wrap(this.trav + clamp(dTrav, -RATE.trav * mul * dt, RATE.trav * mul * dt));
          } else {
            this.trav = toward(this.trav, aiming ? this.travWant : 0, RATE.trav * (aiming ? 1 : 0.4) * dt);
          }
        }
      } else {
        this.trav = toward(this.trav, 0, RATE.trav * k * dt);
        if (Math.abs(this.trav) < 1e-3) CBZ.hullKit.glide(this, "elev", 0, RATE.elev * 1.4 * k, RATE.elev * k, dt);
        if (this.elev < 1e-4) { this.jack = toward(this.jack, 0, RATE.jack * k * dt); this.mast = toward(this.mast, 0, RATE.mast * k * dt); }
      }
      // what the mark is: its slant range (the interceptor's real minimum)
      const t = u.tgt;
      this.slant = t && !t.dead ? Math.hypot(t.pos.x - u.pos.x, t.pos.y - u.pos.y, t.pos.z - u.pos.z) : 0;
      this.poseLauncher();
    };
    P.ready = function () {
      const minSlant = this._you ? 25 : 400;
      const aimTol = this._you ? 0.12 : 0.05;
      return this.jack >= 1 && this.elev >= ELEV - 1e-3 && this.inArc && Math.abs(wrap(this.travWant - this.trav)) < aimTol && this.left > 0 && this.slant >= minSlant;
    };
    /* ---------------------------------------------- the contract hooks */
    // vehicles.js: rel is the mark's bearing off the TRACTOR's nose
    P.aimLauncher = function (rel, elevMax, dt) {
      const want = wrap(rel - this.phi - PI);
      if (this._you) {
        // Player-commanded truck traverses a full 360° so any designated map
        // target can be engaged without U-turning a 16.5 m semi-trailer.
        this.inArc = true;
        this.travWant = want;
      } else {
        this.inArc = Math.abs(want) <= TRAV;
        this.travWant = clamp(want, -TRAV, TRAV);
      }
      this.lAimT = this.t;
    };
    P.canFire = function (shot) {
      if (shot && shot.kind === "sam") return this.ready();
      return true;
    };
    P.reload = function () {};
    // two full cells beside each other (`i` the left one): what the crane pushes in at once
    P.emptyPair = function () { for (let i = 0; i < 12; i += 2) if (!this.loaded[i] && !this.loaded[i + 1]) return i; return -1; };
    P.fillPair = function (i) {
      for (let k = i; k < i + 2; k++) if (!this.loaded[k]) { this.loaded[k] = true; this.left++; this.covers.setMatrixAt(k, this._m.makeTranslation(COLS[k % 4], ROWS[(k / 4) | 0], -5.875)); }
      this.covers.instanceMatrix.needsUpdate = true;
    };
    P.nextCell = function () { for (let i = 0; i < 12; i++) if (this.loaded[i]) return i; return -1; };
    P.cellWorld = function (i, out, z) {
      const c = i % 4, r = (i / 4) | 0;
      this.cradle.updateWorldMatrix(true, false);
      return out.set(COLS[c], ROWS[r], z).applyMatrix4(this.cradle.matrixWorld);
    };
    P.muzzleWorld = function (out, shot) {
      if (shot && shot.kind === "sam") {
        const i = this.nextCell();
        return this.cellWorld(i < 0 ? 0 : i, out, -6.0);
      }
      return BP.muzzleWorld.call(this, out);
    };
    P.fire = function (shot) {
      if (!shot || shot.kind !== "sam") { this.fired(shot && shot.kind === "mg" ? 0.3 : 0.5); return; }
      const i = this.nextCell();
      if (i < 0) return;
      this.loaded[i] = false; this.left--;
      this.covers.setMatrixAt(i, this._zero); this.covers.instanceMatrix.needsUpdate = true;
      if (!this.root.parent) return;
      this.launchFx(i);
    };
    // the launch: the cover bursts, the motor lights in the cell (weapons/munitions.js
    // does the rest: fire, cloud, what the jet does to the ground)
    P.launchFx = function (i) {
      const p = this.cellWorld(i, this._v, -5.9), d = this.tubeDirWorld(this._w), r = Math.random;
      for (let k = 0; k < 8; k++) this.smoke.emit(p.x, p.y, p.z, d.x * 12 + (r() - 0.5) * 6, d.y * 12 + 3, d.z * 12 + (r() - 0.5) * 6, 1.4, 0.10, 0.10, 1.0, C.grey, 1, 0.1);
      this.kick(this.phi + this.trav - PI, 0.28);
      if (CBZ.munitions) CBZ.munitions.launchBlast(p, d, this.cellWorld(i, this._e3, 0), 1.25, { gy: this.root.position.y, dust: this.dustCol, dustK: this.dustK });
    };
    P.tubeDirWorld = function (out) { const e = this.cradle.matrixWorld.elements; return out.set(-e[8], -e[9], -e[10]).normalize(); };
    // a point in trailer (kingpin) space -> world
    P.trailerPoint = function (x, y, z, out) {
      this.trailer.updateWorldMatrix(true, false);
      const e = this.trailer.matrixWorld.elements;
      out[0] = e[0] * x + e[4] * y + e[8] * z + e[12];
      out[1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      out[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      return out;
    };
    /* ---------------------------------------------- the frame */
    P.update = function (dt, v, w, steer, u, ctx) {
      if (!(dt > 0)) return;
      BP.update.call(this, dt, v, w, steer, u, ctx);
      this.stepTrailer(dt, v, w, ctx);
      if (u) this.stepLauncher(dt, v, u);
      // the generator runs once the launcher is emplaced: a thin exhaust
      if (this.jack > 0.5 && this.root.parent && Math.random() < dt * 3) {
        const a = this.trailerPoint(0.85, 2.15, -0.80, this._c);
        this.smoke.emit(a[0], a[1], a[2], 0, 0.9, 0, 1.6, 0.15, 0.7, 0.12, C.grey, -0.02, 1.2);
      }
    };
    P.damage = function (vs, res) {
      BP.damage.call(this, vs, res);
      // a heavy penetration through the launcher can set a motor off in its cell
      if (res && res.pen && res.dmg > 400 && this.left > 0 && Math.random() < 0.3) this.cookOne();
    };
    P.cookOne = function () {
      const i = this.nextCell();
      if (i < 0) return;
      this.loaded[i] = false; this.left--;
      this.covers.setMatrixAt(i, this._zero); this.covers.instanceMatrix.needsUpdate = true;
      if (this.root.parent) this.launchFx(i);
    };
    P.wrecked = function (dt, u) {
      if (!(dt > 0)) return;
      const first = !this.dead;
      BP.wrecked.call(this, dt, u);
      const F = this.cdr;
      F.seated.visible = false; F.stand.visible = false;
      if (first) {
        extraMats(window.THREE);
        // the frame slumps off its rams; a catastrophic kill throws it askew
        this.slump = -Math.min(this.elev, 0.25) * 0.6;
        if (this.cat) {
          this.cradle.rotation.z = 0.22; this.cradle.position.y += 0.35; this.cradle.position.x -= 0.25;
          this.launcher.rotation.y += 0.18;
          this.cook = this.left; this.cookT = 0.6;
          this.root.traverse(function (o) {
            const k = o.userData && o.userData.hkKey;
            if (k === "paint" || k === "canvas" || k === "gear" || k === "metal") o.material = BURNT;
          });
        }
        this.poseLauncher();
      }
      // the missiles left in their cells cook off, one by one
      if (this.cook > 0) {
        this.cookT -= dt;
        if (this.cookT <= 0) { this.cook--; this.cookOne(); this.cookT = 1.5 + Math.random() * 4; }
      }
      // the trailer's tyres burn too; the launcher burns where it was hit
      if (u && u.burnT > 0) {
        const a = this._d;
        a[0] = Math.sin(this.phi) * (HZ - 2.5 - 0); a[1] = KPY + 1.6; a[2] = KPZ + Math.cos(this.phi) * (HZ - 2.5);
        this.burn(dt, a, 10);
        const kk = clamp((this.burnt || 0) / 50, 0, 1);
        for (let i = 0; i < this.twheels.length; i++) this.twheels[i].sq = 1 - kk * 0.22;
        this.poseTrailer(dt, null);
      }
    };
    RIGC = PR; RIGBASE = HK.WheeledRig;
    return PR;
  }

  /* ================================================================ BUILD */
  function build(ctx) {
    const THREE = window.THREE, HK = CBZ.hullKit;
    if (!THREE || !HK) return null;
    extraMats(THREE);
    const B = HK.cache("patriot_launcher", body);
    if (CBZ.munitions) CBZ.munitions.geometry("pac3");              // the round's own shape: made with the truck, not at the shot
    const side = ctx.side || ctx.team || null, ground = ctx.ground || ctx.arena;
    const sc = HK.scheme(ctx.nation, ground, side);
    const M = HK.mats(sc);
    const root = new THREE.Group(); root.name = "patriot";
    // ---- the tractor (the sprung body)
    const bodyG = new THREE.Group(); bodyG.name = "body"; root.add(bodyG);
    HK.meshes(bodyG, B.tractor, M, "tractor");
    HK.meshes(bodyG, B.spare, M, "spare");
    // the ring mount and the M2
    const turret = new THREE.Group(); turret.name = "turret"; turret.position.set(RING.x, RING.y, RING.z); bodyG.add(turret);
    HK.meshes(turret, B.ring, M, "carriage");
    const gun = new THREE.Group(); gun.name = "gun"; gun.position.set(0, 0.26, RING.r - 0.02); turret.add(gun);
    const tube = new THREE.Group(); tube.name = "tube"; gun.add(tube);
    HK.meshes(tube, B.m2, M, "m2");
    const muzzle = new THREE.Object3D(); muzzle.name = "muzzle"; muzzle.position.set(0, 0.03, 1.46); tube.add(muzzle);
    // the crew
    const seed = (ctx.seed | 0) >>> 0;
    const fig = function (kind, k) { return HK.figMesh(kind, sc, (seed + k) % 4, M); };
    const driver = fig("driver", 0); driver.position.set(0.55, SEAT, SEATZ + 0.03); bodyG.add(driver);
    const cdrSeat = fig("bench", 1); cdrSeat.position.set(-0.55, SEAT, SEATZ + 0.03); bodyG.add(cdrSeat);
    const standY = -0.17;
    const cdrStand = fig("gunner", 2); cdrStand.position.set(0, standY, RING.r - 0.02 - 0.62); turret.add(cdrStand);
    cdrSeat.visible = false; cdrStand.visible = false;
    // the tractor's wheels: two steered axles, the tandem
    const wheels = [];
    [[A1, 1], [A2, 0.62], [A3, 0], [A4, 0]].forEach(function (a) {
      [1, -1].forEach(function (s) { wheels.push({ x: s * TX, y: R, z: a[0], r: R, steer: a[1] }); });
    });
    const WS = HK.wheelSet(root, B.tyreGeo, B.rimGeos, M, wheels.length, [-1.3, 0, A4 - R, 1.3, 2 * R, A1 + R]);
    // ---- the trailer, hinged on the kingpin
    const trailer = new THREE.Group(); trailer.name = "trailer"; trailer.rotation.order = "YXZ"; root.add(trailer);
    HK.meshes(trailer, B.trailer, M, "trailer");
    HK.stencils(bodyG, [["B 12", 1.22, 1.44, 7.0, 1, 0, 0, 0.9], ["B 12", -1.22, 1.44, 7.0, -1, 0, 0, 0.9], ["B 12", 0.8, 0.98, 8.205, 0, 0, 1, 0.55], ["BATTERIES", -1.215, 1.0, 5.3, -1, 0, 0, 0.7], ["TIRE PRESS 60 PSI", 1.26, 1.29, RC, 1, 0, 0, 0.8], ["TIRE PRESS 60 PSI", -1.26, 1.29, RC, -1, 0, 0, 0.8], ["NO STEP", 0.6, 1.275, 4.3, 0, 1, 0, 0.6]]);
    HK.stencils(trailer, [["HIGH VOLTAGE 400 HZ", 1.125, 1.45, 0.0, 1, 0, 0, 1.1], ["HIGH VOLTAGE 400 HZ", -1.125, 1.45, 0.0, -1, 0, 0, 1.1], ["MAX HEIGHT 4.0 M", 1.225, 0.16, -0.5, 1, 0, 0, 0.9], ["MAX HEIGHT 4.0 M", -1.225, 0.16, -0.5, -1, 0, 0, 0.9],
      ["DANGER  STAND CLEAR", 1.225, DECK - 0.1, -4.6, 1, 0, 0, 1.5], ["DANGER  STAND CLEAR", -1.225, DECK - 0.1, -4.6, -1, 0, 0, 1.5], ["ROCKET BLAST AREA", 0, -0.70, TREAR + 0.025, 0, 0, -1, 1.5], ["OUTRIGGER  KEEP OFF", 1.225, DECK - 0.1, -8.2, 1, 0, 0, 1.0], ["OUTRIGGER  KEEP OFF", -1.225, DECK - 0.1, -8.2, -1, 0, 0, 1.0]]);
    const twheels = [];
    [T1, T2].forEach(function (z) { [1, -1].forEach(function (s) { twheels.push({ x: s * TX, y: R - KPY, z: z, spin: 0, off: 0, sq: 1, want: 0 }); }); });
    // the trailer's own wheel set (its geometry shares the tractor's tyres;
    // its instances live in trailer space)
    const tTyre = new THREE.InstancedMesh(B.tyreGeo, M.rubber, 4);
    tTyre.name = "tyres:trailer"; tTyre.castShadow = true; tTyre.receiveShadow = true; tTyre.userData.hkKey = "rubber";
    tTyre.frustumCulled = false; trailer.add(tTyre);
    const tRims = Object.keys(B.rimGeos).map(function (k) {
      const im = new THREE.InstancedMesh(B.rimGeos[k], M[k], 4);
      im.name = "rims:trailer:" + k; im.castShadow = true; im.receiveShadow = true; im.userData.hkKey = k; im.frustumCulled = false;
      trailer.add(im);
      return im;
    });
    // the data link mast on the gooseneck
    const mastG = new THREE.Group(); mastG.name = "mast"; mastG.position.set(1.05, 1.62, 0.70); trailer.add(mastG);
    HK.meshes(mastG, B.mast, M, "mast");
    // the outriggers
    const jacks = JACKS.map(function (j) {
      const g = new THREE.Group(); g.position.set(j[0] * 1.10, DECK - 0.30, j[1]); trailer.add(g);
      HK.meshes(g, B.jack.arm, M, "outrigger");
      const leg = new THREE.Group(); leg.position.set(0, 0, 1.12); g.add(leg);
      HK.meshes(leg, B.jack.leg, M, "jack");
      // stowed: folded along the deck (front pair back, rear pair forward); out: square to the side
      const front = j[1] > -5;
      return { g: g, leg: leg, stow: front ? j[0] * PI : 0, out: j[0] * PI / 2, reach: KPY + DECK - 0.30 - 0.6 - 0.03 };
    });
    jacks.forEach(function (j) { j.g.rotation.y = j.stow; });
    // ---- the launcher: turntable (traverse), the hinged frame (elevation)
    const launcher = new THREE.Group(); launcher.name = "launcher"; launcher.position.set(0, HY, HZ); trailer.add(launcher);
    HK.meshes(launcher, B.mount, M, "mount");
    const cradle = new THREE.Group(); cradle.name = "cradle"; launcher.add(cradle);
    HK.meshes(cradle, B.launcher, M, "canisters");
    HK.stencils(cradle, [].concat.apply([], [-1, 1].map(function (q) { return ROWS.map(function (y) { return ["GUIDED MISSILE", q * (COLS[0] + CW / 2 + 0.006), y + 0.08, -3.0, q, 0, 0, 1.3]; }).concat([["LIFT HERE", q * 1.25, 2.10, -0.55, q, 0, 0, 0.5]]); })));
    const covers = new THREE.InstancedMesh(B.cover.gear, M.gear, 12);
    covers.name = "covers"; covers.userData.hkKey = "gear"; covers.castShadow = false; covers.receiveShadow = true;
    {
      const m = new THREE.Matrix4();
      for (let i = 0; i < 12; i++) covers.setMatrixAt(i, m.makeTranslation(COLS[i % 4], ROWS[(i / 4) | 0], -5.875));
      covers.instanceMatrix.needsUpdate = true;
      covers.frustumCulled = false;
    }
    cradle.add(covers);
    // the black stencil ring on each cover rides the cover (its own mesh would double the draws: folded into gear)
    if (B.cover.black) {
      const cb = new THREE.InstancedMesh(B.cover.black, M.black, 12);
      cb.name = "covers:stencil"; cb.userData.hkKey = "black"; cb.frustumCulled = false;
      cb.instanceMatrix = covers.instanceMatrix;
      cradle.add(cb);
    }
    // the erecting rams
    const rams = [-1, 1].map(function (s) {
      const g = new THREE.Group(); g.position.set(s * 0.70, DECK - HY + 0.40, -1.20); launcher.add(g);
      HK.meshes(g, B.ram.barrel, M, "ram");
      const rod = new THREE.Group(); g.add(rod);
      HK.meshes(rod, B.ram.rod, M, "rod");
      return { g: g, rod: rod, by: DECK - HY + 0.40, bz: -1.20 };
    });
    const Rig = rigClass(HK);
    const rig = new Rig({
      root: root, body: bodyG, wheels: wheels, tyreIM: WS.tyreIM, rimIMs: WS.rimIMs, wheelbase: (A1 + A2) / 2 - RC, track: 2 * TX,
      travel: [0.14, 0.14], turret: turret, gun: gun, tube: tube, muzzle: muzzle,
      tcfg: { rate: 1.2, elevRate: 1.0, elevMin: -0.25, elevMax: 1.2 },
      figs: { driver: driver },
      exhaust: { p: [0.98, 3.10, STACK - 0.16], d: [0, 0.7, -0.3], soot: 0.8 },
      engine: [0, 1.9, 6.2], cabin: [0, 1.96, SEATZ], ground: ground, side: side, seed: seed,
      pitchK: 0.008, rollK: 0.006,
      decal: { parent: bodyG, cache: B.decals, list: [[1.217, 1.62, 6.92, 1, 0, 0.42], [-1.217, 1.62, 6.92, -1, 0, 0.42]] },
    });
    rig.initPatriot({ pat: {
      trailer: trailer, twheels: twheels, tTyre: tTyre, tRims: tRims, launcher: launcher, cradle: cradle, covers: covers,
      rams: rams, jacks: jacks, mastG: mastG, cdr: { seated: cdrSeat, stand: cdrStand, standY: standY },
    } });
    rig.mark(ctx.nation, ground, side);
    return { group: root, rig: rig, footW: Wd, footL: L, height: H };
  }

  /* ================================================================ THE SITE
     A launcher keeps its own site (see TACTICS in the header). Called every
     animate, before the rig's frame; writes only veh.target. */
  function site(veh, dt, rig, c) {
    if (veh.you || veh.fled || (veh.vs && (veh.vs.firepower))) { rig.stowReq = !!rig.loading; return; }
    const p = veh.pos;
    let A = rig.ai;
    if (!A) {
      A = rig.ai = { mode: "site", t: 0, sx: p.x, sz: p.z, tx: 0, tz: 0, gx: 0, gz: 0, armed: false };
      if (!c || !(c.t > 3)) {
        // THE BATTLE OPENS WITH THE BATTERY ALREADY IN POSITION: its tail to
        // the threat (it fires over the rear), outriggers down, launcher up.
        // The army formed it facing the enemy; the crew emplaced it the other
        // way round before the first aircraft came.
        veh.h = wrap(veh.h + PI);
        if (veh.ds) { veh.ds.v = 0; veh.ds.w = 0; }
        if (veh.group) veh.group.rotation.y = veh.h;
        rig.jack = 1; rig.elev = ELEV; rig.mast = 1; rig.stillT = 9;
        rig.poseLauncher();
      } else A.mode = "turn";
    }
    A.t += dt;
    const mobile = !(veh.vs && veh.vs.mobility);
    const t = veh.tgt;
    const near = t && !t.dead && !t.air && !t.fled && Math.hypot(t.pos.x - p.x, t.pos.z - p.z) < DISPLACE;
    const moving = Math.abs(veh.ds ? veh.ds.v : 0) > 0.4;
    if (A.mode === "turn") {
      // came in on the march (a reinforcement): tail to the threat first
      if (!A.armed) { A.armed = true; A.away = wrap(veh.h + PI); A.x0 = p.x; A.z0 = p.z; A.gx = p.x + Math.sin(A.away) * 160; A.gz = p.z + Math.cos(A.away) * 160; }
      const moved = Math.hypot(p.x - A.x0, p.z - A.z0);
      if (!mobile || (Math.abs(wrap(veh.h - A.away)) < 0.3 && moved > 18) || A.t > 45) A.mode = "site";
    } else if (A.mode === "site") {
      if (near && mobile) { A.mode = "displace"; A.t = 0; A.armed = false; A.tx = t.pos.x; A.tz = t.pos.z; }
    }
    let gx, gz;
    if (A.mode === "site") {
      // the site is where it comes to rest: no circling back to a mark
      if (moving) { A.sx = p.x; A.sz = p.z; }
      gx = A.sx; gz = A.sz;
    } else if (A.mode === "turn") { gx = A.gx; gz = A.gz; }
    else {
      if (rig.jack > 0) { gx = p.x; gz = p.z; }                     // march order first
      else {
        if (!A.armed) {
          A.armed = true; A.t = 0;
          const dx = p.x - A.tx, dz = p.z - A.tz, d = Math.hypot(dx, dz) || 1;
          A.gx = p.x + dx / d * 300; A.gz = p.z + dz / d * 300;
        }
        gx = A.gx; gz = A.gz;
        if (Math.hypot(p.x - gx, p.z - gz) < 15 || A.t > 40 || !mobile) { A.mode = "site"; A.sx = p.x; A.sz = p.z; gx = p.x; gz = p.z; }
      }
    }
    rig.stowReq = A.mode !== "site";
    if (veh.target && veh.target.set) veh.target.set(gx, 0, gz);
    veh.slot = A.mode === "site" ? (veh.tgt && veh.sees ? "fire" : "hold") : "push";
  }

  // two canisters side by side, as the ammunition truck carries them (city/ammotruck.js):
  // hinge end at 0, covers at -5.6, a hair slimmer than the cells they go into
  let PACK = null, PACKHK = null;
  function spare(M) {
    const HK = CBZ.hullKit, THREE = window.THREE, g = new THREE.Group(); g.name = "pack";
    if (!PACK || PACKHK !== HK) {
      PACKHK = HK;
      const G = HK.geo(), w = CW - 0.02, h = CH - 0.03;
      [-0.29, 0.29].forEach(function (x) {
        G.m("gear").c(0.96).box(x, h / 2, -2.8, w, h, 5.6).c(0.8);
        for (let z = -0.35; z > -5.5; z -= 0.72) G.box(x, h / 2, z, w + 0.008, h + 0.008, 0.05);
        G.c(0.74).cyl(x, h / 2, -5.605, 0.20, 0.20, 0.012, "z", 18).m("black").c(1).box(x, h / 2 + 0.21, -5.605, 0.30, 0.035, 0.006);
      });
      PACK = G.build({ uv: 2.6, mud: 0 });
    }
    HK.meshes(g, PACK, M, "pack");
    return { group: g, len: 5.6, h: CH - 0.03 };
  }

  CBZ.unitKit.register("patriot_launcher", {
    prepare: function (ctx) { return CBZ.hullKit.prepare("patriot_launcher", body, ctx, [["driver", 0], ["bench", 1], ["gunner", 2]]); },
    spare: spare,
    kind: "vehicle",
    domain: "ground",
    drive: "wheeled",
    stats: { hp: 260, mass: 37500, speed: 18, reverse: 3, accel: 0.9, turn: 0.40, wheelbase: 4.8, maxSteer: 0.36, grip: 0.45,
      length: L, width: Wd, height: H,
      armour: { front: 10, side: 4, rear: 2, top: 2 }, standoff: 2500 },
    // the ring mount (the .50's traverse); the launcher's own numbers below
    turret: { rate: 1.2, elevRate: 1.0, elevMin: -0.25, elevMax: 1.2 },
    launcher: { rate: RATE.trav, elevRate: RATE.elev, elevMin: 0, elevMax: ELEV, traverse: TRAV, jacks: 1 / RATE.jack },
    crew: [{ seat: "driver", pos: [0.55, SEAT + 0.40, SEATZ + 0.03] }, { seat: "commander", pos: [-0.55, SEAT + 0.40, SEATZ + 0.03] }],
    passengers: 0,
    weapons: [
      // PAC-3 MSE: hit-to-kill, a two-round ripple, no reload in battle
      { id: "pac3_mse", seat: "commander", kind: "sam", vs: "air", mount: "free", rof: 0.5, burst: 2, pause: 5,
        mun: "pac3mse", range: 35000, minRange: 0, ammo: 12 },
      // M2HB .50 on the cab's ring: the ring mount's own ballistics row
      { id: "m2_50cal_ring", seat: "commander", kind: "mg", wid: "lmg", turret: true, rof: 8, burst: 7, pause: 1.6, dmg: 38, pen: 24, range: 1800, ammo: 600 },
    ],
    tactics: {
      role: "air-defence",
      engage: { air: 35000, soft: 1800, armour: 0, minSlant: 400 },
      priorities: ["helicopter", "jet", "drone", "men"],
      emplace: { jacks: 4, erect: ELEV / RATE.elev, fixedElev: ELEV, traverse: TRAV, firesOver: "rear" },
      keepFrom: { men: DISPLACE, armour: 2500 },
      displaceAt: DISPLACE, displaceBy: 300,
      hullDown: false, faceThreat: "rear", reverseOut: false, lead: false, holdsSite: true,
      screen: { need: "men", ahead: 0 },
      withdrawAt: 0.4,
    },
    // a player at the controls: the interceptor for aircraft, the .50 for the rest
    moves: function (veh, tgt) { return tgt && tgt.air ? "pac3_mse" : "m2_50cal_ring"; },
    animate: function (veh, dt, c) {
      const r = veh && veh.rig;
      if (!r || !r.isPatriot) { if (CBZ.hullKit) CBZ.hullKit.animate(veh, dt, c); else if (c && c.shared) c.shared(dt); return; }
      if (c && c.dead) { r.wrecked(dt, veh); return; }
      site(veh, dt, r, c);
      r.update(dt, c ? c.speed : 0, c ? c.yawRate : 0, c ? c.steer : 0, veh, c);
    },
    build: build,
  });
})();
