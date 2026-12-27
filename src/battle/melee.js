"use strict";
/* src/battle/melee.js — NPC War: MEN FIGHTING WITH THEIR HANDS. Owned by the
   melee agent (docs/npcwar/ARCHITECTURE.md). Lifted out of step.js so the
   fist fight is one file; the fighter brain itself is shared with every game:
   combat_iq's IQ.melee, which hands the exchange to systems/melee.js
   (CBZ.melee, the `verbs` pack) wherever both men have a rig.
   Every src/battle file shares ONE script scope. */

/* THE PUNCH EXCHANGE is combat_iq's own melee brain — close, circle, guard,
   windup, swing — the same beat structure every brawler in the city fights
   with. It writes m.target for the footwork; "swing" is the one frame a blow
   lands, through the same funnel as a bullet. */
/* WHAT A SOLDIER BRINGS TO A FIST FIGHT, once per man. He is not boxing: he
   stands low and wide (ch.fightLow), takes hold of whoever he can reach
   (grapple), and he is wearing a helmet and is not going to sleep off one jab
   (chin: a clean hook on a fresh man rocks him, the second or third drops him). */
function fistMan(m) {
  m.grapple = m.beast ? 0 : 1;
  if (m.char) m.char.fightLow = 1;
  m.chin = 1.5 + 0.5 * lcg();
}
function stepFists(m, tgt, dist, sdt) {
  // a man in the ring round an animal is not trading blows with it: only the ones who have gone in are
  if (m.grapple == null) fistMan(m);
  const mob = m.slot === "mob" ? m._mobSt : null;
  if (m.char) m.char.fightStance = mob === "ring" || mob === "out" ? true : m.char.fightStance;
  if (mob === "hold" && m._grab && m._grab.b === tgt && tgt._mob) { mobHold(m, tgt, sdt); return; }
  if (mob === "in" && dist < (tgt.rad || 0.6) + 1.0) {
    // he has got to it: hold of the part of it nearest him that nobody has
    const kg = bodyKg(tgt), H = tgt._mob || mobOf(tgt), n = H.hold, G = m._grab || (m._grab = { b: null, at: null, k: -1, a: 0, s: 0, x: 0, z: 0, yaw: 0, hx: 0, hy: 0, hz: 0, p: 1, per: 1, n: 0, down: false, t: 0 });
    G.b = tgt; G.n = 0; G.per = m._mbHit = 0.45 + 0.3 * lcg(); G.off = Math.atan2(m.pos.z - tgt.pos.z, m.pos.x - tgt.pos.x) - (tgt.heading || 0);
    if (!mobPlace(m, tgt, H, G)) { m._mobSt = "out"; m._mobT = simT + 0.6; return; }         // (there is no getting near it for his own side)
    m._mobSt = "hold";
    // how long before it is rid of him: a man on its back or round a leg is harder to reach than one at its chest
    m._mobT = simT + (0.9 + 1.5 * lcg()) * (1 + 0.4 * n) * Math.max(0.2, Math.min(1.5, 170 / kg)) * (G.at === "neck" ? 1.8 : G.at === "leg" ? 1.5 : 1);
    H.hold++; MOB.audit.holds++;
    return;
  }
  if (mob) return;
  const mr = meleeReach(m, tgt);
  if (!(dist < (m._vfS && m._vfS.inRing ? 5.2 : mr * 1.9) && CBZ.combatIQ && CBZ.combatIQ.melee)) return;      // (one of a crowd round a man may be standing off: systems/melee.js)
  // `incoming` is how a brawler reads the other man's windup and gets his
  // guard up — without it two NPCs never block each other
  // quit: a beaten fighter gives up (hands up) or runs (systems/melee.js judge)
  // and the page makes it count: a prisoner, or a man routing (ai/squad.js)
  const st = CBZ.combatIQ.melee(m, tgt, sdt,
    { reach: mr, incoming: (tgt._windup || 0) > 0 || (tgt._iqM && tgt._iqM.st === "windup"), quit: TAC.on });
  if (TAC.on && m._vfS && m._vfS.quit && fistQuit(m)) return;
  if (st !== "swing") return;
  /* AND IT MATTERS WHO HE IS HITTING. `m.punch` is a number off the THROWER
     and nothing else, so a civilian's fist used to take the same bite out of
     a 190 kg silverback as out of another man. systems/bodymass.js turns the
     pair into a ratio; man on man is 1.0.
     ...AND WHERE IT LANDED. With the melee layer in, "swing" comes back once
     per blow that actually LANDED on the rig, and IQ.lastBlow(m) says where:
     a jab to the guard and a hook to the jaw are not the same number.
     Feature-detected: 1.0 before systems/melee.js is loaded. */
  /* ...AND HOW HARD. The melee layer measures the blow's FORCE (res.force:
     the swing's power x the body behind it, ~1 a clean full punch), and
     bodymass.js meets a hide with it: a hide is a threshold the force has to
     clear, so a jab off an elephant's flank is nothing at all. */
  const lb = CBZ.combatIQ.lastBlow ? CBZ.combatIQ.lastBlow(m) : null;
  if (lb && lb.target && lb.target.team != null) tgt = lb.target;      // (set on by several he hits the one in front of him)
  const mk = CBZ.meleeScale ? CBZ.meleeScale(m, tgt, lb && lb.force > 0 ? lb.force : 1) : 1;
  const zm = lb && isFinite(lb.dmgMul) ? lb.dmgMul : 1;
  hurtMan(tgt, m.punch * (0.85 + lcg() * 0.4) * mk * zm, { by: m });
  stats[m.team].shots++; stats[m.team].hits++;   // the ledger counts blows thrown and landed
  m.shotsF++; m.hitsF++; gunLedger("fists").shots++; gunLedger("fists").hits++;
}

