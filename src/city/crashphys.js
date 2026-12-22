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
    pickup: { kg: 2350, h: 0.76, t: 1.70, K: 1.35, b: 0.62 },
    van:    { kg: 2500, h: 0.92, t: 1.72, K: 1.2, b: 0.58 },
    truck:  { kg: 12500, h: 1.35, t: 2.02, K: 7, b: 0.8 },
    semi:   { kg: 27000, h: 1.80, t: 2.05, K: 9, b: 0.75 },
    humvee: { kg: 3900, h: 0.85, t: 1.82, K: 3, b: 0.8 },
    apc:    { kg: 14000, h: 1.35, t: 2.10, K: 14, b: 1 },
    tank:   { kg: 62000, h: 1.25, t: 2.80, K: 40, b: 1.1 },
    motorcycle: { kg: 230, h: 0.55, t: 0.3, K: 0.5, b: 0.5 },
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
     from a third at walking pace to almost nothing at speed: bumpers spring,
     crushed steel does not. Friction is metal on metal. Fills out:
       vn      closing speed at the point (<= 0: they are already parting)
       ax az aw  bx bz bw   velocities after
       dvA dvB   change of each car's speed (what the people in it feel)
       E         kJ turned into bent metal
     Nothing is written on A or B: the caller hands the change over in time. */
  const bounce = (vn) => 0.04 + 0.28 * Math.exp(-vn / 3.2);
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
    const kn = give(nx, nz), e = bounce(vn), J = (1 + e) * vn / kn;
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
     (35 mph) folds 0.6 m, which is what the test films show. `max`: past
     this there is an engine, a pillar or an axle, and it is not metal any more. */
  const FACE = {
    front: { A: 52, B: 430, max: 1.15 },
    rear:  { A: 46, B: 300, max: 1.05 },
    side:  { A: 18, B: 300, max: 0.6 },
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
    const v = Math.max(0, ebs - 4), w = Math.max(0, ebs - 8);
    return (1.1 * v + 0.25 * w * w) * (atEngine ? 1 : 0.25);
  }
  /* How wide two bodies meet. `over` = how much of the two faces lies opposite
     each other, `sn` = sine of the angle between the faces: a corner digs a
     notch that widens as it goes in. */
  function width(over, sn, depth) {
    sn = Math.abs(sn); if (sn < 0.09) return Math.max(0.45, over);                  // a pole drags in the metal either side of it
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

  // how hard loose ground holds a wheel that is dragged sideways through it (g), and when that is a thing at all
  const DIG = { dirt: 1.05, grass: 1.05, sand: 1.0, snow: 0.35 };
  const dig = (kind) => DIG[kind] || 0;
  const digs = (side, kind) => dig(kind) > 0 && Math.abs(side) > 13;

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
     it; a bumper level with its middle only shoves it. */
  const kick = (dv, y, P) => dv * (P.h - y) / ((P.W * P.W + P.H * P.H) / 12 + P.t * P.t / 4);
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

  const API = { G, BODY, body, kg, yawI, bounce, contact, FACE, faceOf, depthFor, crush, barrier, HARD, TOTAL, engineLoss, width, rideTime, slide, dig, digs, rideHeight, tips, kick, rolling, lying };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root && root.CBZ) root.CBZ.crashPhys = API;
})(typeof window !== "undefined" ? window : null);
