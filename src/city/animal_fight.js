/* ============================================================
   city/animal_fight.js — CBZ.animalFight: TWO ANIMALS MEET, on land.

   Whatever one animal does about another goes through here: a dog and a
   bear, wolves round a moose, a lion on a bison's rump, a pack behind a
   deer, two dogs who do not know each other. systems/predator.js keeps the
   hunt for people and the sea; city/wildlife.js and city/dogs.js ask step()
   first and leave the body alone while it answers true.

   Nothing here knows a species. Weight, body, weapon and pace are read off
   the built animal; weight against weight decides what each of them is:

     big      the heavy one, or the one with horns: keeps its head to them,
              turns, blows, strikes the ground, stands up to look, comes out
              a few metres and stops short, strikes when they are in reach,
              takes one that lies there and shakes it, and goes when it has
              had enough
     harry    the light one: keeps its distance, barks, goes round to where
              the head is not, darts in at the hock, is out again before the
              turn is through. Nerve is spent by blows and near misses
     peer     as heavy as each other: stiff, side on, and then short and loud
     greet    two dogs who find each other all right
     hunt     what eats: creeps, runs, takes a haunch, hangs on, holds the
              throat of one that is down; gives up when its wind is gone
     prey     runs, breaks sideways when teeth are close, kicks

   Most of it ends with one of them leaving. What touches is measured on the
   posed bones: teeth on the hock they went for, a paw where it sweeps. The
   body is moved by its own speed (it cannot stop or turn in one frame), and
   says how it feels through one small record (a._afp) that the two bodies
   read: beast() for wildlife/beast_move.js, canid() for units/kit/canid.js.

     step(a, dt)            true: this animal is about another one now
     engage(a, foe, why)    "hurt" | "prey" | "protect" | "meet"
     hurt(a, by, dmg)       a wound from another animal
     release(a)             whatever else has it now (a shot, a leash)
     look(dt)               who minds whom (wildlife.js tick, once a frame)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const PI = Math.PI, TAU = PI * 2, sin = Math.sin, cos = Math.cos, abs = Math.abs, atan2 = Math.atan2, hypot = Math.hypot, min = Math.min, max = Math.max, rnd = Math.random;
  const B = CBZ.beastKit && CBZ.beastKit.BONE;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function wrap(a) { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; }
  function ss(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function floor(x, z) { return (CBZ.floorAt ? CBZ.floorAt(x, z) : 0) || 0; }
  function fdist(a, b) { return hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z); }

  const ON = [];                 // everybody who is about somebody
  let clock = 0;

  // ================================================================ WHAT AN ANIMAL IS
  // paces (m/s) by the way it goes; how long its wind lasts at that (s)
  const RUN = { horse: 12, cow: 9.5, deer: 11.7, goat: 9.5, cat: 13, bear: 8.6, giraffe: 9, elephant: 5.5, hare: 11.5, pig: 8.6, ape: 7.6 }, WIND = { horse: 20, cow: 22, deer: 12, goat: 24, cat: 6.5, bear: 14, giraffe: 24, elephant: 20, hare: 16, pig: 14, ape: 9 };
  function info(a) {
    const g = a.group, u = g && g.userData; if (!u) return null;
    const rig = u.beast || (u.canid && u.canid.rig) || a.rig; if (!rig || !rig.D || !rig.mesh) return null;
    let I = a._afI; const k = (g.scale.x || 1) * rig.mesh.scale.x;
    if (I && I.rig === rig && I.k === k) return I;
    const D = rig.D, beast = !!u.beast; I = a._afI = { rig: rig, k: k, beast: beast };
    if (beast) {
      const J = D.j; I.W = D.W * k; I.kg = D.kg * k * k * k; I.gait = D.gait;
      I.fore = J[B.n0][0] * k; I.aft = (J[B.pelvis][0] - .16 * D.W) * k; I.r = (D.half || .2 * D.W) * k * .92; I.mouth = D.head.mouth[0] * k; I.my = D.head.mouth[1] * k;
      I.run = RUN[D.gait] || 9; I.wind = WIND[D.gait] || 15;
      const st = CBZ.creatureStyleFor ? CBZ.creatureStyleFor(a.species) : "bite";
      I.arm = D.gait === "bear" || D.gait === "ape" || D.gait === "cat" ? "paw" : st === "gore" || st === "ram" ? "horn" : D.gait === "horse" || D.gait === "deer" || D.gait === "giraffe" ? "hoof" : st === "stomp" ? "horn" : "none";
    } else {
      I.W = D.withers * k; I.kg = D.mass * k * k * k; I.gait = "canid"; I.fore = D.shj.x * k; I.aft = (D.hip.x - .1 * D.withers) * k; I.r = (D.ribW || .19 * D.withers) * k; I.mouth = D.mouth.x * k; I.my = D.mouth.y * k;
      I.run = (D.row.kind === "dog" ? 9.6 : 11.6) * Math.pow(clamp(D.withers / .62, .5, 1.3), .4); I.wind = D.row.kind === "dog" ? 18 : 30; I.arm = "jaw"; I.dog = D.row.kind === "dog"; I.bold = (D.row.fight || {}).bold || .5;
    }
    I.turn = clamp(8.6 * Math.pow(30 / I.kg, .3), 2.3, 9.5); I.acc = clamp(15 * Math.pow(30 / I.kg, .18), 6, 16);
    const sp = a.species || {}; I.danger = I.dog ? .3 : sp.danger || 0; I.bite = sp.bite || (I.dog ? 11 : 10);
    return I;
  }
  const face = function (a) { return a.faceH == null ? a.heading || 0 : a.faceH; };
  // the nearest point of b's back line to (x, z), and how far (x, z) is outside of him
  const N = { x: 0, z: 0, d: 0, u: 0 };
  function outside(b, x, z) {
    const I = info(b), h = face(b), c = cos(h), s = sin(h), u = clamp((x - b.pos.x) * c + (z - b.pos.z) * s, I.aft, I.fore);
    N.u = u; N.x = b.pos.x + c * u; N.z = b.pos.z + s * u; return N.d = hypot(x - N.x, z - N.z) - I.r;
  }
  // between a's chest and b's hide
  function gap(a, b) { const I = info(a), h = face(a); return outside(b, a.pos.x + cos(h) * I.fore, a.pos.z + sin(h) * I.fore) - I.r * .3; }

  // a place on his posed body, in the world: hock rump flank neck throat nose
  const V3 = new window.THREE.Vector3(), PT = [0, 0, 0], OUT = [0, 0, 0], BW = { x: 0, y: 0, z: 0 };
  function spot(b, name, side, out) {
    const I = info(b), rig = I.rig, D = rig.D;
    if (I.beast) {
      const J = D.j, W = D.W, z = side * D.half; let bone = B.pelvis;
      if (name === "hock") { bone = (side < 0 ? B.HL : B.HR)[2]; PT[0] = J[bone][0] - .02 * W; PT[1] = J[bone][1] + .03 * W; PT[2] = J[bone][2] || side * .1 * W; }
      else if (name === "rump") { PT[0] = J[bone][0] - .13 * W; PT[1] = J[bone][1]; PT[2] = z * .72; }
      else if (name === "flank") { bone = B.loin; PT[0] = J[bone][0]; PT[1] = J[bone][1] - .16 * W; PT[2] = z * .95; }
      else if (name === "nose") { bone = B.head; const t = D.head.tip; PT[0] = t[0]; PT[1] = t[1]; PT[2] = 0; }
      else { bone = B.n1; PT[0] = J[bone][0]; PT[1] = J[bone][1] + (name === "throat" ? -.13 : .05) * W; PT[2] = name === "throat" ? 0 : side * .08 * W; }
      CBZ.beastMove.carry(rig, bone, PT, OUT); rig.mesh.updateWorldMatrix(true, false); V3.set(OUT[0], OUT[1], OUT[2]).applyMatrix4(rig.mesh.matrixWorld);
    } else {
      const C = CBZ.canid, K = C.BN, W = D.withers, L = C.LEGB; let bone = K.pelvis; PT[0] = PT[1] = PT[2] = 0;
      if (name === "hock") bone = L[side < 0 ? 2 : 3][2]; else if (name === "rump") { PT[0] = -.14 * W; PT[2] = side * .1 * W; } else if (name === "flank") { bone = K.loin; PT[1] = -.1 * W; PT[2] = side * .15 * W; }
      else if (name === "nose") bone = K.head; else { bone = K.neck1; PT[1] = (name === "throat" ? -.1 : .06) * W; PT[2] = name === "throat" ? 0 : side * .07 * W; }
      C.boneWorld(rig, bone, BW); const e = rig._lastM.elements; V3.set(e[0] * PT[0] + e[4] * PT[1] + e[8] * PT[2] + e[12], e[1] * PT[0] + e[5] * PT[1] + e[9] * PT[2] + e[13], e[2] * PT[0] + e[6] * PT[1] + e[10] * PT[2] + e[14]);
    }
    out.x = V3.x; out.y = V3.y; out.z = V3.z; return out;
  }
  const MW = { x: 0, y: 0, z: 0 };
  function mouth(a) { const I = info(a); if (I.beast) { I.rig.mesh.updateWorldMatrix(true, false); return CBZ.beastMove.mouth(I.rig, MW); } return CBZ.canid.mouthWorld(I.rig, MW); }
  function reachOf(I) { return .62 * I.W + .1; }                                       // (how far before the chest a forepaw comes)

  // ================================================================ WHO MINDS WHOM
  const FREE = function (a) { return a && !a.dead && a.group && a.group.parent && !a.ridden && !a.snake && !(a.tamed && !a.breed) && !a._seizing && !a._seizedBy && !a._jawHeld && !(a.species && a.species.aquatic) && !a._lazyBody && !a.bird; };
  function kin(a, b, A, Bi) {
    if (a.herd && a.herd === b.herd) return true;
    if (A.dog && Bi.dog) { if (a.owner && a.owner === b.owner) return true; if (a.role === "k9" && b.role === "k9") return true; if (a.brain || b.brain) return !!(a.brain && b.brain); const m = a._mates; return !!(m && m.indexOf(b) >= 0); }
    return !A.dog && !Bi.dog && a.species === b.species;
  }
  function quiet(a, b) { const Q = a._afQ; if (!Q) return false; for (let i = Q.length - 1; i >= 0; i--) { if (Q[i][1] < clock || Q[i][0].dead) { Q.splice(i, 1); continue; } if (Q[i][0] === b) return true; } return false; }
  function leaveBe(a, b, s) { (a._afQ || (a._afQ = [])).push([b, clock + s]); }
  function fearsome(I, sp) { return I.beast ? I.kg > 45 && (I.danger >= .45 || I.arm === "horn" && I.kg > 60 && !(sp && sp.biome === "farmland")) : !I.dog && I.kg > 30; }
  function friends(a, r) { let n = 0; for (const o of ON) if (o !== a && o._af && a._af && o._af.foe === a._af.foe && fdist(o, a) < r) n++; return n; }
  let lookT = 0; const NEAR = [];
  function look(dt) {
    clock += dt; for (let i = ON.length - 1; i >= 0; i--) if (!ON[i]._af) ON.splice(i, 1); else if (ON[i].dead || !ON[i].group || !ON[i].group.parent) release(ON[i]);
    if ((lookT -= dt) > 0) return; lookT = .25;
    const P = CBZ.player && CBZ.player.pos, L = CBZ.cityWildlife; if (!P || !L) return; NEAR.length = 0;
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (!FREE(a) || a.group.visible === false) continue; const x = a.pos.x - P.x, z = a.pos.z - P.z; if (x * x + z * z < 8100) NEAR.push(a); }
    for (let i = 0; i < NEAR.length; i++) {
      const a = NEAR[i]; if (a._af && a._af.role !== "greet" && a._af.role !== "prey" || a.fleeT > 0 || a._down > 0) continue; const A = info(a); if (!A) continue;
      if (A.dog && !a._mates) { a._mates = []; for (const o of NEAR) if (o !== a && o.breed && fdist(a, o) < 13 && !(o.owner || a.owner) && o.role === a.role && o.gang === a.gang) a._mates.push(o); }     // (who was there when it came is its own lot)
      let best = null, bw = 0, why = "";
      for (let j = 0; j < NEAR.length; j++) { const b = NEAR[j]; if (b === a) continue; const x = b.pos.x - a.pos.x, z = b.pos.z - a.pos.z; if (x * x + z * z > 676) continue; const w = minds(a, b, A, hypot(x, z)); if (w && w[0] > bw) { bw = w[0]; best = b; why = w[1]; } }
      if (best) engage(a, best, why);
    }
  }
  const WM = [0, ""];
  function minds(a, b, A, d) {
    const Bi = info(b); if (!Bi || kin(a, b, A, Bi)) return null; const S = b._af; if (S && (S.act === "come" || S.act === "stalk") && !A.dog && d > 7 && rnd() > .07) return null;      // (it comes low and slowly: not seen yet)
    const onMe = S && S.foe === a && S.role !== "prey" && S.role !== "greet";
    if (onMe && d < 15) { WM[0] = 5 - d * .1; WM[1] = "hurt"; return WM; }
    if (quiet(a, b)) return null;
    if (A.dog) {
      if (a.sit || a.eatT > 0 || a.role === "k9" || a.brain || a._order && a._order.kind === "hold") return null;
      if (Bi.dog) { if (d > 12 || b.role === "k9" || S && S.foe !== a || a.role === "pet" && b.role === "pet") return null; WM[0] = 1 - d * .02; WM[1] = "meet"; return WM; }
      if (fearsome(Bi, b.species) && d < (a.role === "stray" ? 20 : 17)) { WM[0] = 3 - d * .05; WM[1] = "protect"; return WM; }
      if (Bi.kg < 14 && d < 11 && a.role !== "guard") { WM[0] = 1.2 - d * .05; WM[1] = "chase"; return WM; }
      return null;
    }
    // the heavy ones do not let teeth come near them
    if (A.kg > 40 && A.arm !== "none" && (Bi.dog || Bi.danger >= .45) && Bi.kg > 11 && Bi.kg < A.kg * 1.6 && d < 5 + A.W * 4.5 && (a.species.danger || 0) >= .3) { WM[0] = 2.5 - d * .05; WM[1] = "stand"; return WM; }
    if ((Bi.dog || fearsome(Bi, b.species) && Bi.danger >= .5) && A.danger < .3 && d < (Bi.dog ? 11 : 15) && Bi.kg > A.kg * .25) { WM[0] = 1; WM[1] = "run"; return WM; }
    return null;
  }

  // ================================================================ BEGINNING AND END
  function state(a, foe, role, why) {
    const S = a._af || (a._af = { vx: 0, vz: 0, w: 0, cd: 0 }), A = info(a), h = face(a);
    if (S.foe == null) { const p = a._pace || a.speed || 0; S.vx = cos(h) * p; S.vz = sin(h) * p; S.st0 = a.state; if (ON.indexOf(a) < 0) ON.push(a); }
    const same = S.foe === foe; S.foe = foe; S.role = role; S.why = why; S.act = ""; S.t = 0; S.T = 0;
    if (!same) { S.age = 0; S.heat = role === "big" ? .15 : 0; S.wind = 1; S.up = false; S.cd = .3 + rnd() * .5; S.rush = 1.4 + rnd() * 1.6; S.lag = 0; S.slow = .4; S.bit = 0; S.bitT = -9; S.side = rnd() < .5 ? -1 : 1; S.stay = 14 + rnd() * 16; S.nips = 0; S.lost = 0;
      const F = info(foe); S.nerve = A.dog || A.gait === "canid" ? clamp((A.bold || .62) + (a.role === "pet" || a.role === "guard" ? .3 : 0) + .12 * (rnd() - .5), .2, 1.1) : clamp(.75 + .2 * (rnd() - .5) + (A.danger || 0) * .3 - (F ? max(0, F.kg / A.kg - 1.5) * .15 : 0), .2, 1.2); }
    a.state = "fight"; a._pace = 0; if (!a._afp) a._afp = {}; if (!same) act(S, role === "prey" ? "run" : "come", 0);
    return S;
  }
  function act(S, name, T) { S.act = name; S.t = 0; S.T = T || 0; S.hit = false; }
  function engage(a, foe, why) {
    if (!FREE(a) || !foe || foe.dead || foe === a) return false; const A = info(a), F = info(foe); if (!A || !F) return false;
    if (a._af && a._af.foe === foe && (why === "meet" || a._af.role !== "greet" && (why !== "prey" || a._af.why === "prey"))) return true;
    const q = F.kg / A.kg, stands = F.arm !== "none" && F.arm !== "jaw" && (F.kg > 280 || F.kg > 60 && F.danger >= .35);
    let role;
    if (why === "meet") role = "greet";
    else if (why === "run") role = "prey";
    else if (why === "chase") role = "hunt";
    else if (why === "prey") role = stands && q > 1.7 ? "harry" : "hunt";
    else if (A.arm === "none" || A.danger < .3 && !A.dog && A.kg < F.kg * 3) role = "prey";
    else if (q > 1.75 && (A.arm === "jaw" || A.gait === "cat")) role = "harry";
    else if (q > 1.75 && A.arm !== "horn") role = "prey";
    else if (q < .57 || A.arm === "horn" || A.arm === "hoof" || A.arm === "paw" && A.gait !== "cat") role = "big";
    else role = "peer";
    // alone against that? it stays away, and says so
    const S = state(a, foe, role, why);
    if (role === "harry" && A.dog && a.role === "stray" && S.nerve + .22 * friends(a, 14) + .2 * mates(a, 12) < .52 + F.danger * .25) { S.role = "harry"; S.far = 5; }
    else S.far = 0;
    if (role === "greet" && !(foe._af && foe._af.foe === a)) { if (foe._af && foe._af.role !== "prey") { release(a); return false; } const o = state(foe, a, "greet", "meet"); o.mate = S; S.mate = o; S.lead = true; const x = (A.bold + F.bold) / 2 + (a.role === "guard" || foe.role === "guard" ? .3 : 0); S.ill = o.ill = rnd() < clamp(x * 1.5 - .62, .08, .8); }
    return true;
  }
  function mates(a, r) { let n = 0; const M = a._mates; if (M) for (const o of M) if (!o.dead && fdist(o, a) < r) n++; return n; }
  function release(a, calm) {
    const S = a._af; if (!S) return; a._af = null; a._afp = null; a._afHold = null; a._pace = hypot(S.vx, S.vz); a.speed = a._pace; if (S.held) free(S.held, a);
    if (!a.dead && a.state === "fight") { a.state = calm ? "idle" : "wander"; a.stateT = 1.5 + rnd() * 2; }
    if (a._prey === S.foe) { if (S.foe._huntedBy === a) S.foe._huntedBy = null; a._prey = null; }
    if (a.companionBusy) a.companionBusy = false;
  }
  function free(b, by) { if (b._afHeld === by) b._afHeld = null; }
  function part(a, s) { const S = a._af, f = S && S.foe; if (f) { leaveBe(a, f, s); leaveBe(f, a, s * .8); } release(a, true); }
  function hurt(a, by, dmg) {
    if (!FREE(a) || !by || by.dead || !by.group || !info(by)) return false;
    if (a._af && (a._af.act === "down" || a._af.role === "big") && a._af.foe !== by && dmg < (a.maxHp || 50) * .2) { /* one of several: it keeps its mind on who it has, but notes this one */ } else if (!a._af || a._af.foe !== by) engage(a, by, "hurt");
    const S = a._af; if (S) { S.biter = by; S.bitT = clock; S.heat += .4; S.nerve -= dmg / (a.maxHp || 50) * 1.1; }
    return !!S;
  }

  // ================================================================ GOING
  /* wx, wz the way it wants to go (m/s); f where it wants its nose (or null: along its way).
     A body has weight: speed changes by so much a second, a turn begins and ends. */
  function go(a, S, wx, wz, f, dt, o) {
    const A = info(a), acc = A.acc * (o && o.acc || 1), dx = wx - S.vx, dz = wz - S.vz, d = hypot(dx, dz), brake = wx * S.vx + wz * S.vz < 0 || hypot(wx, wz) < hypot(S.vx, S.vz), m = acc * (brake ? 1.35 : 1) * dt, k = d > m ? m / d : 1;
    S.vx += dx * k; S.vz += dz * k; const v = hypot(S.vx, S.vz), h = face(a);
    let want = f != null ? f : v > .35 ? atan2(S.vz, S.vx) : h; const e = wrap(want - h), top = A.turn * (o && o.turn || 1) * (v > 5 && f == null ? .8 : 1), w = clamp(e * 7, -top, top);
    S.w += clamp(w - S.w, -top * 7 * dt, top * 7 * dt); let nh = h + S.w * dt; if (abs(e) < abs(S.w * dt)) { nh = want; S.w *= .5; }
    // a body does not go sideways at a run: across its own line only a slow step is left
    const c = cos(nh), s = sin(nh), al = S.vx * c + S.vz * s, ac = -S.vx * s + S.vz * c, lim = (A.kg < 60 ? 2.2 : 1.1) + (al < 0 ? .4 : 0), ac2 = clamp(ac, -lim, lim), q = 1 - Math.exp(-(abs(ac) > lim ? 9 : 0) * dt), side = ac + (ac2 - ac) * q, back = al < 0 ? max(al, -(A.kg < 60 ? 5.2 : 2.6)) : al;
    S.vx = c * back - s * side; S.vz = s * back + c * side;
    const nx = a.pos.x + S.vx * dt, nz = a.pos.z + S.vz * dt, F = CBZ.frontier;
    if (F && F.coast && F.coast(nx, nz) < 2.5) { S.vx *= .2; S.vz *= .2; } else { a.pos.x = nx; a.pos.z = nz; }
    a.pos.y = floor(a.pos.x, a.pos.z); a.heading = a.faceH = nh; a.speed = hypot(S.vx, S.vz);
    if (CBZ.faceAnimalHeading) CBZ.faceAnimalHeading(a.group, nh); else a.group.rotation.y = -nh;
  }
  function still(a, S, f, dt, o) { go(a, S, 0, 0, f, dt, o); }
  const say = function (kind, a) { const I = info(a), p = a.pos; if (I.gait === "canid") { if (CBZ.dogVoice && kind !== "blow" && kind !== "clack") CBZ.dogVoice(kind === "roar" ? "growl" : kind, p.x, p.z, clamp(I.W / .62, .6, 1.4)); } else if (CBZ.beastVoice) CBZ.beastVoice(kind, p.x, p.z, I.kg, I.gait); };
  // what feet throw up, in the colour of the ground there
  function kick(x, z, p, dx, dz) {
    const P = CBZ.player && CBZ.player.pos, G = CBZ.gpuParticles; if (!P || hypot(P.x - x, P.z - z) > 70 || !G || !G.emit) return; let col = 0x8d8069; try { if (CBZ.groundColorAt) col = CBZ.groundColorAt(x, z) || col; } catch (e) {}
    G.emit("dust", { x: x, y: floor(x, z) + .08, z: z, n: Math.round(2 + 4 * p), r: .16 + .16 * p, rUp: .3, vx: (dx || 0) * 1.6 * p, vz: (dz || 0) * 1.6 * p, vy: .5 + .5 * p, vr: .7 * p, life: .7 + .5 * p, size: .16 + .14 * p, grow: .9 + .7 * p, color: col, op: .3 + .12 * p, drag: 2.2, buoy: .02 });
  }
  function people(a, S) { if (S.scT > clock) return; S.scT = clock + 1.1; const L = CBZ.cityPeds; if (!L || !CBZ.cityScare) return; for (const p of L) if (p && !p.dead && !p.inCar && p.pos && hypot(p.pos.x - a.pos.x, p.pos.z - a.pos.z) < 17) try { CBZ.cityScare(p, a); } catch (e) {} }

  // ================================================================ BLOWS AND BITES
  const _dir = { x: 0, y: 0, z: 0 }, _from = { x: 0, z: 0 };
  /* f is struck by a: how hard (m/s it gives a body of 30 kg), which way */
  function blow(a, f, sev, vel, dx, dz, at, down) {
    const A = info(a), F = info(f), l = hypot(dx, dz) || 1; dx /= l; dz /= l; _dir.x = dx; _dir.y = .25; _dir.z = dz; _from.x = a.pos.x; _from.z = a.pos.z;
    const push = vel * min(1.1, Math.pow(A.kg / F.kg, .5) * .42), dmg = max(1, A.bite * sev), S = f._af, was = f.dead;
    if (f._af) { f._af.biter = a; f._af.bitT = clock; }
    if (CBZ.cityWildlifeHit) try { CBZ.cityWildlifeHit(f, { head: false, point: at ? { x: at.x, y: at.y, z: at.z } : null, dir: { x: dx, y: .25, z: dz }, from: _from }, { damage: dmg, by: a, knock: 1 + push * .12, cause: "killed by " + (A.dog ? "a dog" : "a " + String(a.species && a.species.name || "wild animal").toLowerCase()) }); } catch (e) {}
    if (f.dead) { if (!was) end(a, f); return; }
    const T = f._af || S; if (!T) return; T.nerve -= .1 + .05 * push;
    if (down && push > 2.2) knock(f, T, dx, dz, push); else { T.vx += dx * push * .8; T.vz += dz * push * .8; f._afp.fl = 1; f._afp.flS = -sin(face(f)) * dx + cos(face(f)) * dz > 0 ? 1 : -1; }
  }
  function knock(f, S, dx, dz, v) {
    const F = info(f); if (S.held) { free(S.held, f); S.held = null; } f._afHold = null; act(S, "down", 0); S.vx = dx * v; S.vz = dz * v; S.vy = min(3.4, 1 + v * .32); S.y = 0; S.lie = .35 + rnd() * .5 + v * .07; S.nerve -= .2; S.landed = false;
    S.roll = 0; const lat = -sin(face(f)) * dx + cos(face(f)) * dz; S.rollTo = lat >= 0 ? (v > 4 ? TAU : 0) : -TAU; S.rollV = 0;
    if (F.beast) { f._downO = { dir: { x: dx, z: dz }, imp: 3 + v * 1.6 }; f._down = 9; const r = F.rig.st; if (r) r.v = hypot(S.vx, S.vz) * .3; }
    say(F.gait === "canid" ? "yelp" : "grunt", f);
  }
  // it lies there, slides, rolls, gathers itself
  function down(a, S, dt, P) {
    const A = info(a); P.posture = "side"; P.fear = .8; P.quick = true;
    if (a._afHeld) { S.t = min(S.t, .3); if (A.beast) a._down = 9; }                       // (held: it does not get up)
    if (A.beast) {
      if (S.t > .55 && !S.landed) { S.landed = true; kick(a.pos.x, a.pos.z, clamp(A.kg / 160, .6, 1.8), 0, 0); }
      a._down = S.t > .5 + S.lie ? 0 : 9; if (!a._down) { S.vx = S.vz = 0; act(S, "rise", 1); }
      return;
    }
    S.y += S.vy * dt; S.vy -= 20 * dt; if (S.y <= 0) { S.y = 0; if (S.vy < -1.6 && !S.landed) { kick(a.pos.x, a.pos.z, .7, S.vx * .2, S.vz * .2); S.vy = -S.vy * .18; } else S.vy = 0; S.landed = true; }
    const v = hypot(S.vx, S.vz), f = max(0, v - (S.landed ? 8 : .6) * dt) / (v || 1); S.vx *= f; S.vz *= f; a.pos.x += S.vx * dt; a.pos.z += S.vz * dt; a.pos.y = floor(a.pos.x, a.pos.z) + S.y;
    // over its own back, or straight onto its side
    const go = S.rollTo - S.roll; S.rollV = go ? Math.sign(go) * clamp(3 + v * 2.6, 8.5, 14) : 0; S.roll = abs(go) < abs(S.rollV * dt) ? S.rollTo : S.roll + S.rollV * dt; roll(a, S, A);
    if (S.t > .55 + S.lie && S.roll === S.rollTo && v < .4) { S.roll = 0; roll(a, S, A); act(S, "rise", .7); }
  }
  function roll(a, S, A) { const g = a.group, r = S.roll % TAU, h = .3 * A.W; g.rotation.order = "YXZ"; g.rotation.x = r; const e = h * (1 - cos(r)), l = h * sin(r), f = face(a); a.pos.y = floor(a.pos.x, a.pos.z) + (S.y || 0) + e; void l; void f; if (!r) g.rotation.order = "XYZ"; }
  // teeth: go to a place on the other, true when they are on it
  function bite(a, f, S, P, name, side, tol) { spot(f, name, side, S.at || (S.at = { x: 0, y: 0, z: 0 })); P.mouthTo = S.at; const m = mouth(a); return hypot(m.x - S.at.x, m.y - S.at.y, m.z - S.at.z) < tol; }
  // what the teeth have goes where the mouth goes, or the mouth where it goes: the lighter gives
  function hang(a, f, S, dt, name, side) {
    spot(f, name, side, S.at); const m = mouth(a), A = info(a), F = info(f), dx = S.at.x - m.x, dz = S.at.z - m.z, d = hypot(dx, dz), q = F.kg / (F.kg + A.kg); let k = min(1, 18 * dt);
    if (d > 1.1 * A.W + .3) return false; k = min(k, 9 * dt / max(d, 1e-3)); a.pos.x += dx * q * k; a.pos.z += dz * q * k; if (f._afHeld === a) { f.pos.x -= dx * (1 - q) * k; f.pos.z -= dz * (1 - q) * k; } return true;
  }
  function wound(a, f, sev, at) { // teeth: a mark, a little blood
    const A = info(a); if (CBZ.gore && CBZ.gore.spray && at) try { CBZ.gore.spray({ x: at.x, y: at.y, z: at.z }, .16 + .3 * sev, null); } catch (e) {} void A; void f;
  }
  function end(a, f) { // f is dead: whoever was about it is not any more
    for (const o of ON) if (o !== a && o._af && o._af.foe === f) { leaveBe(o, f, 60); }
  }

  // ================================================================ THE HEAVY ONE
  function big(a, S, dt, P) {
    const A = info(a), h = face(a), p = a.pos, busy = S.act === "swat" || S.act === "gore" || S.act === "stomp" || S.act === "kick" || S.act === "grab" || S.act === "rush" || S.act === "brake" || S.act === "warn";
    if (!busy && (S.pick = (S.pick || 0) - dt) <= 0) {                                  // whom it has its eye on: the nearest, the last that bit it
      S.pick = .3 + rnd() * .25; let b = null, bw = 1e9; for (const o of ON) { const T = o._af; if (!T || T.foe !== a || o.dead || T.role === "prey") continue; const w = gap(a, o) - (S.biter === o && clock - S.bitT < 1.6 ? 5 : 0) - (o === S.foe ? .8 : 0) + (T.act === "down" ? 1 : 0); if (w < bw) { bw = w; b = o; } } if (b) S.foe = b;
    }
    const f = S.foe, F = info(f), dx = f.pos.x - p.x, dz = f.pos.z - p.z, to = atan2(dz, dx), off = wrap(to - h), g = gap(a, f), T = f._af, at = T && T.foe === a && T.role !== "prey", reach = reachOf(A);
    S.age += dt; S.cd -= dt; S.rush -= dt; S.heat = clamp(S.heat + (at ? g < 4 ? .22 : g < 8 ? .07 : -.05 : -.12) * dt, 0, 2.2); S.lost = at && g < 15 ? 0 : S.lost + dt;
    P.look = f; P.alert = 1; P.angry = clamp(S.heat * 1.2, .15, 1); P.low = .12 + .22 * min(1, S.heat);
    switch (S.act) {
      case "come": case "watch": {
        // the body comes round after the head: it waits a moment, then turns in one go
        if (abs(off) > .6) S.lag += dt; else if (abs(off) < .12) { S.lag = 0; S.slow = .35 + rnd() * .75; } const quick = clock - S.bitT < 1.4, turning = quick || S.lag > S.slow || S.turning; S.turning = turning && abs(off) > .1;
        const nh = turning ? to : h, step = !S.turning && at && g > 2.4 && g < 7 && S.heat > .55 && sin(clock * .9 + A.kg) > .2 ? .9 : 0; go(a, S, cos(h) * step, sin(h) * step, nh, dt, { turn: quick ? 1.5 : 1 });
        if (S.turning && abs(S.w) > 1.8 && (S.dT = (S.dT || 0) - dt) <= 0) { S.dT = .22; kick(p.x - cos(h) * A.W * .4, p.z - sin(h) * A.W * .4, clamp(A.kg / 350, .3, 1), 0, 0); }
        if ((S.clT = (S.clT == null ? .8 : S.clT) - dt) < .34) { P.gape = .4 * abs(sin(S.clT / .34 * TAU)); if (S.clT <= 0) { S.clT = 1.1 + rnd() * 1.7; say(A.gait === "bear" ? rnd() < .6 ? "blow" : "clack" : "blow", a); } }
        if (S.cd <= 0 && T && T.act === "down" && A.arm !== "paw") { S.cd = .5; if (rnd() < .8) break; }         // (one that lies there is let lie, mostly)
        if (S.cd <= 0) {
          if (A.arm === "paw" && (abs(off) < .95 && g < reach * 1.02 || quick && abs(off) < 1.9 && g < reach * 1.9)) { act(S, A.gait === "ape" && rnd() < .3 ? "stomp" : "swat", .62); S.s = off > .05 ? 1 : off < -.05 ? -1 : rnd() < .5 ? -1 : 1; if (T && T.act === "down" && F.kg < A.kg * .4 && rnd() < .55) act(S, "grab", 0); break; }
          if (A.arm === "horn" && abs(off) < .6 && g < .5 * A.W + .25) { act(S, "gore", .58); break; }
          if (A.arm === "hoof" && abs(off) < .7 && g < .55 * A.W) { act(S, "stomp", .72); break; }
          if ((A.arm === "horn" || A.arm === "hoof") && A.gait !== "pig" && abs(off) > 2.2 && outside(f, p.x + cos(h) * A.aft, p.z + sin(h) * A.aft) < .65 * A.W) { act(S, "kick", .5); break; }
        }
        if (!S.up && at && (A.gait === "bear" || A.gait === "ape") && g > 3.8 && g < 20 && abs(off) < .4 && S.age > .8 && S.heat < .9) { S.up = true; act(S, "up", A.gait === "ape" ? 2.1 : 2.4 + rnd() * .8); break; }
        if (at && S.rush <= 0 && S.heat > .6 && abs(off) < .42 && g > .9 && g < 12) { act(S, "rush", 0); S.bluff = rnd() < .62 - S.heat * .22; S.far1 = .75 + rnd() * .8; S.rush = 3 + rnd() * 4.5; say("roar", a); people(a, S); break; }
        if (at && S.heat > .45 && g > 1.8 && g < 8 && abs(off) < .35 && (S.wT = (S.wT || 1.2) - dt) <= 0) { S.wT = 2.4 + rnd() * 3; if (A.arm === "paw") { act(S, "warn", .68); S.s = rnd() < .5 ? -1 : 1; } else if (A.arm === "horn" || A.arm === "hoof") { act(S, "paws", 1.1); S.s = rnd() < .5 ? -1 : 1; } break; }
        if (S.lost > 2.4 || S.age > S.stay && g > 1.4 && clock - S.bitT > 1) { act(S, "leave", 6 + rnd() * 4); say("blow", a); }
        break;
      }
      case "up": {                                                                       // it stands up to see and smell them
        still(a, S, to, dt, { turn: .5 }); P.rear = ss(0, .5, S.t) * (1 - ss(S.T - .5, S.T, S.t)) * (A.gait === "ape" ? .75 : .95); P.low = 0; P.angry = .2;
        if (A.gait === "ape" && S.t > .5 && S.t < S.T - .5) { P.paw = sin(S.t * TAU * 5) > 0 ? 1 : -1; P.pawT = .5; P.gape = .3; if (!S.hit) { S.hit = true; say("drum", a); people(a, S); } }
        if (S.t > S.T || g < 1.6 && S.t > .3) act(S, "watch"); break;
      }
      case "rush": {
        const v = A.run * .82, lead = min(.4, g / v), tx = f.pos.x + (T ? T.vx : 0) * lead - p.x, tz = f.pos.z + (T ? T.vz : 0) * lead - p.z, l = hypot(tx, tz) || 1, on = cos(wrap(atan2(tz, tx) - h));
        go(a, S, tx / l * v * max(.15, on), tz / l * v * max(.15, on), atan2(tz, tx), dt); P.low = .42; P.angry = 1; P.bound = 1;
        if ((S.dT = (S.dT || 0) - dt) <= 0) { S.dT = .2; kick(p.x - cos(h) * A.W * .5, p.z - sin(h) * A.W * .5, clamp(A.kg / 260, .35, 1.2), -cos(h), -sin(h)); }
        if (g < (S.bluff ? reach * 2 + 1 : reach * .85)) { if (S.bluff) act(S, "brake", .5); else { act(S, A.arm === "horn" ? "gore" : A.arm === "hoof" ? "stomp" : "swat", .56); S.s = off > 0 ? 1 : -1; S.moving = true; } }
        else if (S.t > S.far1 || S.t > .7 && g > 6) act(S, "brake", .5); break;
      }
      case "brake": {                                                                    // stops short, forelegs braced
        still(a, S, to, dt, { acc: 1.35 }); P.bow = .55 * sin(PI * clamp(S.t / S.T, 0, 1)); P.angry = 1; if (!S.hit && S.t > .08) { S.hit = true; kick(p.x + cos(h) * A.fore, p.z + sin(h) * A.fore, clamp(A.kg / 200, .5, 1.6), cos(h), sin(h)); say("blow", a); }
        if (S.t > S.T) { S.heat -= .35; if (A.arm === "paw" && rnd() < .5) { act(S, "warn", .66); S.s = rnd() < .5 ? -1 : 1; } else act(S, "watch"); } break;
      }
      case "warn": {
        still(a, S, to, dt, { turn: .4 }); P.swat = { k: S.t / S.T, s: S.s, low: 1 }; P.angry = 1; P.gape = .3 * ss(.3, .5, S.t / S.T) * (1 - ss(.7, 1, S.t / S.T)); if (!S.hit && S.t > .5 * S.T) { S.hit = true; kick(p.x + cos(h) * (A.fore + .4 * A.W), p.z + sin(h) * (A.fore + .4 * A.W), clamp(A.kg / 260, .4, 1.3), cos(h), sin(h)); say("blow", a); } if (S.t > S.T) act(S, "watch"); break;
      }
      case "paws": {                                                                     // a hoof that tears the ground
        still(a, S, to, dt, { turn: .4 }); const x = S.t / S.T, u = x * 2 % 1; P.swat = { k: ss(0, .12, x) * (1 - ss(.86, 1, x)) * (.12 + .42 * (.5 - .5 * cos(u * TAU))), s: S.s, low: 1 }; P.low = .5; P.angry = 1; if (u > .5 !== !!S.hit) { S.hit = u > .5; if (S.hit) kick(p.x + cos(h) * A.fore * .8, p.z + sin(h) * A.fore * .8, .6, -cos(h), -sin(h)); } if (S.t > S.T) act(S, "watch"); break;
      }
      case "swat": {
        const k = S.t / S.T, lunge = k > .22 && k < .52 ? 3.4 : 0; go(a, S, cos(h) * lunge, sin(h) * lunge, k < .45 ? to : h, dt, { turn: clock - S.bitT < 1.6 ? 1.7 : .8, acc: S.moving ? .7 : 1 }); P.swat = { k: k, s: S.s, low: F.W < .5 * A.W ? .45 : .1 }; P.angry = 1; P.gape = .55 * ss(.2, .45, k) * (1 - ss(.6, .9, k));
        if (!S.hit && k > .44) {
          S.hit = true; const c = cos(h), s = sin(h), px = p.x + c * (A.fore + .34 * A.W) - s * S.s * .08 * A.W, pz = p.z + s * (A.fore + .34 * A.W) + c * S.s * .08 * A.W, d = outside(f, px, pz);
          if (d < .4 * A.W && !(T && T.act === "down" && T.t < .25)) { V3.set(N.x, p.y + min(F.W * .6, .5 * A.W), N.z); blow(a, f, .5 + .3 * rnd(), 4.4 + 1.8 * rnd(), c * .75 + s * S.s * .85, s * .75 - c * S.s * .85, V3, true); S.heat -= .25; wound(a, f, .5, V3); } else { if (T) T.nerve -= .07; S.cd = .1; }
        }
        if (k >= 1) { S.moving = false; const again = !f.dead && g < reach && abs(off) < 1 && rnd() < .45; if (again) { act(S, "swat", .56); S.s = -S.s; } else { act(S, "watch"); S.cd = max(S.cd, .35 + rnd() * .6); } } break;
      }
      case "gore": {
        const k = S.t / S.T, v = k < .42 ? 3.2 : .4; go(a, S, cos(h) * v, sin(h) * v, k < .4 ? to : h, dt, { turn: .8 }); P.gore = ss(0, .3, k) * (1 - ss(.4, .55, k)); P.toss = ss(.38, .52, k) * (1 - ss(.7, 1, k)); P.angry = 1;
        if (!S.hit && k > .42) { S.hit = true; const c = cos(h), s = sin(h), d = outside(f, p.x + c * (A.mouth * .92), p.z + s * (A.mouth * .92)); if (d < .28 * A.W + .12) { const sd = off > 0 ? 1 : -1; V3.set(N.x, p.y + F.W * .5, N.z); blow(a, f, .55 + .35 * rnd(), 5 + hypot(S.vx, S.vz) * .35, c - s * sd * .5, s + c * sd * .5, V3, true); wound(a, f, .5, V3); S.heat -= .25; } else S.cd = .15; }
        if (k >= 1) { act(S, "watch"); S.cd = max(S.cd, .4 + rnd() * .5); } break;
      }
      case "stomp": {
        const k = S.t / S.T, v = k > .3 && k < .5 ? 2 : 0; go(a, S, cos(h) * v, sin(h) * v, to, dt, { turn: .6 }); P.rear = .55 * ss(0, .4, k) * (1 - ss(.42, .56, k)); P.paw = 2; P.pawT = ss(.36, .56, k); P.angry = 1;
        if (!S.hit && k > .52) { S.hit = true; const c = cos(h), s = sin(h), d = outside(f, p.x + c * (A.fore + .28 * A.W), p.z + s * (A.fore + .28 * A.W)); kick(p.x + c * (A.fore + .2 * A.W), p.z + s * (A.fore + .2 * A.W), .9, c, s); if (d < .3 * A.W) { V3.set(N.x, p.y + F.W * .6, N.z); blow(a, f, .6 + .4 * rnd(), 4.4, c, s, V3, true); S.heat -= .2; } }
        if (k >= 1) { act(S, "watch"); S.cd = max(S.cd, .4 + rnd() * .4); } break;
      }
      case "kick": {
        const k = S.t / S.T; still(a, S, h, dt); P.kick = k; if (!S.hit && k > .42) { S.hit = true; const c = cos(h), s = sin(h), d = outside(f, p.x + c * (A.aft - .45 * A.W), p.z + s * (A.aft - .45 * A.W)); if (d < .28 * A.W) { V3.set(N.x, p.y + F.W * .7, N.z); blow(a, f, .7 + .4 * rnd(), 6, -c, -s, V3, true); } }
        if (k >= 1) { act(S, "watch"); S.cd = .4; } break;
      }
      case "grab": {                                                                     // one that lies there: it takes it by the back and shakes it
        P.angry = 1; P.low = .5; const held = f._afHeld === a;
        if (!held) { const s = f.pos, l = hypot(s.x - p.x, s.z - p.z) || 1, need = l - (A.mouth + .05 * A.W), v = clamp(need * 4, -2, 4); go(a, S, (s.x - p.x) / l * v, (s.z - p.z) / l * v, to, dt); P.bow = .7; P.gape = .8; if (bite(a, f, S, P, "flank", 1, .2 * A.W)) { f._afHeld = a; S.held = f; S.t = 0; S.T = .9 + rnd() * .7; S.tick = 0; say("roar", a); wound(a, f, .7, S.at); } else if (S.t > 1.1 || !T || T.act !== "down") { act(S, "watch"); S.cd = .5; } }
        else {
          still(a, S, h, dt); P.gape = .12; P.bow = .35; P.shakeY = .5 * sin(S.t * TAU * 3.2) * ss(0, .2, S.t); hang(a, f, S, dt, "flank", 1); if ((S.tick -= dt) <= 0) { S.tick = .32; blow(a, f, .2, 0, cos(h), sin(h), S.at, false); }
          if (f.dead || S.t > S.T) { free(f, a); S.held = null; if (!f.dead && T) { T.vx = cos(h + 1.1) * 3; T.vz = sin(h + 1.1) * 3; T.nerve -= .4; } act(S, "watch"); S.cd = 1; S.heat = .5; }
        } break;
      }
      case "leave": {                                                                    // it has had enough: away, and looks back
        let ax = 0, az = 0; for (const o of ON) if (o._af && o._af.foe === a) { const d = fdist(a, o) || 1; ax += (p.x - o.pos.x) / d; az += (p.z - o.pos.z) / d; } if (!ax && !az) { ax = p.x - f.pos.x; az = p.z - f.pos.z; } const l = hypot(ax, az) || 1, v = A.kg > 150 ? 2.4 : 3.2; go(a, S, ax / l * v, az / l * v, null, dt, { turn: .6 }); P.angry = .3; P.look = sin(clock * .8) > .3 ? f : null;
        if (at && g < 1.6 && clock - S.bitT < .6) { act(S, "watch"); S.stay = S.age + 7; S.heat += .3; } else if (S.t > S.T || !at && S.t > 2.5) part(a, 45); break;
      }
      default: act(S, "watch");
    }
  }

  // ================================================================ THE LIGHT ONE
  function harry(a, S, dt, P) {
    const A = info(a), f = S.foe, F = info(f), p = a.pos, h = face(a), T = f._af, dx = f.pos.x - p.x, dz = f.pos.z - p.z, d = hypot(dx, dz) || 1, to = atan2(dz, dx), g = outside(f, p.x + cos(h) * A.fore, p.z + sin(h) * A.fore), rel = wrap(atan2(-dz, -dx) - face(f)), on = T && T.foe === a, coming = T && T.act === "rush" && on, ux = dx / d, uz = dz / d, cat = A.gait === "cat", eats = S.why === "prey";
    S.age += dt; S.cd -= dt; P.look = f; P.alert = 1; P.angry = clamp(.45 + S.nerve * .5, 0, 1); P.threat = .5; const pack = friends(a, 16);
    const hp = a.maxHp ? a.hp / a.maxHp : 1, ring = (cat ? 4.6 : 2.7) + (S.far || 0) + (1 - clamp(S.nerve, 0, 1)) * 3 + F.W * .6;
    if (S.act !== "down" && S.act !== "rise" && (S.nerve + .1 * min(3, pack) < .16 || hp < .34)) { flee(a, S); return; }
    // it leaves: they see it off and stop; or they have had enough of each other
    if (S.act === "ring" && (T && T.act === "leave" && d > 13 || S.age > (eats ? 34 : 30) + A.kg * .1 || !T && d > 18)) { say("bark", a); if (eats) a._satT = max(a._satT || 0, 25); part(a, 50); return; }
    if (d > 45) { part(a, 20); return; }
    switch (S.act) {
      case "come": { const v = d > 12 ? A.run * .8 : 4.4; if (cat && d > 13) { P.crouch = 1; go(a, S, ux * 1.7, uz * 1.7, null, dt); if (S.t > 7) act(S, "ring"); break; } go(a, S, ux * v, uz * v, null, dt); bark(a, S, P, dt, 1.2); if (g < ring + 1.5) act(S, "ring", 1 + rnd()); break; }
      case "ring": {
        /* the one it looks at keeps it looking; the others go round to the back */
        const mine = on && abs(rel) < 1.3, others = pack > 0; if ((S.leg = (S.leg || 0) - dt) <= 0) { S.run = !S.run && (!mine || !others || rnd() < .5); S.leg = S.run ? .8 + rnd() * .9 : (mine ? .7 : .35) + rnd() * .9; if (S.run && abs(rel) > .2) S.side = Math.sign(rel); else if (S.run && rnd() < .5) S.side = -S.side; }
        let want = ring; if (coming && S.see > (S.eye || .2)) want += 4; const e = clamp((d - F.W * .5 - want) * .9, -1, 1); let vx = ux * e * 3.4, vz = uz * e * 3.4, look = to;
        if (S.run && !coming && abs(rel) < 2.75) { const v = 6.4, ta = to - S.side * PI / 2; vx = cos(ta) * v + ux * e * 2; vz = sin(ta) * v + uz * e * 2; look = null; }
        if (coming || on && T.act === "swat") S.see = (S.see || 0) + dt; else { S.see = 0; S.eye = .1 + rnd() * rnd() * .75; }        // (it takes a moment to see it come)
        if (S.see > (S.eye || .2) && (coming && g < 4.4 || on && T.act === "swat" && g < 1.8)) { act(S, "spring", .55 + .25 * rnd()); S.hard = coming; break; }
        go(a, S, vx, vz, abs(e) < .15 && look ? to : look, dt); bark(a, S, P, dt, cat ? 0 : S.run ? .5 : 1.6);
        if (S.cd <= 0 && !coming && g < 8 && !(S.far > 0)) {
          let in1 = 0; for (const o of ON) if (o !== a && o._af && o._af.foe === f && (o._af.act === "dart" || o._af.act === "hang")) in1++;
          if (abs(rel) > 1.02 && in1 < 2 && rnd() < (.6 + S.nerve) * dt * 4) { act(S, "dart", 1.5); S.s = rel > 0 ? 1 : -1; S.where = cat || F.W > 1.1 * A.W && rnd() < .35 ? "rump" : "hock"; }
          else if (mine && rnd() < .55 * dt * S.nerve) { act(S, "feint", .55); }
        } break;
      }
      case "feint": { const v = S.t < .34 ? 6 : -4.5; go(a, S, ux * v, uz * v, to, dt); P.lunge = S.t < .3 ? .6 : 0; P.gape = .5; if (!S.hit && S.t > .26) { S.hit = true; say("bark", a); P.bark = true; } if (S.t > S.T || g < 1) { act(S, "spring", .4); S.cd = .8 + rnd(); } break; }
      case "dart": {                                                                     // in at the hind leg, where the head is not
        const s = S.s; spot(f, S.where, s, S.at || (S.at = { x: 0, y: 0, z: 0 })); const m = mouth(a), md = hypot(S.at.x - m.x, S.at.z - m.z), hf = face(f);
        // round the quarter, not through the ribs
        let tx = S.at.x, tz = S.at.z; if (abs(rel) < 2 && g > .5) { tx += -sin(hf) * s * 1.1 - cos(hf) * .5; tz += cos(hf) * s * 1.1 - sin(hf) * .5; }
        const ax = tx - m.x, az = tz - m.z, l = hypot(ax, az) || 1, v = clamp(l * 6 + 1.6, 0, A.run * .92), fx = f.pos.x + 0, fvx = T ? T.vx : 0, fvz = T ? T.vz : 0; void fx; go(a, S, ax / l * v + fvx, az / l * v + fvz, atan2(S.at.z - p.z, S.at.x - p.x), dt, { turn: 1.4, acc: 1.3 });
        P.lunge = ss(1.2, .3, md); P.threat = 0; P.lowBite = clamp((A.my - (S.at.y - p.y)) / (A.W * .6), 0, 1) * ss(1.4, .3, md); if (md < 1.1) { P.mouthTo = S.at; P.gape = md < .3 ? .5 : 1; } P.high = clamp((S.at.y - p.y - A.my) / (A.W * .9), 0, 1) * ss(1, .3, md);
        if (md < .16 + .1 * A.W && abs(S.at.y - m.y) < .3 * A.W + .1) {
          S.nips++; P.snap = true; if (T) { T.heat += .3; T.biter = a; T.bitT = clock; } blow(a, f, .22 + .16 * rnd(), 0, ux, uz, S.at, false); wound(a, f, .25, S.at); if (f.dead) return; if (f._afp) { f._afp.fl = 1; f._afp.flS = -s; }
          const grip = eats && (cat || pack > 0) && S.nerve > .4 && !(T && T.act === "kick"); if (grip) { act(S, "hang", (cat ? 1.8 : .8) + rnd() * 1.6); S.tick = .35; a._afHold = f; } else { act(S, "spring", .55); S.late = rnd() < .4 ? .12 + rnd() * .3 : .04; S.cd = 1.6 + rnd() * 2.4 - min(1, pack * .35); }
        } else if (S.t > S.T || on && abs(rel) < 1 && g < 2.6 || on && T.act === "swat") { act(S, "spring", .45); S.cd = .7 + rnd() * .9; } break;
      }
      case "hang": {                                                                     // it has hold: dragged along, legs braced
        P.mouthTo = S.at; P.hold = 1; P.angry = 1; P.shake = S.t % 1.1 > .5; P.high = clamp((S.at.y - p.y - A.my) / (A.W * .9), 0, 1); if (cat) { P.rear = .5; P.paw = 2; P.pawT = .3; } S.vx = T ? T.vx * .8 : 0; S.vz = T ? T.vz * .8 : 0; go(a, S, S.vx, S.vz, atan2(S.at.z - p.z, S.at.x - p.x), dt); const ok = hang(a, f, S, dt, S.where, S.s);
        if (T) { T.drag = 1; T.vx *= 1 - 1.6 * dt; T.vz *= 1 - 1.6 * dt; } if ((S.tick -= dt) <= 0) { S.tick = .5; blow(a, f, .22, 0, ux, uz, S.at, false); wound(a, f, .3, S.at); if (f.dead) return; }
        if (!ok || S.t > S.T || on && T.act === "swat" && abs(rel) < 1.7) { a._afHold = null; act(S, "spring", .6); S.cd = 1.4 + rnd() * 1.6; } else if (T && f.maxHp && f.hp < f.maxHp * .3 && T.act !== "down") { knock(f, T, -sin(face(f)) * S.s, cos(face(f)) * S.s, 2.4); T.lie = 4; S.role = "hunt"; S.why = "prey"; act(S, "throat", 0); } break;
      }
      case "spring": {                                                                   // out, before the head is there
        if (S.late > 0) { S.late -= dt; S.t = 0; still(a, S, to, dt); P.mouthTo = S.at; P.hold = 1; P.shake = true; break; }                // (it does not let go at once)
        const away = on ? wrap(to + PI + clamp(wrap(face(f) - to), -.5, .5) * -.6) : to + PI, v = S.hard ? A.run * .95 : 6.4, turnAway = S.hard || g > 1.4 && S.t > .16; go(a, S, cos(away) * v, sin(away) * v, turnAway ? away : to, dt, { acc: 1.5, turn: 1.4 }); P.fear = .35; P.threat = 0;
        if (S.t > S.T && !(coming && g < 5) || g > ring + 2.5) { S.hard = false; act(S, "ring"); S.leg = .3; S.run = false; } break;
      }
      default: act(S, "ring", 1);
    }
  }
  function bark(a, S, P, dt, k) { if (!(k > 0)) return; if ((S.bk = (S.bk || rnd() * .5) - dt * k) > 0) return; S.bn = (S.bn || 0) + 1; S.bk = S.bn % 5 === 0 ? 1.3 + rnd() : .32 + rnd() * .16; if (info(a).dog) { P.bark = true; say("bark", a); } else { P.gape = .3; say("growl", a); } }
  function flee(a, S) { S.role = "prey"; S.gone = true; act(S, "run", 4 + rnd() * 3); say(info(a).gait === "canid" ? "yelp" : "grunt", a); }

  // ================================================================ AS HEAVY AS EACH OTHER
  function greet(a, S, dt, P) {
    const A = info(a), f = S.foe, F = info(f), T = f._af, p = a.pos, dx = f.pos.x - p.x, dz = f.pos.z - p.z, d = hypot(dx, dz) || 1, to = atan2(dz, dx); S.age += dt; P.look = f; P.alert = 1;
    if (!T || T.foe !== a || d > 24) { part(a, 40); return; }
    if (d > 2.1 + A.W && S.act !== "round") { const v = d > 6 ? 2.6 : 1.1; P.happy = S.ill ? 0 : .4; P.stiff = S.ill ? 1 : 0; go(a, S, dx / d * v, dz / d * v, null, dt); S.t = 0; if (S.age > 16) part(a, 40); return; }
    if (S.act !== "round") act(S, "round", S.ill ? 2.2 + rnd() * 2 : 4 + rnd() * 3);
    // each to the other's tail: they go round one another
    const hf = face(f), tx = f.pos.x + cos(hf) * (F.aft - .12) + sin(hf) * (S.lead ? .42 : .42) * 1, tz = f.pos.z + sin(hf) * (F.aft - .12) - cos(hf) * .42, ax = tx - (p.x + cos(face(a)) * A.mouth), az = tz - (p.z + sin(face(a)) * A.mouth), l = hypot(ax, az), v = min(S.ill ? .8 : 1.1, l * 2.2);
    go(a, S, l > .05 ? ax / l * v : 0, l > .05 ? az / l * v : 0, atan2(tz - p.z, tx - p.x), dt, { turn: .55 });
    if (S.ill) { P.stiff = 1; P.angry = .5 + .4 * S.t / S.T; P.threat = .7; if ((S.bk = (S.bk || .4) - dt) <= 0) { S.bk = .9 + rnd() * .6; say("growl", a); } } else { P.sniff = l < .5 ? .8 : .2; P.happy = .9; }
    if (S.lead && S.t > S.T) { if (S.ill) { const C = { t: 0, T: 2.6 + rnd() * 3.4, w: rnd() < .5 ? -1.5 : 1.5 }; for (const o of [a, f]) { const Q = o._af; Q.role = "peer"; Q.C = C; act(Q, "clash", 0); Q.at = Q.at || { x: 0, y: 0, z: 0 }; Q.tick = .2 + rnd() * .3; } say("growl", a); people(a, S); } else { part(f, 90); part(a, 90); } }
  }
  /* breast to breast, up on the hind legs in turns, each for the other's neck */
  function peer(a, S, dt, P) {
    const A = info(a), f = S.foe, F = info(f), T = f._af, p = a.pos, h = face(a), dx = f.pos.x - p.x, dz = f.pos.z - p.z, d = hypot(dx, dz) || 1, to = atan2(dz, dx); S.age += dt; P.look = f; P.alert = 1; P.angry = 1; P.threat = .6;
    if (S.act === "chase") { const v = A.run * .8; go(a, S, dx / d * v, dz / d * v, null, dt); bark(a, S, P, dt, 1); if (S.t > S.T || d > 9) { act(S, "stand", 2.2); } return; }
    if (S.act === "stand") { still(a, S, to, dt); P.threat = .3; P.stiff = 1; bark(a, S, P, dt, .6); if (S.t > S.T) part(a, 60); return; }
    if (!T || T.foe !== a || T.role !== "peer" && T.role !== "big") { act(S, "chase", 1.4 + rnd() * 1.4); return; }
    if (!S.C) { if (T.C) S.C = T.C; else S.C = T.C = { t: 0, T: 3 + rnd() * 4, w: rnd() < .5 ? -1.4 : 1.4 }; S.at = S.at || { x: 0, y: 0, z: 0 }; S.tick = .3; }
    if (d > A.fore + F.fore + 1.2) { const v = d > 5 ? A.run * .7 : 3.6; go(a, S, dx / d * v, dz / d * v, to, dt); return; }
    const C = S.C, lead = !T.C || (a._afN || (a._afN = rnd())) > (f._afN || (f._afN = rnd())); if (lead) C.t += dt; people(a, S);
    // they turn round the middle between them; the stronger pushes
    const mx = (p.x + f.pos.x) / 2, mz = (p.z + f.pos.z) / 2, apart = (A.fore + F.fore) / 2 + .1 * A.W, w = C.w * (.6 + .6 * sin(C.t * 2.1)), force = (S.nerve * A.kg - T.nerve * F.kg) / (A.kg + F.kg), r = d / 2, vx = -(-dz / d) * w * r + dx / d * (r - apart) * 5 + dx / d * force * 1.6, vz = -(dx / d) * w * r + dz / d * (r - apart) * 5 + dz / d * force * 1.6; void mx; void mz;
    go(a, S, vx, vz, to, dt, { turn: 1.5, acc: 1.5 });
    const beat = C.t * 1.5 + (lead ? 0 : .5), u = beat % 1; P.high = .85 * ss(0, .25, u) * (1 - ss(.55, .85, u)); P.rear = A.beast ? P.high * .8 : 0; P.paw = 2; P.pawT = .5; P.lunge = .5 * P.high; P.gape = .8; bite(a, f, S, P, "neck", rel1(a, f), .2);
    if ((S.tick -= dt) <= 0) { S.tick = .42 + rnd() * .4; P.snap = true; const m = mouth(a); if (hypot(m.x - S.at.x, m.y - S.at.y, m.z - S.at.z) < .3 * A.W) { blow(a, f, .2 + .15 * rnd(), 2, dx, dz, S.at, false); wound(a, f, .22, S.at); if (f.dead) return; } say(rnd() < .5 ? "growl" : "bark", a); if (rnd() < .5) kick(p.x, p.z, .4, 0, 0); }
    if (lead && C.t > C.T || a.maxHp && a.hp < a.maxHp * .45) { const lose = a.maxHp && a.hp < a.maxHp * .45 ? a : S.nerve * A.kg + .1 * A.kg * (rnd() - .5) >= T.nerve * F.kg ? f : a, win = lose === a ? f : a; S.C = T.C = null; flee(lose, lose._af); act(win._af, "chase", 1.2 + rnd() * 1.6); }
  }
  function rel1(a, f) { return -sin(face(f)) * (a.pos.x - f.pos.x) + cos(face(f)) * (a.pos.z - f.pos.z) > 0 ? 1 : -1; }

  // ================================================================ WHAT EATS
  function hunt(a, S, dt, P) {
    const A = info(a), f = S.foe, F = info(f), T = f._af, p = a.pos, h = face(a), dx = f.pos.x - p.x, dz = f.pos.z - p.z, d = hypot(dx, dz) || 1, g = outside(f, p.x + cos(h) * A.fore, p.z + sin(h) * A.fore), cat = A.gait === "cat", play = S.why === "chase"; S.age += dt; S.cd -= dt; P.look = f; P.alert = 1;
    if (d > (S.act === "stalk" || S.act === "come" ? 95 : 60)) { a._satT = max(a._satT || 0, 12); part(a, 30); return; }
    switch (S.act) {
      case "come": case "stalk": {                                                       // low, slowly, straight at it; it freezes when a head comes up
        const seen = T && T.role === "prey" && T.act === "run" || g < 34 && (f.state === "flee" || f.herd && f.herd.panic > .3); if (play || seen || g < (cat ? 9 : 11)) { act(S, "run", 0); S.lane = (S.lane == null ? (rnd() - .5) * 1.3 : S.lane); say("growl", a); break; }
        const near = g < 28, frz = near && f._afp == null && f.state !== "graze" && sin(clock * .9 + A.kg) > .1, v = near ? frz ? 0 : cat ? 1.5 : 2 : 4.2; P.crouch = near ? cat ? 1 : .5 : 0; P.threat = near ? .35 : 0; go(a, S, dx / d * v, dz / d * v, frz ? atan2(dz, dx) : null, dt);
        if (near && !T && g < 24 && rnd() < dt * (f.state === "graze" ? .05 : .16)) engage(f, a, "run"); break;
      }
      case "run": {
        S.wind -= dt / A.wind; const vf = T ? hypot(T.vx, T.vz) : 0, v = A.run * (.62 + .43 * clamp(S.wind * 2.2, 0, 1)), lead = clamp(d / (v + 1), 0, 1.1), lane = S.lane * clamp(g - 3, 0, 9) * .5, hx = -dz / d, hz = dx / d, tx = dx + (T ? T.vx : 0) * lead + hx * lane, tz = dz + (T ? T.vz : 0) * lead + hz * lane, l = hypot(tx, tz) || 1; go(a, S, tx / l * v, tz / l * v, null, dt); void vf;
        P.angry = .5; if (g < 1.6) { P.gape = .7; P.lunge = ss(1.5, .2, g); }
        if ((S.dT = (S.dT || 0) - dt) <= 0) { S.dT = .24; kick(p.x - cos(h) * A.W * .5, p.z - sin(h) * A.W * .5, .35, -cos(h), -sin(h)); }
        if (g < 1.3 && !play) { const s = rel1(a, f), nm = outside(f, p.x, p.z) && N.u > 0 ? "neck" : "rump"; if (bite(a, f, S, P, nm, s, .3 * A.W + .12) && S.cd <= 0) { take(a, S, f, F, A, nm, s, P); break; } }
        if (play && (S.t > 3.5 || g < .5)) { say("bark", a); part(a, 30); break; }
        if (S.wind < .08) { act(S, "pant", 3 + rnd() * 2); } break;
      }
      case "ride": {                                                                     // hanging on a haunch at a run, until it goes down
        P.hold = 1; P.angry = 1; P.mouthTo = S.at; P.high = clamp((S.at.y - p.y - A.my) / (A.W * .9), 0, 1); if (cat) { P.rear = .35; P.paw = 2; P.pawT = .3; } if (T) { T.vx *= 1 - 2.4 * dt; T.vz *= 1 - 2.4 * dt; S.vx = T.vx; S.vz = T.vz; } go(a, S, S.vx, S.vz, atan2(S.at.z - p.z, S.at.x - p.x), dt, { turn: 1.4 }); const ok = hang(a, f, S, dt, S.where, S.s);
        if ((S.tick -= dt) <= 0) { S.tick = .45; blow(a, f, .3, 0, dx, dz, S.at, false); wound(a, f, .3, S.at); if (f.dead) return; }
        if (!ok) { a._afHold = null; act(S, "run"); S.cd = .8; } else if (S.t > S.T || T && hypot(T.vx, T.vz) < 1.6) { a._afHold = null; if (T) { const hf = face(f); knock(f, T, cos(hf) * .7 - sin(hf) * S.s * .7, sin(hf) * .7 + cos(hf) * S.s * .7, 3); T.lie = 6; } act(S, "throat"); } break;
      }
      case "throat": {
        const one = f._afHeld === a; let other = null; for (const o of ON) if (o !== a && o._af && o._af.held === f) other = o; if (!T || T.act !== "down") { if (T && T.act === "rise") { act(S, "run"); } else if (S.t > 2) act(S, "run"); }
        const name = other ? "rump" : "throat", s = rel1(a, f); spot(f, name, s, S.at); const m = mouth(a), ex = S.at.x - m.x, ez = S.at.z - m.z, l = hypot(ex, ez) || 1; P.low = .5; P.bow = .8; P.lowBite = 1; P.angry = .8;
        if (!one && !S.tug) { const v = min(3, l * 4); go(a, S, ex / l * v, ez / l * v, atan2(S.at.z - p.z, S.at.x - p.x), dt); P.gape = .6; if (bite(a, f, S, P, name, s, .22 * A.W + .1)) { if (other) S.tug = true; else { f._afHeld = a; S.held = f; } a._afHold = f; S.t = 0; S.tick = .5; wound(a, f, .5, S.at); } }
        else { still(a, S, h, dt); P.mouthTo = S.at; P.hold = 1; P.shake = S.t % 2.2 < .5; hang(a, f, S, dt, name, s); if ((S.tick -= dt) <= 0) { S.tick = .5; blow(a, f, (f.maxHp || 40) / (A.bite * (F.kg > 90 ? 13 : 7)), 0, dx, dz, S.at, false); if (rnd() < .3) wound(a, f, .25, S.at); } }
        if (f.dead) { S.held = null; a._afHold = null; } break;
      }
      case "pant": { still(a, S, atan2(dz, dx), dt); P.pant = 1; P.low = .2; if (S.t > S.T) { a._satT = max(a._satT || 0, 14 + rnd() * 12); part(a, 25); } break; }
      default: act(S, "stalk");
    }
  }
  function take(a, S, f, F, A, name, s, P) {
    P.snap = true; blow(a, f, .3, 0, f.pos.x - a.pos.x, f.pos.z - a.pos.z, S.at, false); wound(a, f, .4, S.at); if (f.dead) return; let T = f._af; if (!T) { engage(f, a, "run"); T = f._af; } S.where = name; S.s = s; S.tick = .4; a._afHold = f;
    if (F.kg < A.kg * 1.5 && T) { const v = max(2.6, hypot(T.vx, T.vz) * .75), hf = face(f); knock(f, T, cos(hf) * .8 - sin(hf) * -s * .5, sin(hf) * .8 + cos(hf) * -s * .5, v); T.lie = F.kg < A.kg * .5 ? 9 : 5; a._afHold = null; act(S, "throat"); } else act(S, "ride", .9 + rnd() * 1.4);
  }
  // ================================================================ WHAT RUNS
  function prey(a, S, dt, P) {
    const A = info(a), p = a.pos, f = S.foe; S.age += dt; S.cd -= dt; P.alert = .7; P.fear = 1; let ax = 0, az = 0, near = null, nd = 1e9;
    for (const o of ON) { if (o._af && o._af.foe === a || o === f) { const x = p.x - o.pos.x, z = p.z - o.pos.z, d = hypot(x, z) || 1; if (d < nd) { nd = d; near = o; } ax += x / d / d; az += z / d / d; } } if (!near) { near = f; nd = fdist(a, f); ax = p.x - f.pos.x; az = p.z - f.pos.z; }
    if (f.dead || !f.group) { release(a); return; }
    const far = S.gone ? 26 : 34, after = f._af && f._af.foe === a && f._af.role !== "greet" && f._af.act !== "pant";
    if (S.act === "back") { still(a, S, atan2(f.pos.z - p.z, f.pos.x - p.x), dt, { turn: .7 }); P.look = f; P.fear = .5; if (nd < 12 && after) act(S, "run", 3); else if (S.t > S.T) part(a, 40); return; }
    // the herd's way, and never straight on
    if (a.herd && a.herd.n > 1 && !S.gone) { ax = ax / (hypot(ax, az) || 1) + cos(a.herd.heading) * .35; az = az / (hypot(ax, az) || 1) + sin(a.herd.heading) * .35; }
    S.wind = max(0, S.wind - dt / A.wind); if (S.jT > 0) S.jT -= dt; else if (after && nd < 3.2 + A.W && S.cd <= 0) { S.jT = .45; S.cd = 1 + rnd() * 1.3; S.jS = rnd() < .5 ? -1 : 1; } const l = hypot(ax, az) || 1; let w = atan2(az / l, ax / l); if (S.jT > 0) w += S.jS * 1.25; const hurtK = a.maxHp ? .72 + .28 * clamp(a.hp / a.maxHp * 1.6, 0, 1) : 1, v = A.run * (.7 + .3 * clamp(S.wind * 2, 0, 1)) * hurtK * (S.gone ? .86 : 1);
    go(a, S, cos(w) * v, sin(w) * v, null, dt, { turn: S.jT > 0 ? 1.4 : 1, acc: 1.15 }); P.tuck = S.gone ? 1 : 0; if (S.jT > .3 && !S.jd) { S.jd = true; kick(p.x, p.z, .5, 0, 0); } else if (!(S.jT > 0)) S.jd = false;
    if (nd > far || !after && nd > 14 && S.t > 2.5 || S.t > 22) act(S, "back", 2 + rnd() * 2);
  }

  // ================================================================ ONE STEP
  function step(a, dt) {
    const S = a._af; if (!S) return false; const A = info(a), f = S.foe;
    if (!A || !FREE(a) || !f || !f.group || !f.group.parent || !info(f)) { release(a); return false; }      // (put away far off, he has a place in the world and no body)
    if (a.state !== "fight" && a.state !== "charge") a.state = "fight"; dt = min(dt, .1);
    if (f.dead) { // it is over: what eats it eats, the others stand a moment
      if (S.role === "hunt" || S.why === "prey") { a._afp = null; a._af = null; a._afHold = null; a._prey = f; a.state = "wander"; const i = ON.indexOf(a); if (i >= 0) ON.splice(i, 1); return false; }
      let next = null; for (const o of ON) if (o !== a && o._af && o._af.foe === a && !o.dead && info(o)) next = o; if (next) S.foe = next; else { release(a, true); return false; } }
    const P = a._afp; P.look = null; P.alert = P.angry = P.fear = P.threat = P.low = P.gape = P.lunge = P.lowBite = P.high = P.rear = P.paw = P.pawT = P.gore = P.toss = P.kick = P.bow = P.crouch = P.hold = P.sniff = P.happy = P.stiff = P.pant = P.shakeY = P.tuck = P.bound = 0; P.mouthTo = P.swat = null; P.shake = P.bark = P.snap = P.quick = false; P.posture = null; P.fl = max(0, (P.fl || 0) - dt * 4);
    S.t += dt; if (A.gait === "canid" && a.species) a.companionBusy = true;
    if (S.act === "down") { down(a, S, dt, P); return true; }
    if (S.act === "rise") { if (A.gait === "canid") { P.posture = S.t < S.T * .45 ? "lie" : "stand"; P.quick = true; } P.fear = .6; if (a._afHeld) { act(S, "down"); return true; } S.vx = S.vz = 0; go(a, S, 0, 0, face(a), dt); if (S.t > S.T) { act(S, S.role === "prey" ? "run" : S.role === "big" ? "watch" : S.role === "harry" ? "spring" : "come", .8); S.hard = true; S.cd = 1.5 + rnd(); } return true; }
    if (S.role === "big") big(a, S, dt, P); else if (S.role === "harry") harry(a, S, dt, P); else if (S.role === "peer") peer(a, S, dt, P); else if (S.role === "greet") greet(a, S, dt, P); else if (S.role === "hunt") hunt(a, S, dt, P); else prey(a, S, dt, P);
    return !!a._af;
  }

  // ================================================================ HOW IT SHOWS
  function lookAt(a, f, out) { const F = info(f), p = a.pos, h = face(a); out.yaw = -wrap(atan2(f.pos.z - p.z, f.pos.x - p.x) - h); out.pitch = atan2(f.pos.y - p.y + (F ? F.W * .75 : .6) - (info(a).W), max(.8, fdist(a, f))); return out; }
  const LK = { yaw: 0, pitch: 0 };
  function beast(a, c, st) {
    const P = a._afp; if (!P) return; c.alert = P.alert || 0; c.angry = P.angry || 0; c.crouch = P.crouch || 0; c.low = P.low || 0; c.gape = P.gape || 0; c.rear = P.rear || 0; c.paw = P.paw || 0; c.pawT = P.pawT || 0; c.gore = P.gore || 0; c.toss = P.toss || 0; c.kick = P.kick || 0; c.bow = P.bow || 0; c.swat = P.swat; c.mouthTo = P.mouthTo; c.shakeY = P.shakeY || (P.shake ? .4 * sin(clock * TAU * 3) : 0); c.graze = c.drink = false; if (!(a.group.userData.beast.up)) c.lie = 0; c.flag = P.fear ? 1 : 0;
    // The same contact event that wounds the target closes the jaw.
    if (P.snap || P.hold) { c.biting = true; c.gape = P.snap ? .08 : .15; }
    if (P.fl > .85) { c.flinch = true; c.flinchS = P.flS || 1; P.fl = .84; }
    if (P.look && P.look.group && !P.mouthTo) { lookAt(a, P.look, LK); c.lookYaw = abs(LK.yaw) > 2.4 ? null : clamp(LK.yaw, -1.35, 1.35); c.lookPitch = clamp(LK.pitch, -.4, .4); } else c.lookYaw = null; void st;
  }
  function canid(a, C) {
    const P = a._afp; if (!P) return; C.alert = P.alert || 0; C.aggr = P.angry || 0; C.fear = max(P.fear || 0, P.tuck || 0); C.threat = P.threat || 0; C.happy = P.happy || 0; C.sniff = P.sniff || 0; C.hold = P.hold || 0; C.shake = !!P.shake; C.lunge = P.lunge || 0; C.gape = P.gape || 0; C.rearUp = P.high || 0; C.lowBite = P.lowBite || 0; C.mouthTo = P.mouthTo; C.bark = !!P.bark; C.bite = !!P.snap; C.yelp = false; C.flinch = P.fl > .5 ? P.fl : 0; C.flinchS = P.flS || 1; C.pant = P.pant ? 1 : null; C.quick = !!P.quick; C.posture = P.posture || "stand"; C.howl = 0; C.idle = false; C.look = null; C.lookYaw = C.lookPitch = 0;
    if (P.crouch) C.threat = max(C.threat, P.crouch);
    if (P.look && P.look.group && C.posture !== "side") { lookAt(a, P.look, LK); if (abs(LK.yaw) < 2.4) { C.lookYaw = clamp(LK.yaw, -1.2, 1.2); C.lookPitch = clamp(LK.pitch, -.5, .5); } }
  }

  CBZ.animalFight = { step: step, engage: engage, hurt: hurt, release: release, look: look, beast: beast, canid: canid, info: info, spot: spot, list: ON };
})();