/* ============================================================ MEN ROUND AN ANIMAL
   "How many men does it take to beat one gorilla" was fifty men walking into
   it: every one of them steered at its body, stood in the pile and hit it until
   he was picked up. Nobody does that. What a crowd does round something that can
   kill any one of them:
     THE RING    they close to just outside what it can reach, all the way round
                 it, and stop there: hands up, shifting, nobody wanting to be
                 the one in front of it. Late comers stand behind them
     GOING IN    a few at a time, out of the ones behind its back, when it is busy
                 with somebody else or has a man in its hands. They get hold of it,
                 hit it, and get out again. The more of them there are, and the
                 more it is hurt, the braver they are
     GIVING WAY  when it turns on a man or comes at him he goes back from it, and
                 the ring opens; the ones behind it come in
     HANGING ON  a man who gets to it takes hold of whatever is nearest him that
                 nobody has yet: one up on its back with his arm across its throat,
                 a man on each foreleg, a man on each hind leg, the rest hammering
                 at its ribs. Each until it shakes him off, which throws him on his
                 back a couple of metres away. Men on it are weight on it: it
                 moves and strikes slower by their mass against its own, slower
                 again for a limb it has to swing with a man on the end of it, and
                 it takes longer to be rid of each one (three men on a silverback is
                 a silverback in trouble; on an elephant they are nothing)
                 (beasts.js beastFight reads m._mobLoad, _mobArms and _wind)
     ITS WIND    nothing that big fights flat out for a minute with men hanging on
                 it. It blows, and it slows; quickest with an arm across its throat
     DOWN        its hind legs held and more weight on it than it can stand under,
                 it goes over. Then everybody who can get to it is on it, knees and
                 fists and boots, where it cannot reach them, until it heaves itself
                 up again and throws the lot of them off
   An animal no bigger than a man (a wolf, a dog) gets none of this: they just
   go for it. thinkMan asks (ai/think.js) once a man has the animal as his mark. */
