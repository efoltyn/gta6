/* ============================================================
   city/crashphys.js — WHAT A CRASH DOES. The one place that decides.

   OWNER: "make car crash and driving physics much realer".

   A PURE module, like city/cardyn.js: no THREE, no scene, no CBZ, no random
   numbers. vehicles.js asks it, tools/crash-check.mjs runs it in Node. Units
   are real ones: metres, seconds, kilograms, kilojoules, kilonewtons.

   WHAT WAS WRONG. Two cars were two points: the push went through both
   centres, a hard hit SET the struck car's nose to where it now slid (90
   degrees in one frame), up to 3 m of position was added so they would not
   touch again, a wreck lost 96 % of its speed every second whatever it slid
   on (25 m/s stopped in 7.5 m), a loaded tractor-trailer weighed four
   hatchbacks, and nothing could fall over.

   WHAT IT IS. The order things happen in, one function each:
     kg()      what a car weighs
     contact() two bodies meet at a POINT: one impulse with bounce, friction
               and lever arm; who leaves how fast, how each turns, and the
               energy that has to go somewhere
     crush()   where it goes: into metal, by how wide the contact is and how
               stiff each side is. A pole goes deep, a wall is shared out, a
               truck hardly notices. It takes TIME (rideTime()): the car
               travels its own crumple zone while it stops.
     slide()   four tyres scrubbing: a crashed car stops the way it should on
               what it is on, and its spin dies with it
     rolling() a box on its edge: it tips when it is tripped, tumbles, and
               comes to rest on its wheels, its side or its roof
   Heading rate w, headings and axes are vehicles.js's: +w swings the nose
   toward +x at heading 0; forward = (sin h, cos h), the body's own +x (the
   driver's left) = (cos h, -sin h).
   ============================================================ */
