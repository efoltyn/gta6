/* ============================================================
   entities/moves.js — CBZ.moves, THE ONE LOCOMOTION LAYER.

   Every AI-driven person in every game walks through this file: the jail's
   inmates and guards, the city's peds, the President's detail, gun-game
   bots, survival bots, warlord soldiers. Brains decide WHERE (a target, a
   speed, maybe a facing); this decides HOW a human body gets there.

   Before this file every game had its own mover, and each one was wrong in
   its own way: the city integrated `speed * dt` along the target with no
   velocity (instant starts, instant stops, a 180 in one frame), the jail had
   a velocity but an unbounded yaw, the President's agents flipped between
   "walk" and "idle" at a 0.7 m threshold and got a second catch-up step on
   top of the ped mover's own, so they surged and stopped at their slots.
   Everyone fed the rig the ORDERED speed, so a body held on a wall ran on
   the spot, and the stride was a constant 1.15 m per footfall on a 0.78 m
   leg, so every walker skated.

   WHAT A BODY GETS HERE
   · A VELOCITY with acceleration limits (speed up ~0.4 s to a walk, stop
     over a real braking distance) — never a flip inside a frame.
   · ARRIVAL: speed is capped by sqrt(2·decel·distance-to-stop), so a body
     brakes into its goal and stops ON it: no overshoot, no hunting. Once
     arrived it STAYS arrived until the goal moves further than a re-arm
     distance (hysteresis), so a goal jittering by a centimetre can never
     start a walk cycle.
   · TURN RATE: yaw turns at a bounded rate that falls with speed (a pivot
     on the spot is quick, a runner carves). Forward speed is gated by how
     well the body faces its travel direction, so a man told to walk behind
     himself TURNS IN PLACE and then steps off — no moonwalk, no crab.
     `strafe` opts out for combat footwork (face the mark, legs go sideways).
   · LOCAL AVOIDANCE, predictive: each neighbour's closest approach over the
     next ~2 s. Both parties of a head-on pass keep RIGHT (the same rule, so
     they never mirror each other into a dance), the push is low-passed so it
     cannot vibrate, and a slower walker directly ahead is followed at his
     pace instead of bumped.
   · STUCK RECOVERY: achieved ground speed vs. ordered, over time. A body
     that makes no progress for ~1 s takes a committed side-step detour
     (alternating sides) and bumps `m.stuckN`, which a brain may read to
     re-plan or give the goal up.
   · GROUND SPEED: measured from where the body actually ended up (after the
     wall resolver, knockback, anything), damped — that is what the legs
     animate with (`m.gs`), so a held body stands still.
   · GAITS walk / jog / run: the stride, the cadence and the planted feet are
     entities/gait.js's (CBZ.gait), which animChar runs on the speed measured
     here — feet do not slide.
   · LOD: `lod` 0 full, 1 no avoidance, 2 bare integration — callers pick it
     by distance/visibility (`CBZ.moves.lodFor`). 650 city peds stay cheap.

   FORMATIONS (CBZ.moves.formation): the frame follows a principal's
   SMOOTHED velocity, its heading turns at a bounded rate, slots are
   PREDICTED ahead by a speed-scaled lead, members get the principal's
   velocity as FEED-FORWARD (they match his pace instead of chasing and
   stopping), assignment re-solves only on a real gain (no reshuffle), and a
   member at rest scans outward with slow, held glances.

   POSTURE (sit / lie / stand / kneel / crouch / climb a bunk) is the second
   half of this layer: entities/moves_posture.js publishes CBZ.moves.sit /
   lie / stand / kneel / crouch / climb / posture / busy / seatLegs. The seat
   and bed ANCHOR registry stays in city/propuse.js, whose propSit/propSleep/
   propWake/propStand are thin front ends to it.

   Pure math on {x, z} objects: no THREE, no allocation on the hot path, so
   tools/moves-sim.mjs runs it in plain node.
============================================================ */
(function () {
  "use strict";
  const CBZ = (typeof window !== "undefined" ? window : globalThis).CBZ;
  if (!CBZ) return;

  const PI = Math.PI, TAU = PI * 2;
  // Math.hypot of two, to the last bit, without the list it makes of them each time (entities/gait.js hypot2)
  function hypot2(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    const m = a > b ? a : b; if (!(m > 0) || m === Infinity) return m === Infinity || a === b ? m : NaN;
    a /= m; b /= m; return Math.sqrt(a * a + b * b) * m;
  }
  function wrap(a) { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function damp(cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); }
  // bounded turn: never more than maxStep radians toward `want`
  function turnToward(cur, want, maxStep) {
    const d = wrap(want - cur);
    if (Math.abs(d) <= maxStep) return cur + d;
    return cur + (d > 0 ? maxStep : -maxStep);
  }

  /* A BODY HAS TO BE SET TURNING AND BROUGHT TO REST. It went from facing you to its full rate of turn in one picture and from
     that to nothing in another, and whoever it had by the arm was slung off with it (2 cm in his first picture). It winds up,
     and brakes so as to end where it means to look. acc: rad/s2; two men holding on to each other are slow to get round. */
  function turnBody(m, want, rate, dt, acc) {
    const d = wrap(want - m.yaw), now = CBZ.now || 0;
    if (!(dt > 0)) return m.yaw;
    if (now - (m.yvAt || 0) > 120) m.yv = 0;
    m.yvAt = now;
    const v = Math.sign(d) * Math.min(rate, Math.sqrt(2 * acc * Math.abs(d)) * 0.9), a = acc * 1.6 * dt;
    m.yv += Math.max(-a, Math.min(a, v - m.yv));
    const st = m.yv * dt;
    if (st * d > 0 && Math.abs(st) >= Math.abs(d)) { m.yv = d / dt * 0.5; return m.yaw + d; }
    return m.yaw + st;
  }

  /* ---- GAITS ------------------------------------------------------------
     Speeds are the preferred speeds of the gait (m/s, world units = metres).
     `turn` is the yaw rate a body can hold at that gait (rad/s): ~0.55 s for
     a 180 on the spot, a runner needs a lot longer. */
  const GAIT = {
    idle: { speed: 0, turn: 5.6 },
    walk: { speed: 1.4, turn: 4.6 },
    jog: { speed: 3.0, turn: 3.6 },
    run: { speed: 5.0, turn: 2.7 },
  };
  function gaitOf(speed) {
    return speed < 0.15 ? "idle" : speed < 2.2 ? "walk" : speed < 4.0 ? "jog" : "run";
  }
  // yaw rate at a given ground speed, interpolated across the gait table
  function turnRate(speed) {
    if (speed <= 1.4) return 5.6 - (5.6 - 4.6) * (speed / 1.4);
    if (speed <= 3.0) return 4.6 - (4.6 - 3.6) * ((speed - 1.4) / 1.6);
    if (speed <= 5.0) return 3.6 - (3.6 - 2.7) * ((speed - 3.0) / 2.0);
    return Math.max(2.0, 2.7 - (speed - 5.0) * 0.15);
  }

  /* ---- MOTOR STATE --------------------------------------------------------
     One small record per body (`actor._mv`). Fields a caller may read:
       vx, vz   the velocity this layer is carrying (m/s)
       yaw      the facing it wants the body at (write it to the group)
       gs       measured ground speed (feed THIS to the rig)
       speed    |velocity|
       gait     "idle" | "walk" | "jog" | "run" (by ground speed)
       arrived  at the goal and holding
       stuckN   consecutive stuck recoveries (0 once progress resumes) */
  function motor(a) {
    let m = a && a._mv;
    if (m) return m;
    m = {
      vx: 0, vz: 0, yaw: null, gs: 0, speed: 0, gait: "idle", arrived: false,
      lx: null, lz: null,            // position at the previous step (achieved-speed probe)
      ax: 0, az: 0,                  // low-passed avoidance push
      avA: 0, avD: 0, avV: null, slip: 0, tailT: 0, slim: false,   // the way round people, held (avoid)
      wx: 0, wz: 0, ex: null, ez: 0,   // how hard a wall holds him off (m/s, away from it), and where he left himself
      qx: 0, qz: 0, want: 0, blk: 0,   // the velocity he wished for, how fast that is, and how long yet he counts as held up by something
      avT: 0,                          // how long he keeps to the way round he has chosen
      restT: 0, setT: 0,             // how long he has stood; how long he has been setting off
      kx: 0, kz: 0, at: -1e9,        // what somebody else has sent him off at (push); when he was last stepped
      offT: 0,                       // how long he stays where a push has put him before he goes back to his place
      stuckT: 0, stuckN: 0, goodT: 0, detourT: 0, detourS: 1, detB: 0, detF: false,      // (detB: how long the detour itself has been shut; detF: turned round once)
      gx: null, gz: null,            // the goal the arrival latch belongs to
      ldt: 0,                        // how long the last step was
      id: (motor._seq = (motor._seq || 0) + 1),
      actor: a || null,              // who this body is (systems/bodydoors.js asks his clearance)
      yv: 0, yvAt: 0, doorT: 0, doorBlockT: 0, doorSlow: 0,
      // (and what steps, feet and looks write in him later: a field that is not here from the start gives him a shape of his
      // own, by what he did first, and 228 people had 69 of them. city/peds.js Ped says what that costs)
      radius: 0, fhx: null, fhz: null, fhSet: false, gx0: null, gy0: null, gz0: null, gR: 0, gN: 0, grade: 0, stair: false, hill: 0,
      lookI: null, lookT: 0, lookOn: false, neck: 0,
    };
    if (a) a._mv = m;
    return m;
  }
  // forget motion (teleport, spawn, seat, death): the next step starts from rest
  function reset(m, pos) {
    if (!m) return;
    m.vx = m.vz = 0; m.speed = 0; m.gs = 0; m.arrived = false; m.ax = m.az = 0; m.avA = m.avD = 0; m.avV = null; m.slip = m.tailT = 0; m.slim = false; m.wx = m.wz = m.qx = m.qz = m.want = m.blk = m.avT = 0; m.ex = null; m.setT = 0; m.kx = m.kz = m.offT = 0;
    m.stuckT = 0; m.stuckN = 0; m.goodT = 0; m.detourT = 0; m.fhx = null; m.fhz = null;
    m.lx = pos ? pos.x : null; m.lz = pos ? pos.z : null; m.ldt = 0;
  }

  const REARM = 0.35;        // metres the goal must move off a latched arrival to walk again
  const DEF = {
    speed: 1.4, stop: 0.3, accel: 3.6, decel: 3.2, radius: 0.32,
  };

  /* ---- PEOPLE IN THE WAY ---------------------------------------------------------
     Somebody walking looks for the way that takes him furthest toward where he is
     going before he would touch anyone (Moussaid, Helbing & Theraulaz, PNAS 2011: two
     rules that give the lanes, the early side-step and the slowing of a real pavement):
     a fan of headings, how far each is clear with everybody walking on as they are
     walking now, and the one that leaves him nearest his goal. He sees people 7 m ahead,
     so what he does about them is a few degrees, early. Level, he keeps right; what he
     has chosen he holds, and he slows only when no way is clear for half a second.
     Where there is no way past for a man with square shoulders he turns one and goes
     where a turned man can (SLIM: a passage, a door with a crowd in it); and what a
     wall takes off a heading is not there to be walked.
     _av: a     how far off his heading (rad, + to his right)
          v     the most speed that is clear that way (m/s)
          x, z  away from whoever is inside his reach already
          slip  somebody is about to pass at his shoulder: how close (0..1), + on his right */
  const SEE = 7, FAN = 6, FAN_A = [0, 0.10, 0.21, 0.36, 0.58, 0.88, 1.25], TAU_B = 0.55, NB = 12, SLIM = 0.85;
  const _av = { a: 0, v: Infinity, x: 0, z: 0, slip: 0 };
  const _nx = new Float64Array(NB), _nz = new Float64Array(NB), _nvx = new Float64Array(NB), _nvz = new Float64Array(NB), _nr = new Float64Array(NB);
  /* WHOEVER IS IN HIS HANDS IS PART OF HIM. An agent with a man by the arm had that man for somebody in his way: round him
     on the left, round him on the right, every frame, and pushed off him by the width of two shoulders besides. The holder
     twitched eight degrees each way, the man at the end of his arm shook seven centimetres thirteen times a second, and
     the two of them slid down the street (owner: "the person that they detain kind of glitches back and forth"). */
  function paired(a, q) {
    const S = a && a._verbS; if (!S || S.done || !q) return false;
    return S.a === q || S.t === q || q._verbS === S || !!(q.isPlayer && (S.a && S.a.isPlayer || S.t && S.t.isPlayer));
  }
  function avoid(m, pos, hx, hz, want, nbrs, nbrN, getPos, radius, dist, dt) {
    _av.a = 0; _av.v = Infinity; _av.x = 0; _av.z = 0; _av.slip = 0;
    if (!nbrs || !nbrN) return _av;
    const rgx = -hz, rgz = hx;                          // his right (yaw = atan2(x, z))
    let n = 0, tight = 0;
    for (let i = 0; i < nbrN && n < NB; i++) {
      const o = nbrs[i];
      if (!o) continue;
      const op = getPos ? getPos(o) : (o.pos || (o.group && o.group.position));
      if (!op || op === pos) continue;
      const om = o._mv;
      if (om === m || paired(m.actor, o)) continue;
      const rx = op.x - pos.x, rz = op.z - pos.z, d2 = rx * rx + rz * rz;
      if (d2 > SEE * SEE || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), ahead = rx * hx + rz * hz, R = radius + ((om && om.radius) || radius);
      let ovx = om ? om.vx : 0, ovz = om ? om.vz : 0;
      if (!om) { if (o.vel) { ovx = o.vel.x || 0; ovz = o.vel.z || 0; } else if (o._velX || o._velZ) { ovx = o._velX || 0; ovz = o._velZ || 0; } }     // (you: systems/physics.js)
      if (d < 2) tight++;
      const near = m.slim ? R * SLIM + 0.03 : R + 0.06;
      if (d < near) { const k = (near - d) / R * 2.4; _av.x -= rx / d * k; _av.z -= rz / d * k; }
      // (whoever is behind his shoulder is that one's business)
      if (ahead < -0.2 * d) continue;
      // PASSING AT HIS SHOULDER: how near, how soon, going by the way they both walk
      const wx = ovx - m.vx, wz = ovz - m.vz, w2 = wx * wx + wz * wz;
      if (w2 > 0.2 && d < 2.2) {
        const t = -(rx * wx + rz * wz) / w2;
        if (t > -0.05 && t < 0.75) {
          const cx = rx + wx * t, cz = rz + wz * t, side = cx * rgx + cz * rgz, k = clamp((R + 0.20 - hypot2(cx, cz)) / 0.30, 0, 1) * clamp((0.75 - t) / 0.3, 0, 1);
          if (k > Math.abs(_av.slip)) _av.slip = side >= 0 ? k : -k;
        }
      }
      _nx[n] = rx; _nz[n] = rz; _nvx[n] = ovx; _nvz[n] = ovz; _nr[n] = R; n++;
    }
    if (!n) return _av;
    // how far the way is clear along each heading; the nearest to the goal it leaves him
    const H = clamp(dist, 1.2, SEE), v = Math.max(want, 0.3), room = tight > 3 ? 0 : tight > 1 ? 0.07 : 0.15, was = m.avA || 0;
    const wall = Math.sqrt(m.wx * m.wx + m.wz * m.wz), nx = wall > 0.12 ? m.wx / wall : 0, nz = wall > 0.12 ? m.wz / wall : 0, SQUEEZE = m.slim ? 0.05 : 0.14;
    let best = Infinity, bestA = 0, bestF = H, slim = false, wasF = -1, wasS = false;
    for (let s = -FAN; s <= FAN; s++) {
      const a = s < 0 ? -FAN_A[-s] : FAN_A[s], c = Math.cos(a), q = Math.sin(a); let ux = (hx * c + rgx * q) * v, uz = (hz * c + rgz * q) * v;
      const into = ux * nx + uz * nz; if (into < 0) { ux -= into * nx; uz -= into * nz; }          // (along the wall is what is left of it)
      let f = H, g = H;                                     // clear for a man with his shoulders square; with one turned
      for (let i = 0; i < n; i++) {
        const wx = _nvx[i] - ux, wz = _nvz[i] - uz, b = _nx[i] * wx + _nz[i] * wz;
        if (b >= 0) continue;                             // going apart
        const w2 = wx * wx + wz * wz, n2 = _nx[i] * _nx[i] + _nz[i] * _nz[i], R = _nr[i] + room, T = _nr[i] * (n2 > 2.2 ? SLIM + 0.04 : SLIM - 0.05), cc = n2 - R * R;      // (planned with a hand to spare)
        const D = b * b - w2 * cc; if (cc > 0 && D <= 0) continue;
        const go = cc <= 0 ? 0 : v * (-b - Math.sqrt(D)) / w2; if (go < f) f = go;
        const ct = n2 - T * T, E = b * b - w2 * ct; if (ct > 0 && E <= 0) continue;
        const gt = ct <= 0 ? 0 : v * (-b - Math.sqrt(E)) / w2; if (gt < g) g = gt;
        if (!(g > 0)) break;
      }
      let cf, cg;
      if (into < 0) {                                       // how near it brings him, and how briskly
        const u2 = ux * ux + uz * uz, on = ux * hx + uz * hz, t = on > 0 ? H * on / Math.max(1e-6, u2) : 0, tf = Math.min(t, f / v), tg = Math.min(t, g / v), slow = 1 + 0.06 * (1 - Math.sqrt(u2) / v);
        cf = slow + (tf * tf * u2 - 2 * H * tf * on) / (H * H); cg = slow + (tg * tg * u2 - 2 * H * tg * on) / (H * H);
      } else { cf = (H * H + f * f - 2 * H * f * c) / (H * H); cg = (H * H + g * g - 2 * H * g * c) / (H * H); }
      const own = (s < 0 ? 0.04 : 0) + 0.05 * Math.abs(a - was); cf += own; cg += own + SQUEEZE;
      if (a === was) { wasS = cg < cf; wasF = wasS ? g : f; }
      if (cf < best) { best = cf; bestA = a; bestF = f; slim = false; }
      if (cg < best) { best = cg; bestA = a; bestF = g; slim = true; }
    }
    /* WHAT HE HAS CHOSEN HE KEEPS TO, for the length of a step. Two who meet each looked again every picture: both went
       to the right, so for both the way ahead was free again, so both went straight, so.. a man in a crowd wagged ten
       degrees five times a second. He looks again after a step, or at once when his way has closed. */
    if (m.avT > 0) m.avT -= dt;
    if (bestA !== was) {
      if (m.avT > 0 && wasF > Math.min(1.1, bestF * 0.8)) { bestA = was; bestF = wasF; slim = wasS; }
      else m.avT = 0.45;
    }
    m.slim = slim;
    if (bestF < H) _av.v = bestF / TAU_B;
    // BEHIND SOMEBODY WHO GOES THE SAME WAY: at his pace, a step off his heels (in a press,
    // half of one). Who has tried to get past for a second and is still there stays there a while
    const heel = tight > 3 ? 0.60 : 0.98, tail = m.tailT < 0, wide = slim ? 0.62 : 0.8;
    let behind = false, lim = Infinity;
    if (tail) bestA = 0;
    const c = Math.cos(bestA), q = Math.sin(bestA), ux = hx * c + rgx * q, uz = hz * c + rgz * q;
    for (let i = 0; i < n; i++) {
      const al = _nx[i] * ux + _nz[i] * uz, on = _nx[i] * hx + _nz[i] * hz;
      if (on > 0 && on < 1.25 && Math.abs(_nx[i] * hz - _nz[i] * hx) < _nr[i] * 0.9 && _nvx[i] * hx + _nvz[i] * hz > 0.15) behind = true;
      if (al <= 0 || al > 2.2 || Math.abs(_nx[i] * uz - _nz[i] * ux) > _nr[i] * (tail && !slim ? 1 : wide)) continue;
      const his = _nvx[i] * ux + _nvz[i] * uz;
      if (his > 0.15) lim = Math.min(lim, his + (al - heel) * 1.3);
    }
    m.tailT = tail ? Math.min(0, m.tailT + dt) : behind ? m.tailT + dt : Math.max(0, m.tailT - dt);
    if (m.tailT > 1.1) m.tailT = -2.2;
    if (lim < _av.v || tail && lim < Infinity) _av.v = Math.max(0, lim);
    _av.a = bestA;
    return _av;
  }

  /* ---- THE STEP -------------------------------------------------------------
     step(m, pos, yaw, tx, tz, o, dt) moves `pos` (x/z written in place) one
     frame toward (tx, tz) and leaves the facing it wants in `m.yaw`.
       yaw   the body's CURRENT facing (read from the group each frame, so a
             system that turned the body — face the player, a shove — is
             respected rather than fought).
     o (all optional):
       speed    desired top speed (m/s)                         [1.4]
       stop     arrival radius (m)                              [0.3]
       leg      true = a waypoint, pass through at speed (no braking)
       accel    m/s² speeding up                                [3.6]
       decel    m/s² braking / arrival profile                  [3.2]
       face     a yaw to hold instead of the travel direction (combat, a
                formation member at rest, a counter at a desk)
       strafe   true = legs go any direction while the torso holds `face`
       vffX, vffZ  feed-forward velocity (formation: the principal's)
       nbrs, nbrN, getPos   neighbours for avoidance (array + count +
                optional pos accessor); omit = no avoidance
       radius   body radius for avoidance                       [0.32]
       lod      0 full | 1 no avoidance | 2 bare               [0]
     Returns m (m.arrived, m.gs, m.yaw, m.vx/vz ...). */
  function step(m, pos, yaw, tx, tz, o, dt) {
    o = o || DEF;
    if (!(dt > 0)) return m;
    if (dt > 0.1) dt = 0.1;
    const lod = o.lod | 0;
    const speedMax = o.speed != null ? o.speed : DEF.speed;
    const stop = o.stop != null ? o.stop : DEF.stop;
    let accel = o.accel || DEF.accel, decel = o.decel || DEF.decel;
    /* NOBODY'S HURRY. A walk is set off on with the trunk (he leans, then the foot goes)
       and pulled up from over two steps: 1.4 m/s in two thirds of a second, not in one
       third. A runner, a fighter, a man on an order that says how hard, goes as told. */
    const calm = lod === 0 && speedMax < 2.1 && accel <= DEF.accel && !o.strafe && !o.vffX && !o.vffZ;
    if (calm) { accel = 2.4; decel = 1.8; }
    const radius = o.radius || DEF.radius;
    /* A WALK PUT DOWN AND TAKEN UP AGAIN starts from what the body is doing now. A motor nobody stepped for a while (he was held,
       posed, stood where he was told) still had the speed it was put down with, and was at a full walk in his first picture. */
    const now0 = CBZ.now || 0, gap = (now0 - (m.at || now0)) / 1000;
    if (gap > dt * 2.5 + 0.06) {
      const gx = m.lx != null ? pos.x - m.lx : 0, gz = m.lx != null ? pos.z - m.lz : 0, g = hypot2(gx, gz) / gap, k = g > 0.05 && g < 9 ? 1 / gap : 0;
      m.vx = gx * k; m.vz = gz * k; m.speed = k ? g : 0; m.ex = null; m.wx = m.wz = 0; m.ldt = gap;
    }
    m.radius = radius; m.at = now0;
    if (m.yaw == null || yaw != null) m.yaw = yaw != null ? yaw : (m.yaw || 0);

    // ---- measured ground speed (what the body ACTUALLY did since last step)
    if (m.lx != null) {
      const ddx = pos.x - m.lx, ddz = pos.z - m.lz;
      const moved2 = ddx * ddx + ddz * ddz;
      if (moved2 > 9) m.gs = 0;                         // a teleport is not a stride
      // (over the time THAT step took, not this one: a picture of 33 ms after one of 16, or a long step
      // taken in two parts, read as double the pace, and the legs ran while the body walked)
      else m.gs = damp(m.gs, Math.sqrt(moved2) / (m.ldt || dt), 14, dt);
    }
    m.ldt = dt;
    // measured start-to-start, so the probe sees our own step AND whatever the
    // wall resolver / a shove did to it after we wrote it
    m.lx = pos.x; m.lz = pos.z;
    // (what was done to him since he stepped, held a while: a wall he walks along is felt only when he leans on it)
    /* WHAT STOPS HIM STOPS HIS LEGS. Every collider in the game (a wall, a post, a car, a man) put a body back out of
       itself and said nothing to the motor: it kept the whole of its speed, so the next step drove him in again just as
       deep. A man running at a doorpost went in and out of it by sixteen centimetres, thirty times a second; two people
       breast to breast shook. The part of his speed that goes into what holds him is gone the moment it holds him, as
       in any mover (what is left runs along the wall); what he WANTS goes on being felt (m.wx: the way round, m.blk: stuck). */
    if (m.blk > 0) m.blk -= dt;
    if (m.ex != null) {
      const qx = pos.x - m.ex, qz = pos.z - m.ez, q2 = qx * qx + qz * qz, on = q2 > 1e-6 && q2 < 0.49;
      let hx = 0, hz = 0;
      if (on) {
        const q = Math.sqrt(q2), ux = qx / q, uz = qz / q, into = m.vx * ux + m.vz * uz, wish = -(m.qx * ux + m.qz * uz), hold = Math.max(q / dt, wish);
        if (into < 0) { m.vx -= ux * into; m.vz -= uz * into; }
        if (wish > 0.1) m.blk = 0.2;
        if (hold > 0.1) { hx = ux * Math.min(6, hold); hz = uz * Math.min(6, hold); }
      }
      if (lod === 0) {
        const k = 1 - Math.exp(-(hx || hz ? 12 : 1.6) * dt);
        m.wx += (hx - m.wx) * k; m.wz += (hz - m.wz) * k;
      }
    }

    const vffX = o.vffX || 0, vffZ = o.vffZ || 0;
    const vff = hypot2(vffX, vffZ);
    let dx = tx - pos.x, dz = tz - pos.z;
    const dist = hypot2(dx, dz);

    // ---- arrival latch (hysteresis) --------------------------------------
    if (m.offT > 0) m.offT -= dt;
    if (m.arrived) {
      const moved = m.gx == null ? 0 : hypot2(tx - m.gx, tz - m.gz);
      // (a point on the way is nobody's place: whoever stood within a step of the first of them never set out)
      if (vff > 0.25 || dist > stop + (m.offT > 0 ? 1.6 : REARM) || moved > REARM || (o.leg && speedMax > 0.05 && dist > 0.12)) m.arrived = false;
    }
    if (!m.arrived && !o.leg && vff < 0.25 && dist <= stop && hypot2(m.vx, m.vz) < 0.6) {
      m.arrived = true; m.gx = tx; m.gz = tz;
    }

    // A CROUCH IS A PLACE, NOT A GAIT. CBZ.moves.crouch (a medic down over a
    // body, a man tying a lace) is a posture held on the spot; the brain that
    // set it is not always the one that walks him next (a rout, a fight, the
    // law, a run reset all took him away without the matching crouch(false)),
    // so the knees stayed folded and the root walked: the "crouching while
    // sliding" glide. The body that is ordered somewhere stands up first.
    // A deliberate crouch-walk opts in with crouch(a, true, { walk: true }).
    if (!m.arrived && speedMax > 0.3 && dist > stop + 0.2) uncrouch(m.actor);

    let wx = 0, wz = 0, want = 0;
    let hx = 0, hz = 0;
    if (m.doorBlockT > 0) m.doorBlockT -= dt;
    if (m.doorSlow > 0) m.doorSlow -= dt;
    if (!m.arrived) {
      if (dist > 1e-4) { hx = dx / dist; hz = dz / dist; }
      /* A SHUT DOOR ACROSS THE NEXT STRIDE (systems/bodydoors.js, every game):
         opened if this body is cleared for it. Refused, the leaf's collider
         holds him and his brain is told (m.doorBlockT, m.stuckN): a free
         walker gives the errand up, a routed one was never planned through it
         (systems/navgrid.js asks the same rule). He is NOT frozen here: a
         body with no brain to answer (a crowd extra) stood at a grille for
         good, measured on the prison nav gate. */
      const BD = CBZ.bodyDoors;
      if (BD && dist > 0.05) {
        m.doorT -= dt;
        if (m.doorT <= 0) {
          m.doorT = lod >= 2 ? 0.35 : 0.15;
          BD.ahead(m, pos, hx, hz, dist);
        }
      }
      // ARRIVAL PROFILE: brake to a stop exactly at `stop`.
      const room = Math.max(0, dist - stop);
      want = speedMax;
      /* A STAIR IS WALKED A TREAD AT A TIME. At street speed a step is two treads
         long: he lunged down thirty-five centimetres at every one of them. A man
         who walks takes stairs at ~0.65 m/s over the ground (a runner, or a body
         that keeps up with somebody, still takes them two at a time). */
      const gv = m.actor && m.actor.char && m.actor.char._gv;            // (entities/gait.js sees it a stride before he is on it)
      if ((m.stair || (gv && gv.sees)) && speedMax < 2.2 && !(vff > 0.05)) want = Math.min(want, 0.65);
      else if (m.hill > 0.12) want *= 1 - 0.55 * Math.min(0.5, m.hill - 0.12);           // (a steep one costs him a quarter of it)
      if (m.doorSlow > 0) want = Math.min(want, 0.95);      // (his hand is on a door: systems/bodydoors.js push)
      if (!o.leg) {
        const brake = Math.sqrt(2 * decel * room);
        want = Math.min(want, Math.max(brake, room > 0.01 ? 0.18 : 0));
      }
      // STUCK DETOUR: a committed side-step for a moment, then straight again
      if (m.detourT > 0) {
        m.detourT -= dt;
        // (shut that way too: the other way, now. He used to lean on it till the time was up, and once more, four times over)
        if (m.blk > 0 && m.gs < want * 0.2) m.detB += dt; else m.detB = 0;
        if (m.detB > 0.3 && !m.detF) { m.detF = true; m.detB = 0; m.detourS = -m.detourS; m.detourT = Math.max(m.detourT, 0.8 + 0.6 * m.stuckN); }
        const c = Math.cos(1.45), s = Math.sin(1.45) * m.detourS;
        const nx = hx * c - hz * s, nz = hx * s + hz * c;
        hx = nx; hz = nz;
      }
      // (a drunk goes where he is falling: entities/gait.js reelOf)
      const dk = lod === 0 && m.actor && m.actor.char;
      if (dk && dk.gait && dk.gait.reel && want > 0.3 && want < 2.2 && dist > 1.2 && CBZ.gait) {
        const r = CBZ.gait.reelOf(dk), a = 0.5 * r, c = Math.cos(a), q = Math.sin(a), nx = hx * c - hz * q, nz = hz * c + hx * q;
        hx = nx; hz = nz; want *= 1 - 0.3 * Math.abs(r);
      }
      wx = hx * want; wz = hz * want;
      // feed-forward (formations): his velocity plus our correction
      if (vff > 0) {
        wx += vffX; wz += vffZ;
        const wl = hypot2(wx, wz), cap = Math.max(speedMax, vff * 1.25);
        if (wl > cap) { wx *= cap / wl; wz *= cap / wl; }
        want = hypot2(wx, wz);
        if (want > 1e-4) { hx = wx / want; hz = wz / want; }
      }
      // ---- local avoidance ------------------------------------------------
      if (lod === 0 && o.nbrs && want > 0.05) {
        const av = avoid(m, pos, hx, hz, want, o.nbrs, o.nbrN != null ? o.nbrN : o.nbrs.length, o.getPos, radius, dist, dt);
        // (asked every frame, held between: a quarter of the way there at once, so it is a curve and not a corner)
        m.avA = av.a; m.avD = damp(m.avD || 0, av.a, 7, dt); m.avV = damp(m.avV == null ? want : m.avV, Math.min(want, av.v), av.v < want ? 6 : 3, dt); m.slip = av.slip;
        m.ax = damp(m.ax, av.x, 9, dt); m.az = damp(m.az, av.z, 9, dt);
        const go = Math.max(m.avV, want * 0.22);
        if (go < want) { wx *= go / want; wz *= go / want; want = go; }
      } else { m.avA = 0; m.avD = m.avD ? damp(m.avD, 0, 5, dt) : 0; m.avV = want; m.slip = 0; m.ax = damp(m.ax, 0, 7, dt); m.az = damp(m.az, 0, 7, dt); }
      if (lod === 0 && (m.avD || m.ax || m.az)) {
        const c = Math.cos(m.avD), q = Math.sin(m.avD);
        let nx = hx * c - hz * q + m.ax, nz = hz * c + hx * q + m.az;
        const nl = hypot2(nx, nz);
        if (nl > 1e-4) { nx /= nl; nz /= nl; wx = nx * want; wz = nz * want; }
      }
    } else if (vff > 0) {
      wx = vffX; wz = vffZ; want = vff;
    }

    // ---- facing: bounded yaw rate ---------------------------------------
    const vNow = hypot2(m.vx, m.vz);
    let faceWant;
    if (o.face != null) faceWant = o.face;
    else if (want > 0.05) {
      /* THE BODY FACES ITS HEADING, NOT EVERY FRAME'S WISH. The travel
         direction a frame asks for carries the avoidance push, the wall
         kernel's slot choice and a stuck detour, and any of those can lean
         left one frame and right the next; the bounded turn then rendered
         that as a man glancing left-right as he walks. The facing follows a
         damped copy of the heading (~0.17 s), ignores a wobble inside a 2-5
         degree deadband (with hysteresis), and in the last half-metre of a braked arrival he
         does not swing round to a goal that slid beside him. A real turn
         (the heading moved and STAYED) still lands at the gait's rate. */
      const il = 1 / want;
      const hx0 = wx * il, hz0 = wz * il;
      if (m.fhx == null || lod >= 2 || (m.fhx * hx0 + m.fhz * hz0) < -0.2) { m.fhx = hx0; m.fhz = hz0; }
      else {
        const k = 1 - Math.exp(-6 * dt);
        m.fhx += (hx0 - m.fhx) * k; m.fhz += (hz0 - m.fhz) * k;
      }
      faceWant = Math.atan2(m.fhx, m.fhz);
      const err = Math.abs(wrap(faceWant - m.yaw));
      // the deadband has its own hysteresis: settled, he turns again only past 5 degrees
      if (err < (m.fhSet ? 0.09 : 0.035)) { faceWant = m.yaw; m.fhSet = true; }
      else if (!o.leg && vff < 0.25 && dist < stop + 0.5 && err < 1.2) faceWant = m.yaw;
    }
    else faceWant = m.yaw;
    if (faceWant !== m.yaw) m.fhSet = false;
    // his head is round before his feet are, and near somebody's shoulder his own gives way (character.js)
    const rig = lod === 0 && m.actor && m.actor.char;
    if (rig) { rig._turnTo = wrap(faceWant - m.yaw); rig._slip = m.arrived ? 0 : m.slip; }
    // (with a man in his hands he turns the two of them: no faster than the other can be walked round him)
    const S = m.actor && m.actor._verbS, both = S && !S.done && S.a === m.actor && S.phase === "hold" && !S.tFree;
    const rate = Math.min(both ? 2.2 : 1e9, o.turnRate || turnRate(vNow) * (calm ? 0.72 : 1));
    if (lod >= 2 && !o.face) m.yaw = want > 0.05 ? turnToward(m.yaw, faceWant, rate * 2 * dt) : m.yaw;
    else m.yaw = lod < 2 ? turnBody(m, faceWant, rate, dt, both ? 7 : 34) : turnToward(m.yaw, faceWant, rate * dt);

    // ---- TURN IN PLACE: forward speed gated by how well we face the travel
    let wantG = m.want = want;
    if (!o.strafe && want > 0.05 && lod < 2) {
      const e = Math.abs(wrap(Math.atan2(wx, wz) - m.yaw));
      const g = clamp((Math.cos(e) - 0.15) / 0.75, 0, 1);
      wx *= g; wz *= g; wantG = want * g;
    }

    // SENT OFF BY SOMEBODY (push): his feet are busy catching it, his own errand waits
    let kx = 0, kz = 0;
    if (m.kx || m.kz) {
      const k = hypot2(m.kx, m.kz), left = Math.max(0, k - CATCH * dt) / k, will = 1 - clamp(k / 0.9, 0, 1);
      kx = m.kx * dt; kz = m.kz * dt; m.kx *= left; m.kz *= left;
      if (k < 0.05) m.kx = m.kz = 0;
      wx *= will; wz *= will; wantG *= will; m.restT = 0; m.stuckT = 0;
    }

    // SETTING OFF: the trunk goes first, a sixth of a second later the foot
    if (wantG > 0.3 && vNow < 0.12) {
      if (calm && m.restT > 0.35) { m.setT = 0.2; if (rig && CBZ.gait && CBZ.gait.jolt) CBZ.gait.jolt(rig, 0, 1.3, 0); }
      m.restT = 0;
    } else if (vNow < 0.12) m.restT += dt; else m.restT = 0;
    if (m.setT > 0) { m.setT -= dt; const k = 0.19 / Math.max(0.19, wantG); wx *= k; wz *= k; }      // (over his toes, both feet still down: under what the legs call walking)

    m.qx = wx; m.qz = wz;
    // ---- velocity with acceleration limits --------------------------------
    let ex = wx - m.vx, ez = wz - m.vz;
    const el = hypot2(ex, ez);
    if (el > 1e-6) {
      const wl = hypot2(wx, wz);
      // speeding up along the way we already go uses accel; turning/stopping uses decel (a bit harder)
      const speedingUp = wl > vNow && (m.vx * wx + m.vz * wz) >= 0.7 * vNow * wl;
      const cap = (lod >= 2 ? 3 : 1) * (speedingUp ? accel : decel * 1.6) * dt;
      if (el > cap) { ex *= cap / el; ez *= cap / el; }
      m.vx += ex; m.vz += ez;
    }
    // never step past the goal (the last frame of an arrival)
    let sx = m.vx * dt, sz = m.vz * dt;
    if (!o.leg && vff < 0.25 && !m.arrived) {
      const along = sx * dx + sz * dz;
      const remain = dist - stop * 0.5;
      if (dist > 1e-4 && along > 0 && along / dist > remain && remain > 0) {
        const k = remain / (along / dist);
        sx *= k; sz *= k;
      }
    }
    if (m.arrived && vff < 0.25) {
      // latched: bleed the last of the velocity, move no further than the goal allows
      const r2 = (pos.x + sx - tx) ** 2 + (pos.z + sz - tz) ** 2;
      if (r2 > (stop + 0.05) * (stop + 0.05)) { sx = 0; sz = 0; m.vx = 0; m.vz = 0; }
    }
    pos.x += sx + kx; pos.z += sz + kz;
    // ---- BODIES DO NOT PASS THROUGH BODIES (near tier): after the step, any
    // neighbour closer than two shoulder radii gets half the overlap resolved
    // from this side (he resolves his half on his own step), and the velocity
    // component driving into him is dropped. Positional, so it cannot ring.
    if (lod === 0 && o.nbrs) {
      const nN = o.nbrN != null ? o.nbrN : o.nbrs.length, HARD = radius * 2 * (m.slim ? 0.80 : 0.82);
      for (let i = 0; i < nN; i++) {
        const q = o.nbrs[i];
        if (!q || q._mv === m || paired(m.actor, q)) continue;
        /* (ONE RULE FOR TWO BODIES. Whoever the contact pass has, systems/humancontact.js, it keeps apart, by the way round they
           stand; this circle was a second opinion at another distance, and the two of them handed people back and forth.
           What is left here is who that pass never sees: the crowd that is drawn by the card.) */
        if (m.actor && m.actor._contactIndex != null && (q._contactIndex != null || q === CBZ.player)) continue;
        const op = o.getPos ? o.getPos(q) : (q.pos || (q.group && q.group.position));
        if (!op || op === pos) continue;
        const rx = pos.x - op.x, rz = pos.z - op.z, d2 = rx * rx + rz * rz;
        if (d2 >= HARD * HARD || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), nx = rx / d, nz = rz / d, pen = (HARD - d) * 0.5;
        pos.x += nx * pen; pos.z += nz * pen;
        const into = m.vx * nx + m.vz * nz;
        if (into < 0) { m.vx -= nx * into; m.vz -= nz * into; }
      }
    }
    m.speed = hypot2(m.vx, m.vz); m.ex = pos.x; m.ez = pos.z;

    // ---- stuck recovery ---------------------------------------------------
    const trying = !m.arrived && wantG > 0.3 && dist > stop + 0.5 && (m.speed > wantG * 0.5 || m.blk > 0);
    if (trying) {
      if (m.detourT > 0) m.stuckT = 0;
      else if (m.gs < wantG * 0.22) { m.stuckT += dt; m.goodT = 0; }
      else { m.stuckT = Math.max(0, m.stuckT - dt * 2); m.goodT += dt; if (m.goodT > 2) m.stuckN = 0; }
      if (m.stuckT > 1.0 && m.detourT <= 0) {
        m.stuckT = 0;
        // one side per episode (committed, never see-sawing), each retry longer
        // (the side that what holds him leaves open; square on to it, by who he is)
        if (m.stuckN === 0) {
          const sd = (dist > 1e-4 ? (m.wz * dx - m.wx * dz) / dist : 0), wl = hypot2(m.wx, m.wz);
          m.detourS = Math.abs(sd) > 0.15 * wl && wl > 0.1 ? (sd > 0 ? 1 : -1) : (m.id & 1) ? 1 : -1;
        }
        else if (m.stuckN === 4) m.detourS = -m.detourS;   // that side is a dead end: try the other
        m.stuckN++; m.detB = 0; m.detF = false;
        m.detourT = Math.min(3, 0.8 + 0.6 * m.stuckN);
      }
    } else { m.stuckT = 0; }

    m.gait = gaitOf(m.gs);
    return m;
  }

  /* PUSHED: somebody ran into him and gave him (vx, vz) m/s. He goes on his feet, a step
     or three, until they have taken it off him again (a man stops himself at about
     CATCH). False when nobody is stepping this body: whoever pushed has to move it. */
  const CATCH = 3.3;
  function push(m, vx, vz) {
    if (!m || !((CBZ.now || 0) - m.at < 90)) return false;
    // (his own way into it is gone too: he does not walk on through the man who stopped him)
    const v = hypot2(vx, vz), into = v > 1e-6 ? (m.vx * vx + m.vz * vz) / v : 0;
    if (into < 0) { const k = Math.min(-into, v) / v; m.vx += vx * k; m.vz += vz * k; vx -= vx * k; vz -= vz * k; }
    m.kx += vx; m.kz += vz;
    if (m.arrived) m.offT = 2.5 + (m.id * 0.37) % 2.5;
    return true;
  }

  // a held CBZ.moves.crouch (moves_posture.js recOf: state "crouch") ends
  // the moment the motor is told to take the body somewhere
  function uncrouch(a) {
    const R = a && a._pz;
    if (!R || R.state !== "crouch" || R.crouchWalk || R.seq) return;
    const ch = a === CBZ.player ? CBZ.playerChar : a.char;
    if (ch) ch.crouch = false;
    R.state = "stand";
  }

  /* Turn a standing body toward a yaw at the gait's own rate (the one
     place every "face the player / face the desk / face the threat" should
     go through — the old code wrote rotation.y directly, a snap). */
  /* WHO TURNS HIM. A body whose legs are on their way somewhere (turning on the spot to set out counts) is turned by them.
     Whatever would have him look at something, somebody he brushed, somebody he talks to, asks here first: it wrote its own
     five degrees after the walk had written the other way, "so this write is the one that renders", and the walk wrote
     them back. His head and his shoulders are free to look all the while. */
  function turns(a) { const m = a && a._mv; return !!(m && (CBZ.now || 0) - m.at < 90 && !m.arrived && m.want > 0.05); }
  function face(m, yaw, want, dt, rate) {
    if (m.yaw == null || yaw != null) m.yaw = yaw != null ? yaw : (m.yaw || 0);
    m.yaw = turnBody(m, want, rate || turnRate(m.gs || 0), dt, 34);
    return m.yaw;
  }
  /* LOOK: HEAD FIRST, THEN THE BODY. A standing person told to look at
     something turns his HEAD to it at once (~5.5 rad/s, up to ~45 degrees),
     and only turns his feet if the look holds (0.2 s) or the head cannot
     reach it; as the body comes round the head unwinds, so the gaze lands
     on the thing and stays there. Returns the body yaw; m.neck is the head's
     yaw relative to the body (the caller writes it onto the neck). A look
     that changes every frame therefore moves a head a few degrees, never the
     whole body. */
  const NECK_MAX = 0.8, NECK_RATE = 5.5, LOOK_BODY = 2.6, LOOK_DWELL = 0.2;
  function look(m, yaw, want, dt) {
    if (m.yaw == null || yaw != null) m.yaw = yaw != null ? yaw : (m.yaw || 0);
    // the INTENT: where he keeps looking (a target that flicks between two
    // things every frame averages out here; the head still follows the flick)
    if (m.lookI == null) m.lookI = want;
    else m.lookI += wrap(want - m.lookI) * (1 - Math.exp(-3 * dt));
    // the body aims at the intent; once the intent has settled on the thing
    // itself, at the thing (so the head can unwind to straight)
    const aim = Math.abs(wrap(want - m.lookI)) < 0.1 ? want : m.lookI;
    const err = wrap(aim - m.yaw);
    if (m.lookOn) { if (Math.abs(err) < 0.02) m.lookOn = false; }
    else {
      if (Math.abs(err) > 0.12) m.lookT = (m.lookT || 0) + dt; else m.lookT = 0;
      if (m.lookT > LOOK_DWELL || Math.abs(wrap(want - m.yaw)) > NECK_MAX) { m.lookOn = true; m.lookT = 0; }
    }
    if (m.lookOn) m.yaw = turnBody(m, aim, LOOK_BODY, dt, 34);
    m.neck = turnToward(m.neck || 0, clamp(wrap(want - m.yaw), -NECK_MAX, NECK_MAX), NECK_RATE * dt);
    return m.yaw;
  }
  // nothing to look at: the head comes back over the shoulders
  function lookRelax(m, dt) {
    if (m.neck) m.neck = turnToward(m.neck, 0, 3.5 * dt);
    m.lookT = 0; m.lookOn = false; m.lookI = null;
    return m.neck || 0;
  }
  function faceAt(m, yaw, pos, x, z, dt, rate) {
    const dx = x - pos.x, dz = z - pos.z;
    if (dx * dx + dz * dz < 1e-4) { if (yaw != null) m.yaw = yaw; return m.yaw; }
    return face(m, yaw, Math.atan2(dx, dz), dt, rate);
  }

  // LOD by distance to the camera/player (m²) and whether the body is drawn
  function lodFor(d2, visible) {
    if (d2 < 900 && visible !== false) return 0;
    if (d2 < 3600) return 1;
    return 2;
  }

  /* ---- STRIDE ---------------------------------------------------------------
     The stride and the cadence are entities/gait.js's (CBZ.gait): the feet
     plant and the legs are solved onto them. This is the old entry point kept
     as a one-line door to it (the legacy stride model that lived here is gone:
     two stride models is how the feet slid in the first place). */
  function phaseDelta(ch, speed, dt) {
    const G = CBZ.gait;
    if (G) return ch && ch._gv ? G.phaseDelta(ch, speed, dt) : (speed > 0.2 ? G.mix(speed, null, _pdm).fc * TAU * dt : 0);
    return speed > 0.2 ? (speed * dt / 0.8) * PI : 0;
  }
  const _pdm = {};

  function spotOf(q, getPos) { return getPos ? getPos(q) : (q.pos || (q.group && q.group.position) || q); }
  function asgCost(asg, members, slots, getPos) {
    let c = 0;
    for (let i = 0; i < asg.length; i++) {
      const j = asg[i]; if (j < 0) continue;
      const p = spotOf(members[i], getPos); c += hypot2(p.x - slots[j].x, p.z - slots[j].z);
    }
    return c;
  }
  // the nearest pair of man and place, then the nearest of those left
  function greedy(members, slots, getPos, n) {
    const out = new Array(members.length).fill(-1), used = new Array(slots.length).fill(false);
    for (let k = 0; k < n; k++) {
      let bi = -1, bj = -1, bd = Infinity;
      for (let i = 0; i < members.length; i++) {
        if (out[i] >= 0) continue;
        const p = spotOf(members[i], getPos);
        for (let j = 0; j < slots.length; j++) {
          if (used[j]) continue;
          const d = hypot2(p.x - slots[j].x, p.z - slots[j].z);
          if (d < bd) { bd = d; bi = i; bj = j; }
        }
      }
      if (bi < 0) break;
      out[bi] = bj; used[bj] = true;
    }
    return out;
  }
  /* ---- FORMATIONS -------------------------------------------------------------
     const F = CBZ.moves.formation();       one per principal
     F.update(px, pz, pyaw, dt)             every frame (principal's position)
     F.slot(f, s, out)                      local offset (f forward, s right)
                                            → out {x, z, vx, vz, face}
     F.assign(key, members, cost)           stable member→slot assignment
     F.scan(i, baseYaw, dt)                 outward glances for member i at rest
     F.moving / F.speed / F.h               frame state for callers */
  function formation(opts) {
    opts = opts || {};
    const F = {
      px: null, pz: null, vx: 0, vz: 0, speed: 0, moving: false,
      h: null, ax: 0, az: 0, t: 0,
      turn: opts.turn || 1.7,              // rad/s the frame may rotate
      leadMax: opts.lead != null ? opts.lead : 0.2,
      _asg: null, _asgIds: [], _asgN: -1, _asgT: 0,
      _scan: [],
      update(px, pz, pyaw, dt) {
        if (!(dt > 0)) return F;
        F.t += dt;
        if (F.px == null || hypot2(px - F.px, pz - F.pz) > 8) {
          F.px = px; F.pz = pz; F.vx = F.vz = 0;
          if (F.h == null) F.h = pyaw || 0;
        }
        const ivx = (px - F.px) / dt, ivz = (pz - F.pz) / dt;
        F.px = px; F.pz = pz;
        // smoothed principal velocity (a footstep wobble is not a heading)
        F.vx = damp(F.vx, ivx, 5, dt); F.vz = damp(F.vz, ivz, 5, dt);
        F.speed = hypot2(F.vx, F.vz);
        F.moving = F.moving ? F.speed > 0.25 : F.speed > 0.5;
        // frame heading follows TRAVEL at a bounded rate; at rest it eases to
        // where he faces, slowly (a man turning on the spot does not spin his detail)
        const want = F.moving ? Math.atan2(F.vx, F.vz) : (pyaw != null ? pyaw : F.h);
        F.h = turnToward(F.h, want, (F.moving ? F.turn : F.turn * 0.35) * dt);
        // predicted anchor: where he will be a speed-scaled beat from now
        const lead = F.moving ? clamp(F.speed * 0.25, 0, F.leadMax) : 0;
        F.ax = px + F.vx * lead; F.az = pz + F.vz * lead;
        return F;
      },
      slot(f, s, out) {
        out = out || {};
        const h = F.h || 0;
        const fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
        out.x = F.ax + fx * f + rx * s;
        out.z = F.az + fz * f + rz * s;
        out.vx = F.moving ? F.vx : 0; out.vz = F.moving ? F.vz : 0;
        out.face = h + Math.atan2(s, f);
        return out;
      },
      /* STABLE ASSIGNMENT. members: array of {x,z} positions (or bodies with
         pos); slots: array of {x,z}. Re-solved greedily when the roster
         changes, and otherwise only every 2.5 s and only if the new total
         cost beats the current one by 30% — so nobody reshuffles each frame
         and two agents never trade places back and forth. Returns an array
         member index → slot index. */
      assign(members, slots, getPos) {
        const N = members.length, n = Math.min(N, slots.length), K = F._asgIds;
        let same = !!F._asg && F._asgN === n && K.length === N;
        K.length = N;
        for (let i = 0; i < N; i++) { const q = members[i], id = q && (q._mv ? q._mv.id : i); if (K[i] !== id) { K[i] = id; same = false; } }
        if (!same) { F._asg = greedy(members, slots, getPos, n); F._asgN = n; F._asgT = F.t; }
        else if (F.t - F._asgT > 2.5) {
          F._asgT = F.t;
          const g = greedy(members, slots, getPos, n);
          if (asgCost(g, members, slots, getPos) < asgCost(F._asg, members, slots, getPos) * 0.7) F._asg = g;
        }
        return F._asg;
      },
      /* A MAN ON A DETAIL AT REST LOOKS OUT, AND HOLDS EACH LOOK. Glances
         step between left / centre / right of his outward bearing every
         2.5-4.5 s (per-member phase), and the step's own turn rate carries
         the head round — never a sweeping metronome. */
      scan(i, baseYaw, dt) {
        let s = F._scan[i];
        if (!s) s = F._scan[i] = { t: 0.6 + (i * 1.37) % 2.4, off: 0, k: i * 7 + 3 };
        s.t -= dt;
        if (s.t <= 0) {
          s.k = (s.k * 1103515245 + 12345) & 0x7fffffff;
          const r = (s.k % 1000) / 1000;
          s.off = r < 0.34 ? -0.55 : r < 0.67 ? 0 : 0.55;
          s.t = 2.5 + ((s.k >> 10) % 1000) / 500;
        }
        return baseYaw + s.off;
      },
    };
    return F;
  }

  /* THE FEET — one rule for every AI body's height, the player's rule.
     `ground(x, z, fromY)` is the surface under a point as the player sees it
     (physics.js walkGroundAt when present: groundAt plus the tops of low
     solid steps; else groundAt), asked FROM the body's own height so a man on
     storey two stands on storey two and a man in the street never pops onto
     a roof. `feet(a, pos, dt)` walks pos.y onto it: eased inside a step
     (a stair ramp, a kerb: no pop), a real fall with gravity when the ground
     drops more than a step away (the gallery edge), never a teleport.
     THE EASE ONLY EVER GOES DOWN. A rise (a kerb, a stylobate, a riser) is
     taken the frame the centre is over it: easing UP paid the step out with
     the body's soles under the surface — a man stepping onto the footway, or
     a victim shoved onto it, stood in the kerb to the ankles for a fifth of a
     second ("looks like he's underground"). Easing down only ever floats a
     body a few cm for a few frames over the lower surface, never into it.
     Returns the ground it used (null when the world has no ground query). */
  const FEET_STEP = 0.45, FEET_EASE = 18, FALL_G = 19.6;
  function ground(x, z, fromY) {
    const f = CBZ.walkGroundAt || CBZ.groundAt;
    if (!f) return null;
    let g;
    try { g = f(x, z, fromY); } catch (e) { return null; }
    return Number.isFinite(g) ? g : null;
  }
  function feet(a, pos, dt) {
    const g = ground(pos.x, pos.z, pos.y);
    if (g == null) return null;
    // the grade under his last stride or so (step reads it: a stair, not a kerb)
    const m = a && a._mv;
    if (m) {
      const run = m.gx0 == null ? 0 : hypot2(pos.x - m.gx0, pos.z - m.gz0), rise = m.gy0 == null ? 0 : g - m.gy0;
      if (run > 1 || Math.abs(rise) > 1) { m.gR = m.gN = 0; }
      else if (run > 1e-4) { const k = Math.exp(-run / 0.70); m.gR = (m.gR || 0) * k + rise; m.gN = (m.gN || 0) * k + run; }
      m.gx0 = pos.x; m.gz0 = pos.z; m.gy0 = g;
      m.grade = m.gN > 0 ? Math.abs(m.gR) / Math.max(m.gN, 0.45) : 0;
      // (two treads make a stair; one kerb does not, nor a hillside, which gait.js tells from treads: whoever crossed a slope
      // in the country crept over it at 0.65 m/s as though it were a staircase)
      const gv = a.char && a.char._gv, hill = !!(gv && gv.slope && !gv.sees);
      m.stair = !hill && (m.stair ? m.grade > 0.22 : m.grade > 0.36); m.hill = hill ? m.grade : 0;
    }
    const d = g - pos.y;
    if (d >= -FEET_STEP) {
      if (a) a._fallV = 0;
      pos.y = (d < 0 && dt > 0) ? pos.y + d * Math.min(1, dt * FEET_EASE) : g;
    } else {
      const v = (a && a._fallV ? a._fallV : 0) + FALL_G * (dt > 0 ? dt : 0.016);
      if (a) a._fallV = v;
      pos.y = Math.max(g, pos.y - v * (dt > 0 ? dt : 0.016));
      if (pos.y <= g && a) a._fallV = 0;
    }
    return g;
  }

  /* ONE KNEE DOWN. The left knee on the floor with the shin laid back along
     it; the right foot planted ahead with the thigh near level. Solved from
     THIS rig's own segments so the knee lands on the floor and the forward
     sole on the floor, not a pose typed for one body. (Here, not with the
     sitting and lying in moves_posture.js: a soldier kneels on pages that have
     no furniture.) */
  function kneelLegs(ch, out) {
    out = out || {};
    const hs = (ch && ch.group && ch.group.userData && ch.group.userData.humanScale) || 1, pf = ch && ch.profile;
    const THIGH = (pf ? pf.legUp : 0.46) * hs;
    const SHIN = (pf ? pf.legLo + 0.03 : 0.50) * hs;
    const ak = 0.10;                                   // kneeling thigh, a hair forward of vertical
    const kk = ak + 1.48;                              // shin laid back along the floor
    const hip = THIGH * Math.cos(ak) + 0.045 * hs;     // knee cap + thigh
    const af = 1.40;                                   // the planted leg's thigh, near level
    const s = Math.acos(Math.max(-1, Math.min(1, (hip - 0.03 * hs - THIGH * Math.cos(af)) / SHIN)));
    out.hip = hip; out.hipStand = (ch && ch.hipY > 0 ? ch.hipY : 0.95) * hs; out.sink = hip - out.hipStand;
    out.ak = ak; out.kk = kk; out.af = af; out.kf = af + s;
    return out;
  }

  CBZ.moves = Object.assign(CBZ.moves || {}, {
    GAIT, gaitOf, turnRate, motor, reset, step, push, face, turns, paired, faceAt, look, lookRelax, lodFor,
    phaseDelta, formation, wrap, turnToward, ground, feet, kneelLegs,
    // collide() band for an AI body: the player's own feet clearance, so a
    // stair's soffit under a climber and a riser box are stood on, not walls
    FEET_CLEAR: 0.42, BODY_H: 1.7,
  });
})();
