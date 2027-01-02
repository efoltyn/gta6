/* ============================================================
   systems/bodyfall.js — HOW A PERSON GOES DOWN. One fall for every human
   in every game: the shot, the dead, the knocked flat by a car or a quake.

   THE BUG THIS REPLACES (owner: "when someone gets shot they do this weird
   pivot, almost like one part of their foot is stuck to the ground and
   they're spinning around it"). Every human rig's origin is at the FEET, and
   every corpse path in this repo laid the body down by rotating that origin:
     · grapple.js tipped group.rotation.x to -90 degrees about the feet AND
       lerped group.rotation.y to (hit direction + pi) at the same time. A man
       shot from behind spun 180 degrees about his planted feet while he fell;
       from the side, 90. city/peds.js then fired a second "belt-and-braces"
       knockdown with a hardcoded direction of +z, which overwrote the real
       one, so every cheap-path corpse in the city pirouetted to face the same
       compass point whatever had killed it.
     · prisoncorpse.js rolled rotation.z to 90 degrees about the feet while
       damping rotation.y toward a lie direction it had picked for the walls,
       up to half a turn away from the way he was facing.
   A body does not do that. When a man is shot the legs give first: the knees
   fold, the hips drop almost straight down, and the upper body goes over the
   way the momentum (the round, and his own running) is carrying it. His
   centre of mass falls; nothing pivots on a foot.

   THE FALL (what this file does):
     · the rig's own keyed collapse (entities/meleeposes.js: buckle -> seat ->
       lie on the back, or buckle -> knees -> lie face down), so the hips drop
       under their own height and the feet stay where the legs put them;
     · picked by the MOMENTUM in his own frame: carried backward (shot from
       the front, standing) he sits down and goes over onto his back; carried
       forward (shot in the back, or running) he goes to his knees and onto
       his face; the side of the push picks which way he twists;
     · the group turns at most FALL_DRIFT (about 29 degrees), eased through
       the collapse, about the vertical line through his hips, so the body
       lands along the push without ever spinning;
     · the root carries the momentum (the round's shove plus the run) with
       friction that rises once he is on the floor, and slides against the
       world's colliders, never through them;
     · on the floor: it follows the ground under the hips, tilts to the
       slope or step between the head end and the feet end, and resolves
       both ends out of walls. Then it SLEEPS: no more writes, so the limbs
       stay put (no slide, no twitch, no re-standing).
   AND NOT TWO ALIKE (2026-11-22, owner: "much more real movement getting
   shot"): what hit him and where picks the fall's STYLE and its CLOCK
   (readRound below: a head shot drops him where he stands in under half a
   second, a rifle round in the trunk folds him over it before he sits, a
   close shotgun throws him back a long step, a leg takes him over toward
   it, a man shot at a run slides on along it, a man with a wall behind him
   slides down it and sits against it, a man who bled out sags), and once
   the muscles are gone his limbs are loose weight on springs
   (entities/meleeposes.js LIMP WEIGHT): they trail, flop on the floor,
   overshoot and settle, and every later round kicks the part it hits.

   Cost per falling body: one keyed pose write and 12 limb springs per frame
   for about two seconds, three ground samples and a few collider tests;
   zero while asleep.

   API (CBZ.bodyFall):
     plan(yaw, ux, uz, out?)  -> { variant "back"|"face", side +-1, drift, hx, hz }
                                 pure: which fall carries a body facing `yaw`
                                 along world (ux, uz), and where the head ends
     start(a, o)              o = { dirX, dirZ, force, vx, vz, dead, hold, dur,
                                    landed, fromX, fromZ, and the round that
                                    did it: zone, cal, wkey, dist, point,
                                    cause } -> record | null
     floorOnly(ch, o)         the same fall in a rig whose root is somebody
                                 else's (the player's: physics.js)
     drag(a, dt, from?)       a man down and awake drags himself off
     tick(a, dt)              drive it; true while it owns the body's transform
     getUp(a)                 a living man gets up (the rig's own get-up)
     poke(a, dirX, dirZ, f, point?)  a settled body takes another hit: a
                              shove you can see, a jolt in the part struck
   CBZ.corpseHit(target, point, dir, force)  a round into a dead body, any game
     active(a) / asleep(a) / clear(a)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const rigWorld = function (o) { if (CBZ.rigWorld) CBZ.rigWorld(o); else o.updateMatrixWorld(true); };      // (core/matrixskip.js)
  if (!CBZ) return;

  const FALL_DRIFT = 0.5;        // rad: the most the body may turn while it goes down (~29 degrees)
  const G_SLIDE_FALL = 2.6;      // m/s^2 root deceleration while still on his feet (legs giving)
  const G_SLIDE_FLOOR = 9.0;     // m/s^2 once he is on the floor (a skid, and it stops)
  const MAX_SLIDE = 7;           // m/s cap on the root's carried speed
  const SLOPE_MAX = 0.60;        // rad: the most the lying body tilts to the ground under it
  const SETTLE_T = 0.45, SETTLE_FAR = 0.1;      // s still on the floor before the pose freezes (a small one: FIT_EYE)
  const HEAD_BACK = 1.0;         // m from the hips to the crown, lying on the back (measured off the rig)
  const HEAD_FACE = 0.95;        // ...face down
  const FEET_BACK = 0.62;        // m from the hips to the soles, lying on the back
  const FEET_FACE = 0.62;
  const END_R = 0.22;            // radius of each end against walls
  const TAU = Math.PI * 2;

  // which way he sprawls is his own, not the machine's: who fell where, in what order
  let seedN = 0;
  function seedAt(p) { return ((Math.imul((p.x * 512) | 0, 73856093) ^ Math.imul((p.z * 512) | 0, 19349663) ^ Math.imul(++seedN, 83492791)) >>> 0) % 6283 / 1000; }
  function wrap(a) { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; }
  function MP() { return CBZ.meleePoses || null; }
  function floorAt(x, z, y) {
    if (CBZ.groundAt) { const g = CBZ.groundAt(x, z, y); if (Number.isFinite(g)) return g; }
    if (CBZ.floorAt) { const f = CBZ.floorAt(x, z, y); if (Number.isFinite(f)) return f; }
    return 0;
  }

  /* ---- THE PLAN: pure. Facing `yaw` (the rig's forward is (sin yaw, cos yaw)),
     carried along (ux, uz). Backward -> on his back, head along the push;
     forward -> on his face, head along the push. The yaw drift lines the lie
     up with the push, capped, and `side` is the way the lateral part of the
     push twists him (it mirrors the keyed fall). */
  function plan(yaw, ux, uz, out) {
    out = out || {};
    let ul = Math.hypot(ux, uz);
    const s = Math.sin(yaw), c = Math.cos(yaw);
    if (!(ul > 1e-6)) { ux = -s; uz = -c; ul = 1; }       // no push at all: he sits down and goes back
    ux /= ul; uz /= ul;
    const fwd = ux * s + uz * c;                          // + = carried forward
    const lat = ux * c - uz * s;                          // + = carried to his right (+x local)
    const variant = fwd > 0.05 ? "face" : "back";
    // head direction of that fall with no drift: back = -forward, face = +forward
    const hx0 = variant === "face" ? s : -s, hz0 = variant === "face" ? c : -c;
    let drift = wrap(Math.atan2(ux, uz) - Math.atan2(hx0, hz0));
    if (drift > FALL_DRIFT) drift = FALL_DRIFT; else if (drift < -FALL_DRIFT) drift = -FALL_DRIFT;
    const ha = Math.atan2(hx0, hz0) + drift;
    out.variant = variant;
    // the keyed falls are authored falling to the LEFT side (+1); a push to
    // his right mirrors them
    out.side = lat > 0 ? -1 : 1;
    out.drift = drift;
    out.hx = Math.sin(ha); out.hz = Math.cos(ha);
    out.err = Math.abs(wrap(Math.atan2(ux, uz) - ha));   // how far off the push the head lands
    return out;
  }

  /* ---- ONE BODY, TWO WRITERS, NO POP: CBZ.rigEase(ch, group) --------------
     A body handed from one pose system to another (the solver lays a living man
     down, city/ragdoll.js; the cheap flight lands) is in one pose on this frame
     and another on the next: his arms jumped to where the keyed lie wants them.
     rigEase remembers how his trunk lies and where his hips are, in the world,
     and how every joint is bent; for EASE_T after, whatever pose the new owner
     writes is blended out of that one, joint by joint (as joints: two poses a
     body can take, and everything between them is one too). Called after the pose is written (tick, below;
     animChar for the player's own body), and it takes its own offset back out
     before the next, so the writer never sees it. */
  const EASE_T = 0.38;
  let _eT = null;
  function easeTmp() {
    const T = window.THREE;
    return _eT || (_eT = { q: [], p: new T.Vector3(), s: new T.Vector3(), m: new T.Quaternion(), g: new T.Quaternion(), i: new T.Quaternion(), h: new T.Vector3(), a: new T.Vector3(), w: new T.Vector3() });
  }
  const EASE_ON = [-1, 0, 0, 0, 2, 3, 0, 0, 6, 7];             // which bone each hangs from (the legs from the trunk too)
  function asJoints(q, tmp) { for (let k = 9; k > 0; k--) q[k].premultiply(tmp.copy(q[EASE_ON[k]]).invert()); }
  function easeNodes(ch) { const P = ch.parts, L = ch.low; return [ch.body, ch.neck, P.la, P.ra, L.la, L.ra, P.ll, P.rl, L.ll, L.rl]; }
  function hipsOf(ch, out) { const a = ch.parts.ll.matrixWorld.elements, b = ch.parts.rl.matrixWorld.elements; return out.set((a[12] + b[12]) / 2, (a[13] + b[13]) / 2, (a[14] + b[14]) / 2); }
  /* HIS ARMS LIE WHERE THEY FELL (stay: the solver laid him down, city/ragdoll.js). The keyed lie has its own place
     for them, and the short way there from an arm thrown over his head is through the ground: hands went a quarter
     of a metre into the road and came up on the other side, for no reason a man has. They stay as they landed until
     he gets up (or somebody moves him: poke), and are blended from there. */
  CBZ.rigEase = function (ch, g, stay) {
    const T = window.THREE;
    if (!T || !ch || !g || !ch.body || !ch.neck || !ch.parts || !ch.low || !ch.parts.ll) return false;
    const E = easeTmp(), e = ch._ease || (ch._ease = { q: Array.from({ length: 10 }, () => new T.Quaternion()), off: new T.Vector3(), d: new T.Vector3(), t: 0 });
    up(ch.neck); up(ch.low.la); up(ch.low.ra); up(ch.low.ll); up(ch.low.rl);
    const N = easeNodes(ch);
    for (let k = 0; k < 10; k++) N[k].matrixWorld.decompose(E.p, e.q[k], E.s);
    asJoints(e.q, E.i);
    hipsOf(ch, e.off);                                       // in the world: the root is about to be put somewhere else
    if (ch.model) ch.model.position.sub(e.d);                // (handed on again in the middle of a hand-over: from where he is drawn)
    e.d.set(0, 0, 0);
    e.tied = false; e.t = e.ta = EASE_T; e.w = e.wa = 1; e.stay = !!stay;
    // the solver throws an arm a little past what a man does on purpose, and is
    // drawn doing it: the everyday clamp comes back with the end of the blend,
    // not on its first frame
    e.free = !!ch.parts.la._solved;
    ch._ffQ = null;                                          // (what the floor fit had put on his joints is in the pose just remembered)
    return true;
  };
  function unbound(ch, on) { ch.parts.la._solved = ch.parts.ra._solved = ch.neck._solved = on; }
  CBZ.rigEaseStep = function (ch, g, dt) {
    const e = ch && ch._ease;
    if (!e || !g || !ch.model) return;
    const E = easeTmp(), N = easeNodes(ch), M = ch.model;
    M.position.sub(e.d); e.d.set(0, 0, 0);
    g.updateWorldMatrix(true, false); E.w.setFromMatrixPosition(g.matrixWorld);                       // (in the world: put into a car he hangs from the car)
    if (!e.tied) { e.tied = true; e.off.sub(E.w); }   // ..and rides the new root from here (he may still be sliding)
    if (e.stay && !(ch.fall && ch.fall.on && ch.fall.phase !== "getup")) e.stay = false;
    e.t = Math.max(0, e.t - dt); if (!e.stay) e.ta -= dt;
    if (e.t <= 0 && e.ta <= 0) { if (e.free) unbound(ch, false); ch._ease = null; return; }
    if (e.free) unbound(ch, true);
    let w = e.t / EASE_T, wa = Math.max(0, e.ta / EASE_T); w = w * w * (3 - 2 * w); wa = wa * wa * (3 - 2 * wa);
    up(ch.neck); up(ch.low.la); up(ch.low.ra); up(ch.low.ll); up(ch.low.rl);
    while (E.q.length < 10) E.q.push(new window.THREE.Quaternion());
    for (let k = 0; k < 10; k++) N[k].matrixWorld.decompose(E.p, E.q[k], E.s);
    asJoints(E.q, E.i);
    // (from where the joint is drawn NOW, the share of the way that is left: two
    // poses half a turn apart have no one way between them, and measured from
    // the start each time an arm changed its mind and was on the other side)
    const go = w > 0 ? 1 - w / e.w : 1, arms = e.stay ? 0 : wa > 0 ? 1 - wa / e.wa : 1; e.w = w; e.wa = wa;
    for (let k = 0; k < 10; k++) E.q[k].copy(e.q[k].slerp(E.q[k], k > 1 && k < 6 ? arms : go));
    hipsOf(ch, E.h);
    E.a.copy(E.w).add(e.off).sub(E.h).multiplyScalar(w);
    M.matrixWorld.decompose(E.p, E.m, E.s);
    // the trunk hangs from the model, and so do the legs, which were remembered off the trunk
    ch.body.quaternion.copy(E.i.copy(E.m).invert()).multiply(E.q[0]);
    for (let k = 1; k < 10; k++) { if (k === 6 || k === 7) N[k].quaternion.copy(ch.body.quaternion).multiply(E.q[k]); else N[k].quaternion.copy(E.q[k]); }
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    // the hips' way back, in the model's own parent
    g.matrixWorld.decompose(E.p, E.g, E.s);
    E.a.applyQuaternion(E.g.invert()); E.a.set(E.a.x / (E.s.x || 1), E.a.y / (E.s.y || 1), E.a.z / (E.s.z || 1));
    e.d.copy(E.a); M.position.add(e.d);
  };

  /* ---- THE KEYED FALL MEETS THE FLOOR: CBZ.fallFloorFit(ch, group) ---------
     The collapse is a string of authored poses and none of them knows where the
     ground is: on the way down the toes went 16 cm into it as he dropped to his
     knees, a hand 14 cm as he hit it, and at rest his chest and seat hung 8 cm
     over it (tools/body-motion-check.mjs: deep, float). So, after the pose:
       · his TRUNK comes down onto its own measured surface as he lands (the
         model is shifted; the offset is ours and is taken back out first);
       · each LIMB that is under is lifted at the joint above it, in the order it
         is hung: knee at the hip, shoe at the ankle, shin at the knee; elbow at
         the shoulder, hand at the elbow. Only up, only what is under. The
         corrections fade out where a joint has no leverage (a straight leg
         cannot lift its own foot), so nothing snaps from one frame to the next;
         what they leave is taken by the whole body, a few centimetres up.
     Six floor queries a frame, for the second or two he is falling. */
  const FIT_EYE = 14;
  let _fT = null;
  const _fd = { toe: 0.18, heel: 0.08, sole: 0.07, fore: 0.035, arm: 0.045, shin: 0.05, thigh: 0.07, fz: [0.09, 0.1, 0.11], rz: [0.1, 0.09, 0.11], wide: 0.19 };
  /* only the bones that are read: a whole body is a hundred nodes, most of them
     hair, buttons and fingers, and three works every one out again before it
     draws. up = down to this node from the root; down = from here to that leaf. */
  function up(o) { if (o) o.updateWorldMatrix(true, false); }
  const _path = [];
  function down(node, leaf) {
    let n = 0;
    for (let q = leaf; q && q !== node && n < 12; q = q.parent) _path[n++] = q;
    node.updateWorldMatrix(false, false);
    while (n > 0) _path[--n].updateWorldMatrix(false, false);
  }
  function lift(node, joint, end, d, leaf) {                        // turn `node` about its joint so that `end` rises by (up to) d
    const F = _fT;
    F.r.subVectors(end, joint);
    const h = Math.hypot(F.r.x, F.r.z);
    if (h < 1e-3) return;
    F.ax.set(-F.r.z / h, 0, F.r.x / h);                      // (r x up): turning about it raises r by h per radian
    node.matrixWorld.decompose(F.p, F.q, F.s);
    F.q.premultiply(F.q2.setFromAxisAngle(F.ax, Math.min(0.7, d * h / (h * h + 0.02))));
    node.parent.matrixWorld.decompose(F.p, F.q2, F.s);
    node.quaternion.copy(F.q2.invert().multiply(F.q));
    down(node, leaf);
  }
  function at(o, out) { return out.setFromMatrixPosition(o.matrixWorld); }
  function hinge(node, end, d, lo, hi, leaf) {                      // the same for a joint that only bends about x
    const F = _fT;
    at(node, F.b); F.x.set(1, 0, 0).transformDirection(node.matrixWorld);
    F.r.subVectors(end, F.b);
    const rise = F.x.z * F.r.x - F.x.x * F.r.z;                 // (x cross r).y: how the end rises as it turns
    node.rotation.x = Math.max(lo, Math.min(hi, node.rotation.x + d * rise / (rise * rise + 0.03)));
    down(node, leaf);
  }
  function dropFit(ch) { if (ch && ch._ffY && ch.model) ch.model.position.y -= ch._ffY; if (ch) { ch._ffY = 0; if (ch._ffQ && !(ch.fall && ch.fall.on)) ch._ffQ = null; } }
  CBZ.fallFloorDrop = dropFit;                               // (animChar: a rig that is not falling wears no offset of ours)
  /* THE TRUNK AND THE SKULL COME DOWN TOO. The lying keys stop four degrees short of flat and hold the neck back: the shoulders of
     everybody who ever fell hung four centimetres over the street, his head ten. `k` 0..1 how far he is down, `nk` how much of his neck
     is nobody's (out cold, dead, cuffed: a man who is awake holds his own head). Asked again it finds nothing left to do. */
  const _lf = { a: null };
  CBZ.layFlat = function (ch, k, nk) {
    const T = window.THREE, P = ch.parts, b = ch.body;
    if (!T || !P || !b || !CBZ.bodyDims || !(k > 0.01)) return;
    const F = _lf.a ? _lf : Object.assign(_lf, { a: new T.Vector3(), b: new T.Vector3(), c: new T.Vector3() }), D = CBZ.bodyDims(ch);
    b.updateWorldMatrix(true, false); up(P.la); up(P.ra); up(P.ll); up(P.rl);
    const sh = at(P.la, F.a).add(at(P.ra, F.c)).multiplyScalar(0.5), hp = at(P.ll, F.b).add(at(P.rl, F.c)).multiplyScalar(0.5);
    const e = b.matrixWorld.elements, zy = e[9] / wsc(b), dn = zy < 0 ? 1 : -1, y0 = ch.group.position.y + 0.6;
    if (Math.abs(zy) < 0.86) return;                          // (on his side, sat, half way up: not lying flat)
    const x = hp.x + (sh.x - hp.x) * 0.8, y = hp.y + (sh.y - hp.y) * 0.8, z = hp.z + (sh.z - hp.z) * 0.8;
    const gap = y - Math.abs(zy) * (dn > 0 ? D.fz : D.rz)[2] - floorAt(x, z, y0), span = Math.hypot(x - hp.x, z - hp.z);
    if (gap > 0.004 && gap < 0.25 && span > 0.1) { b.rotation.x += dn * Math.min(0.16, gap / span) * k; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch); }
    /* HIS HEAD GOES TO THE FLOOR WITH HIS SHOULDERS, not ahead of them: pressed down the moment his back passed sixty
       degrees, with his shoulders still a foot up, the neck went through fifty in one frame. */
    const n = ch.neck, h = ch.head || P.head, K = D.skull;
    nk *= 1 - Math.max(0, Math.min(1, (gap - 0.06) / 0.2));
    if (!(nk > 0.01) || !n || !h || !K) return;
    const x0 = n.rotation.x; let to = x0;
    for (let i = 0; i < 3; i++) {
      n.rotation.x = to; h.updateWorldMatrix(true, false);
      const m = h.matrixWorld.elements, w = wsc(h), cy = (m[1] * K[0] + m[5] * K[1] + m[9] * K[2]) / w + m[13], cx = (m[0] * K[0] + m[4] * K[1] + m[8] * K[2]) / w + m[12], cz = (m[2] * K[0] + m[6] * K[1] + m[10] * K[2]) / w + m[14];
      const low = cy - Math.hypot(m[1] * K[3], m[5] * K[4], m[9] * K[5]) / w - floorAt(cx, cz, y0) - 0.01, arm = Math.max(0.08, Math.hypot(cx - at(n, F.a).x, cz - F.a.z));
      if (Math.abs(low) < 0.004) break;
      to = Math.max(-0.8, Math.min(1.0, to + dn * Math.max(-0.4, Math.min(0.4, low / arm))));
    }
    n.rotation.x = x0 + (to - x0) * k * nk; n.updateWorldMatrix(false, true);
  };
  CBZ.fallFloorFit = function (ch, g, land, dt) {
    const T = window.THREE;
    if (!T || !ch || !ch.parts || !ch.low || !g || !ch.model) return;
    const F = _fT || (_fT = { r: new T.Vector3(), ax: new T.Vector3(), p: new T.Vector3(), s: new T.Vector3(), q: new T.Quaternion(), q2: new T.Quaternion(), a: new T.Vector3(), b: new T.Vector3(), c: new T.Vector3(), x: new T.Vector3() });
    const D = CBZ.bodyDims ? CBZ.bodyDims(ch) : _fd, P = ch.parts, L = ch.low, S = ch.sockets || {};
    const had = ch._ffY || 0, same = ch.fall && ch._ffOf === ch.fall && ch.fall.on && ch.fall.phase === "getup", most = 1.3 * (dt > 0 ? Math.min(0.05, dt) : 1 / 60);
    ch._ffOf = ch.fall;
    dropFit(ch);
    // (the walk writes a thigh yaw-first, and yaw-first a folded thigh past level
    // reads as one turned right round: whoever blends from these angles next
    // would swing it the long way)
    for (const q of [P.ll, P.rl]) if (q && q.rotation.order !== "XYZ") q.rotation.reorder("XYZ");
    up(P.la); up(P.ra); up(P.ll); up(P.rl);
    const y0 = g.position.y + 0.6, gs = g.matrixWorld.elements[5] ? Math.hypot(g.matrixWorld.elements[4], g.matrixWorld.elements[5], g.matrixWorld.elements[6]) || 1 : 1;
    const move = (dy) => { ch._ffY += dy / gs; ch.model.position.y += dy / gs; };
    // his whole body is not moved faster than a body moves either (up again
    // half way down, the floor's hold on him came all at once)
    const ease = () => { const to = ch._ffY; if (same && Math.abs(to - had) > most) { const d = had + Math.sign(to - had) * most - to; ch._ffY += d; ch.model.position.y += d; } };
    if (land == null) {
      const M = MP();
      land = M && M.landed ? M.landed(ch) : 0;
    }
    if (land > 0) {
      at(P.la, F.a); at(P.ra, F.b); const sh = F.a.add(F.b).multiplyScalar(0.5);
      at(P.ll, F.b); at(P.rl, F.c); const hp = F.b.add(F.c).multiplyScalar(0.5);
      const e = ch.body.matrixWorld.elements, k = 1 / (wsc(ch.body));
      const zx = e[8] * k, zy = e[9] * k, zz = e[10] * k, xy = e[1] * k;
      let gap = 9;
      const side = Math.abs(xy) * D.wide * 0.55;
      for (let n = 0; n < 2; n++) {                            // chest, seat
        const u = n ? 0.02 : 0.80, x = hp.x + (sh.x - hp.x) * u, y = hp.y + (sh.y - hp.y) * u, z = hp.z + (sh.z - hp.z) * u;
        const t = (zy < 0 ? D.fz : D.rz)[n ? 0 : 2], low = y - Math.abs(zy) * t - side - (1 - Math.abs(zy)) * 0.05;
        const r = low - floorAt(x + (zy < 0 ? zx : -zx) * t, z + (zy < 0 ? zz : -zz) * t, y0);
        if (r < gap) gap = r;
      }
      if (gap < 0.3) move(-Math.max(-0.12, Math.min(0.16, gap)) * land);
      const f = ch.fall; CBZ.layFlat(ch, land, !f || f.dead || f.ko ? 1 : ch.cuffed ? (f.cu == null ? 1 : f.cu) : 0);
    }
    /* THE LIMBS ONE BY ONE only for somebody near enough to see it: a hand ten
       centimetres into the grass is two pixels of a body fifteen pixels long. */
    if (CBZ.rigEyePx && CBZ.rigEyePx(ch) < FIT_EYE) { ease(); return; }
    // what each joint was before we touched it (see the end)
    const feet = [P.ll.userData.foot || L.ll, P.rl.userData.foot || L.rl], hands = [S.leftHand || L.la, S.rightHand || L.ra];
    up(feet[0]); up(feet[1]);
    const J = fitJoints(ch), raw = F.raw || (F.raw = J.map(() => new T.Quaternion()));
    for (let k = 0; k < J.length; k++) if (J[k]) raw[k].copy(J[k].quaternion);
    let left = 0;
    for (let k = 0; k < 2; k++) {
      const thigh = k ? P.rl : P.ll, shin = k ? L.rl : L.ll, foot = thigh.userData && thigh.userData.foot;
      if (!shin) continue;
      at(thigh, F.a); at(shin, F.b);
      let d = floorAt(F.b.x, F.b.z, y0) + D.shin * 0.9 - F.b.y;
      if (d > 0.002) lift(thigh, F.a, F.b, d, feet[k]);
      if (!foot) continue;
      const w = wsc(foot), put = (z) => F.c.set(0, (-D.sole + 0.02) / w, z / w).applyMatrix4(foot.matrixWorld);
      put(D.toe - 0.03);
      const fy = floorAt(F.c.x, F.c.z, y0) + 0.02;
      d = fy - F.c.y;
      // the shoe folds, as far as a shoe does; then the shin comes up at the knee; then the thigh
      if (d > 0.002) { hinge(foot, F.c, d, -0.35, 0.9, foot); put(D.toe - 0.03); d = fy - F.c.y; }
      if (d > 0.002) { hinge(shin, F.c, d, 0, 2.5, foot); put(D.toe - 0.03); d = fy - F.c.y; }
      if (d > 0.002) { at(thigh, F.a); lift(thigh, F.a, F.c, d, foot); put(D.toe - 0.03); d = fy - F.c.y; }
      if (d > left) left = d;
      // a heel: lying down his leg comes up off it, standing the rest of him does
      put(-D.heel + 0.03); const hy = floorAt(F.c.x, F.c.z, y0) + 0.02;
      d = hy - F.c.y;
      if (d > 0.002 && land > 0) { at(thigh, F.a); lift(thigh, F.a, F.c, d, foot); put(-D.heel + 0.03); d = hy - F.c.y; }
      if (d > left) left = d;
    }
    if (left > 0.002) move(Math.min(0.14, left) * (1 - 0.8 * Math.max(0, land)));
    ease();
    up(hands[0]); up(hands[1]);
    for (let k = 0; k < 2; k++) {
      const arm = k ? P.ra : P.la, fore = k ? L.ra : L.la, hand = k ? S.rightHand : S.leftHand;
      if (!arm || !fore) continue;
      at(arm, F.a); at(fore, F.b);
      let d = floorAt(F.b.x, F.b.z, y0) + D.arm * 0.9 - F.b.y;
      if (d > 0.002) lift(arm, F.a, F.b, d, hands[k]);
      if (!hand) continue;
      at(hand, F.c); const hy = floorAt(F.c.x, F.c.z, y0) + 0.045;
      d = hy - F.c.y;
      if (d > 0.002) { at(fore, F.b); lift(fore, F.b, F.c, d, hand); at(hand, F.c); d = hy - F.c.y; }
      if (d > 0.002) { at(arm, F.a); lift(arm, F.a, F.c, d, hand); }
    }
    if (CBZ.human && CBZ.human.clampArm && !(ch._ease && ch._ease.free)) CBZ.human.clampArm(ch);
    /* NO JOINT IS CORRECTED FASTER THAN A JOINT MOVES. A hand that comes through
       the floor right under its own elbow has to be brought a long way round to
       come up a little, and it was, in one frame. Each joint's correction is
       remembered and follows what is asked of it. */
    const was = ch._ffQ && ch._ffQ.at === ch.fall ? ch._ffQ : (ch._ffQ = J.map(() => new T.Quaternion())), step = (land > 0 ? 20 : 9) * (dt > 0 ? Math.min(0.05, dt) : 1 / 60);
    was.at = ch.fall;
    for (let k = 0; k < J.length; k++) {
      if (!J[k]) continue;
      F.q.copy(raw[k]).invert().multiply(J[k].quaternion);
      const a = was[k].angleTo(F.q), st = k < 6 ? step : step * 0.55;      // (6 on: the arms, two joints long and nothing resting on them)
      if (a > st) { was[k].slerp(F.q, st / a); J[k].quaternion.copy(raw[k]).multiply(was[k]); }
      else was[k].copy(F.q);
    }
    // (what is drawn is what the blend goes on from: an arm that stays where it fell while his trunk rolls flat is
    // laid ON the ground once, not held up out of it every frame)
    if (ch._ease && ch._ease.tied) { easeFrom(ch); for (let k = 0; k < J.length; k++) was[k].identity(); }
  };
  function easeFrom(ch) {
    const E = easeTmp(), N = easeNodes(ch), q = ch._ease.q;
    up(ch.neck); up(ch.low.la); up(ch.low.ra); up(ch.low.ll); up(ch.low.rl);
    for (let k = 0; k < 10; k++) N[k].matrixWorld.decompose(E.p, q[k], E.s);
    asJoints(q, E.i);
  }
  function fitJoints(ch) {
    const P = ch.parts, L = ch.low, f = (l) => (l.userData && l.userData.foot) || null;
    return [P.ll, L.ll, f(P.ll), P.rl, L.rl, f(P.rl), P.la, L.la, P.ra, L.ra];
  }
  function wsc(o) { const e = o.matrixWorld.elements; return Math.hypot(e[4], e[5], e[6]) || 1; }

  /* ---- is a straight lie from the hips clear of walls? ---- */
  const _pt = { x: 0, y: 0, z: 0 };
  const _carColO = { cars: true };
  const _bfO = { posture: "down", radius: 0.3, feet: 0.05, height: 1.6, cars: true,
    out: { hit: false, nx: 0, nz: 0, c: null, pushed: false, landed: false, y: 0, floor: 0 } };
  function blockedAt(x, z, y, r) {
    if (!CBZ.collide) return false;
    _pt.x = x; _pt.y = y; _pt.z = z;
    CBZ.collide(_pt, r, y + 0.04, y + 0.72, _carColO);
    return Math.abs(_pt.x - x) + Math.abs(_pt.z - z) > 0.01;
  }
  function lieClear(px, pz, py, hx, hz, head, feet) {
    for (let t = 0.35; t <= head + 0.01; t += 0.33) if (blockedAt(px + hx * t, pz + hz * t, py, 0.18)) return false;
    if (blockedAt(px - hx * feet, pz - hz * feet, py, 0.16)) return false;
    return true;
  }

  /* IS THIS ROOT LAID OVER (more than fifty degrees)? By where its own up points. It was read off one of its three
     angles, and those are a manner of speaking: a man who has been held is turned by a quaternion, and one standing
     with his back to the north reads (180, 0, 180) in them. He was taken for lying: set down on his feet he was
     flat on the ground, turned right round, in the same frame. */
  CBZ.bodyTipped = function (g) { const q = g && g.quaternion; return !!q && 1 - 2 * (q.x * q.x + q.z * q.z) < 0.62; };
  function rigOf(a) { return a ? (a.char || (a.isPlayer ? CBZ.playerChar : null)) : null; }
  function grpOf(a) { const ch = rigOf(a); return (a && a.group) || (ch && ch.group) || null; }
  function moverVel(a, o) {
    if (o && (o.vx || o.vz)) return [o.vx || 0, o.vz || 0];
    const m = a && a._mv;
    if (m && (m.vx || m.vz)) return [m.vx || 0, m.vz || 0];
    if (a && a.vel && (a.vel.x || a.vel.z)) return [a.vel.x || 0, a.vel.z || 0];
    return [0, 0];
  }

  /* ---- WHAT HIT HIM, AND WHAT HE WAS DOING: the one read every death and
     every floored man goes through. Two men shot one after the other used
     to go down as twins (one of two keyed falls, on one clock, with one
     shove of 0.3 m/s whatever the gun). A body answers the round:
       · WHERE: the head (or the spine) takes the legs at once: no buckle and
         no step, he drops where he stood ("drop"); a heavy round through the
         trunk doubles him over it before he sits ("fold"); a leg takes that
         leg and he goes over toward it; a man bleeding out sags down slowly.
       · WHAT: the round's energy (calibre, a shotgun's whole blast, which
         falls off with range) sets the clock of the fall and the shove: a
         pocket pistol barely moves him, a rifle round more, a shotgun from
         two metres throws the whole body back a long step.
       · DOING: a man shot at a run goes on along his run, on his face, and
         slides; a man with a wall a step behind him goes back into it and
         slides down it to sit dead against it ("wall").
       · and the round's line across his body turns his shoulders (the limp
         springs, entities/meleeposes.js, take the kick).
     o (all optional) = { zone head|torso|armL|armR|legL|legR, cal, wkey,
       dist, point {x,y,z}, cause } on top of start()'s own. */
  const _rd = { E: 0, round: false, close: false, style: "", rate: 1, shove: 0 };
  function readRound(o, runSp, seed) {
    const r = _rd;
    r.round = o.cal > 0 || !!o.zone || !!o.wkey;
    let E = r.round ? (o.cal > 0 ? o.cal : 1) : 0;
    if (o.wkey === "shotgun") { const d = o.dist != null ? o.dist : 6; E *= d < 3 ? 1.4 : d > 16 ? 0.3 : 1.4 - (d - 3) * 0.085; }
    r.E = E;
    r.close = o.wkey === "shotgun" && (o.dist != null ? o.dist : 9) < 4.5;
    const running = runSp > 2.2;
    let style = "", rate = 1;
    if (o.cause === "bled out") { style = "fold"; rate = 0.72; }
    else if (o.zone === "head") { style = "drop"; rate = 1.3 + 0.12 * Math.min(2, E); }
    else if (r.close) rate = 1.3;
    else if (o.zone === "torso" || (!o.zone && r.round)) {
      if (E >= 1.15 && !running) { style = "fold"; rate = 0.95 + 0.1 * Math.min(2, E); }
      else rate = 0.82 + 0.12 * Math.min(1.5, E);
    } else if (o.zone === "legL" || o.zone === "legR") { rate = 1.0; if (!running) style = "leg"; }
    else if (o.zone === "armL" || o.zone === "armR") rate = 0.9;
    if (running) rate = Math.max(rate, 1.12);
    // what took him, when no round did (modes/survival.js FALLS): the legs of a
    // man choking or freezing give out slowly, a roof takes them at once
    if (o.style && !r.round) style = o.style;
    if (o.rate > 0) rate *= o.rate;
    // no two the same: a seeded tenth either way
    rate *= 0.92 + 0.16 * (0.5 + 0.5 * Math.sin(seed * 7.13));
    if (style === "drop") rate = Math.min(rate, 1.2);     // (that clock is a free fall already)
    r.style = style; r.rate = rate;
    r.shove = r.round ? (0.22 + 0.28 * E + (r.close ? 1.7 : 0)) * (o.zone === "head" ? 0.35 : 1) : -1;
    if (o.cause === "bled out") r.shove = 0;
    return r;
  }
  /* WHAT TOOK HIM, for readRound: a kill record (city/peds.js, police.js,
     death.js: what the gun, the brain or systems/vitals.js knew) and the cause
     in words. The city's knockdown dropped it, so a round in the chest, one in
     the leg and a fist all played one film. No place named and a point given:
     the point says where. Only a round is a round: a fist and a blade keep
     their push. */
  const ZONE_OF = { head: "head", neck: "head", jaw: "head", chest: "torso", belly: "torso", abdomen: "torso", body: "torso", torso: "torso",
    armL: "armL", armR: "armR", legL: "legL", legR: "legR" };
  function roundOf(a, imp, cause) {
    const c = ("" + (cause || "")).toLowerCase(), i = imp || {};
    const shot = i.cal > 0 || !!i.wkey || /shot|gunned|sprayed|drive-by|sniper|bullet/.test(c);
    const f = { cause: c };
    if (!shot || /bled|stab|beat/.test(c)) return f;
    f.cal = i.cal > 0 ? i.cal : 1; f.wkey = i.wkey || ""; f.dist = i.dist; f.point = i.point || null;
    f.zone = i.headshot || i.head || /headshot/.test(c) ? "head" : ZONE_OF[i.zone] || null;
    if (!f.zone && i.point && CBZ.verbs && CBZ.verbs.shotZone) f.zone = CBZ.verbs.shotZone(a, i.point);
    return f;
  }
  // A LEG GOES: he goes over toward it (the plain falls fall to his left for
  // side +1; the leg's own is written for the right one, like the kneel)
  function legSide(o, P, rd) {
    if (o.side) { P.side = o.side < 0 ? -1 : 1; return; }            // (the caller knows which)
    const s = o.zone === "legL" ? 1 : o.zone === "legR" ? -1 : 0;
    if (s) P.side = rd.style === "leg" ? -s : s;
  }
  // on his seat with his back on something, dead ("wall") or hurt and awake ("hurt"): not lying
  function sat(style) { return style === "wall" || style === "hurt"; }
  // a wall (or a shut door, a locker) this close behind the line he falls along
  function wallBehind(px, pz, py, hx, hz) {
    for (let t = 0.28; t <= 1.12; t += 0.28) if (blockedAt(px + hx * t, pz + hz * t, py, 0.20)) return true;
    return false;
  }
  // the round's line across him: it turns the shoulders it went through, and
  // jolts the part it went into (MP.limpKick)
  function roundKick(ch, g, o, dx, dz, E) {
    const M = MP();
    if (!M || !M.limpKick || !(E > 0)) return;
    const ya = g.rotation.y || 0, c = Math.cos(ya), s = Math.sin(ya);
    const fx = dx * c - dz * s, fz = dx * s + dz * c;        // the round in his frame (+x his left, +z his front)
    let tw = 0;
    if (o.point && o.point.x != null) {
      const rx = (o.point.x - g.position.x) * c - (o.point.z - g.position.z) * s;
      const rz = (o.point.x - g.position.x) * s + (o.point.z - g.position.z) * c;
      tw = rz * fx - rx * fz;                                 // (r x F).y: the yaw it puts in the trunk
    }
    const k = Math.min(2.2, E);
    const z = o.zone || "torso";
    const part = z === "armL" ? "la" : z === "armR" ? "ra" : z === "legL" ? "rl" : z === "legR" ? "ll" : z === "head" ? "head" : "core";
    M.limpKick(ch, part, fx >= 0 ? 1 : -1, 0.35 + 0.45 * k, fz, tw * 10 * k);
  }

  /* KILLED: city/ragdoll.js has him from the first instant. He goes down on his own legs for as long as they last,
     and is limp after that. false: too far, too small, one too many for this machine, or he was not on his feet; the
     keyed collapse (start) is for him. o = start()'s own. */
  const _dieDir = { x: 0, y: 0, z: 0 }, _die = { zone: "", point: null, dir: _dieDir, imp: 6, how: 0 };
  function dies(a, o) {
    const ch = rigOf(a), g = grpOf(a);
    if (!CBZ.ragdollDie || !a || !a.dead || !ch || !g || o.landed || o.alreadyLying || a.inCar || a._npcAttached || a._propSeat || a._propLie || ch.lying || ch.sitting) return false;
    if (a._bf && a._bf.on && (a._bf.asleep || a._bf.t > a._bf.fallT)) return false;
    let dx = o.dirX || 0, dz = o.dirZ || 0;
    if (!dx && !dz && o.fromX != null) { dx = g.position.x - o.fromX; dz = g.position.z - o.fromZ; }
    _dieDir.x = dx; _dieDir.z = dz;
    const c = o.cause || "", gun = o.cal > 0 || !!o.wkey, d = o.dist != null ? o.dist : 9;
    _die.zone = /bled|chok|froz|starv|thirst|asphyx/.test(c) || o.style === "fold" ? "bled" : /stab|knife|slash/.test(c) ? "stab" : o.style === "drop" ? "head"
      : o.zone === "head" ? "head" : o.zone === "legL" || o.zone === "legR" ? "leg" : o.zone === "armL" || o.zone === "armR" ? "arm" : gun || o.point || c ? "" : "limp";      // (nobody says of what: he goes limp where he is)
    _die.point = o.point && o.point.x != null ? o.point : null;
    _die.imp = o.wkey === "shotgun" ? (d < 5 ? 13 : d < 14 ? 11 : 7) : gun ? Math.min(16, 6.2 * (o.cal > 0 ? o.cal : 1)) : 4;
    return !!CBZ.ragdollDie(a, _die);
  }

  const _pl = {};
  /* ---- ONTO THE FLOOR, IN THE RIG: the keyed collapse picked for this
     body and this hit, keeping a fall it is already in. Every game's rig,
     the player's too (systems/capture.js floors yours through it). */
  function floorRig(ch, P, o, dead, rd, seed) {
    const M = MP();
    const cur = ch.fall;
    const lying = cur && (cur.variant === "back" || cur.variant === "face");
    if (cur && cur.on && cur.phase !== "getup" && cur.phase !== "" && !lying) {
      // DOWN ON A KNEE (a leg shot, the liver) AND NOW DEAD OR FLOORED: he
      // does not kneel forever. From the knee he goes on over, the fall
      // picked up past its standing buckle, since his legs have already gone.
      M.startFall(ch, { variant: P.variant, side: P.side, ko: dead || o.ko !== false, hold: true, rate: rd.rate, seed });
      ch.fall.t = 0.2;
      return "knee";
    }
    if (cur && cur.on && cur.phase !== "getup" && cur.phase !== "") {
      // ALREADY GOING DOWN (the blow that killed him was a knockdown, or a
      // second round found a falling man): keep that fall. Restarting it would
      // blend the collapse from wherever he is, i.e. stand a lying man back up
      // to the first beat. Only its ending changes: the dead stay down.
      if (dead) { cur.ko = true; cur.hold = true; }
      return "kept";
    }
    // A SINK STILL ON THE MODEL (prone, a chair, a crouch: character.js _seatSunk) is the fall's from here. Its refund went on
    // letting it out under the fall, which adds its own height to what it finds: a man hit as he lay prone ended eighty
    // centimetres in the air, flat, over the others
    if (ch._seatSunk && ch.model) { ch._mMy = ch.model.position.y; ch._mMz = ch.model.position.z; ch._seatSunk = 0; }
    M.startFall(ch, { variant: P.variant, side: P.side, ko: dead || o.ko !== false, hold: dead || o.hold !== false,
      dur: o.dur, style: rd.style, rate: rd.rate, seed });
    return "new";
  }
  /* A BODY THAT ARRIVES FROM THE AIR (thrown, blasted, off a bonnet) is on the
     floor already: straight to the last beat of the collapse (key time). Both
     doors in here ask it. The player's (floorOnly) did not, so whatever threw
     you and left you alive laid you down, stood you up on your knees and
     dropped you a second time. */
  function onTheFloor(fl, P, rd) { fl.t = Math.max(0, MP().fallTimes(P.variant, rd.style).fall - 0.12); }
  let _lyH = null, _lyL = null, _lyR = null;
  function start(a, o) {
    o = o || {};
    const ch = rigOf(a), g = grpOf(a), M = MP();
    if (!ch || !g || !ch.parts || !M || !M.startFall) return null;
    const pos = g.position;
    // ALREADY LYING ON A TOWEL / BED / LOUNGER (moves_posture lie):
    // Keep the body flat right where it lies instead of snapping upright to
    // play a standing collapse! Convert its feet-origin + roll=90deg posture
    // seamlessly into bodyfall's hips-origin lieBack pose at phase="down".
    const bed = a._propBed || (a._pz && a._pz.spot && a._pz.spot.lieY != null ? a._pz.spot : null);
    const unrolling = !!(a._pz && a._pz.seq && a._pz.seq.names[a._pz.seq.i] === "unroll");
    const wasLying = !!(o.alreadyLying || a._propLie || unrolling || (ch && ch.lying) || CBZ.bodyTipped(g));
    if (wasLying) {
      let px = pos.x, pz = pos.z, ux = -Math.cos(g.rotation.y || 0), uz = Math.sin(g.rotation.y || 0);
      const THREE = typeof window !== "undefined" ? window.THREE : null;
      if (THREE && ch.head && ch.parts.ll && ch.parts.rl) {
        if (!_lyH) { _lyH = new THREE.Vector3(); _lyL = new THREE.Vector3(); _lyR = new THREE.Vector3(); }
        rigWorld(g);
        ch.head.getWorldPosition(_lyH);
        ch.parts.ll.getWorldPosition(_lyL);
        ch.parts.rl.getWorldPosition(_lyR);
        px = (_lyL.x + _lyR.x) * 0.5;
        pz = (_lyL.z + _lyR.z) * 0.5;
        const dhx = _lyH.x - px, dhz = _lyH.z - pz, dhl = Math.hypot(dhx, dhz);
        if (dhl > 0.15) { ux = dhx / dhl; uz = dhz / dhl; }
      } else {
        const hs = (ch.hipY > 0 ? ch.hipY : 0.95) * ((g.userData && g.userData.humanScale) || 1);
        px = pos.x + ux * hs;
        pz = pos.z + uz * hs;
      }
      // Release furniture / posture lock cleanly without standing the body up
      if (CBZ.moves && CBZ.moves.releaseToFall) CBZ.moves.releaseToFall(a);
      if (CBZ.propSeatRelease) CBZ.propSeatRelease(a);
      a._propLie = false;
      ch.lying = null; ch.sitting = false; ch.seatRef = null; ch.seatBlend = null; ch.postureSink = null;
      ch._seatSunk = 0; ch._mMy = 0; ch._mMz = 0; ch._mMx = 0; ch._mMr = 0;
      if (ch.model) { ch.model.position.set(0, 0, 0); ch.model.rotation.set(0, 0, 0); }

      let dx = o.dirX, dz = o.dirZ;
      if (!(Number.isFinite(dx) && Number.isFinite(dz)) || (dx === 0 && dz === 0)) {
        if (o.fromX != null && o.fromZ != null) { dx = px - o.fromX; dz = pz - o.fromZ; }
        else { dx = 0; dz = 0; }
      }
      const dl = Math.hypot(dx, dz);
      if (dl > 1e-6) { dx /= dl; dz /= dl; }
      const seed = a._deathSeed != null ? a._deathSeed : (a._deathSeed = seedAt(pos));
      const rd = readRound(o, 0, seed);
      const dead = !!(o.dead || a.dead);
      const yawNew = Math.atan2(-ux, -uz);          // lieBack puts head along (-sin yaw, -cos yaw) = (ux, uz)
      const gyBase = floorAt(px, pz, (pos.y || 0) + 0.6);
      const bedTop = (bed && bed.top != null && bed.top > gyBase + 0.10)
        ? { top: bed.top, x: bed.x, z: bed.z, r: Math.max(1.2, (bed.len || 2.0) * 0.65) }
        : null;
      const towelTop = (!bedTop && bed && bed.kind === "towel" && bed.top != null)
        ? { top: bed.top - 0.008, x: bed.x, z: bed.z, r: Math.max(1.0, (bed.len || 1.8) * 0.62) }
        : null;
      const pyNew = bedTop ? Math.max(gyBase, bedTop.top) : (towelTop ? Math.max(gyBase, towelTop.top) : gyBase);

      pos.x = px; pos.y = pyNew; pos.z = pz;
      if (a.pos && a.pos !== pos) { a.pos.x = px; a.pos.y = pyNew; a.pos.z = pz; }
      if (g.rotation.order !== "YXZ") g.rotation.order = "YXZ";
      g.rotation.set(0, yawNew, 0);
      ch.punchT = 0; ch.kickT = 0;

      const T = M.fallTimes("back", "", 1).fall;
      M.startFall(ch, { variant: "back", side: 1, ko: dead || o.ko !== false, hold: dead || o.hold !== false, dur: o.dur, style: "", rate: 1, seed });
      const fl = ch.fall;
      fl.dead = dead;
      fl.t = T;
      fl.phase = "down";
      fl.snap = true;
      roundKick(ch, g, o, dx, dz, Math.max(0.75, rd.E || 0.9));
      M.react(ch, 0.001, false, ch.low || {});
      if (CBZ.human && CBZ.human.clampNeck) CBZ.human.clampNeck(ch.neck);
      if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
      if (CBZ.charAnkleSolve) CBZ.charAnkleSolve(ch, 0.001, false);

      const R = a._bf = a._bf || {};
      R.on = true; R.asleep = false; R.up = false; R.dead = dead;
      R.variant = "back"; R.side = 1; R.style = "";
      R.yaw0 = yawNew; R.drift = 0; R.hx = ux; R.hz = uz;
      R.vx = dx * 0.18; R.vz = dz * 0.18;
      R.t = T; R.still = 0; R.fallT = T;
      R.tx0 = 0; R.tz0 = 0; R.seed = seed;
      R.bedTop = bedTop;
      R.towelTop = towelTop;
      R.corpseLift = 0; R._corpseT = 0;
      return R;
    }

    // what carries him: the round/blow along its line, plus his own motion
    let dx = o.dirX, dz = o.dirZ;
    if (!(Number.isFinite(dx) && Number.isFinite(dz)) || (dx === 0 && dz === 0)) {
      if (o.fromX != null && o.fromZ != null) { dx = pos.x - o.fromX; dz = pos.z - o.fromZ; }
      else { dx = 0; dz = 0; }
    }
    const dl = Math.hypot(dx, dz);
    if (dl > 1e-6) { dx /= dl; dz /= dl; }
    const f = o.force != null ? Math.max(0, +o.force || 0) : 4;
    const seed = a._deathSeed != null ? a._deathSeed : (a._deathSeed = seedAt(pos));
    const mv = moverVel(a, o);
    const runSp = Math.hypot(mv[0], mv[1]);
    const rd = readRound(o, runSp, seed);
    // the round's share of the root speed (readRound: by its energy); a blow
    // with no round behind it keeps the force scale; his own run dominates
    // when he has one
    const shove = rd.shove >= 0 ? rd.shove : Math.min(2.2, 0.06 * f);
    const mvk = rd.style === "fold" && o.cause === "bled out" ? 0 : 0.85;
    let vx = dx * shove + mv[0] * mvk, vz = dz * shove + mv[1] * mvk;
    const vs = Math.hypot(vx, vz);
    if (vs > MAX_SLIDE) { vx *= MAX_SLIDE / vs; vz *= MAX_SLIDE / vs; }
    // the direction the fall goes is the momentum's, or the blow's when he is still
    let ux = vx, uz = vz;
    if (Math.hypot(ux, uz) < 0.05) { ux = dx; uz = dz; }
    const yaw0 = g.rotation.y || 0;
    let P = plan(yaw0, ux, uz, _pl);
    if (o.variant && runSp < 1.5) {
      // on his knees and then his face, or down on his seat and back, whatever the push
      P.variant = o.variant === "face" ? "face" : "back"; P.drift = 0;
      const k = P.variant === "face" ? 1 : -1;
      P.hx = Math.sin(yaw0) * k; P.hz = Math.cos(yaw0) * k;
    }
    legSide(o, P, rd);
    const py = pos.y || 0;
    // A WALL A STEP BEHIND HIM: he goes back into it and slides down it, and
    // sits dead against it. Never lying through it, never bent 30 degrees off
    // the round to dodge it.
    if (P.variant === "back" && runSp < 2.2 && CBZ.collide && wallBehind(pos.x, pos.z, py, -Math.sin(yaw0), -Math.cos(yaw0))) {
      if (rd.style !== "hurt") rd.style = "wall";
      rd.rate = Math.min(rd.rate, 1.1);
      P.drift = 0; P.hx = -Math.sin(yaw0); P.hz = -Math.cos(yaw0);
      const sp = Math.max(0.9, Math.hypot(vx, vz));
      vx = P.hx * sp; vz = P.hz * sp;                       // into the wall: the mover stops him on it
    }
    // the walls bend the lie when the natural one is blocked: the same way
    // over (never back toward what hit him), turned as far as the drift
    // allows either side. Nothing clear? Keep the natural fall: he goes down
    // against the wall and the ends resolve out of it on the floor (tick).
    const ends0 = P.variant === "face" ? [HEAD_FACE, FEET_FACE] : [HEAD_BACK, FEET_BACK];
    if (!sat(rd.style) && CBZ.collide && !lieClear(pos.x, pos.z, py, P.hx, P.hz, ends0[0], ends0[1])) {
      const base = Math.atan2(P.hx, P.hz) - P.drift;       // the undrifted head direction
      const DR = [FALL_DRIFT, -FALL_DRIFT, FALL_DRIFT * 0.5, -FALL_DRIFT * 0.5];
      for (let i = 0; i < DR.length; i++) {
        const ha = base + DR[i], hx = Math.sin(ha), hz = Math.cos(ha);
        if (lieClear(pos.x, pos.z, py, hx, hz, ends0[0], ends0[1])) { P.drift = DR[i]; P.hx = hx; P.hz = hz; break; }
      }
    }
    // a strike pose, a reaction, a footstep: the fall owns the body now
    ch.punchT = 0; ch.kickT = 0;
    const dead = !!(o.dead || a.dead);
    const how = floorRig(ch, P, o, dead, rd, seed);
    if (how === "kept") {
      const cur = ch.fall;
      P.variant = cur.variant === "face" ? "face" : "back";
      P.side = cur.side;
      P.drift = 0;
      const ya = g.rotation.y || 0, hs = P.variant === "face" ? 1 : -1;
      P.hx = Math.sin(ya) * hs; P.hz = Math.cos(ya) * hs;
      rd.style = cur.style || ""; rd.rate = cur.rate || 1;
    }
    const fl = ch.fall;
    fl.dead = dead;
    if (o.landed) onTheFloor(fl, P, rd);
    if (g.rotation.order !== "YXZ") g.rotation.order = "YXZ";
    // the round goes into the part it found, and turns the shoulders
    if (rd.round && how !== "kept") roundKick(ch, g, o, dx, dz, rd.E);
    const R = a._bf = a._bf || {};
    R.on = true; R.asleep = false; R.up = false; R.dead = dead;
    R.variant = P.variant; R.side = P.side; R.style = rd.style;
    R.yaw0 = yaw0; R.drift = P.drift; R.hx = P.hx; R.hz = P.hz;
    R.vx = vx; R.vz = vz;
    R.fallT = M.fallTimes(P.variant, rd.style, rd.rate).fall;   // seconds, on this death's clock
    R.t = how === "kept" && fl.phase === "down" ? R.fallT : 0; R.still = 0;      // (he was lying there already: only now he is dead)
    R.tx0 = g.rotation.x || 0; R.tz0 = g.rotation.z || 0;   // any tumble it arrives with eases out
    R.seed = seed;
    R.sea = null;
    R.edge = o.landed || how === "kept" || sat(rd.style) ? 0 : 1;          // (is there a floor where he is going to lie? asked once, in tick)
    R.bedTop = null;
    R.towelTop = null;
    R._tuckL = 0; R._tuckR = 0; ch._armTuck = null;
    R.corpseLift = 0; R._corpseT = 0;
    return R;
  }
  /* A RIG ONTO THE FLOOR WITHOUT THE ROOT (the player: physics.js owns his
     root; the fall and the limp are the rig's). o = start()'s, dirX/dirZ the
     way he is carried. Returns ch.fall. */
  function floorOnly(ch, o) {
    o = o || {};
    const M = MP();
    if (!ch || !ch.parts || !ch.group || !M || !M.startFall) return null;
    const g = ch.group, yaw = g.rotation.y || 0;
    let dx = o.dirX || 0, dz = o.dirZ || 0;
    if (!(dx || dz)) { dx = -Math.sin(yaw); dz = -Math.cos(yaw); }
    const seed = seedAt(g.position);
    const rd = readRound(o, o.runSp || 0, seed);
    const P = plan(yaw, dx, dz, _pl);
    legSide(o, P, rd);
    if (P.variant === "back" && !rd.style && MP().blowFall) { const b = MP().blowFall(ch); if (b) { rd.style = b.style; P.side = b.side; } }      // (a fist put you down)
    const dead = !!o.dead;
    // a living rig laid down via floorOnly should not default to hold=true unless
    // explicitly requested (a caller that wants to pin the player sets hold:true)
    const fo = (dead || o.hold !== undefined) ? o : Object.assign({}, o, { hold: false });
    const how = floorRig(ch, P, fo, dead, rd, seed);
    if (ch.fall) { ch.fall.dead = dead; if (how !== "kept") ch.fall.uw = null; }
    if (o.landed && ch.fall && how !== "kept") onTheFloor(ch.fall, P, rd);
    // the fall owns the body: no roll left over from anything before it
    g.rotation.x = 0; g.rotation.z = 0;
    if (rd.round && how !== "kept") roundKick(ch, g, o, dx, dz, rd.E);
    if (ch === CBZ.playerChar && !dead) mindStep(CBZ.player, ch, dx * 0.6, dz * 0.6, o.landed || how === "kept");
    return ch.fall;
  }

  /* YOUR FALL IS KEPT AS TICK KEEPS EVERYBODY'S: out of the walls and on the floor, every frame of it, from the end of
     your animChar (entities/character.js). The controller did half of it in one branch, the other half in another and
     neither while you got up: knocked down with your back to a wall you lay two thirds of a metre inside it, and
     out cold your hand went fourteen centimetres into the ground. */
  function mine(ch, dt) {
    const f = ch.fall, M = MP(), g = ch.group, pos = CBZ.player && CBZ.player.pos;
    if (!f || !f.on || !pos || !g || ch.verbHold || CBZ.player._ragOn || (f.phase === "getup" && M && M.standing(ch))) return;
    const seated = sat(f.style) && f.phase !== "getup", R = f.uw || (f.uw = {});
    if (CBZ.collide || CBZ.sweepCircle) unwall(ch, g, pos, dt, R, seated);
    CBZ.fallFloorFit(ch, g, seated ? 0 : null, dt);
  }

  function lieEnds(R) {
    return R.variant === "face" ? [HEAD_FACE, FEET_FACE] : [HEAD_BACK, FEET_BACK];
  }

  /* The corpse's own sprawl (seeded, so two men dropped by one burst do not
     land as twins) and every jolt of a round are the LIMP SPRINGS now
     (entities/meleeposes.js limp): the sprawl is where each limb's spring
     comes to rest, a round is a kick to the springs of the part it struck,
     and the limbs trail, flop, overshoot and settle on their own. */
  // Face down the knees are a touch bent and the feet point away (CBZ.fallFloorFit lifts the toes out of the floor).
  const PRONE_KNEE = 0.03;
  function groundFit(ch, R, w) {
    if (R.variant !== "face" || !(w > 0)) return;
    const L = ch.low || {};
    if (L.ll) L.ll.rotation.x = Math.max(0, L.ll.rotation.x) + PRONE_KNEE * w;
    if (L.rl) L.rl.rotation.x = Math.max(0, L.rl.rotation.x) + PRONE_KNEE * w;
  }

  const _e = { x: 0, y: 0, z: 0 };
  const _uwA = { x: 0, z: 0 }, _uwB = { x: 0, z: 0 };
  const _uwSw = { hit: false, t: 1, x: 0, z: 0, nx: 0, nz: 0, c: null };
  const NPT = 21, PX = new Float32Array(NPT), PY = new Float32Array(NPT), PZ = new Float32Array(NPT);
  const JOINT_REACH2 = 2.6 * 2.6;   // root to any joint, ground plane (a 2 m man lying flat is ~1.1 m)
  // 0:head, 1:leftHand, 2:rightHand, 3:leftElbow, 4:rightElbow, 5:leftKnee, 6:rightKnee,
  // 7:leftFoot, 8:rightFoot, 9:leftShoulder, 10:rightShoulder, 11:neck, 12:leftHip, 13:rightHip,
  // 14:midShoulders, 15:midTorso, 16:midPelvis, 17:midThighL, 18:midThighR, 19:midShinL, 20:midShinR
  // Mid-segment points close every gap so poles, hydrants, bench legs & car
  // corners can NEVER slice through a corpse's chest or legs!
  const PR = [0.28, 0.14, 0.14, 0.13, 0.13, 0.14, 0.14, 0.17, 0.17, 0.18, 0.18, 0.22, 0.19, 0.19,
    0.22, 0.22, 0.21, 0.14, 0.14, 0.13, 0.13];
  // Core spine/torso/legs move the root; arm extremities fold inward when pinched
  // in a narrow doorway instead of shoving the whole torso back and forth.
  const CORE_IDX = [0, 11, 14, 15, 16, 9, 10, 12, 13, 17, 18, 5, 6, 19, 20, 7, 8];
  const LEG_IDX = [17, 18, 5, 6, 19, 20, 7, 8];                 // (sat with his back on a wall: only his legs have another to be got out of)
  const ARM_L_IDX = [1, 3], ARM_R_IDX = [2, 4];
  let _V = null;

  // Test one joint point (qx, qy, qz) against all walls/buildings/doors/cars at floor level:
  //   1) Swept circle from anchor (ax, az) -> (qx, qz) catches THIN building walls
  //      and partitions even when the head/foot landed completely on the far side!
  //      Projects ONLY along the outward wall normal (nx, nz) so grazing a doorway
  //      jamb NEVER snaps the body tangentially along its spine length.
  //   2) Position push-out CBZ.collide catches grazing / side-on contacts (incl. parked cars).
  // Writes required pull-out vector into out { dx, dz }; returns true if hit.
  const _ptRes = { dx: 0, dz: 0 };
  const _uwSw2 = { hit: false, t: 1, x: 0, z: 0, nx: 0, nz: 0, c: null };
  function jointWallPush(ax, az, qx, qy, qz, r, baseY) {
    _ptRes.dx = 0; _ptRes.dz = 0;
    const bandLo = Math.min(baseY + 0.08, qy - 0.06);
    const bandHi = Math.max(baseY + 0.72, qy + 0.28);
    if (CBZ.sweepCircle) {
      const sdx = qx - ax, sdz = qz - az;
      if (sdx * sdx + sdz * sdz > 1e-4) {
        _uwA.x = ax; _uwA.z = az; _uwB.x = qx; _uwB.z = qz;
        if (CBZ.sweepCircle(_uwA, _uwB, r, bandLo, bandHi, _uwSw, _carColO)) {
          const nx = _uwSw.nx, nz = _uwSw.nz;
          if (nx * nx + nz * nz > 0.25) {
            if (_uwSw.t > 1e-4) {
              // Clean hit from outside: exact perpendicular depth past the wall face
              const pen = (_uwSw.x - qx) * nx + (_uwSw.z - qz) * nz;
              if (pen > 1e-4) {
                _ptRes.dx = nx * pen;
                _ptRes.dz = nz * pen;
                return true;
              }
            } else {
              // Anchor was already within radius r of the wall (t == 0): re-sweep
              // from just outside that wall along +n so we get the exact face plane
              // instead of snapping tangentially back to the anchor.
              _uwA.x = ax + nx * (r + 0.06);
              _uwA.z = az + nz * (r + 0.06);
              if (CBZ.sweepCircle(_uwA, _uwB, r, bandLo, bandHi, _uwSw2, _carColO) &&
                  _uwSw2.t > 1e-4 && (_uwSw2.nx * nx + _uwSw2.nz * nz) > 0.5) {
                const pen = (_uwSw2.x - qx) * _uwSw2.nx + (_uwSw2.z - qz) * _uwSw2.nz;
                if (pen > 1e-4) {
                  _ptRes.dx = _uwSw2.nx * pen;
                  _ptRes.dz = _uwSw2.nz * pen;
                  return true;
                }
              }
              // Narrow doorway fallback (re-sweep grazed opposite jamb): compute exact
              // exit distance out the +(nx, nz) side of the hit AABB, or fall through to collide.
              const hc = _uwSw.c;
              if (hc && !hc.yaw) {
                let pen = 0;
                if (nx > 0.7) pen = (hc.maxX + r + 0.01) - qx;
                else if (nx < -0.7) pen = qx - (hc.minX - r - 0.01);
                else if (nz > 0.7) pen = (hc.maxZ + r + 0.01) - qz;
                else if (nz < -0.7) pen = qz - (hc.minZ - r - 0.01);
                if (pen > 1e-4) {
                  _ptRes.dx = nx * pen;
                  _ptRes.dz = nz * pen;
                  return true;
                }
              }
            }
          }
        }
      }
    }
    if (CBZ.collide) {
      _e.x = qx; _e.y = qy; _e.z = qz;
      CBZ.collide(_e, r, bandLo, bandHi, _carColO);
      const dx = _e.x - qx, dz = _e.z - qz;
      if (dx * dx + dz * dz > 1e-8) {
        _ptRes.dx = dx; _ptRes.dz = dz;
        return true;
      }
    }
    return false;
  }

  // Fold a lying/falling arm cleanly toward the torso when a doorway jamb or
  // wall blocks the outstretched arm (prevents two-jamb doorway flickering).
  function applyArmTuck(ch, side, amt) {
    if (!(amt > 0.01) || !ch || !ch.parts) return;
    const up = side === "L" ? ch.parts.la : ch.parts.ra;
    const lo = ch.low && (side === "L" ? ch.low.la : ch.low.ra);
    const sgn = side === "L" ? 1 : -1;
    (ch._armTuck || (ch._armTuck = { L: 0, R: 0 }))[side] = amt;             // (the limp pass rolls a tucked arm no further open)
    // Pull abduction (rotation.z) back flush against the ribs and bend the elbow across the torso
    if (up) up.rotation.z *= (1 - 0.85 * amt);
    if (lo) {
      lo.rotation.x = lo.rotation.x * (1 - 0.6 * amt) - 1.15 * amt;
      lo.rotation.z = lo.rotation.z * (1 - 0.6 * amt) - sgn * 0.45 * amt;
    }
  }

  function unwall(ch, g, pos, dt, R, seated) {
    unwall.touched = false; unwall.arms = 0;
    const THREE = window.THREE;
    if (!THREE || (!CBZ.collide && !CBZ.sweepCircle)) return false;
    const V = _V || (_V = new THREE.Vector3());
    const baseY = pos.y || 0;
    const ox0 = pos.x, oz0 = pos.z;
    // nothing solid within a body's length of him: nothing to be got out of
    if (CBZ.solidNear && !(R && (R._tuckL > 0.01 || R._tuckR > 0.01)) && !CBZ.solidNear(pos.x, baseY + 0.4, pos.z, 1.7, 1.4)) return false;

    const CORE = seated ? LEG_IDX : CORE_IDX;
    // 0) Keep the root/hips clear of solid walls & parked cars first so anchor -> extremity sweeps
    //    always originate on the valid side of every thin wall.
    if (CBZ.collide && !seated) {
      _e.x = pos.x; _e.y = baseY; _e.z = pos.z;
      CBZ.collide(_e, 0.24, baseY + 0.08, baseY + 0.72, _carColO);
      if (Math.abs(_e.x - pos.x) + Math.abs(_e.z - pos.z) > 1e-4) {
        pos.x = _e.x; pos.z = _e.z;
        if (g.position !== pos) { g.position.x = pos.x; g.position.z = pos.z; }
      }
    }

    // Re-apply any persistent doorway arm-tuck BEFORE sampling joint positions
    if (R) {
      if (R._tuckL > 0.01) applyArmTuck(ch, "L", R._tuckL);
      if (R._tuckR > 0.01) applyArmTuck(ch, "R", R._tuckR);
    }

    rigWorld(g);
    const P = ch.parts, L = ch.low || {}, S = ch.sockets || {};
    const src = [ch.head, S.leftHand, S.rightHand, L.la, L.ra, L.ll, L.rl,
      P.ll && P.ll.userData && P.ll.userData.cap, P.rl && P.rl.userData && P.rl.userData.cap, P.la, P.ra, ch.neck, P.ll, P.rl];
    let n = 0;
    for (let i = 0; i < 14; i++) {
      const o = src[i];
      if (!o || !o.matrixWorld) { PY[i] = NaN; continue; }
      V.setFromMatrixPosition(o.matrixWorld);
      if ((V.x - pos.x) * (V.x - pos.x) + (V.z - pos.z) * (V.z - pos.z) > JOINT_REACH2) { PY[i] = NaN; continue; }
      PX[i] = V.x; PY[i] = V.y; PZ[i] = V.z; n++;
    }
    // Synthesize mid-segment points (chest, sternum, pelvis, mid-thighs, mid-shins)
    const setMid = (dst, a, b) => {
      if (PY[a] === PY[a] && PY[b] === PY[b]) {
        PX[dst] = (PX[a] + PX[b]) * 0.5; PY[dst] = (PY[a] + PY[b]) * 0.5; PZ[dst] = (PZ[a] + PZ[b]) * 0.5;
      } else PY[dst] = NaN;
    };
    setMid(14, 9, 10);   // mid-shoulders
    setMid(16, 12, 13);  // mid-pelvis
    setMid(15, 14, 16);  // mid-torso / sternum
    setMid(17, 12, 5);   // left mid-thigh
    setMid(18, 13, 6);   // right mid-thigh
    setMid(19, 5, 7);    // left mid-shin
    setMid(20, 6, 8);    // right mid-shin
    if (!n) return false;

    // Anchor: mid-pelvis if valid, otherwise root pos
    let ancX = pos.x, ancZ = pos.z;
    if (PY[16] === PY[16]) {
      ancX = PX[16]; ancZ = PZ[16];
    }
    // Ensure anchor itself is clear of walls & cars so sweeps never start inside a collider
    if (CBZ.collide) {
      _e.x = ancX; _e.y = baseY; _e.z = ancZ;
      CBZ.collide(_e, 0.20, baseY + 0.08, baseY + 0.72, _carColO);
      ancX = _e.x; ancZ = _e.z;
    }

    /* 1) OUT OF THE WALLS, head to feet. Each place on him that is in one says how far he must go; what they ask is a
       lower and an upper bound on each axis, kept over the passes. Between two walls that both want him elsewhere he
       is put half way, and there both ask the same of him and he stays: he used to be pushed clear of one, then of
       the other, and lay in a corridor for good going three centimetres to and fro every frame, dead and twitching. */
    let sx = 0, sz = 0, loX = -9, hiX = 9, loZ = -9, hiZ = 9;
    for (let pass = 0; pass < 3; pass++) {
      let any = false;
      for (let k = 0; k < CORE.length; k++) {
        const i = CORE[k];
        if (PY[i] !== PY[i]) continue;
        if (!jointWallPush(ancX + sx, ancZ + sz, PX[i] + sx, PY[i], PZ[i] + sz, PR[i], baseY)) continue;
        any = true;
        const dx = _ptRes.dx, dz = _ptRes.dz;
        if (dx > 1e-4) loX = Math.max(loX, sx + dx); else if (dx < -1e-4) hiX = Math.min(hiX, sx + dx);
        if (dz > 1e-4) loZ = Math.max(loZ, sz + dz); else if (dz < -1e-4) hiZ = Math.min(hiZ, sz + dz);
      }
      if (!any) break;
      const nx = loX > hiX ? (loX + hiX) * 0.5 : Math.min(hiX, Math.max(loX, 0)), nz = loZ > hiZ ? (loZ + hiZ) * 0.5 : Math.min(hiZ, Math.max(loZ, 0));
      if ((nx - sx) * (nx - sx) + (nz - sz) * (nz - sz) < 1e-8) break;
      sx = nx; sz = nz;
    }
    const pinchedX = loX > hiX + 0.02, pinchedZ = loZ > hiZ + 0.02;
    // (and no faster than a man is shoved: half a metre in one frame, out of a doorway he had fallen across, was a jump)
    if (R && dt > 0) { const l = Math.hypot(sx, sz), most = 4 * Math.min(0.05, dt); if (l > most) { sx *= most / l; sz *= most / l; } }

    // 2) If spine is pinched crossways across a doorway (head hitting jamb A, feet hitting jamb B),
    //    gently pivot the body's yaw toward the doorway's open axis so it aligns naturally through
    //    the opening instead of jamming or flickering.
    if (R && (pinchedX || pinchedZ) && dt > 0 && PY[0] === PY[0] && (PY[7] === PY[7] || PY[8] === PY[8])) {
      const fx = PY[7] === PY[7] ? PX[7] : PX[8];
      const fz = PY[7] === PY[7] ? PZ[7] : PZ[8];
      const spX = PX[0] - fx, spZ = PZ[0] - fz;
      // Pinched along X -> doorway runs along Z (align spine toward ±Z); pinched along Z -> align toward ±X
      const wantX = pinchedX && !pinchedZ ? 0 : (spX >= 0 ? 1 : -1);
      const wantZ = pinchedX && !pinchedZ ? (spZ >= 0 ? 1 : -1) : 0;
      if (wantX || wantZ) {
        const curA = Math.atan2(spX, spZ);
        const wantA = Math.atan2(wantX, wantZ);
        const diff = wrap(wantA - curA);
        if (Math.abs(diff) > 0.06) {
          const step = Math.sign(diff) * Math.min(Math.abs(diff), 3.0 * Math.min(0.05, dt));
          R.yaw0 += step;
          g.rotation.y += step;
        }
      }
    }

    // 3) Check outstretched arms: if an arm hits a doorway jamb / wall, tuck that arm cleanly
    //    against the body (and only translate the root slightly if it doesn't pinch the core).
    let armHitL = false, armHitR = false;
    // (a seated man's arms rest against the wall behind him; only one beside him folds them in)
    const ya = g.rotation.y || 0, side = () => !seated || Math.abs(_ptRes.dx * Math.cos(ya) - _ptRes.dz * Math.sin(ya)) > Math.abs(_ptRes.dx * Math.sin(ya) + _ptRes.dz * Math.cos(ya));
    for (let k = 0; k < ARM_L_IDX.length; k++) {
      const i = ARM_L_IDX[k];
      if (PY[i] === PY[i] && jointWallPush(ancX + sx, ancZ + sz, PX[i] + sx, PY[i], PZ[i] + sz, PR[i], baseY) && side()) {
        armHitL = true; break;
      }
    }
    for (let k = 0; k < ARM_R_IDX.length; k++) {
      const i = ARM_R_IDX[k];
      if (PY[i] === PY[i] && jointWallPush(ancX + sx, ancZ + sz, PX[i] + sx, PY[i], PZ[i] + sz, PR[i], baseY) && side()) {
        armHitR = true; break;
      }
    }
    if (armHitL) {
      const amt = R ? (R._tuckL = Math.min(1, (R._tuckL || 0) + 0.45)) : 0.85;
      applyArmTuck(ch, "L", amt);
    }
    if (armHitR) {
      const amt = R ? (R._tuckR = Math.min(1, (R._tuckR || 0) + 0.45)) : 0.85;
      applyArmTuck(ch, "R", amt);
    }

    // 4) Apply root translation cleanly via swept check so bodyNet (order 99.97)
    //    never disagrees with unwall or snaps the body back into the doorway.
    if (sx * sx + sz * sz > 1e-8) {
      if (CBZ.sweepCircle) {
        _uwA.x = pos.x; _uwA.z = pos.z; _uwB.x = pos.x + sx; _uwB.z = pos.z + sz;
        if (CBZ.sweepCircle(_uwA, _uwB, 0.22, baseY + 0.08, baseY + 0.72, _uwSw, _carColO)) {
          pos.x = _uwSw.x; pos.z = _uwSw.z;
        } else {
          pos.x += sx; pos.z += sz;
        }
      } else {
        pos.x += sx; pos.z += sz;
      }
      if (CBZ.collide) {
        _e.x = pos.x; _e.y = baseY; _e.z = pos.z;
        CBZ.collide(_e, 0.22, baseY + 0.08, baseY + 0.72, _carColO);
        pos.x = _e.x; pos.z = _e.z;
      }
      if (g.position !== pos) { g.position.x = pos.x; g.position.z = pos.z; }
    }
    const moved = (pos.x - ox0) * (pos.x - ox0) + (pos.z - oz0) * (pos.z - oz0) > 1e-6;
    if (moved || armHitL || armHitR) rigWorld(g);
    unwall.touched = moved; unwall.arms = (armHitL ? 1 : 0) + (armHitR ? 2 : 0);      // (which arm a wall has folded in: whoever does not ask again folds it himself, CBZ.bodyFall.tuck)
    return moved;
  }

  /* ---- CORPSE-VS-CORPSE 3D MESH-CAPSULE SEPARATION & STACKING ---------------
     Dead bodies use their real 13 posed capsules (CBZ.bodyParts) so two corpses
     never overlap/clip through each other:
       1. First slide horizontally clear along the floor (clamped against walls &
          parked cars so separation never shoves a body into a wall or vehicle).
       2. If blocked by a wall/corner or dropped directly on top of another body,
          lift cleanly onto the lower corpse's capsule surface (corpseLift) so
          bodies pile/stack naturally on top of each other instead of merging! */
  const _ucNear = [];
  const _ucOv = { depth: 0, i: -1, j: -1, nx: 0, ny: 1, nz: 0, s: 0, qx: 0, qy: 0, qz: 0, rb: 0, rr: 0 };
  function uncorpse(a, ch, g, pos, dt, R) {
    const BP = CBZ.bodyParts;
    if (!BP || !BP.corpsesNear || !BP.capsuleOverlap) return false;
    const near = BP.corpsesNear(pos.x, pos.z, 2.4, a, _ucNear);
    if (!near.length) {
      if (R && R.corpseLift > 0) {
        R.corpseLift = Math.max(0, R.corpseLift - 2.4 * (dt || 0.016));
      }
      return false;
    }
    const baseY = pos.y || 0;
    let anyMoved = false, wantLift = 0;
    rigWorld(g);
    for (let pass = 0; pass < 2; pass++) {
      let passMoved = false;
      for (let i = 0; i < near.length; i++) {
        const o = near[i];
        if (!o || o === a) continue;
        const och = rigOf(o);
        if (!och) continue;
        if (!BP.capsuleOverlap(ch, och, 3, 0, _ucOv) || _ucOv.depth <= 0.008) continue;
        const op = o.pos || (o.group && o.group.position);
        // Horizontal push normal away from overlapping capsule
        let nx = _ucOv.nx, nz = _ucOv.nz, nh = Math.hypot(nx, nz);
        if (nh < 0.25) {
          if (op) { nx = pos.x - op.x; nz = pos.z - op.z; nh = Math.hypot(nx, nz); }
          if (nh < 1e-3) {
            const ang = (R && R.seed != null ? R.seed : 0.7) + i * 2.1;
            nx = Math.cos(ang); nz = Math.sin(ang); nh = 1;
          }
        }
        nx /= nh; nz /= nh;
        const push = Math.min(0.16, _ucOv.depth * 0.75 + 0.01);
        const ox0 = pos.x, oz0 = pos.z;
        // Share a bit of horizontal give with an unpinned free neighbor corpse
        const oFree = !!(o._bf && o._bf.on && !(o._phys && o._phys.heldBy) && !(CBZ.ragdollPinned && CBZ.ragdollPinned(o)));
        const myShare = oFree && !o._bf.asleep ? 0.55 : (oFree ? 0.75 : 1.0);
        const wantX = nx * push * myShare, wantZ = nz * push * myShare;
        if (CBZ.sweepCircle) {
          _uwA.x = pos.x; _uwA.z = pos.z; _uwB.x = pos.x + wantX; _uwB.z = pos.z + wantZ;
          if (CBZ.sweepCircle(_uwA, _uwB, 0.24, baseY + 0.06, baseY + 0.72, _uwSw, _carColO)) {
            pos.x = _uwSw.x; pos.z = _uwSw.z;
          } else {
            pos.x += wantX; pos.z += wantZ;
          }
        } else {
          pos.x += wantX; pos.z += wantZ;
        }
        if (CBZ.collide) {
          _e.x = pos.x; _e.y = baseY; _e.z = pos.z;
          CBZ.collide(_e, 0.24, baseY + 0.06, baseY + 0.72, _carColO);
          pos.x = _e.x; pos.z = _e.z;
        }
        const got = Math.hypot(pos.x - ox0, pos.z - oz0);
        if (got > 1e-4) {
          if (g.position !== pos) { g.position.x = pos.x; g.position.z = pos.z; }
          if (BP.invalidateParts) BP.invalidateParts(ch);
          passMoved = true; anyMoved = true;
        }
        // Gently nudge the other corpse away too if it's free to slide
        if (oFree && myShare < 1 && op) {
          const oWantX = -nx * push * (1 - myShare), oWantZ = -nz * push * (1 - myShare);
          const ox1 = op.x, oz1 = op.z;
          op.x += oWantX; op.z += oWantZ;
          if (CBZ.collide) {
            _e.x = op.x; _e.y = op.y || 0; _e.z = op.z;
            CBZ.collide(_e, 0.24, (op.y || 0) + 0.06, (op.y || 0) + 0.72, _carColO);
            op.x = _e.x; op.z = _e.z;
          }
          if (Math.hypot(op.x - ox1, op.z - oz1) > 0.008) {
            if (o.group && o.group.position !== op) { o.group.position.x = op.x; o.group.position.z = op.z; }
            if (o.group) o.group.updateMatrixWorld(true);
            if (BP.invalidateParts) BP.invalidateParts(och);
            if (o._bf && o._bf.asleep) { o._bf.asleep = false; o._bf.still = 0; }
          }
        }
        // Wall-pinned or directly piled on top: stack vertically onto the lower
        // corpse's real capsule surface so the meshes NEVER overlap!
        if (got < push * myShare * 0.45 && _ucOv.depth > 0.025) {
          const topY = BP.corpseTopAt ? BP.corpseTopAt(pos.x, pos.z, 0.16, a, baseY) : -1e9;
          const gyBase = floorAt(pos.x, pos.z, baseY + 0.5);
          if (topY > gyBase + 0.04) {
            const lift = Math.min(0.65, Math.max(0, topY - gyBase + 0.02));
            if (lift > wantLift) wantLift = lift;
          }
        }
      }
      if (!passMoved) break;
      rigWorld(g);
    }
    if (R) {
      if (wantLift > 0) {
        const nextL = Math.max(R.corpseLift || 0, wantLift);
        if (Math.abs(nextL - (R.corpseLift || 0)) > 0.004) anyMoved = true;
        R.corpseLift = nextL;
        R._corpseT = 0.5;
      } else if (R.corpseLift > 0) {
        const topY = BP.corpseTopAt ? BP.corpseTopAt(pos.x, pos.z, 0.16, a, baseY) : -1e9;
        const gyBase = floorAt(pos.x, pos.z, baseY + 0.5);
        const holdLift = topY > gyBase + 0.04 ? Math.min(0.65, topY - gyBase + 0.02) : 0;
        if (holdLift < R.corpseLift) R.corpseLift = Math.max(holdLift, R.corpseLift - 1.8 * (dt || 0.016));
      }
    }
    if (anyMoved) rigWorld(g);
    return anyMoved;
  }
  // THE LIE OF THE LAND under somebody stretched out at (x, z), floor gy, facing ya: how
  // far his root tips (x) and rolls (z) to lie along it
  const _ls = { x: 0, z: 0 };
  function lieSlope(x, z, gy, ya, variant) {
    const face = variant === "face", head = face ? HEAD_FACE : HEAD_BACK, feet = face ? FEET_FACE : FEET_BACK, s = Math.sin(ya), c = Math.cos(ya), hx = face ? s : -s, hz = face ? c : -c;
    let fh = floorAt(x + hx * head, z + hz * head, gy + 0.6);
    let ff = floorAt(x - hx * feet, z - hz * feet, gy + 0.6);
    // On upper floors (e.g. Oval Office), a probe just past a wall or stair lip
    // can drop to grade y=0; ignore vertical cliff drops > 1.0 m so the body
    // never flips tilt wildly in a doorway or against an interior wall.
    if (Math.abs(fh - gy) > 1.0) fh = gy;
    if (Math.abs(ff - gy) > 1.0) ff = gy;
    let rise = Math.atan2(fh - ff, head + feet);     // + = head end higher
    if (rise > SLOPE_MAX) rise = SLOPE_MAX; else if (rise < -SLOPE_MAX) rise = -SLOPE_MAX;
    // rotation.x > 0 raises the rig's -z end (the back-lying head); the
    // face-down head is at +z, so it takes the other sign
    _ls.x = face ? -rise : rise;
    const rx = c, rz = -s;                                 // his right, world
    let fr = floorAt(x + rx * 0.3, z + rz * 0.3, gy + 0.6);
    let fL = floorAt(x - rx * 0.3, z - rz * 0.3, gy + 0.6);
    if (Math.abs(fr - gy) > 1.0) fr = gy;
    if (Math.abs(fL - gy) > 1.0) fL = gy;
    let roll = Math.atan2(fr - fL, 0.6);
    if (roll > SLOPE_MAX) roll = SLOPE_MAX; else if (roll < -SLOPE_MAX) roll = -SLOPE_MAX;
    _ls.z = roll;
    return _ls;
  }
  /* OVER A STAIR OR AN EDGE the lie the keys end in has no floor under it: he
     lay out along the air above the steps like a plank. His knees have gone
     and he is tipping; from there the body solver has him (city/ragdoll.js)
     and he goes down the steps. No solver, no place in it, or a wall there:
     he falls the keyed way as before. */
  const EDGE = 0.22;             // the ground rises or drops this much per metre from his hips (a stair is 0.6)
  // (k: how far through the fall he is. True: the solver has him; false: he falls the
  // keyed way; null: ask again. Where the steps RISE behind him he is taken at once:
  // half way down the keys had him sitting inside them, and out he came like a cork)
  const TAKE_UP = 0.08, TAKE = 0.52, TAKE_BACK = 0.36;       // (on his back he is laid out by the half of it)
  /* DEAD IN THE WATER he does not go down on his knees: there is nothing under him (floorAt says 0 all over the sea,
     half a metre above it, and that is where he lay). The solver floats him from the stroke he was in. */
  function atSea(p) {
    if (!CBZ.waterSubmergence || !CBZ.citySeaBedDepth || !(CBZ.waterSubmergence(p.x, p.y - 0.6, p.z) > 0) || !(CBZ.citySeaBedDepth(p.x, p.z) > 0.9)) return false;
    return !(CBZ.builtTopAt && CBZ.builtTopAt(p.x, p.z, p.y + 0.3) > p.y - 0.6);
  }
  function overEdge(a, ch, g, R, k) {
    if (!CBZ.ragdollTake) return false;
    const e = lieEnds(R), p = g.position, gy = p.y, hx = R.hx, hz = R.hz;
    const dh = floorAt(p.x + hx * e[0], p.z + hz * e[0], gy + 0.6) - gy, df = floorAt(p.x - hx * e[1], p.z - hz * e[1], gy + 0.6) - gy;
    const at = R.variant === "face" ? TAKE : TAKE_BACK;
    if (Math.abs(dh) < EDGE * e[0] && Math.abs(df) < EDGE * e[1]) return k < at ? null : false;
    if (k < at && !(dh > EDGE * e[0])) return null;
    if (CBZ.collide && !lieClear(p.x, p.z, gy, hx, hz, e[0], e[1])) return false;
    const down = dh < -EDGE * e[0], tip = down ? 3.6 : 1.8, go = down ? 2.0 : 0.7;    // (head first down the steps he has a long way to go)
    const vel = { vx: R.vx + hx * go, vy: down ? -1.0 : -1.4, vz: R.vz + hz * go, wx: hz * tip, wz: -hx * tip };
    return a === CBZ.player || a.isPlayer ? !!(CBZ.playerThrow && CBZ.playerThrow(vel)) : CBZ.ragdollTake(a, vel);
  }
  /* ..AND WHOEVER GOES DOWN WITHOUT start(): a man punched out, floored, tackled
     (verbs_strike.js knockdown: the rig's own fall, his root stays his), and you
     (floorOnly). Nobody asked the floor for them: they lay level in the air over
     the steps, held up by their hips. The same question at the same moment. */
  const MIND = [];
  function mindStep(a, ch, vx, vz, landed) {
    const f = ch && ch.fall; if (!f || !f.on || (f.variant !== "back" && f.variant !== "face")) return;
    for (const m of MIND) if (m.ch === ch) { m.f = f; m.asked = !!landed; return; }
    MIND.push({ a, ch, f, asked: !!landed, tilt: 0, x: 0, z: 0, vx: vx || 0, vz: vz || 0 });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(24.4, function (dt) {
    for (let i = MIND.length - 1; i >= 0; i--) {
      const m = MIND[i], f = m.ch.fall, g = m.ch.group, M = MP();
      if (!f || f !== m.f || !f.on || !g || !g.parent || !M || a_dead(m.a) || (m.a._bf && m.a._bf.on) || m.a._ragSlot != null || (m.a === CBZ.player && m.a._ragOn)) {
        if (m.tilt && g && !(m.a._bf && m.a._bf.on) && m.a._ragSlot == null && !(m.a === CBZ.player && m.a._ragOn)) { g.rotation.x = 0; g.rotation.z = 0; }
        MIND.splice(i, 1); continue;
      }
      const yaw = g.rotation.y || 0, k = f.phase === "fall" ? f.t / M.fallTimes(f.variant, f.style || "").fall : 1;
      // (nobody took him, or he has been put down here: he lies along the steps, not level over them)
      const lies = f.phase === "getup" ? Math.max(0, 1 - (f.gt || 0) / 0.8) : Math.max(0, Math.min(1, (k - 0.5) / 0.5)), p = g.position;
      if (lies > 0 && !f.riding) {
        const S = lieSlope(p.x, p.z, p.y, yaw, f.variant), q = m.asked && !m.tilt ? 1 : 1 - Math.exp(-12 * (dt || 0.016));
        if (S.x || S.z || m.tilt) { if (g.rotation.order !== "YXZ") g.rotation.order = "YXZ"; m.x += (S.x * lies - m.x) * q; m.z += (S.z * lies - m.z) * q; g.rotation.x = m.x; g.rotation.z = m.z; m.tilt = 1; }
      } else if (m.tilt) { g.rotation.x = m.x *= 0.8; g.rotation.z = m.z *= 0.8; }
      if (m.asked || k < TAKE_UP) continue;
      const s = f.variant === "face" ? 1 : -1;
      if (overEdge(m.a, m.ch, g, { variant: f.variant, hx: Math.sin(yaw) * s, hz: Math.cos(yaw) * s, vx: m.vx, vz: m.vz }, k) != null) m.asked = true;
    }
  });
  const a_dead = (a) => !!(a && (a.dead || (a.isPlayer && CBZ.player && CBZ.player.dead)));
  function tick(a, dt) {
    const R = a && a._bf;
    if (!R || !R.on) return false;
    const ch = rigOf(a), g = grpOf(a), M = MP();
    if (!ch || !g || !M) { R.on = false; return false; }
    if (R.asleep) return true;                     // frozen where it lies: nothing writes
    if (R.resume) {
      // somebody else had the body (a carry, a drag) and put it down: it
      // lies where and how it was left, and settles from there
      R.resume = false;
      R.yaw0 = g.rotation.y || 0; R.drift = 0;
      R.tx0 = g.rotation.x || 0; R.tz0 = g.rotation.z || 0;
      R.t = Math.max(R.t, R.fallT); R.still = 0;
    }
    dt = Math.min(0.05, Math.max(0, dt || 0));
    R.t += dt;
    const pos = g.position;
    const fall = ch.fall;
    if (R.sea == null) {
      R.sea = !!R.dead && atSea(pos);
      const vel = R.sea && { vx: R.vx, vy: 0, vz: R.vz };
      if (vel && (a === CBZ.player || a.isPlayer ? CBZ.playerThrow && CBZ.playerThrow(vel) : CBZ.ragdollTake && CBZ.ragdollTake(a, vel))) return true;
    }
    if (R.edge === 1 && R.t > R.fallT * TAKE_UP) { const q = overEdge(a, ch, g, R, R.t / R.fallT); if (q != null) R.edge = 2; if (q) return true; }
    // ---- the pose: the rig's keyed collapse (animChar is skipped for a body
    //      this owns, so we run the pose layer ourselves) ----
    /* THE LAST BEAT OF A GET-UP blends into his own standing pose, so his own
       pose runs under it. (Without it that beat blended into itself: he stayed
       in a crouch for a third of a second and was then upright in one frame,
       knees through 65 degrees.) */
    const upright = !R.dead && !!CBZ.animChar && M.standing(ch);
    if (upright) {
      if (!R.up) { R.up = true; if (CBZ.gait) CBZ.gait.reset(ch); if (ch._gv) ch._gv.w = 0; ch._gFeetNow = true; }   // stands on the feet he rose on, not where he last walked
      CBZ.animChar(ch, 0, dt);
    }
    else M.react(ch, dt, false, ch.low || {});
    const down = !fall || !fall.on || fall.phase === "down";
    const jolting = !!(M.limpBusy && M.limpBusy(ch));
    if (fall && fall.on) {
      groundFit(ch, R, fall.phase === "down" ? 1
        : fall.phase === "fall" ? Math.max(0, Math.min(1, (R.t / Math.max(0.2, R.fallT) - 0.6) / 0.4))
        : fall.phase === "getup" ? Math.max(0, 1 - (fall.gt || 0) / 0.3) : 0);
    }
    // the pose is written outright every frame here: hold its neck to the range
    if (CBZ.human && CBZ.human.clampNeck) CBZ.human.clampNeck(ch.neck);
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    // the FEET (entities/character.js ANKLE SOLVE): animChar is skipped for a
    // body this owns, so solve them here off the pose just written: slack and
    // pointing away on the back, instep to the floor face down, flat again
    // through the get-up. Frozen with the rest of the body once asleep.
    if (CBZ.charAnkleSolve && !upright) CBZ.charAnkleSolve(ch, dt, false);
    // ---- the turn: eased through the collapse, about the hips' vertical ----
    const k = Math.min(1, R.t / Math.max(0.2, R.fallT * 0.85));
    const ek = k * k * (3 - 2 * k);
    g.rotation.y = R.yaw0 + R.drift * ek;
    // ---- the root carries the momentum ----
    const onFloor = R.t >= R.fallT * 0.6;
    const sp = Math.hypot(R.vx, R.vz);
    if (sp > 1e-3) {
      const dec = (onFloor ? G_SLIDE_FLOOR : G_SLIDE_FALL) * dt;
      const ns = Math.max(0, sp - dec);
      R.vx *= ns / sp; R.vz *= ns / sp;
      // THE ONE MOVER (systems/bodymove.js): the skid stops on the wall or
      // the shut door it runs into and slides along it (a swept move: no
      // substep count to get wrong), and the wall takes the normal part of
      // the velocity
      _bfO.height = onFloor ? 0.5 : 1.6;
      if (CBZ.bodyMove) {
        const sw = CBZ.bodyMove(pos, R.vx * dt, 0, R.vz * dt, _bfO);
        if (sw.hit || sw.pushed) { const vn = R.vx * sw.nx + R.vz * sw.nz; if (vn < 0) { R.vx -= vn * sw.nx; R.vz -= vn * sw.nz; } }
      } else { pos.x += R.vx * dt; pos.z += R.vz * dt; }
    }
    // ---- the ground under the hips, and the lie across the slope / step ----
    let gy = floorAt(pos.x, pos.z, pos.y + 0.5);
    if (R.bedTop && Math.hypot(pos.x - R.bedTop.x, pos.z - R.bedTop.z) <= R.bedTop.r) {
      gy = Math.max(gy, R.bedTop.top);
    } else if (R.towelTop && Math.hypot(pos.x - R.towelTop.x, pos.z - R.towelTop.z) <= R.towelTop.r) {
      gy = Math.max(gy, R.towelTop.top);
    }
    if (R.sea) { if (R.sea === true) R.sea = pos.y - 1e-3; gy = R.sea + ((CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(pos.x, pos.z) : -0.48) - 0.12 - R.sea) * ek; }      // (too far off for the solver: he comes up as he goes over)
    pos.y = gy + (R.corpseLift || 0);
    if (a.pos && a.pos !== pos) { a.pos.x = pos.x; a.pos.y = pos.y; a.pos.z = pos.z; }
    const ends = lieEnds(R);
    const ya = g.rotation.y, s = Math.sin(ya), c = Math.cos(ya);
    const hsg = R.variant === "face" ? 1 : -1;               // head along +forward (face) or -forward (back)
    const hx = s * hsg, hz = c * hsg;
    let tx = 0, tz = 0;
    const kd = fall && fall.phase === "getup" ? Math.max(0, 1 - (fall.gt || 0) / 0.8)
      : down ? 1 : Math.min(1, k * 1.2);
    // (getting up he sits no more: his back comes off the wall, and his arms stay on his side of it)
    const seated = sat(R.style) && !(fall && fall.phase === "getup");
    // sat against a wall he sits on the floor: nothing to lie along
    if (kd > 0.3 && !seated) {
      lieSlope(pos.x, pos.z, gy, ya, R.variant); tx = _ls.x * kd; tz = _ls.z * kd;
    }
    // any tumble the body arrived with (a throw) eases out as it settles
    const ta = Math.min(1, R.t / 0.18);
    g.rotation.x = R.tx0 * (1 - ta) + tx * ta;
    g.rotation.z = R.tz0 * (1 - ta) + tz * ta;
    // ---- out of walls, parked cars & other corpses: swept from hips to every
    //      joint + mid-segment against solid building/interior/door/car colliders,
    //      plus 13-capsule mesh separation & stacking against nearby corpses. ----
    let uwMoved = false;
    // (not one who sits with his back ON the wall: it held him a quarter of a metre off it, leaning on air)
    if (CBZ.collide || CBZ.sweepCircle) {
      uwMoved = !!unwall(ch, g, pos, dt, R, seated);
      if (a.pos && a.pos !== pos) { a.pos.x = pos.x; a.pos.y = pos.y; a.pos.z = pos.z; }
    }
    if (R.t >= R.fallT * 0.45 && CBZ.bodyParts && CBZ.bodyParts.corpsesNear) {
      const ucMoved = !!uncorpse(a, ch, g, pos, dt, R);
      if (ucMoved) {
        uwMoved = true;
        // Re-check walls/cars right after corpse separation so we never push into a wall
        if (CBZ.collide || CBZ.sweepCircle) unwall(ch, g, pos, dt, R, seated);
        pos.y = floorAt(pos.x, pos.z, pos.y + 0.5) + (R.corpseLift || 0);
        if (a.pos && a.pos !== pos) { a.pos.x = pos.x; a.pos.y = pos.y; a.pos.z = pos.z; }
      }
    }
    if (ch._ease && !upright) CBZ.rigEaseStep(ch, g, dt);
    // (sat against a wall, his back is on the wall: only the limbs)
    { const kk = Math.min(1, R.t / Math.max(0.2, R.fallT)), up = fall && fall.phase === "getup" ? M.landed(ch) : 1;
      CBZ.fallFloorFit(ch, g, seated ? 0 : up * Math.max(0, Math.min(1, (kk - 0.62) / 0.38)), dt); }
    // ---- sleep: on the floor, not sliding, the collapse played out ----
    const settlingWall = uwMoved && R.t < R.fallT + 2.8;
    const still = down && !jolting && !settlingWall && !(ch._ease && (ch._ease.t > 0 || !ch._ease.stay)) && Math.hypot(R.vx, R.vz) < 0.05;
    R.still = still ? R.still + dt : 0;
    if (R.still > (CBZ.rigEyePx && CBZ.rigEyePx(ch) < FIT_EYE ? SETTLE_FAR : SETTLE_T) && fall && fall.phase === "down" && (R.dead || fall.hold)) R.asleep = true;
    if (!fall || !fall.on) {                         // a living man finished his get-up
      dropFit(ch);
      R.on = false;
      g.rotation.x = 0; g.rotation.z = 0;
      return false;
    }
    return true;
  }
  // a holder (carry, drag, a jaw) let go: settle from where it was left
  function resume(a) {
    const R = a && a._bf;
    if (!R || !R.on) return false;
    R.resume = true; R.asleep = false;
    return true;
  }

  function getUp(a) {
    const R = a && a._bf, ch = rigOf(a), M = MP();
    if (!R || !R.on || R.dead || !ch || !M) return false;
    R.asleep = false;
    return M.getUp(ch);
  }
  /* ---- A SETTLED BODY TAKES ANOTHER HIT. It used to be a root velocity of
     0.05 * force against a 9 m/s^2 floor skid: a pistol round (force ~5)
     moved a corpse 3 MILLIMETRES and nothing else happened, so shooting a
     body in any game but the city (whose verlet slots re-kick) read as
     shooting a picture of one. Now the round does what it does to a body:
       - a shove along its line that you can see (a pistol ~5 cm, a close
         shotgun ~20 cm), sliding against the walls like the fall's own;
       - a JOLT in the part it struck: a kick to that part's limp springs
         (entities/meleeposes.js), so the limb flicks along the round and
         swings back past where it lay and settles; a head hit turns the head
         over, a trunk hit shudders the shoulders and both arms;
     and the body settles and sleeps again once the springs are still.
     `point` (world {x,y,z}, optional) picks the part; no point = the core. */
  function nearestPart(ch, point) {
    const THREE = window.THREE;
    if (!point || !THREE || !ch.parts) return "core";
    const V = _V || (_V = new THREE.Vector3());
    const P = ch.parts, L = ch.low || {}, S = ch.sockets || {};
    const cand = [["la", L.la || P.la], ["ra", L.ra || P.ra], ["ll", L.ll || P.ll], ["rl", L.rl || P.rl],
      ["la", S.leftHand], ["ra", S.rightHand], ["head", ch.head], ["head", ch.neck], ["core", ch.body]];
    let best = "core", bd = 1e9;
    for (let i = 0; i < cand.length; i++) {
      const o = cand[i][1];
      if (!o || !o.getWorldPosition) continue;
      o.getWorldPosition(V);
      const d = (V.x - point.x) * (V.x - point.x) + (V.y - point.y) * (V.y - point.y) + (V.z - point.z) * (V.z - point.z);
      if (d < bd) { bd = d; best = cand[i][0]; }
    }
    return best;
  }
  /* A round into a falling or fallen body (dead, out cold, or a living man
     down on the floor in his own fall): it never restarts the fall or stands
     him up, it moves what it hit. A body with no muscle in it takes it in
     the limp springs (the part flicks along the round and swings back); a
     conscious man on the floor turns off it and covers (MP.groundHit). */
  function poke(a, dirX, dirZ, f, point) {
    const l = Math.hypot(dirX || 0, dirZ || 0);
    if (!(l > 1e-6)) return false;
    const R = a && a._bf;
    const ch = rigOf(a), g = grpOf(a), M = MP();
    const F = Math.max(0, f || 4);
    if (!R || !R.on) {
      const fl = ch && ch.fall;
      if (!fl || !fl.on || !g || !M) return false;
      const ya = g.rotation.y || 0;
      const lx = (dirX / l) * Math.cos(ya) - (dirZ / l) * Math.sin(ya);
      if (fl.ko && M.limpKick) {
        const fz = (dirX / l) * Math.sin(ya) + (dirZ / l) * Math.cos(ya);
        M.limpKick(ch, nearestPart(ch, point), lx >= 0 ? 1 : -1, Math.min(1.6, 0.1 + 0.06 * F), fz, 0);
      } else if (M.groundHit && fl.phase === "down") M.groundHit(ch, lx, Math.min(1.2, 0.3 + 0.05 * F));
      return true;
    }
    // v^2 / (2 * G_SLIDE_FLOOR): 0.18 * 5 = 0.9 m/s slides ~4.5 cm
    const imp = Math.min(1.8, 0.18 * F);
    R.vx += dirX / l * imp; R.vz += dirZ / l * imp;
    // the jolt: the springs of the part it struck, along the round
    if (ch && g && M && M.limpKick) {
      const ya = g.rotation.y || 0, c = Math.cos(ya), s = Math.sin(ya);
      const lx = (dirX / l) * c - (dirZ / l) * s, fz = (dirX / l) * s + (dirZ / l) * c;
      M.limpKick(ch, nearestPart(ch, point), lx >= 0 ? 1 : -1, Math.min(1.6, 0.1 + 0.06 * F), fz, 0);
    }
    R.asleep = false; R.still = 0;
    if (ch._ease) ch._ease.stay = false;                     // (hit where he lies, his arms are loose again)
    return true;
  }
  function clear(a) {
    if (!a || !a._bf) return;
    a._bf.on = false; a._bf.asleep = false;
    const ch = rigOf(a);
    dropFit(ch);
    if (ch && ch.fall && ch.fall.on) {
      ch.fall.on = false; ch.fall.phase = ""; ch.fall.dead = false;
      // the collapse dropped the model inside the group (meleeposes' setModel,
      // delta-tracked on the rig); a revived man stands at full height at once
      const m = ch.model;
      if (m) {
        m.position.y -= ch._mMy || 0; m.position.z -= ch._mMz || 0; m.position.x -= ch._mMx || 0;
        m.rotation.y -= ch._mMr || 0;
      }
      ch._mMy = ch._mMz = ch._mMx = ch._mMr = 0;
    }
  }

  /* ---- A KO THAT CAME WITHOUT A FALL (a taser, a baton, a knockout the
     prison movers are told about only through `a.ko`) goes down in the rig
     too, instead of the movers' side roll about the feet. The movers call
     koFall every KO frame (idempotent) and koRise the frame the KO runs
     out, which starts the rig's own get-up and holds the KO open until it
     has played, so the brain does not walk a man who is still on his knees. */
  CBZ.koFall = function (a) {
    const ch = rigOf(a), M = MP();
    if (!a || a.dead || !ch || !ch.parts || !M || !M.startFall) return false;
    if (a._koRising || (ch.fall && ch.fall.on)) return false;
    const g = grpOf(a), ph = a._phys;
    let variant = "back", side = 1;
    if (g && ph && (ph.fdx || ph.fdz)) {
      const P = plan(g.rotation.y || 0, ph.fdx, ph.fdz, _pl);
      variant = P.variant; side = P.side;
    } else if (a._deathSeed != null) side = Math.sin(a._deathSeed * 3.3) >= 0 ? 1 : -1;
    M.startFall(ch, { variant, side, ko: true, hold: true });
    a._koFall = true;
    return true;
  };
  CBZ.koRise = function (a) {
    const ch = rigOf(a), M = MP();
    if (!a) return false;
    if (a._koRising) { a._koRising = false; return false; }
    if (!a._koFall) return false;
    a._koFall = false;
    if (a.dead || !ch || !M || !ch.fall || !ch.fall.on) return false;
    M.getUp(ch);
    a._koRising = true;
    a.ko = M.fallTimes(ch.fall.variant).getup + 0.05;
    return true;
  };

  /* ============================================================
     THE CORPSE LAW (owner 2026-09-28: "when you shoot someone, they just
     DISAPPEAR. There's no physics.") One rule every game's corpse cull asks:
       · a body is NEVER removed while it could be on screen,
       · NEVER within NEAR (60 m) of the player,
       · otherwise only when the game is over its CAP (oldest first) or the
         body is older than AGE (10 minutes).
     CBZ.corpseLaw.hidden(pos)          off screen AND far from the player
     CBZ.corpseLaw.mayRemove(a, over)   the whole rule for one body
   ============================================================ */
  const LAW = { CAP: 48, AGE: 600, NEAR: 60 };
  let _fr = null, _pm = null, _sp = null;
  function onScreen(x, y, z) {
    const cam = CBZ.camera, THREE = window.THREE;
    if (!cam || !THREE || !cam.projectionMatrix) return true;       // cannot tell: assume seen
    if (!_fr) { _fr = new THREE.Frustum(); _pm = new THREE.Matrix4(); _sp = new THREE.Sphere(); }
    cam.updateMatrixWorld();
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _fr.setFromProjectionMatrix(_pm);
    _sp.center.set(x, (y || 0) + 0.5, z); _sp.radius = 1.4;           // a lying body, padded
    return _fr.intersectsSphere(_sp);
  }
  function hidden(pos) {
    if (!pos) return false;
    const P = CBZ.player && CBZ.player.pos;
    if (P) { const dx = pos.x - P.x, dz = pos.z - P.z; if (dx * dx + dz * dz < LAW.NEAR * LAW.NEAR) return false; }
    const C = CBZ.camera && CBZ.camera.position;
    if (C) { const dx = pos.x - C.x, dz = pos.z - C.z; if (dx * dx + dz * dz < LAW.NEAR * LAW.NEAR) return false; }
    return !onScreen(pos.x, pos.y, pos.z);
  }
  CBZ.corpseLaw = {
    LAW, hidden, onScreen,
    mayRemove(a, overCap) {
      if (!a || !a.pos) return false;
      if (!(overCap || (a.deadT || 0) > LAW.AGE)) return false;
      return hidden(a.pos);
    },
  };

  /* ============================================================
     THE CORPSE KEEPER: a body a game would otherwise take away with the man
     (a gun-game bot who respawns, a pooled rig reused) is DETACHED into a
     record of its own here, left where it fell, finished by the collapse,
     and removed only under the corpse law.
       CBZ.corpses.keep(rig, opts) -> record   rig: { char, group }  opts.tag
       CBZ.corpses.clear(tag)                  a match / mode ends: all of them
       CBZ.corpses.list
   ============================================================ */
  const KEPT = [];
  function disposeRig(g) {
    if (g.parent) g.parent.remove(g);
    g.traverse(function (o) {
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) { /* shared */ } }
      const m = o.material;
      if (m) {
        if (Array.isArray(m)) { for (let i = 0; i < m.length; i++) if (m[i] && !m[i]._shared && m[i].dispose) try { m[i].dispose(); } catch (e) { /* shared */ } }
        else if (!m._shared && m.dispose) { try { m.dispose(); } catch (e) { /* shared */ } }
      }
    });
  }
  const OFF_HIM = ["_severedKeys", "_decapped", "_cuts", "_bk"];
  function keep(src, opts) {
    opts = opts || {};
    const ch = rigOf(src), g = grpOf(src);
    if (!ch || !g) return null;
    const r = {
      char: ch, group: g, pos: g.position, dead: true, deadT: src.deadT || 0, _corpse: true,
      _bf: src._bf || null, _deathSeed: src._deathSeed, tag: opts.tag || "", name: src.name,
    };
    src._bf = null;
    for (const k of OFF_HIM) if (src[k] != null) { r[k] = src[k]; src[k] = null; }      // (what he lost, he lost with this body)
    // not started yet (a body that died out of reach of the fall): start it here
    if (!(CBZ.ragdollGive && CBZ.ragdollGive(src, r)) && (!r._bf || !r._bf.on)) start(r, { dirX: opts.dirX, dirZ: opts.dirZ, force: opts.force || 0, dead: true, hold: true });
    KEPT.push(r);
    return r;
  }
  function clearKept(tag) {
    for (let i = KEPT.length - 1; i >= 0; i--) {
      const r = KEPT[i];
      if (tag != null && r.tag !== tag) continue;
      KEPT.splice(i, 1);
      disposeRig(r.group);
    }
  }
  CBZ.corpses = { keep, clear: clearKept, list: KEPT };
  if (CBZ.onUpdate) CBZ.onUpdate(24.5, function (dt) {
    if (!KEPT.length) return;
    let oldest = -1, oAge = -1;
    for (let i = 0; i < KEPT.length; i++) {
      const r = KEPT[i];
      r.deadT += dt;
      if (r._bf && r._bf.on && !r._bf.asleep) tick(r, dt);
      if (r.deadT > oAge && hidden(r.pos)) { oAge = r.deadT; oldest = i; }
    }
    if (oldest >= 0 && (KEPT.length > LAW.CAP || oAge > LAW.AGE)) {
      const r = KEPT.splice(oldest, 1)[0];
      disposeRig(r.group);
    }
  });

  /* ============================================================
     CBZ.corpseHit(target, point, dir, force, o) -> bool: A ROUND INTO A BODY,
     IN EVERY GAME. Every gun asks this one question about a dead man it hit:
       - a body in a verlet ragdoll slot (the city, warlord's solver) re-kicks
         there (city/ragdoll.js cityCorpseHit, which also stamps the wound);
       - a body lying in its collapse (this file: prison, survival, gun game,
         warlord, the city's cheap path) takes it as a shove and a jolt
         (poke) and wears the wound (systems/wounds.js).
     And every one of them is another hole that lets out what is in him:
     CBZ.vitals.wound on a dead man opens a wound that drains into the pool
     under it (gore.js).
     dir is the round's travel ({x,z}, y ignored), force on the ragdoll's
     scale (~6 pistol, ~14 shotgun). o = { cal, head, by } (optional).
     False = nothing here could take it.
   ============================================================ */
  function ooze(target, kind, point, o) {
    if (!CBZ.vitals || !target || !target.dead) return;
    try {
      CBZ.vitals.wound(target, { kind, point: point || null, head: !!(o && o.head), cal: o && o.cal, by: (o && o.by) || null });
    } catch (e) { /* vitals off */ }
  }
  CBZ.corpseHit = function (target, point, dir, force, o) {
    if (!target) return false;
    if (!target.group && target.actor) target = target.actor;
    let took = false;
    if (CBZ.cityCorpseHit) { try { took = !!CBZ.cityCorpseHit(target, point, dir, force, o); } catch (e) { /* ragdoll off */ } }
    if (!took) {
      if (!target.dead || !target.group) return false;
      if (target._bf && target._bf.on) {
        const hLen = dir ? Math.hypot(dir.x || 0, dir.z || 0) : 0;
        const tLen = dir ? Math.hypot(dir.x || 0, dir.y || 0, dir.z || 0) : 0;
        const hShare = tLen > 1e-4 ? Math.max(0.2, hLen / tLen) : 1;
        poke(target, dir ? dir.x : 0, dir ? dir.z : 0, Math.max(1, (force || 6) * hShare), point);
      }
      if (CBZ.bodyWound && point && (!o || o.wound !== false)) {
        try {
          CBZ.bodyWound(target, point, {
            dir: dir || null, head: !!(o && o.head), cal: o && o.cal,
            wkey: o && o.wkey, part: o && o.part, exact: !!(o && o.exact),
          });
        } catch (e) { /* wounds off */ }
      }
      took = true;
    }
    if (!o || o.wound !== false) {
      ooze(target, "bullet", point, o);
      if (CBZ.goreCorpseShot) { try { CBZ.goreCorpseShot(target, point, dir, o); } catch (e) { /* gore off */ } }
    }
    return took;
  };

  /* ============================================================
     CBZ.corpseStab(target, point, dir, o) -> bool: A BLADE INTO A BODY.
     The knife does not stop working because he stopped breathing: a small
     push where it went in, a cut on the part it went into (wounds.js blade
     mark), the blood the blade carries out, and another ooze into the pool
     (vitals, gore.js). A fist or a boot into a corpse is CBZ.bodyFall.poke alone:
     no mark. o = { by, force } (optional).
   ============================================================ */
  CBZ.corpseStab = function (target, point, dir, o) {
    if (!target) return false;
    if (!target.group && target.actor) target = target.actor;
    if (!target.dead || !target.group) return false;
    o = o || {};
    const dx = dir ? dir.x || 0 : 0, dz = dir ? dir.z || 0 : 0;
    if (target._bf && target._bf.on) poke(target, dx, dz, o.force != null ? o.force : 1.6, point);
    if (!point) {
      const gp = target.group.position;
      point = { x: gp.x, y: (gp.y || 0) + 0.3, z: gp.z };
    }
    if (CBZ.bodyWound) { try { CBZ.bodyWound(target, point, { melee: "blade", dir: dir || null }); } catch (e) { /* wounds off */ } }
    // what comes out of the cut: the blade comes out wet and loses some of it
    // on the way (gore.js goreBlow); the hole drains into the pool under it
    if (CBZ.goreBlow) { try { CBZ.goreBlow(target, o.by || null, point, { dir: dir || null, dy: 0.3, blade: true, force: 0.5 }); } catch (e) { /* gore off */ } }
    ooze(target, "stab", point, o);
    if (CBZ.goreCorpseShot) { try { CBZ.goreCorpseShot(target, point, dir, Object.assign({ blade: true }, o)); } catch (e) { /* gore off */ } }
    return true;
  };

  /* ============================================================
     DRAGGING HIMSELF. A man down on the floor and awake (the gut gone, both
     legs, the blood: CBZ.vitals' "critical") does not lie there like a
     sleeper waiting for the medic. He gets himself away from the gun:
     face down he reaches out along the floor and pulls himself up to the
     hand, on his back he digs his heels in and shoves himself along, head
     first, in pulls with a rest between (MP's dragPose plays the limbs, this
     moves the root through the one mover). Never toward what shot him, never
     while hands are on him, a few metres and he is spent.
     With somewhere to go (to {x, z}: a doorway, the game says which) he turns
     himself toward it as he pulls, and it takes him as far as that.
     drag(a, dt, from{x,z}?, to{x,z}?) -> true while he is dragging
     ============================================================ */
  const DRAG_CYC = 1.5, DRAG_V = 0.6, DRAG_MAX = 3.5, DRAG_FAR = 13, DRAG_TURN = 0.75;
  const _dgO = { posture: "down", radius: 0.3, feet: 0.05, height: 0.5, cars: false,
    out: { hit: false, nx: 0, nz: 0, c: null, pushed: false, landed: false, y: 0, floor: 0 } };
  function drag(a, dt, from, to) {
    const ch = rigOf(a), g = grpOf(a);
    const f = ch && ch.fall;
    const d = ch ? ch._drag : null;
    const held = !!(CBZ.verbs && typeof CBZ.verbs.held === "function" && CBZ.verbs.held(a));
    const R = a._bf && a._bf.on ? a._bf : null;             // (thrown here: this file still has the floor under him)
    const ok = !!(g && f && f.on && f.phase === "down" && !f.ko && (f.variant === "back" || f.variant === "face") &&
      !a.dead && !a.isPlayer && a._ragSlot == null && !(R && (R.dead || R.held || R.resume)) && !held && !a.cuffed && !(ch && ch.cuffed));
    const tx = to ? to.x - (g ? g.position.x : 0) : 0, tz = to ? to.z - (g ? g.position.z : 0) : 0, td = Math.hypot(tx, tz);
    if (!ok || (d && d.went >= (to ? DRAG_FAR : DRAG_MAX)) || (to && td < 0.9)) { if (d) d.on = false; a._dragT = 0; return false; }
    const D = d || (ch._drag = { on: false, t: 0, went: 0 });
    const hs = f.variant === "face" ? 1 : -1;
    let ya = g.rotation.y || 0;
    const ph = ((D.t + dt) % DRAG_CYC) / DRAG_CYC;
    const pull = ph > 0.45 ? Math.sin((ph - 0.45) / 0.55 * Math.PI) : 0;
    let off = 0;
    if (to) {
      // (his head leads: round toward the door a bit with every pull)
      off = Math.atan2(tx * hs, tz * hs) - ya; off = Math.atan2(Math.sin(off), Math.cos(off));
      const by = Math.max(-DRAG_TURN * pull * dt, Math.min(DRAG_TURN * pull * dt, off));
      ya += by; g.rotation.y = ya; if (R) R.yaw0 += by;
    }
    const hx = Math.sin(ya) * hs, hz = Math.cos(ya) * hs;
    if (!to && !D.on && from && from.x != null) {
      // his head points back at the gun: he lies still rather than crawl to it
      const ax = g.position.x - from.x, az = g.position.z - from.z;
      if (ax * hx + az * hz < -0.2 * Math.hypot(ax, az)) return false;
    }
    D.on = true; D.t += dt; a._dragT = 0.25;
    if (R) { R.asleep = false; R.still = 0; R.vx = R.vz = 0; if (ch._ease) ch._ease.stay = false; }
    const step = DRAG_V * pull * dt * (to ? Math.max(0.15, Math.cos(off)) : 1);
    if (step > 0) {
      if (CBZ.bodyMove) {
        const sw = CBZ.bodyMove(g.position, hx * step, 0, hz * step, _dgO);
        if (sw && sw.hit) D.went = to && td > 1.6 ? D.went + 0.5 * dt : DRAG_FAR;                // up against something: he stops there (or gets along it, for a while)
      } else { g.position.x += hx * step; g.position.z += hz * step; }
      D.went += step;
    }
    return true;
  }

  CBZ.bodyFall = {
    plan, start, dies, tick, getUp, poke, clear, resume, unwall, floorOnly, mine, drag, roundOf, mindStep, tuck: applyArmTuck,
    active(a) { return !!(a && a._bf && a._bf.on); },
    asleep(a) { return !!(a && (a._bf && a._bf.on ? a._bf.asleep : CBZ.ragdollStill && CBZ.ragdollStill(a))); },
    FALL_DRIFT,
  };
})();