const MOB = { KG: 95, GAP: 1.25, IN_T: 2.4, FORCE: 1.25, audit: { commits: 0, giveway: 0, holds: 0, thrown: 0 } };
const _mbL = [];
// what there is to hold on to: how far along it (1 its nose, -1 its rump), which side, and how long an
// animal has to be for another man to fit there. One man to a place: past that they get in each other's way
const MOB_AT = [["neck", 0.02, 0, 0], ["arm", 0.42, 1, 0], ["arm", 0.42, -1, 0], ["leg", -0.72, 1, 0], ["leg", -0.72, -1, 0], ["rib", -0.14, 1, 0], ["rib", -0.14, -1, 0],
  ["rump", -1, 0, 0], ["rib", 0.16, 1, 2.4], ["rib", 0.16, -1, 2.4], ["rib", -0.44, 1, 2.4], ["rib", -0.44, -1, 2.4], ["rib", 0.7, 1, 4], ["rib", 0.7, -1, 4]];
const _mbS = { x: 0, z: 0, yaw: 0, hx: 0, hy: 0, hz: 0 };
/* WHERE A MAN STANDS TO HOLD IT THERE, and where his hands go: in its own frame
   (nose +x, its side +z). On its side on the ground it is as wide as it was tall,
   out to the side it fell to. */
