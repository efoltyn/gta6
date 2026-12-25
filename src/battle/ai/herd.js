"use strict";
/* src/battle/ai/herd.js — NPC War: THE HUNT. Both ends of it.

   Prey used to have one rule (run straight away from whoever had you marked, at one
   speed, for ever) and a pack had none (every wolf its own zebra), so eight wolves and
   four zebras were two lines of animals running over the horizon.

     herdThink      an animal that lives in a herd: it grazes; something comes inside its
                    distance or a mate starts, and the herd goes together. Each keeps with
                    the others, breaks sideways when teeth are at its heels, has a wind
                    that runs out, kicks behind it, and with no wind left turns and
                    fights with its feet. Clear of them for long enough, it has got away.
     herdQuarry     who a hunter goes for: the near one, the slow one, the one hurt, the
                    one its own pack is already on, until there are enough on it
     herdGoal       how it gets there: a stalk while it is unnoticed, then the rush, half
                    the pack at the animal and half at where it is going

   Asked by think.js. The run's pace is m.paceV (step.js). Horses have a brain of their
   own (units/species/horse.js). */
const HERD = {
  //                 top m/s  wind s  notice m
  RUN: { zebra: [15.5, 13, 34], whitetail_deer: [16, 10, 38], white_stag: [15.5, 12, 38], elk: [16, 13, 36], caribou: [16.5, 16, 36], giraffe: [13.5, 16, 40],
    cow: [8.5, 9, 22], pig: [7.5, 7, 16], sheep: [8.5, 8, 24], goat: [9.5, 9, 24], mountain_goat: [11, 11, 30], cottontail_rabbit: [12, 7, 20], jackrabbit: [16, 9, 24],
    snowshoe_hare: [13, 8, 22], raccoon: [6.5, 7, 16], chicken: [5, 6, 10] },
  KICK: /zebra|deer|stag|elk|caribou|giraffe|cow/, FIGHT: /zebra|stag|elk|caribou|giraffe|cow|deer|goat|pig/,
  audit: { bolts: 0, kicks: 0, bay: 0, away: 0, jinks: 0 },
  row: function (m) { return m._herd !== undefined ? m._herd : (m._herd = m.beast && !m.swim && !m.you && m.species && HERD.RUN[m.species.id] || null); },
  top: function (m) { return m.kit && m.kit.stats && m.kit.stats.chase || m.tn.chase; },       // (a lion's file writes tn.chase as it goes)
  // hunts by stalk and rush: the cats and the dogs, and the bears
  hunter: function (m) { const w = CLASH.way(m); return (w === "cat" || w === "dog" || w === "bear") && !(m.tn && m.tn.prey); },
};
function herdThink(m, dt) {
  const R = HERD.row(m);
  if (!R || m.you || over) return false;
  let H = m._hd;
  if (!H) H = m._hd = { on: false, t: 0, wait: 0, v: 0, wind: 1, own: 0.86 + hash1(m.i * 7 + 3) * 0.2, a: m.heading || 0, jk: 0, jd: 1, clear: 0, kick: 0, gz: 0, hp: m.hp, bay: 0 };
  // what is near: the enemies that count, and the herd
  let e = null, ed = 1e9, ex = 0, ez = 0, close = 0, hx = 0, hz = 0, hn = 0, vx = 0, vz = 0, sx = 0, sz = 0, start = false;
  const st = men.length > 260 ? 3 : 1;
  for (let i = st > 1 ? (m.i + (simT * 4 | 0)) % st : 0; i < men.length; i += st) {
    const o = men[i]; if (o === m || o.dead || o.fled) continue;
    const dx = m.pos.x - o.pos.x, dz = m.pos.z - o.pos.z, d2 = dx * dx + dz * dz;
    if (o.team !== m.team) {
      if (o.downed) continue;
      const d = Math.sqrt(d2) || 1; if (d < ed) { ed = d; e = o; }
      if (d < 60) { const w = 1 / (d * d + 6); ex += dx / d * w; ez += dz / d * w; } if (d < 6) close++;
    } else if (d2 < 2500) {
      const h = o._hd; hx += o.pos.x; hz += o.pos.z; hn++;
      if (h && h.on) { vx += Math.cos(o.heading); vz += Math.sin(o.heading); start = start || h.t > 0.15; }
      const keep = (m.noseR || 1) * 2.1; if (d2 < keep * keep) { const d = Math.sqrt(d2) || 0.1; sx += dx / d * (keep - d) / keep; sz += dz / d * (keep - d) / keep; }
    }
  }
  if (!e && st > 1) return true;
  const hit = m.hp < H.hp - 0.5; H.hp = m.hp;
  m.tgt = null; m.losBadT = 0;
  if (!H.on) {
    // GRAZING: head down, a step or two; some of them look up
    const gun = e && e.armed && !e.fists && !e.beast;
    if (hit || start || ed < R[2] * (0.8 + 0.4 * hash1(m.i * 13 + 1)) * (e.beast && e._hq && CLASH.way(e) === "cat" ? 0.55 : 1) || (gun && ed < 120 && simT > 2)) { H.wait += dt; if (hit || H.wait > (start ? 0.12 : 0.05) + 0.3 * hash1(m.i * 5 + 2)) { H.on = true; H.t = 0; H.v = 2; HERD.audit.bolts++; } }
    m.state = "wander"; m.slot = "graze"; m.paceV = 0.7;
    H.gz -= dt; if (H.gz <= 0) { H.gz = 2.5 + lcg() * 5; const a = lcg() * 6.283, r = lcg() < 0.45 ? 0 : 2 + lcg() * 3; H.gx = m.pos.x + Math.cos(a) * r; H.gz2 = m.pos.z + Math.sin(a) * r; }
    m.target.set(H.gx, 0, H.gz2);
    if (!H.on) return true;
  }
  // RUNNING
  H.t += dt; m.state = "flee"; m.slot = "fallback";
  const load = m._bx ? m._bx.load : 0, run = H.t < R[1] * H.own ? 1 : Math.max(0.52, 1 - (H.t - R[1] * H.own) / (R[1] * 2.6)), hurt = 0.62 + 0.38 * Math.max(0, m.hp / m.maxHp);
  H.wind = run;
  const top = R[0] * H.own * run * hurt;
  H.v += Math.max(-9 * dt, Math.min((R[0] * 0.75) * dt, top - H.v));
  // the way out: from them, with the others, off each other
  const el = Math.hypot(ex, ez) || 1, hh = m.heading || 0;
  let ax = ex / el * (ed < 25 ? 1.5 : 1), az = ez / el * (ed < 25 ? 1.5 : 1);
  if (!e || ed > 60) { ax = Math.cos(hh); az = Math.sin(hh); }
  if (hn) { const cx = hx / hn - m.pos.x, cz = hz / hn - m.pos.z, cl = Math.hypot(cx, cz) || 1, k = cl > 7 ? 0.45 : 0.1; ax += cx / cl * k + sx * 0.8; az += cz / cl * k + sz * 0.8; const vl = Math.hypot(vx, vz); if (vl > 0.1) { ax += vx / vl * 0.7; az += vz / vl * 0.7; } }
  ax += Math.cos(hh) * 0.7; az += Math.sin(hh) * 0.7;
  // it bends round rather than running off the field: they go in a great curve
  const cr = Math.hypot(m.pos.x - HOST.cx, m.pos.z - HOST.cz), far = Math.max(70, (HOST.gap || 150) * 0.7);
  if (cr > far) { const o = Math.min(1.6, (cr - far) / 30), ux = (m.pos.x - HOST.cx) / cr, uz = (m.pos.z - HOST.cz) / cr, s = (-uz * ax + ux * az) >= 0 ? 1 : -1; ax += (-uz * s - ux * 0.6) * o; az += (ux * s - uz * 0.6) * o; }
  // teeth at its heels: it breaks to the side, hard, and that is what saves it
  H.jk -= dt;
  if (ed < 5.5 && H.jk <= 0 && load < 0.05) { H.jk = 0.9 + lcg() * 0.9; H.jd = e && ((m.pos.x - e.pos.x) * -Math.sin(hh) + (m.pos.z - e.pos.z) * Math.cos(hh)) > 0 ? 1 : -1; if (lcg() < 0.3) H.jd = -H.jd; HERD.audit.jinks++; }
  let a = Math.atan2(az, ax); if (H.jk > 0.45) a = hh + H.jd * 1.15;
  m.target.set(m.pos.x + Math.cos(a) * 16, 0, m.pos.z + Math.sin(a) * 16);
  if (Math.abs(Math.atan2(Math.sin(a - hh), Math.cos(a - hh))) > 0.8) H.v = Math.max(3, H.v - 7 * dt);
  m.paceV = H.v;
  steerAroundWalls(m);
  // the hind feet: at what is behind it, or hanging on it
  H.kick -= dt;
  if (e && ed < beastKeep(m, e) + 1.1 && H.kick <= 0 && !(m._bx && m._bx.fall) && HERD.KICK.test(m.species.id)) {
    const back = ((e.pos.x - m.pos.x) * Math.cos(hh) + (e.pos.z - m.pos.z) * Math.sin(hh)) / (ed || 1);
    H.kick = 0.7 + lcg() * 1.1;
    if (back < 0.25 || load > 0) {
      const B = CLASH.bx(m); B.v[0] -= 5.5; B.v[5] -= 1.2; HERD.audit.kicks++;                  // rump up, head down
      if (lcg() < 0.45) { const ux = (e.pos.x - m.pos.x) / (ed || 1), uz = (e.pos.z - m.pos.z) / (ed || 1), kv = Math.min(5, 2.2 * Math.pow(bodyKg(m) / bodyKg(e), 0.5));
        hurtMan(e, m.tn.dmg * (0.3 + lcg() * 0.6), { by: m }); if (e.beast && !e.dead) { CLASH.shake(e, ux, uz, kv, 0.8); addKnock(e, ux * kv, uz * kv, m, { noDown: true, noFling: true }); if (e._bx && e._bx.grip) CLASH.drop(e); if (e._cf && e._cf.ph === "hold") { e._cf.ph = "retreat"; e._cf.pt = 0; e._cf.grip = null; } CLASH.topple(e, ux, uz, kv, m); } }
    }
  }
  // NO WIND AND NOWHERE TO GO: it turns on them
  if (e && HERD.FIGHT.test(m.species.id) && ed < m.reach + 2.2 && run < 0.75 && load < 0.4) { if (!H.bay) { H.bay = 1; HERD.audit.bay++; } m.tgt = e; m.state = "charge"; m.paceV = 0; H.v = 0; return true; }
  // clear of them
  H.clear = ed > 75 ? H.clear + dt : 0;
  if (H.clear > 9 || H.t > 100) { m.fled = true; HERD.audit.away++; }
  return true;
}
function hash1(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
// ---- the hunters
function herdQuarry(m, tgt) {
  if (!HERD.hunter(m) || !tgt || !tgt.beast || !HERD.row(tgt)) return tgt;
  const Q = m._hq || (m._hq = { at: 0 });
  if (simT < Q.at && !tgt.dead) return tgt;
  Q.at = simT + 0.7 + (m.i % 5) * 0.1;
  const kg = bodyKg(m); let best = tgt, bs = 1e9;
  for (let i = 0; i < men.length; i++) {
    const o = men[i]; if (o.team === m.team || o.dead || o.fled || !o.beast) continue;
    const d = Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z); if (d > 120) continue;
    let on = 0; for (let j = 0; j < men.length; j++) { const q = men[j]; if (q !== m && q.tgt === o && !q.dead && q.team === m.team) on += bodyKg(q); }
    const need = bodyKg(o) * 0.9 + kg, h = o._hd;
    let s = d - (o === tgt ? 9 : 0) - 26 * (1 - o.hp / o.maxHp) - (h ? (1.06 - h.own) * 60 : 0) - (o._bx && (o._bx.load > 0 || o._bx.fall) ? 12 : 0);
    s += on < need ? -Math.min(22, on / kg * 7) : 14 + (on - need) / kg * 6;
    if (s < bs) { bs = s; best = o; }
  }
  return best;
}
// where a hunter goes and how fast; false: not a hunt
function herdGoal(m, tgt, d) {
  const h = tgt && tgt._hd; m.paceV = 0;
  if (!h || !HERD.hunter(m) || !HERD.row(tgt)) return false;
  const c = HERD.top(m), cat = CLASH.way(m) === "cat";
  if (!h.on) { m.paceV = d > (cat ? 50 : 62) ? Math.min(c * 0.75, 10) : d > (cat ? 21 : 34) ? 4.6 : 0; m.target.set(tgt.pos.x, 0, tgt.pos.z); return true; }
  if (d < 6) return false;
  // half of them run at it, half at where it will be
  const lead = (m.i & 1 ? 0.95 : 0.35) * Math.min(3, d / Math.max(4, c)), v = tgt.speed || 0, hh = tgt.heading || 0;
  m.target.set(tgt.pos.x + Math.cos(hh) * v * lead, 0, tgt.pos.z + Math.sin(hh) * v * lead);
  return true;
}