(function (root) {
  "use strict";
  const G = 9.81;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  /* ---- 1. WEIGHT ----------------------------------------------------------
     Kerb weight by body, kg; a tractor-trailer is loaded, armour is armour.
     h: height of the centre of gravity, t: the track; together, how easily it
     falls over. K: how stiff its ends are against an ordinary car's; b: how
     high its bumper is. */
  const BODY = {
    hatch:  { kg: 1180, h: 0.55, t: 1.50, K: 0.95, b: 0.48 },
    coupe:  { kg: 1420, h: 0.47, t: 1.60, K: 1.05, b: 0.45 },
    sedan:  { kg: 1550, h: 0.55, t: 1.58, K: 1.0, b: 0.5 },
    muscle: { kg: 1750, h: 0.53, t: 1.62, K: 1.05, b: 0.5 },
    suv:    { kg: 2300, h: 0.74, t: 1.68, K: 1.3, b: 0.62 },
    pickup: { kg: 2350, h: 0.76, t: 1.70, K: 1.08, b: 0.62 },
    van:    { kg: 2500, h: 0.92, t: 1.72, K: 1.2, b: 0.58 },
    truck:  { kg: 12500, h: 1.35, t: 2.02, K: 7, b: 0.8 },
    semi:   { kg: 27000, h: 1.80, t: 2.05, K: 9, b: 0.75 },
    humvee: { kg: 3900, h: 0.85, t: 1.82, K: 3, b: 0.8 },
    apc:    { kg: 18000, h: 1.35, t: 2.10, K: 60, b: 1 },
    tank:   { kg: 62000, h: 1.25, t: 2.80, K: 150, b: 1.1 },                              // (a hull does not fold: what it meets does)
    /* THE HEAVY ONES, each what it weighs on the road, people and load of its trade in it. A cash
       truck was a delivery van with a picture of steel on it (2.5 t), an ambulance too, and a bus, a
       pumper and an army lorry were one and the same rigid, longer or shorter. */
    ambulance: { own: true, kg: 5200, h: 1.05, t: 1.78, K: 2.6, b: 0.66 },
    armored:   { own: true, kg: 9800, h: 1.25, t: 1.95, K: 8, b: 0.75 },
    bearcat:   { own: true, kg: 8600, h: 1.15, t: 1.98, K: 9, b: 0.85 },
    armylorry: { own: true, kg: 13500, h: 1.40, t: 2.05, K: 8.5, b: 0.95 },
    citybus:   { own: true, kg: 14500, h: 1.20, t: 2.10, K: 5, b: 0.65 },
    coach:     { own: true, kg: 15500, h: 1.30, t: 2.10, K: 5, b: 0.65 },
    towtruck:  { own: true, kg: 11500, h: 1.30, t: 2.02, K: 7, b: 0.8 },
    firetruck: { own: true, kg: 17800, h: 1.40, t: 2.08, K: 8.5, b: 0.8 },
    tanker:    { own: true, kg: 24000, h: 1.70, t: 2.05, K: 8, b: 0.78 },
    motorcycle: { kg: 230, h: 0.55, t: 0.3, K: 0.5, b: 0.5 },
    /* a car of which there is one folds in its own way (by its detailStyle, vehicles.js
       metalOf): the Saetta is a tub of carbon, and what it does not take the wall gives back
       to whoever sits in it; the Lido is a skin of aluminium over four tubes; the Obelisk
       is long and has a metre and a half of hood to spend; the Massiv folds the other one */
    kestrel: { own: true, kg: 1650, h: 0.46, t: 1.68, K: 1.18, b: 0.47 },
    vortice: { own: true, kg: 1175, h: 0.40, t: 1.72, K: 1.52, b: 0.40 },
    aurore:  { own: true, kg: 1780, h: 0.43, t: 1.74, K: 1.60, b: 0.44 },
    saetta:  { own: true, kg: 1290, h: 0.42, t: 1.72, K: 1.45, b: 0.42 },
    lido:    { own: true, kg: 1090, h: 0.48, t: 1.38, K: 0.60, b: 0.46, bare: true },
    obelisk: { own: true, kg: 2750, h: 0.60, t: 1.73, K: 1.25, b: 0.52 },
    massiv:  { own: true, kg: 2680, h: 0.86, t: 1.70, K: 2.1, b: 0.72 },
    spinnaker: { own: true, kg: 2960, h: 0.56, t: 1.76, K: 1.20, b: 0.52, bare: true },
    schwinge:  { own: true, kg: 1117, h: 0.46, t: 1.40, K: 0.75, b: 0.44 },
    menhir:    { own: true, kg: 2740, h: 0.76, t: 1.71, K: 1.60, b: 0.66 },
    couronne: { own: true, kg: 1995, h: 0.44, t: 1.74, K: 1.62, b: 0.45 },
    artiglio: { own: true, kg: 1340, h: 0.38, t: 1.74, K: 1.66, b: 0.40 },
    halcyon:  { own: true, kg: 2180, h: 0.50, t: 1.56, K: 0.85, b: 0.50 },
    maratona: { own: true, kg: 960, h: 0.44, t: 1.44, K: 0.62, b: 0.44 },
    meridian: { own: true, kg: 1690, h: 0.45, t: 1.68, K: 1.35, b: 0.46, bare: true },
  };
  const DEF = BODY.sedan;
  const body = (kind) => BODY[kind] || DEF;
  // load: people, cargo, plates, a gun on the roof (city/COMBINE: WEIGHT is one sum)
  function kg(kind, scale, load) { return body(kind).kg * (scale > 0 ? scale : 1) + (load > 0 ? load : 0); }
  // yaw inertia of a car as a box, a little under a uniform one (the engine is not at the bumper)
  const yawI = (m, W, L) => m * (W * W + L * L) / 12 * 0.92;

  /* ---- 2. THE CONTACT ------------------------------------------------------
     A and B: { m, I, x, z, vx, vz, w }. B null = something that does not move.
     (nx, nz) points from A to B, (px, pz) is where they touch. Bounce falls
     from a third at walking pace to a tenth at speed: bumpers spring, crushed
     steel gives a little back. Friction is metal on metal. Fills out:
       vn      closing speed at the point (<= 0: they are already parting)
       ax az aw  bx bz bw   velocities after
       dvA dvB   change of each car's speed (what the people in it feel)
       E         kJ turned into bent metal
     A.low / B.low: how much it gives by tipping (low(), below) when it is struck
     sideways under its middle, along its own axis (A.ux, A.uz): a kerb stops the
     wheels, not the car.
     Nothing is written on A or B: the caller hands the change over in time. */
  const bounce = (vn) => 0.10 + 0.22 * Math.exp(-vn / 3.2);
  function contact(A, B, nx, nz, px, pz, mu, out) {
    out = out || {};
    const rax = px - A.x, raz = pz - A.z, rbx = B ? px - B.x : 0, rbz = B ? pz - B.z : 0;
    const iA = 1 / A.m, iB = B ? 1 / B.m : 0, jA = 1 / A.I, jB = B ? 1 / B.I : 0;
    const vx = (A.vx + A.w * raz) - (B ? B.vx + B.w * rbz : 0), vz = (A.vz - A.w * rax) - (B ? B.vz - B.w * rbx : 0);
    const vn = vx * nx + vz * nz;
    out.ax = A.vx; out.az = A.vz; out.aw = A.w; out.bx = B ? B.vx : 0; out.bz = B ? B.vz : 0; out.bw = B ? B.w : 0;
    out.vn = vn; out.dvA = 0; out.dvB = 0; out.E = 0; out.J = 0; out.slip = 0;
    if (vn <= 0) return out;
    // how far a unit push along d at the point moves the point
    const give = function (dx, dz) { const ka = dx * raz - dz * rax, kb = dx * rbz - dz * rbx; return iA + iB + ka * ka * jA + kb * kb * jB; };
    const tilt = function (Q, i) { if (!Q || !Q.low) return 0; const s = nx * Q.ux + nz * Q.uz; return i * Q.low * s * s; };
    const kn = give(nx, nz) + tilt(A, iA) + tilt(B, iB), e = bounce(vn), J = (1 + e) * vn / kn;
    // friction along the face, never more than it takes to stop the slip
    let tx = vx - nx * vn, tz = vz - nz * vn; const vt = Math.hypot(tx, tz); let Jt = 0;
    if (vt > 1e-4) { tx /= vt; tz /= vt; Jt = Math.min((mu == null ? 0.45 : mu) * J, vt / give(tx, tz)); }
    const Px = -nx * J - tx * Jt, Pz = -nz * J - tz * Jt;                              // on A; B gets the opposite
    out.ax = A.vx + Px * iA; out.az = A.vz + Pz * iA; out.aw = A.w + (Px * raz - Pz * rax) * jA;
    if (B) { out.bx = B.vx - Px * iB; out.bz = B.vz - Pz * iB; out.bw = B.w - (Px * rbz - Pz * rbx) * jB; }
    out.dvA = Math.hypot(Px, Pz) * iA; out.dvB = Math.hypot(Px, Pz) * iB;
    out.E = 0.5 * vn * vn / kn * (1 - e * e) / 1000; out.J = J; out.slip = vt;
    return out;
  }

  /* ---- 3. THE METAL --------------------------------------------------------
     Force per metre of width grows with depth: F/w = A + B*C (kN/m, kN/m^2),
     the line crash tests are fitted with. A: what the bumper takes without a
     mark, so a parking knock leaves none. A saloon into a wall at 15.6 m/s
     (35 mph) folds 0.45 m, the stiff end of what the test films show. A is high: up to
     10 mph into a wall is a scratch, 15 leaves a dent a hand deep with the lamps whole, 30 is a
     bent nose, 60 is the end of it. (With A half of this every touch in a car park was a wreck,
     and there was nothing left to see at speed.) `max`: past
     this there is an engine, a pillar or an axle, and it is not metal any more. */
  const FACE = {
    front: { A: 92, B: 500, max: 1.1 },
    rear:  { A: 80, B: 370, max: 1.0 },
    side:  { A: 36, B: 370, max: 0.55 },
  };
  // `used`: metres this face has folded already. Folded metal starts where it left off, so it is stiffer.
  function faceOf(kind, face, used) { const f = FACE[face] || FACE.front, K = body(kind).K, u = Math.min(f.max, used || 0); return { A: (f.A + f.B * u) * K, B: f.B * K, max: f.max - u }; }
  // depth for E kJ over w metres of face F
  const depthFor = (F, w, E) => Math.max(0, Math.sqrt(2 * E / (w * F.B)) - F.A / F.B);
  // kJ a face has taken when it is pressed with f kN per metre
  const taken = (F, w, f) => w * f * f / (2 * F.B);
  /* E kJ over a contact w metres wide, between two sides pressing equally hard
     on each other (b null: a wall). -> { a, b: depth m, Ea, Eb: kJ } */
  function crush(E, w, a, b, out) {
    out = out || {}; w = Math.max(0.3, w); out.a = out.b = out.Ea = out.Eb = 0;
    if (!(E > 0)) return out;
    const f = Math.sqrt(2 * E / (w * (1 / a.B + (b ? 1 / b.B : 0))));                     // the same force on both
    out.Ea = taken(a, w, f); out.a = clamp((f - a.A) / a.B, 0, a.max);
    if (b) { out.Eb = taken(b, w, f); out.b = clamp((f - b.A) / b.B, 0, b.max); }
    return out;
  }
  /* WHAT STANDS IN THE WAY. One law for all of it, a road sign, an oak, a lamp, a rail, a
     yard wall, the front of a house: it holds so hard (kN) and then it goes, and going it
     costs so much (kJ) and has so much to be set moving (kg). A car folds round it until
     it presses that hard; so a hatchback at a walk is stopped by a lamp, a truck does not
     notice it, a saloon stops dead at an oak that a loaded semi takes with it, and nothing
     here asks what kind of car it was.
       STANDS  a thing on its foot, by what it is; trunk(r, h) a tree by its trunk
       WALL    a square metre of something that runs on (t0: at that thickness)
     A record on a collider (col.give, city/standing.js) is one of the two. */
  const STANDS = {
    lamp: { kN: 100, kJ: 9, kg: 60 }, signal: { kN: 200, kJ: 22, kg: 170 }, utility: { kN: 230, kJ: 45, kg: 90 }, flagpole: { kN: 70, kJ: 7, kg: 40 },
    sign: { kN: 22, kJ: 2, kg: 10 }, busstop: { kN: 34, kJ: 3, kg: 18 }, chevron: { kN: 24, kJ: 2.5, kg: 14 }, roadside: { kN: 60, kJ: 9, kg: 90 },
    billboard: { kN: 900, kJ: 260, kg: 1500 }, adpanel: { kN: 520, kJ: 90, kg: 500 }, gantry: { kN: 760, kJ: 210, kg: 1100 },
    hydrant: { kN: 95, kJ: 7, kg: 70 }, bollard: { kN: 420, kJ: 60, kg: 60 }, mailbox: { kN: 45, kJ: 4, kg: 60 }, meter: { kN: 26, kJ: 2, kg: 12 },
    bin: { kN: 5, kJ: 0.3, kg: 15 }, newsbox: { kN: 9, kJ: 0.6, kg: 34 }, cone: { kN: 0.5, kJ: 0.02, kg: 3 }, aframe: { kN: 2, kJ: 0.1, kg: 9 }, patio: { kN: 4, kJ: 0.5, kg: 30 },
    bikerack: { kN: 40, kJ: 4, kg: 30 }, propane: { kN: 30, kJ: 4, kg: 120 }, bench: { kN: 32, kJ: 4, kg: 70 }, shelter: { kN: 70, kJ: 14, kg: 260 }, tent: { kN: 4, kJ: 0.6, kg: 20 },
    barrel: { kN: 8, kJ: 1, kg: 30 }, shrub: { kN: 8, kJ: 1.5, kg: 40 }, cabinet: { kN: 60, kJ: 8, kg: 140 }, transformer: { kN: 160, kJ: 40, kg: 1400 }, dumpster: { kN: 12, kJ: 6, kg: 900 },
    crate: { kN: 9, kJ: 1, kg: 40 }, post: { kN: 45, kJ: 5, kg: 25 }, pump: { kN: 110, kJ: 14, kg: 260 }, cart: { kN: 12, kJ: 1.2, kg: 160 },
  };
  // green wood at its foot: what it holds grows with the cube of the trunk, what lies on it with its square
  function trunk(r, h) { const kN = 80000 * r * r * r; return { kN: kN, kJ: 0.22 * kN, kg: 900 * Math.PI * r * r * (h > 0 ? h : 8) * 0.18, r: r, h: h || 8, tree: true }; }
  const WALL = {
    timber: { kJ: 28, kN: 170, kg: 40, t0: 0.15 }, adobe: { kJ: 60, kN: 260, kg: 150, t0: 0.3 }, brick: { kJ: 110, kN: 560, kg: 200, t0: 0.22 }, masonry: { kJ: 110, kN: 560, kg: 200, t0: 0.22 },
    stone: { kJ: 190, kN: 900, kg: 420, t0: 0.3 }, concrete: { kJ: 210, kN: 1100, kg: 480, t0: 0.2 }, steel: { kJ: 170, kN: 800, kg: 60, t0: 0.1 }, glassbox: { kJ: 70, kN: 250, kg: 60, t0: 0.1 },
    // (what runs along a road or round a yard)
    picket: { kJ: 5, kN: 16, kg: 12, t0: 0.1 }, mesh: { kJ: 7, kN: 20, kg: 5, t0: 0.1 }, hedge: { kJ: 9, kN: 18, kg: 45, t0: 1.2 }, rail: { kJ: 80, kN: 185, kg: 31, t0: 0.16 }, barrier: { kJ: 380, kN: 590, kg: 860, t0: 0.4 },
  };
  /* Past its last hand's breadth a car is an engine and an axle, and these press a quarter
     harder than its metal did: what still holds then is not moved by it, at any speed. */
  const POSTW = 0.58, SOLID = 1.25;                                                       // (POSTW: what a post drags in on either side: 20 mph folds 0.46 m, 35 mph 0.95)
  /* E as in crush(), F the face that meets it, w how wide. Fills out { keep: share of the speed
     it goes on with, a: how deep the car is folded, Ea: kJ in the car, spent: kJ in the
     thing }, or gives null: it stands (out.part then: how near it came, 0..1). */
  function give(P, F, E, m, vn, out, w) {
    w = w || POSTW; const need = P.kN / w, cap = F.A + F.B * F.max, f = Math.min(need, cap), Ec = taken(F, w, f), run = P.kJ + 0.5 * P.kg * vn * vn / 1000;
    out.keep = 0; out.part = clamp(E / (Ec + P.kJ), 0, 1) * Math.min(1, cap * SOLID / need); out.spent = 0;
    if (need > cap * SOLID || !(E > Ec + P.kJ * 0.6)) return null;                         // (a little short of it, and it is bent over and lies under the bumper)
    const left = E - Ec - run;
    out.keep = left > 0 ? Math.sqrt(left / Math.max(E, 1e-6)) : 0; out.a = clamp((f - F.A) / F.B, 0, F.max); out.Ea = Ec; out.spent = Math.min(E - Ec, run); return out;
  }
  /* A WALL, whoever built it. wall: { mat (WALL), t: metres thick, h: high, w: long (how much of it
     there is), kJ, kN, kg: per m2 if it is none of these, left: 0..1 of what it was, open: share of it that is
     window }. What comes: kg, m/s square to it, and `front`: { w, h, F: its face (none: it does not
     fold) } or just the square metres of it. -> out { breaks, keep: share of its speed, spent: kJ the wall took,
     part: 0..1 how near it came (what a wall that holds has lost), a: how deep the car is folded, Ea, area } */
  const HULL = { A: 13800, B: 78000, max: 1.1 }, _wp = { kN: 0, kJ: 0, kg: 0 };
  function wallTakes(wall, kgs, v, front, out) {
    out = out || {}; const M = WALL[wall.mat || wall.material] || (wall.kJ ? wall : WALL.brick), n = typeof front === "number", fw = n ? Math.sqrt(front * 1.3) : (front && front.w) || 2, fh = n ? front / fw : (front && front.h) || 1.2;
    const w = Math.min(fw, wall.w || fw), h = Math.min(fh, wall.h || fh), t = wall.t > 0 && M.t0 ? wall.t / M.t0 : 1, k = t * (wall.left == null ? 1 : Math.max(0.05, wall.left)) * (1 - 0.9 * (wall.open || 0));
    out.area = w * h; _wp.kN = (wall.kN || M.kN) * out.area * k; _wp.kJ = (wall.kJ || M.kJ) * out.area * k; _wp.kg = (wall.kg || M.kg) * out.area * t * 0.5;
    const F = (!n && front && front.F) || HULL, E = !n && front && front.E != null ? front.E : 0.5 * kgs * v * v / 1000;
    out.a = 0; out.Ea = 0; out.need = _wp.kJ; out.breaks = !!give(_wp, F, E, kgs, Math.abs(v), out, w); if (!out.breaks) out.keep = 0;
    return out;
  }
  // how fast into a wall would have cost this car as much: the one number the damage ladders read
  const barrier = (E, m) => Math.sqrt(2000 * Math.max(0, E) / m);
  /* THE LADDER, in barrier speed (m/s). HARD: 18 mph into a wall, the frame is
     bent and people are hurt. TOTAL: 38 mph, there is no repairing it. Two like
     cars meeting nose to nose at 2v are each a wall hit at v, so `severity`,
     the old closing-speed scale police and scores read, is twice this. */
  const HARD = 8, TOTAL = 17;
  /* What the motor loses (of 100) to a hit that went into the metal in front
     of it. Town bumps cost nothing; 45 mph into a wall leaves it steaming
     and weak; 56 and up is the end of it. A hit elsewhere jars it: a quarter. */
  function engineLoss(ebs, atEngine) {
    const v = Math.max(0, ebs - 5), w = Math.max(0, ebs - 8);
    return (1.1 * v + 0.25 * w * w) * (atEngine ? 1 : 0.25);
  }
  /* How wide two bodies meet. `over` = how much of the two faces lies opposite
     each other, `sn` = sine of the angle between the faces: a corner digs a
     notch that widens as it goes in. */
  function width(over, sn, depth) {
    sn = Math.abs(sn); if (sn < 0.09) return Math.max(POSTW, over);                  // a pole drags in the metal either side of it
    const cs = Math.sqrt(Math.max(0.05, 1 - sn * sn));
    return clamp((depth || 0.4) / (sn * cs) * 0.5, 0.3, Math.max(0.45, over));
  }
  /* A crumple zone is a braking distance. The velocity change is handed over
     evenly while the metal folds: T = 2 x crush / closing speed, about a tenth
     of a second, so the car moves its own crush depth forward as it stops. */
  const rideTime = (crushSum, vn) => clamp(2 * crushSum / Math.max(1, vn), 0.03, 0.22);

  /* ---- 4. THE SLIDE --------------------------------------------------------
     S: { h, vx, vz, w } heading, world velocity, yaw rate. Each corner scrubs
     against its own velocity with a quarter of the weight. A wheel that turns
     only drags a little along its own way (P.roll) but holds sideways; a locked
     one drags both ways. P.lock: bits FL FR RL RR (1 2 4 8). P.mu: the ground
     (dry tarmac 1). P.steel: the car is not on its wheels: it slides on its
     paint. P.dig: soft ground lets a wheel sink and plough when it goes
     sideways, which holds far harder than friction (that is what trips cars
     over off the road). P.w2 half the track, P.l2 half the wheelbase, P.W P.L
     its size. Leaves S.ay, the sideways push of the ground: what tips it over. */
  function slide(S, dt, P) {
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), d = dt / n, muS = 0.78 * P.mu;
    const r2 = (P.W * P.W + P.L * P.L) / 12 * 0.92;                                       // yaw radius of gyration, squared
    S.ay = 0;
    for (let i = 0; i < n; i++) {
      const s = Math.sin(S.h), c = Math.cos(S.h); let ax = 0, az = 0, aw = 0;
      for (let q = 0; q < 4; q++) {
        const lx = (q & 1 ? -1 : 1) * P.w2, lz = (q & 2 ? -1 : 1) * P.l2;                  // FL is local +x, +z
        const rx = c * lx + s * lz, rz = -s * lx + c * lz;
        const vx = S.vx + S.w * rz, vz = S.vz - S.w * rx;
        const f = vx * s + vz * c, u = vx * c - vz * s, v = Math.hypot(f, u) || 1e-6;      // along the car, across it
        let ff, fu;
        if (P.steel) { const m = 0.42 * P.mu * Math.min(1, v / 0.4) * G / v; ff = -f * m; fu = -u * m; }
        else if ((P.lock >> q) & 1) { const m = muS * Math.min(1, v / 0.4) * G / v; ff = -f * m; fu = -u * m; }
        else {
          fu = -Math.sign(u) * muS * G * Math.min(1, Math.atan2(Math.abs(u), Math.abs(f) + 0.6) / 0.14) * Math.min(1, Math.abs(u) / 0.25);
          ff = -Math.sign(f) * Math.min(1, Math.abs(f) / 0.3) * (P.roll == null ? 0.35 : P.roll);
        }
        if (P.dig && !P.steel) fu -= Math.sign(u) * P.dig * G * Math.min(1, Math.abs(u) / 8);
        const Fx = ff * s + fu * c, Fz = ff * c - fu * s;
        ax += Fx / 4; az += Fz / 4; aw += (Fx * rz - Fz * rx) / 4;
      }
      S.vx += ax * d; S.vz += az * d; S.w += aw / r2 * d; S.h += S.w * d;
      S.ay = ax * c - az * s;
    }
    if (Math.hypot(S.vx, S.vz) < 0.12 && Math.abs(S.w) < 0.06) { S.vx = 0; S.vz = 0; S.w = 0; }
    return S;
  }

  // dragged sideways through loose ground (dig: city/groundgrip.js, g) fast enough that it ploughs
  const digs = (side, dig) => dig > 0 && Math.abs(side) > 13;

  /* ---- 5. OVER -------------------------------------------------------------
     A car seen from behind is a box on one of its edges. R: { a, p }: how far
     it has rolled (rad about its own length; + = its left side comes up) and
     how fast. The centre of gravity rides at y(a), as high as the lowest edge
     is deep; gravity runs it down that hill, so there are four places to rest:
     wheels, side, roof, other side. It gives up energy at every edge it lands
     on. P: { h, t } from BODY, W and H the body's width and height. */
  function rideHeight(a, P, out) {
    const c = Math.cos(a), s = Math.sin(a), hx = P.t / 2 + 0.03, rx = P.W * 0.40, lo = -P.h, hi = P.H - P.h;
    let y = -1e9, dy = 0;
    for (let i = 0; i < 4; i++) {
      const X = i === 0 ? hx : i === 1 ? -hx : i === 2 ? rx : -rx, Y = i < 2 ? lo : hi, v = -(X * s + Y * c);
      if (v > y) { y = v; dy = Y * s - X * c; }
    }
    out.y = y; out.d = dy; return out;
  }
  const _s = { y: 0, d: 0 };
  // does this sideways push of the ground (m/s^2) lift it off its wheels?
  const tips = (ay, P) => Math.abs(ay) * P.h > G * (P.t / 2 + 0.03);
  /* A sideways blow that changes its speed by dv (m/s, toward local +x) landing
     y above the ground: the roll rate it leaves with. A kerb is low and trips
     it; a bumper level with its middle only shoves it. `free`: it leaves the
     ground doing it (a trip), else its far wheels hold it. */
  /* A BLADE UNDER ITS EDGE. A ram with a wedge does not push at the height of a bumper,
     it lifts the side it gets under: rad/s of roll, away from it. It takes 2.7 to put a
     car on its side; from about 10 m/s it goes, from 20 it goes on to its roof or round. */
  const scoop = (vn) => (vn < 7 ? 0 : 1.45 + 0.105 * Math.min(vn, 26));
  const kick = (dv, y, P, free) => dv * (P.h - y) / ((P.W * P.W + P.H * P.H) / 12 + (free ? 0 : P.t * P.t / 4));
  // and how much of the blow that swallows (contact's A.low)
  const low = (y, P) => (P.h - y) * (P.h - y) * 12 / (P.W * P.W + P.H * P.H);
  function rolling(R, dt, ay, P, rock) {                                                // rock: rad/s^2 somebody inside gives it, throwing the wheel over
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), d = dt / n, k0 = (P.W * P.W + P.H * P.H) / 12;
    R.still = false; R.hit = 0;
    for (let i = 0; i < n; i++) {
      rideHeight(R.a, P, _s); const s0 = _s.d;
      R.p += (((ay || 0) * _s.y - G * s0) / (k0 + s0 * s0) + (rock || 0)) * d;
      const a1 = R.a + R.p * d; rideHeight(a1, P, _s);
      if (_s.d * s0 < 0 && R.p * s0 < 0) { R.hit = Math.max(R.hit, Math.abs(R.p) * Math.abs(s0)); R.p *= 0.6; }   // came down on the next edge
      R.a = a1;
      // in the bottom of a valley with nothing left: that is where it lies
      if (Math.abs(R.p) < 0.5) {
        let lo = R.a - 0.05, hi = R.a + 0.05;
        if (rideHeight(lo, P, _s).d < 0 && rideHeight(hi, P, _s).d > 0 && !rock && !(tips(ay || 0, P) && lying(R.a) === 0)) {
          for (let q = 0; q < 12; q++) { const m = (lo + hi) / 2; if (rideHeight(m, P, _s).d < 0) lo = m; else hi = m; }
          R.a = (lo + hi) / 2; R.p = 0; R.still = true;
        }
      }
    }
    R.y = rideHeight(R.a, P, _s).y - P.h * Math.cos(R.a);                                 // how high the point between its wheels is off the ground
    return R;
  }
  // 0 on its wheels, 1 on its right side, 2 on its roof, 3 on its left
  const lying = (a) => ((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4;

  /* ---- 6. WHAT BREAKS ------------------------------------------------------
     A fold: how the metal goes in when a car is hit. { p: {x,z} where, n: {x,z}
     into the car, half: half the width of what it met, depth, reach: how far
     back it is felt, side }, all in the car's own frame (+x its left, +z its
     nose). crashdeform.js bends every panel by it and this breaks every part by
     it, so a lamp is dark where the metal is folded. */
  function foldOf(face, x, z, nx, nz, depth, width, W, L) {
    const side = face === "left" || face === "right";
    return { p: { x: x, y: 0, z: z }, n: { x: nx, y: 0, z: nz }, half: Math.max(0.08, (width || 1) / 2), depth: depth, side: side,
      reach: Math.max(depth * 1.32, side ? W * 0.46 : L * (face === "rear" ? 0.25 : 0.31)) };
  }
  /* How far to either side of what it hit the metal follows. A flank or a post: a hand and a half. A whole end is one
     beam from wing to wing, on two rails: struck over half its width it takes the other half back with it. */
  const spread = (h) => 0.30 + h.depth * 0.55 + (h.side ? 0 : clamp((h.half - 0.35) / 0.4, 0, 1) * (0.28 + h.depth * 0.5));
  // how far a thing at (x,z) is pushed in
  function intrusion(h, x, z) {
    const dx = x - h.p.x, dz = z - h.p.z, a = Math.max(0, dx * h.n.x + dz * h.n.z); if (a >= h.reach) return 0;
    const b = Math.abs(dx * h.n.z - dz * h.n.x) - h.half, fall = h.fall > 0 ? h.fall : (h.fall = spread(h)); if (b >= fall) return 0;
    const w = b <= 0 ? 1 : 1 - b / fall;
    return h.depth * (1 - a / h.reach) * w * w * (3 - 2 * w);
  }
  /* The parts of a car, whole. Wheels and lamps go front left, front right, rear
     left, rear right (bits 1 2 4 8, like car._flats).
       lamps mirrors  bits, broken        gone    bits, a wheel that is not there
       toe cam        rad, a bent wheel   rub     0..1, a wheel jammed in its arch
       doors          { id: 1 jammed, 2 hanging, 3 off }
       bump           front/rear: 0 on, 1 one end down, 2 off; bumpX which end
       cool fuel oil  0..1, how badly that holds what is in it
       roof           0..1, how far the roof has come down (what is bolted to
                      it stands until about 0.5)
       frame frameX   0..1, how far the car itself is bent, and to which side it runs
       hood motor     1: it is not there (torn off, or taken out: a chop shop) */
  function newParts() { return { lamps: 0, mirrors: 0, gone: 0, toe: [0, 0, 0, 0], cam: [0, 0, 0, 0], rub: [0, 0, 0, 0], doors: {}, bump: { front: 0, rear: 0 }, bumpX: { front: 1, rear: 1 }, cool: 0, fuel: 0, oil: 0, roof: 0, flats: 0, hood: 0, gap: 0, motor: 0, frame: 0, frameX: 0, press: null }; }
  const partsOf = (car) => car._parts || (car._parts = newParts());
  /* PRESSED FLAT (a tank went over it: city/overrun.js). P.press is how high the car still is, in metres, at seven places
     along it (tail to nose) by three across (right to left): nothing about it is told apart from the rest of a wreck, so
     it is saved, put away and sent with it. The cabin goes first, its pillars are all that hold it; then the body. */
  const PRESS = {
    N: 7, M: 3,
    // how high the car was at t = z / L (-0.5 tail .. 0.5 nose): a saloon has a hood and a boot, a box is a box
    top(t, L, H) { if (H / L > 0.42 || H > 2) return H; const e = Math.max(0, Math.abs(t) - 0.2) / 0.13; return H * (1 - 0.34 * Math.min(1, e)); },
    fresh(L, H) { const G = []; for (let j = 0; j < 7; j++) for (let i = 0; i < 3; i++) G.push(Math.round(PRESS.top(j / 6 - 0.5, L, H) * 100) / 100); return G; },
    at(G, x, z, W, L) {
      const a = clamp((x / W + 0.5) * 2, 0, 2), b = clamp((z / L + 0.5) * 6, 0, 6), i = Math.min(1, a | 0), j = Math.min(5, b | 0), u = a - i, v = b - j, k = j * 3 + i;
      return (G[k] * (1 - u) + G[k + 1] * u) * (1 - v) + (G[k + 3] * (1 - u) + G[k + 4] * u) * v;
    },
    // where a height y of a car H high is when it has been pressed to c, and back
    down(y, c, H) { if (c >= H) return y; const B = 0.58 * H, b = Math.min(B, Math.max(c - 0.1, c * 0.75)); return y <= 0 ? y : y <= B ? y * b / B : y <= H ? b + (y - B) * (c - b) / (H - B) : c + (y - H) * 0.4; },
    up(y, c, H) { if (c >= H) return y; const B = 0.58 * H, b = Math.min(B, Math.max(c - 0.1, c * 0.75)); return y <= 0 ? y : y <= b ? y * B / b : y <= c ? B + (y - b) * (H - B) / Math.max(1e-6, c - b) : H + (y - c) / 0.4; },
  };
  /* c: { W, L, wb, t, rear (its engine is behind the seats), doors: [{ id, side,
     z0, z1 }] }. Marks P; says what broke this time in `say` (kind, which). */
  function breakParts(P, h, c, ebs, say) {
    const f = !h.side && h.n.z < 0, r = !h.side && h.n.z > 0;
    for (let i = 0; i < 4; i++) {
      const s = i & 1 ? -1 : 1, e = i & 2 ? -1 : 1, bit = 1 << i;
      if (!(P.lamps & bit) && intrusion(h, s * c.W * 0.37, e * (c.L / 2 - 0.12)) > 0.115) { P.lamps |= bit; say("lamp", i); }
      if (P.gone & bit) continue;
      const D = intrusion(h, s * c.t / 2, e * c.wb / 2); if (D < 0.12) continue;
      P.toe[i] = clamp(P.toe[i] + s * e * Math.min(0.2, (D - 0.05) * 0.8), -0.32, 0.32);
      P.cam[i] = Math.min(0.6, P.cam[i] + D * 1.1);
      if (D > 0.20 && !(P.flats & bit)) { P.flats |= bit; say("flat", i); }
      P.rub[i] = clamp(P.rub[i] + (D - 0.19) * 5, 0, 1);                                     // (a third of a metre in, the arch holds the tyre fast)
      // a strut takes a shove along the car; hit square on the rim it does not
      const square = h.side ? D > 0.2 && ebs > 9 : Math.abs(h.p.x) > c.W * 0.2 && h.half < c.W * 0.36 && D > 0.27 && ebs > 10;
      if (D > 0.40 || square) { P.gone |= bit; P.rub[i] = 0; say("wheel", i); }
      else if (P.cam[i] > 0.12) say("bent", i);
    }
    // past the wing and the door it is the car that bends: the sills, the floor, the shaft that runs along it
    const bent = clamp((h.depth - (h.side ? 0.30 : 0.80)) / (h.side ? 0.30 : 0.40), 0, 1); if (bent > (P.frame || 0)) { P.frame = bent; P.frameX = h.p.x >= 0 ? 1 : -1; say("frame", 0); }
    if (h.side) {
      const s = h.p.x > 0 ? 1 : -1, bit = s > 0 ? 1 : 2;
      if (!(P.mirrors & bit) && intrusion(h, s * c.W / 2, c.L * 0.14) > 0.04) { P.mirrors |= bit; say("mirror", s > 0 ? 0 : 1); }
      for (const d of c.doors || []) {
        if (d.side !== s) continue;
        const D = intrusion(h, s * c.W / 2, (d.z0 + d.z1) / 2), st = D > 0.50 ? 3 : D > 0.24 ? 2 : D > 0.10 ? 1 : 0;
        if (st > (P.doors[d.id] || 0)) { P.doors[d.id] = st; say("door", d.id); }
      }
    } else {
      const end = f ? "front" : "rear", st = h.depth > 0.36 ? 2 : h.depth > 0.15 ? 1 : 0;
      // the rails push the posts back: the front doors stand off their frames, and the one on the struck side is wedged
      if (f && h.depth > 0.40) { P.gap = 3; for (const d of c.doors || []) if (h.depth > 0.5 && d.row === 0 && d.side === (h.p.x >= 0 ? 1 : -1) && !P.doors[d.id]) { P.doors[d.id] = 1; say("door", d.id); } }
      if (st > P.bump[end]) { P.bump[end] = st; P.bumpX[end] = h.p.x >= 0 ? 1 : -1; say("bumper", end); }
    }
    // what it holds: water in the nose, fuel at the other end from the motor, oil under it
    const front = f || h.side ? 1 : 0, leak = function (k, x, z, from, gain) { const D = intrusion(h, x, z); if (D > from) { const v = Math.min(1, (D - from) * gain); if (v > P[k]) { if (!P[k]) say(k, 0); P[k] = v; } } };
    if (front) leak("cool", 0, c.L / 2 - 0.32, 0.17, 3);
    leak("fuel", h.side ? (h.p.x > 0 ? 0.35 : -0.35) * c.W : 0, c.rear ? c.L / 2 - 0.55 : -c.L / 2 + 0.55, h.side ? 0.16 : 0.2, 3.5);
    leak("oil", 0, c.rear ? -c.L / 2 + 0.9 : c.L / 2 - 0.9, 0.22, 3);
    return P;
  }

  /* ---- 7. WHAT EACH DAMAGE DOES TO DRIVING -----------------------------------
     THE ONE TABLE. vehicles.js hands it to the chassis (city/cardyn.js) for the
     car you drive and to the traffic for theirs. Nothing else decides this.
       power  share of the motor's pull. Full to 60; from there it misfires and
              overheats, at 15 it gives two fifths, at nothing nothing.
       top    share of the top speed (power against the wind: a cube root)
       grip   front, rear: share of each axle's tyres
       brake  share of the brakes
       pull   rad the wheel is held over to go straight, + to its left
       drag   m/s^2 of rubbing, whatever it does
       lock   bits: wheels that do not turn at all
       shake  0..1, a bent wheel going round
     `load`: what it carries beyond itself, as a share of its own weight (car.loadKg:
     armour plate, a gun on the roof). The same motor and the same brakes move
     more; its tyres hold a little less for each kilo; it is slower over the top
     only by what the extra weight costs in rolling. */
  const PER = {
    flat: { grip: 0.30, brake: 0.10, drag: 0.35, pull: 0.012 },
    gone: { grip: 0.55, brake: 0.25, drag: 1.7, pull: 0.05 },
    rub:  { drag: 1.6, pull: 0.02 },
    bent: { grip: 0.35, pull: 0.05 },                                                     // per rad of toe or camber
    bumper: { drag: 0.35 },
    frame: { grip: 0.35, drag: 3.4, pull: 0.06 },                                         // wholly bent: it hardly moves
  };
  function power(hp) { return hp >= 60 ? 1 : hp <= 0 ? 0 : hp >= 15 ? 0.4 + 0.6 * (hp - 15) / 45 : 0.4 * hp / 15; }
  function drive(hp, P, flats, out, load, ring) {                                          // ring: run-flats, a flat costs a third
    out = out || {};
    out.power = P && P.motor ? 0 : power(hp == null ? 100 : hp); out.gripF = out.gripR = out.brake = 1; out.pull = out.drag = out.shake = 0; out.lock = 0;
    const g = [1, 1];
    for (let i = 0; i < 4; i++) {
      const bit = 1 << i, s = i & 1 ? -1 : 1, front = i < 2 ? 1 : 0.35, k = i >> 1;
      if (P && P.gone & bit) { g[k] -= PER.gone.grip / 2; out.brake -= PER.gone.brake; out.drag += PER.gone.drag; out.pull += s * front * PER.gone.pull; continue; }
      if (flats & bit) { const q = ring ? 0.33 : 1; g[k] -= q * PER.flat.grip / 2; out.brake -= q * PER.flat.brake; out.drag += q * PER.flat.drag; out.pull += q * s * front * PER.flat.pull; }
      if (!P) continue;
      const bend = Math.abs(P.toe[i]) + P.cam[i] * 0.4;
      if (bend) { g[k] -= Math.min(0.3, bend * PER.bent.grip); out.pull += (P.toe[i] * front) * PER.bent.pull; out.shake = Math.max(out.shake, Math.min(1, P.cam[i] * 2)); }
      if (P.rub[i]) { out.drag += P.rub[i] * PER.rub.drag; out.pull += s * front * P.rub[i] * PER.rub.pull; if (P.rub[i] >= 0.95) out.lock |= bit; }
    }
    if (P) for (const e in P.bump) if (P.bump[e] === 1) out.drag += PER.bumper.drag;
    if (P && P.frame) { const q = P.frame; g[0] -= q * PER.frame.grip / 2; g[1] -= q * PER.frame.grip / 2; out.drag += q * q * PER.frame.drag; out.pull += (P.frameX || 1) * q * PER.frame.pull; out.shake = Math.max(out.shake, q * 0.5); }
    out.gripF = Math.max(0.25, g[0]); out.gripR = Math.max(0.25, g[1]); out.brake = Math.max(0.2, out.brake);
    out.top = Math.cbrt(out.power) * (ring ? (flats ? 0.92 : 1) : flats === 15 ? 0.5 : flats ? 0.8 : 1);
    if (load > 0) { const k = 1 / (1 + load); out.power *= k; out.brake *= 1 / (1 + 0.75 * load); out.top *= 1 / (1 + 0.22 * load); out.gripF = Math.max(0.25, out.gripF * (1 - 0.10 * Math.min(1, load))); out.gripR = Math.max(0.25, out.gripR * (1 - 0.10 * Math.min(1, load))); }
    return out;
  }

  /* ---- 7b. PLATE ---------------------------------------------------------------
     Steel bolted over a door, a window, the hood. It stops what it is thick
     enough for, whole; of anything heavier a share comes through; and every round
     wears it, until what is left lets go. Calibre is fpsmode.js's scale: 0.8 a
     pistol, 1.2 a carbine, 1.6 a Kalashnikov, 1.9 a sniper's, 2 a 12.7.
       kg   per square metre      hp  how much it takes (a carbine round is 5)
       stop the calibre it keeps out                                             */
  const STEEL = { light: { mm: 6, kg: 47, hp: 60, stop: 1.0 }, heavy: { mm: 12, kg: 94, hp: 170, stop: 1.7 } };
  // -> { left: what the plate has left, pass: the share that goes through }
  function plateHit(grade, hp, dmg, cal, out) {
    const S = STEEL[grade] || STEEL.light, over = Math.max(0, cal - S.stop); out = out || {};
    out.left = Math.max(0, hp - dmg * (1 + over)); out.pass = over > 0 ? Math.min(0.75, over) : 0; return out;
  }
  // a plated side folds less (k 0..1: how much of it is covered, and in what)
  /* It has to be worth its weight: a car plated all round in 12 mm is two and a half times as stiff as it was, so the same wall
     folds it half as deep, and what it runs into takes most of the blow (crush() shares it by who is the softer). */
  function plated(F, k) { return k > 0 ? { A: F.A * (1 + 1.5 * k), B: F.B * (1 + 1.5 * k), max: F.max } : F; }

  /* ---- 7c. A ROCKET ON THE TAIL -------------------------------------------------
     F newtons for as long as there is fuel (`flow` kilograms a second out of `full`),
     whatever the engine and the tyres do. What it gives is F over what the car
     weighs, so a plated car gets less of it. It hangs under the bumper and blows
     back, a little upward (`tilt`: twelve degrees, and a nose that comes up takes half of
     that away again). It pushes below the car's middle, it presses the tail down, and
     it hangs there itself (`hang` kg): all three take weight off the front axle.
       push(kg, thr, d) -> { a m/s^2, lift: share of the front axle's weight gone }
     Past about 1 the nose is in the air. d: { wb, tail: rear axle to nozzle, h, y, hang } */
  const ROCKET = { F: 28500, flow: 2.6, full: 26, dry: 118, tilt: 0.21, hp: 55 };
  function push(kg, thr, d, out) {
    out = out || {}; const F = ROCKET.F * clamp(thr, 0, 1), c = Math.cos(ROCKET.tilt), s = Math.sin(ROCKET.tilt), wb = d.wb || 2.8;
    out.a = F * c / kg; out.lift = (F * c * Math.max(0, (d.h || 0.55) - (d.y || 0.45)) + (F * s + (d.hang || 0) * G) * (d.tail || 1)) / (kg * G * wb * 0.48); return out;
  }
  const lampsLeft = (P) => (P ? 2 - (P.lamps & 1) - (P.lamps >> 1 & 1) : 2);

  /* ---- 8. WHAT RUNS OUT OF IT ------------------------------------------------
     F: { water, oil, fuel: litres, hot 0..1, spark, smoulder, fire }. An engine
     without water cooks in three quarters of a minute, one without oil grinds
     itself to death; both only while it runs. A FIRE has a reason:
       "fuel"     petrol is running out and something is throwing sparks beside
                  it (a hub, a rim, a side or a roof on the road)
       "engine"   oil is running onto an engine that is cooking
       "battery"  an electric car's pack was crushed: it takes its time, and
                  then it burns
     w: { running, sparks, ev }. Returns what the motor loses in dt (of 100). */
  const FULL = { water: 7, oil: 5 }, RUN = { cool: 0.10, oil: 0.07, fuel: 0.28 };           // litres a second out of a part that is wholly open
  function newFluids(fuel) { return { water: FULL.water, oil: FULL.oil, fuel: fuel == null ? 40 : fuel, hot: 0, spark: 0, smoulder: 0, fire: null }; }
  function fluids(F, P, hp, dt, w) {
    F.water = Math.max(0, F.water - P.cool * RUN.cool * (1 + F.hot) * dt); F.oil = Math.max(0, F.oil - P.oil * RUN.oil * dt);
    const fuel = !w.ev && F.fuel > 0 ? P.fuel : 0; F.fuel = Math.max(0, F.fuel - fuel * RUN.fuel * dt);
    let loss = 0;
    F.hot = clamp(F.hot + (w.running && !w.ev && F.water < 1.5 ? dt / 45 : -dt / 40), 0, 1);
    if (w.running && F.hot >= 1) loss += 0.9 * dt;
    if (w.running && !w.ev && F.oil < 0.4) loss += 1.6 * dt;
    if (!F.fire) {
      F.spark = fuel > 0.05 && w.sparks ? F.spark + dt * Math.min(1, fuel * 1.6) : Math.max(0, F.spark - dt);
      const cook = w.ev ? P.fuel > 0.3 : P.oil > 0.2 && F.oil > 0.2 && w.running && (F.hot > 0.7 || hp <= 15);
      F.smoulder = cook ? F.smoulder + dt : Math.max(0, F.smoulder - dt);
      // (petrol and sparks do not always find each other: `u`, its own luck, says after how long they do)
      if (F.spark > 0.4 + 60 * (w.u || 0) * (w.u || 0)) F.fire = "fuel"; else if (F.smoulder > (w.ev ? 14 : 8)) F.fire = w.ev ? "battery" : "engine";
    }
    return loss;
  }
  // a tyre on what others have spilt: share of the grip that is left
  const SLICK = { oil: 0.28, fuel: 0.55 };

  /* ---- 9. THE PEOPLE IN IT ---------------------------------------------------
     dv: how much the car's speed changed under them. w: { belt, bag (an airbag
     in front of him), rear (a back seat), face the car was hit on, near (he sits
     at the side that was hit), intr (metres of door in his lap), rolls (quarter
     turns), hole (there is no glass left to stop him), u 0..1 (his own luck: the
     caller's, so it is the same every time) }.
     harm is in hundredths of a life: under 4 nothing, under 25 shaken, under 100
     hurt, over that dead. A belt and a bag make 35 mph into a wall a bad day;
     without either it is the end of it. out: he goes through the screen or the
     side window. */
  function inside(dv, w, out) {
    out = out || {};
    // (in a bump in town your own arms hold you; from about 6 m/s they do not)
    let e = dv * (w.belt ? (w.bag ? 0.8 : 1) : 1 + (w.rear ? 0.45 : 0.65) * clamp((dv - 6) / 6, 0, 1));
    if (w.face === "rear") e *= 0.62;                                                     // the seat catches him
    if (w.near) e = e * 1.25 + (w.intr || 0) * 22;
    if (w.rolls) e += Math.min(w.rolls, 2) * (w.bare ? 7 : w.belt ? 0.8 : 3);            // (no roof over him: his head is what it rolls on)
    if (w.face === "under") e *= 1.15;                                                     // straight up the spine: neither belt nor bag is in the way of that
    const h = Math.max(0, e - 12); out.harm = (3 * Math.max(0, e - 6) + 0.35 * h * h) * (0.8 + 0.4 * w.u);
    out.out = w.belt ? null : w.face === "front" && !w.rear && dv > (w.open ? 5.5 : w.hole ? 10 : 14) ? "front" : w.open && dv > 5.5 ? "side" : w.rolls && w.hole && w.u < 0.45 ? "side" : null;
    out.word = out.harm < 4 ? "fine" : out.harm < 25 ? "shaken" : out.harm < 100 ? "hurt" : "dead";
    return out;
  }
  /* ---- 10. DOWN FROM A HEIGHT ---------------------------------------------------
     v: how fast it comes down onto the ground, m/s (3 m: 7.7, 8 m: 12.5). Springs and
     tyres swallow the first four and a half. Past that the wheels are driven up into
     their arches and out, the tyres burst on their rims, the sump meets the road;
     from ten metres up a wheel goes. nose: -1..1, which end is down (the motor is in
     the front: level, that end takes a little more). Marks P. */
  const DROP = 4.5;
  function fall(P, v, nose, say) {
    const x = v - DROP; if (x <= 0) return P; nose = clamp(nose || 0, -1, 1);
    for (let i = 0; i < 4; i++) {
      if (P.gone & 1 << i) continue;
      const s = i & 1 ? -1 : 1, k = x * (i < 2 ? 1.08 + 0.55 * nose : 0.92 - 0.55 * nose); if (k < 1) continue;
      P.cam[i] = Math.min(0.6, P.cam[i] + k * 0.032); P.toe[i] = clamp(P.toe[i] + s * k * 0.011, -0.32, 0.32); P.rub[i] = clamp(P.rub[i] + (k - 5) * 0.14, 0, 1);
      if (k > 3.6 && !(P.flats & 1 << i)) { P.flats |= 1 << i; say("flat", i); }
      if (k > 9.5) { P.gone |= 1 << i; P.rub[i] = 0; say("wheel", i); } else say("bent", i);
    }
    const run = (k, n) => { const q = clamp(n, 0, 1); if (q > P[k]) { P[k] = q; say("leak", k); } };
    run("oil", (x - 3) * 0.16); run("cool", (x - 5) * 0.14);
    if (x > 4) { const e = nose >= -0.15 ? "front" : "rear"; if (P.bump[e] < (x > 7 ? 2 : 1)) { P.bump[e] = x > 7 ? 2 : 1; say("bumper", e); } }
    if (x > 9) P.frame = Math.max(P.frame, clamp((x - 9) / 6, 0, 1));
    return P;
  }
  const BELT = { front: 0.88, rear: 0.68, police: 0.92, crook: 0.25 };                    // who wears one

  const API = { G, BODY, body, kg, yawI, bounce, contact, FACE, faceOf, depthFor, crush, barrier, HARD, TOTAL, engineLoss, width, rideTime, slide, digs, rideHeight, tips, kick, scoop, low, STANDS, WALL, trunk, HULL, POSTW, give, wallTakes, rolling, lying, foldOf, spread, intrusion, newParts, partsOf, PRESS, breakParts, PER, STEEL, plateHit, plated, ROCKET, push, power, drive, lampsLeft, newFluids, fluids, SLICK, FULL, inside, fall, DROP, BELT };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root && root.CBZ) root.CBZ.crashPhys = API;
})(typeof window !== "undefined" ? window : null);