function mobStand(b, at, a, s, out) {
  const h = b.heading || 0, c = Math.cos(h), q = Math.sin(h), H = b.bodyH || 1.2, W = (b.bodyW || 0.6) * 0.5, F = b._bx && b._bx.fall, over = F ? F.over || 0 : 0, fs = F ? F.side : 0;
  let x = a * (a > 0 ? b.noseR || 0.8 : -(b.bodyX0 || -0.8)), z = s * (W * 0.8 + 0.30), hx = x * (at === "rump" ? 0.85 : 1), hz = s * W * 0.7, hy = H * (at === "neck" ? 0.62 : at === "arm" ? 0.50 : at === "leg" ? 0.28 : at === "rump" ? 0.42 : 0.60);
  if (at === "neck") hx = (b.noseR || 0.8) * 0.55; else if (at === "rump") x -= 0.42; else if (at !== "rib") x *= 1.45;        // (a shoulder's width from the man next to him, reaching in)
  if (over > 0) {
    // over it: the ones on the side it fell to are at its back or its belly now, a pace farther out
    const z1 = s === 0 ? fs * H * 0.45 : s * fs > 0 ? fs * (H * 0.85 + 0.25) : -fs * (W * 0.5 + 0.28), x1 = at === "neck" ? (b.noseR || 0.8) + 0.30 : x;
    x += (x1 - x) * over; z += (z1 - z) * over; hx += ((at === "neck" ? (b.noseR || 0.8) * 0.7 : at === "rump" ? x + 0.55 : x) - hx) * over; hz += (fs * H * 0.45 - hz) * over; hy += (W * 1.1 - hy) * over;
  }
  out.x = b.pos.x + c * x - q * z; out.z = b.pos.z + q * x + c * z;
  out.hx = b.pos.x + c * hx - q * hz; out.hz = b.pos.z + q * hx + c * hz; out.hy = b.pos.y + hy;
  out.yaw = at === "neck" && over < 0.5 ? Math.PI / 2 - h : Math.atan2(out.hx - out.x, out.hz - out.z);
  return out;
}
function mobPlace(m, b, H, G) {
  let best = -1, bd = 1e9;
  const behind = Math.cos(G.off) < 0.1, bold = ((m.i * 7919 + 13) % 97) / 97;
  for (let k = 0; k < MOB_AT.length; k++) {
    const P = MOB_AT[k], o = H.took[k];
    if (o && o !== m || (b.bodyL || 1.5) < P[3]) continue;
    if (P[0] === "neck" && (!behind || bold < 0.35 || (b.bodyH || 1) > 1.9)) continue;       // (up on its back: from behind it, the ones who dare, and nothing he could not get his arms round)
    mobStand(b, P[0], P[1], P[2], _mbS);
    let d = Math.hypot(_mbS.x - m.pos.x, _mbS.z - m.pos.z);
    if (P[0] === "neck") d -= 0.6; else if (P[0] === "leg" && H.hold > 0) d -= 0.4;          // (somebody has it busy: go for its legs)
    if (d < bd) { bd = d; best = k; }
  }
  if (best < 0) return false;
  H.took[best] = m; G.k = best; G.at = MOB_AT[best][0]; G.a = MOB_AT[best][1]; G.s = MOB_AT[best][2];
  return true;
}
function mobOf(b) {
  const H = b._mob || (b._mob = { at: -9, men: [], n: 0, R: 0, cap: 1, goAt: 0, hold: 0, x: b.pos.x, z: b.pos.z, vx: 0, vz: 0, took: MOB_AT.map(function () { return null; }), room: MOB_AT.filter(function (P) { return (b.bodyL || 1.5) >= P[3]; }).length, tip: 0, wind: 1 });
  if (simT - H.at < 0.3) return H;
  const dt = Math.min(1, simT - H.at);
  if (H.at > 0) { H.vx = (b.pos.x - H.x) / dt; H.vz = (b.pos.z - H.z) / dt; }
  H.x = b.pos.x; H.z = b.pos.z; H.at = simT;
  const L = H.men; L.length = 0;
  H.hold = 0; H.inN = 0;
  for (let k = 0; k < H.took.length; k++) { const o = H.took[k]; if (o && (o.dead || o._mobSt !== "hold" || o._grab.b !== b || o._grab.k !== k)) H.took[k] = null; }
  // (the ring stands off by what it can reach, and a stride)
  H.R = Math.max(b.reach || 2, (b.rad || 0.6) + 1.2) + 1.35;
  H.cap = Math.max(4, Math.floor(6.283 * H.R / MOB.GAP));
  const near = fineNear(b.pos.x, b.pos.z, H.R + 14, _mbL);
  for (let i = 0; i < near.length; i++) {
    const m = near[i];
    if (!m.fists || m.dead || m.fled || m.routed || m.you || m.team === b.team || m._apeHeld || m._apeFlying || m._tossed || knockedDown(m)) continue;
    const dx = m.pos.x - b.pos.x, dz = m.pos.z - b.pos.z;
    m._mbD = Math.hypot(dx, dz); m._mbA = Math.atan2(dx, dz);
    if (m._mobSt === "in" || m._mobSt === "hold") { H.inN++; if (m._mobSt === "hold") H.hold++; }
    L.push(m);
  }
  H.n = L.length;
  // the nearest make the ring, the rest a second one behind; each keeps his bearing, spread even
  L.sort(function (p, q) { return p._mbD - q._mbD; });
  for (let k = 0; k * H.cap < L.length && k < 4; k++) {
    const part = L.slice(k * H.cap, (k + 1) * H.cap).sort(function (p, q) { return p._mbA - q._mbA; });
    const n = part.length, st = 6.283185 / n;
    let sx = 0, sz = 0;
    for (let i = 0; i < n; i++) { const e = part[i]._mbA - i * st; sx += Math.sin(e); sz += Math.cos(e); }
    const a0 = Math.atan2(sx, sz);
    for (let i = 0; i < n; i++) { part[i]._mbSlot = a0 + i * st; part[i]._mbRing = k; }
  }
  // the weight on it, for its own legs and arms
  b._mobLoad = H.hold * MAN_KG * 0.55 / Math.max(40, bodyKg(b));
  if (H.hold > (H.maxHold || 0)) H.maxHold = H.hold;
  mobWear(b, H, dt);
  return H;
}
/* WHAT THEY ARE DOING TO IT: its limbs, its wind, its feet. */
function mobWear(b, H, dt) {
  const T = H.took, arms = (T[1] ? 1 : 0) + (T[2] ? 1 : 0), legs = Math.min(2, (T[3] ? 1 : 0) + (T[4] ? 1 : 0) + (T[7] ? 0.5 : 0)), F = b._bx && b._bx.fall, ld = b._mobLoad;
  b._mobArms = arms;
  if (H.hold) H.wind -= dt * (0.003 * H.hold + (T[0] ? 0.012 : 0)) * Math.min(1, ld * 1.6); else H.wind += dt * 0.012;
  b._wind = H.wind = Math.max(0.4, Math.min(1, H.wind));
  if (F || b.dead || b.swim || (CBZ.apeOwns && CBZ.apeOwns(b))) { H.tip = 0; return; }
  // more of them than it can stand under (an animal is twice as strong as men of its weight), and a leg it
  // cannot put where it wants: that is over, a second or so after it begins to go
  const push = ld * (0.62 + 0.40 * legs), stand = 2.2 * (0.5 + 0.5 * b.hp / Math.max(1, b.maxHp)) * (0.55 + 0.45 * H.wind);
  H.tip = legs && H.hold > 2 && push > stand ? H.tip + dt * Math.min(2, push / stand) : Math.max(0, H.tip - dt);
  if (H.tip < 0.7) return;
  H.tip = 0; MOB.audit.downs = (MOB.audit.downs || 0) + 1;
  // away from the man who has its leg; both of them, away from the heavier side
  const s = T[3] && T[4] ? (T[1] || T[5] ? 1 : -1) : T[3] ? 1 : -1, h = b.heading || 0;
  CLASH.fall(b, Math.sin(h) * s, -Math.cos(h) * s, 1.4 + lcg());
}
/* ONE MAN ON IT, one step: he goes where it goes, hits, and is thrown off. */
function mobHold(m, b, sdt) {
  const H = b._mob, kg = bodyKg(b), G = m._grab, F = b._bx && b._bx.fall, down = !!F && F.over > 0.6 && !(F.u > 0.15);
  mobStand(b, G.at, G.a, G.s, _mbS);
  // (knocked off it, or carried off in its fist, since: he has not got hold of anything)
  if (Math.hypot(_mbS.x - m.pos.x, _mbS.z - m.pos.z) > 2.4 + (b.rad || 0.6)) { mobLet(m, H); m._mobT = simT + 1.5; return; }
  const k = Math.min(1, sdt * (down ? 6 : 9));
  m.pos.x += (_mbS.x - m.pos.x) * k; m.pos.z += (_mbS.z - m.pos.z) * k;
  HOST.resolveCircle(m.pos, m.rad || 0.45, m.pos.y, 1.8);
  m.pos.y = HOST.bodyY(m, m.pos.x, m.pos.z);
  G.hx = _mbS.hx; G.hy = _mbS.hy; G.hz = _mbS.hz; G.yaw = _mbS.yaw; G.t = simT; G.down = down;
  let dy = G.yaw - m.yaw; while (dy > Math.PI) dy -= 6.283185; while (dy < -Math.PI) dy += 6.283185;
  m.yaw += dy * Math.min(1, sdt * 10); m.group.rotation.y = m.yaw;
  /* HIS FISTS. On his feet, only the ones at its ribs and its forelegs have one free; the
     man on its back is choking it and the ones on its hind legs are holding on. When it is
     down they all have, and they have the ground under them and it is its head and its
     throat: a boot or a knee with his weight behind it, not a jab off one foot. */
  const free = down || G.at === "rib" || G.at === "arm";
  if (free) m._mbHit -= sdt;
  G.p = free ? 1 - Math.max(0, m._mbHit) / G.per : 0;
  if (m._mbHit <= 0) {
    G.per = m._mbHit = (down ? 0.80 : G.at === "arm" ? 1.1 : 0.78) + 0.45 * lcg(); G.n++;
    hurtMan(b, m.punch * (0.85 + lcg() * 0.4) * (CBZ.meleeScale ? CBZ.meleeScale(m, b, down ? 2 : MOB.FORCE) : 1), { by: m });
    stats[m.team].shots++; stats[m.team].hits++; m.shotsF++; m.hitsF++; gunLedger("fists").shots++; gunLedger("fists").hits++;
  }
  // (it is on its side: nobody is thrown off until it gets up, and then all of them are, one after another)
  if (F && !b.dead) { m._mobT = F.u > 0 ? Math.min(m._mobT, simT + 0.15 + 0.7 * (((m.i * 7919 + 13) % 97) / 97)) : simT + 1; if (!(F.u > 0)) return; }
  if (simT < m._mobT && !b.dead) return;
  mobLet(m, H);
  m._mobT = simT + 2.5 + 3 * lcg();
  if (b.dead) return;                                                // (it is over: he lets go of it and gets up)
  // shaken off
  const dx = m.pos.x - b.pos.x, dz = m.pos.z - b.pos.z, l = Math.hypot(dx, dz) || 1, v = Math.min(5, 2.7 + kg / 260 + lcg());
  MOB.audit.thrown++;
  addKnock(m, dx / l * v, dz / l * v, b, {});
}
function mobLet(m, H) {
  const G = m._grab;
  if (H && G && G.k >= 0 && H.took[G.k] === m) H.took[G.k] = null;
  if (H) H.hold = Math.max(0, H.hold - 1);
  m._mobSt = "out";
}
function mobThink(m, b) {
  if (m._mobSt === "hold" && (!m._grab || m._grab.b !== b)) m._mobSt = null;      // (that one is dead: this is another)
  if (!b.beast || bodyKg(b) < MOB.KG || HOST.water) { m._mobSt = null; return false; }
  const H = mobOf(b);
  const dx = b.pos.x - m.pos.x, dz = b.pos.z - m.pos.z, d = Math.hypot(dx, dz) || 1;
  if (H.n < 3 || d > H.R + 14) { m._mobSt = null; return false; }     // (alone, or nearly: he fights or runs)
  const ux = dx / d, uz = dz / d;
  const hx = Math.cos(b.heading || 0), hz = Math.sin(b.heading || 0);      // (an animal's nose is +X)
  const front = -(ux * hx + uz * hz);                                    // 1: it is facing him, -1: he is behind it
  const busy = !!(CBZ.apeOwns && CBZ.apeOwns(b)) || (b._atkAnim != null && b._atkAnim >= 0 && b.tgt !== m) || (b.tgt && b.tgt !== m && !b.tgt.dead && front < 0.2);
  const closing = -(H.vx * ux + H.vz * uz);                              // m/s it is coming at him
  const trait = ((m.i * 7919 + 13) % 97) / 97, F = b._bx && b._bx.fall, down = !!F && !(F.u > 0);
  m.slot = "mob"; m.sees = true;
  if (m._mobSt === "hold") { m.target.set(m.pos.x, 0, m.pos.z); m.mobV = 1; return true; }      // (mobHold has him, every step)
  if (m._mobSt === "in") {
    if (simT < m._mobT && (down || !(front > 0.75 && b.tgt === m && d < H.R))) {
      m.target.set(b.pos.x - ux * ((b.rad || 0.6) + 0.35), 0, b.pos.z - uz * ((b.rad || 0.6) + 0.35));
      m.mobV = d > 3 ? 5.2 : 3.2;
      return true;
    }
    m._mobSt = "out"; m._mobT = simT + 1.6 + 2.4 * trait;             // out of it, and his breath back
    if (CBZ.combatIQ && CBZ.combatIQ.meleeReset) CBZ.combatIQ.meleeReset(m);
  }
  // it is on him, or coming: back from it, and off its line
  // (when he has seen that it is: a third of a second for the quick, most of a
  // second for the slow, and one in six stands there and takes it)
  const huge = bodyKg(b) > 900;
  const threat = !down && d < H.R + 2 && front > (huge ? 0.35 : 0.55) && (huge || closing > 1.6 || (b.tgt === m && d < H.R - 0.2));
  /* (Something of a ton and more is another matter: its reach is longer than it
     looks, and half the men in front of it freeze. Given a cat's worth of
     footwork they danced round an elephant that never laid its trunk on them.
     It walks: being in front of it is the danger, however slowly it comes.) */
  if (!threat) m._mbSaw = 0; else if (!m._mbSaw) m._mbSaw = simT + 0.3 + 0.55 * trait + (huge ? 0.7 : 0) + (((m.i * 31) % 6) < (huge ? 3 : 1) ? 9 : 0);
  if (threat && simT > m._mbSaw) {
    const sg = trait < 0.5 ? -1 : 1;
    m.target.set(m.pos.x - ux * 2.6 + uz * sg * 2.4, 0, m.pos.z - uz * 2.6 - ux * sg * 2.4);
    m.mobV = closing > 3.5 || d < H.R - 1 ? 4.8 : 2.4;
    if (m.mobV > 4) m.sees = false;                                      // (he turns and runs those few strides)
    if (m._mobSt !== "back") MOB.audit.giveway++;
    m._mobSt = "back";
    steerAroundWalls(m);
    return true;
  }
  // (he has not moved: rooted, not drifting back to his place in the ring at its pace)
  if (threat && huge) { m.target.set(m.pos.x, 0, m.pos.z); m.mobV = 0.5; m._mobSt = "ring"; return true; }
  /* WHOSE TURN. One man at a time makes up his mind, and only so many are in
     there together: two for a handful of men, six or seven for a crowd, more when
     it has one of theirs in its hands or it is failing. */
  const hurt = 1 - b.hp / Math.max(1, b.maxHp);
  const most = Math.round(Math.min(8, 2 + H.n * 0.13)) + (busy ? 2 : 0) + (hurt > 0.5 ? 2 : 0) + (down ? 2 : 0);        // (it is on the ground: now)
  if (simT > H.goAt && H.inN < Math.min(most, H.room) && d < H.R + 2.2 && !(m._mobSt === "out" && simT < m._mobT) && (down || front < (busy ? 0.35 : -0.15)) && m.hp > m.maxHp * 0.35) {
    H.goAt = simT + (down ? 0.06 : 0.12 + 0.25 * lcg());
    if (down || lcg() < 0.45 + 0.4 * trait + hurt * 0.4) {
      m._mobSt = "in"; m._mobT = simT + MOB.IN_T + 1.4 * lcg() + hurt; H.inN++;
      MOB.audit.commits++;
      m.target.set(b.pos.x, 0, b.pos.z); m.mobV = 5.2;
      return true;
    }
  }
  if (m._mobSt !== "out" || simT > m._mobT) m._mobSt = "ring";
  // his place in the ring; he shifts in it, he does not patrol
  const R = H.R + (m._mbRing || 0) * 1.7 + (m._mobSt === "out" ? 0.6 : 0) + 0.35 * Math.sin(simT * 0.7 + trait * 6.28);
  const a = m._mbSlot != null ? m._mbSlot : Math.atan2(-ux, -uz);
  const gx = b.pos.x + Math.sin(a) * R, gz = b.pos.z + Math.cos(a) * R;
  // (never through it to the far side: round it)
  let da = a - Math.atan2(-ux, -uz);
  while (da > Math.PI) da -= 6.283185; while (da < -Math.PI) da += 6.283185;
  if (Math.abs(da) > 0.7 && d < H.R + 6) {
    const na = Math.atan2(-ux, -uz) + (da > 0 ? 0.6 : -0.6), Rr = Math.max(R, d);
    m.target.set(b.pos.x + Math.sin(na) * Rr, 0, b.pos.z + Math.cos(na) * Rr);
  } else m.target.set(gx, 0, gz);
  const off = Math.hypot(m.target.x - m.pos.x, m.target.z - m.pos.z);
  m.mobV = d > H.R + 7 ? 5.2 : off > 2.5 ? 3.0 : 1.5;
  steerAroundWalls(m);
  return true;
}

/* A MAN ON THE FLOOR IS NOT STEERED. A knockdown (verbs_strike: a.ko, the
   rig's koPose / fall) owns his body until he gets up; the march, the
   footwork and the possessed man's stick all wait. */
function knockedDown(m) {
  if (!m || m.beast || m.vehicle) return false;
  if (m.ko > 0) return true;
  const ch = m.char;
  return !!(ch && (ch.koPose || (ch.fall && ch.fall.on)));
}
