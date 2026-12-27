"use strict";
/* src/battle/flames.js — NPC War: WHAT A BURNING HULL LOOKS LIKE.

   A tank on fire was a fountain of soft orange discs, one lot off the rig and one
   off hulls.js. The engine has real fire, marched through a volume (systems/volfx.js,
   the one a rocket and a burning pile of debris use). There are ten of those and they
   cost what they cover, so the ones nearest the lens get them:

     blaze   where the fire is in it, growing with it, streaming out behind while it drives
     cook    out of every open hatch while the propellant goes: a jet as high as a house
     deck    a second seat, once the whole hull is alight

   Further off the discs are what they always were, a few pixels. u.flamed tells hulls.js
   and the rigs that somebody else is drawing it. */
CBZ.npcwar.onBoot(function () {
  const M = CBZ.npcwar.machines;
  if (!M) return;
  const CAP = CBZ.isMobileDevice || CBZ.deviceClass === "phone" ? 3 : 6,
    FAR = 210,
    ON = [],
    WANT = [],
    P = new THREE.Vector3();
  let t = 0;
  const RAY = new THREE.Raycaster(),
    DOWN = new THREE.Vector3(0, -1, 0),
    Q = new THREE.Vector3(),
    HIT = [];
  /* A FIRE SITS ON SOMETHING. The place is a box in a table, and over the gap between a
     cab and its load it hung in the air: the first time, the hull itself is asked where its
     skin is there, going in toward the middle until there is some. Kept as (how far in, how
     much lower), so it turns and drives with the hull. */
  function seat(u, k, p) {
    const key = u.dead ? k : "live" + k,
      S = u._seat || (u._seat = {});
    if (S[key]) return S[key];
    const r = (S[key] = { s: 0, dy: -0.15 });
    if (!u.group || typeof k === "number") return r;
    for (let i = 0; i < 4; i++) {
      const s = i * 0.27;
      Q.set(p.x + (u.pos.x - p.x) * s, u.pos.y + (u.vheight || 2.4) + 2.5, p.z + (u.pos.z - p.z) * s);
      RAY.set(Q, DOWN);
      RAY.far = (u.vheight || 2.4) + 2.2;
      HIT.length = 0;
      try {
        RAY.intersectObject(u.group, true, HIT);
      } catch (e) {
        return r;
      }
      // (the skin nearest to where the table says: from above, a rotor's hub is the first thing hit)
      let b = null,
        bd = 9;
      for (let j = 0; j < HIT.length; j++) {
        const o = HIT[j].object,
          y = HIT[j].point.y,
          d = Math.abs(y - p.y);
        if (!o.isMesh || !o.visible || (o.material && o.material.transparent) || y < u.pos.y + 0.6 || d > bd) continue;
        b = HIT[j];
        bd = d;
      }
      if (b) {
        r.s = s;
        r.dy = b.point.y - 0.12 - p.y;
        return r;
      }
    }
    return r;
  }
  function where(u, k, out) {
    if (k === "blaze") M.blazeAt(u, out);
    else if (k === "deck") M.deckAt(u, out);
    else return M.ventAt(u, k, out);
    const q = seat(u, k, out);
    out.x += (u.pos.x - out.x) * q.s;
    out.z += (u.pos.z - out.z) * q.s;
    out.y += q.dy;
    return out;
  }
  function size(u, k) {
    const s = Math.max(0.55, Math.min(1.25, (u.vlen || 3) / 3.6));
    if (typeof k === "number")
      return u.cook ? Math.max(0.3, 1.15 * Math.min(1, u.cook.t / 0.9) * Math.min(1, (u.cook.dur - u.cook.t) / 0.8 + 0.2)) * s : 0.3;
    const b = u.blaze ? u.blaze.k : 0;
    return k === "deck" ? (0.3 + 1.7 * (b - 0.45)) * s : (0.35 + 2 * b) * s;
  }
  function want(u, k, w) {
    let q = null;
    for (let i = 0; i < ON.length; i++)
      if (ON[i].u === u && ON[i].k === k) {
        q = ON[i];
        break;
      }
    WANT.push({ u: u, k: k, w: q ? w * 0.8 : w, on: q });
  } // (one that is lit is not given up for the sake of a metre)
  function pick() {
    WANT.length = 0;
    M.busy.forEach(function (u) {
      const d = Math.sqrt(camDist2(u.pos));
      if (d > FAR) return;
      const C = u.cook;
      if (C && C.dur && !C.done) {
        const n = Math.min(d < 90 ? 3 : 1, M.vents(u));
        for (let i = 0; i < n; i++) want(u, i, d * (0.4 + i * 0.35));
      }
      if (u.blaze && u.blaze.k > 0.04) {
        want(u, "blaze", d);
        if (u.blaze.k > 0.62 && u.dead && d < 90) want(u, "deck", d * 1.7 + 12);
      }
    });
    WANT.sort(function (a, b) {
      return a.w - b.w;
    });
    for (let i = 0; i < ON.length; i++) ON[i].keep = false;
    for (let i = 0; i < WANT.length && i < CAP; i++) if (WANT[i].on) WANT[i].on.keep = true;
    for (let i = ON.length - 1; i >= 0; i--) {
      const q = ON[i];
      if (q.keep && q.h.alive) continue;
      q.h.out(q.u.blaze ? 0.5 : 2.5);
      ON.splice(i, 1);
    }
    for (let i = 0, n = 0; i < WANT.length && i < CAP && n < 2; i++) {
      const w = WANT[i];
      if (w.on && w.on.h.alive) continue;
      n++;
      where(w.u, w.k, P);
      const jet = typeof w.k === "number";
      let h = null;
      try {
        h = CBZ.volfx.fire(P.x, P.y, P.z, { size: size(w.u, w.k), dur: 1e5, tall: jet ? 3.4 : 1, smoke: jet ? 0.35 : 1 });
      } catch (e) {
        h = null;
      }
      if (h && h.set) ON.push({ u: w.u, k: w.k, h: h, keep: true });
    }
    M.busy.forEach(function (u) {
      let on = false;
      for (let i = 0; i < ON.length; i++)
        if (ON[i].u === u) {
          on = true;
          break;
        }
      u.flamed = on;
      if (u.rig) u.rig.flamed = on;
    });
  }
  M.parts.push(function (dt) {
    if (!CBZ.volfx || !CBZ.volfx.fire) return;
    t -= dt;
    if (t <= 0) {
      t = 0.25;
      pick();
    }
    if (!ON.length) return;
    const W = CBZ.npcwar.veil ? CBZ.npcwar.veil.wind : null,
      wx = W ? W.x : 0,
      wz = W ? W.z : 0;
    for (let i = 0; i < ON.length; i++) {
      const q = ON[i],
        u = q.u,
        v = u.dead ? 0 : u.ds.v || 0;
      where(u, q.k, P);
      q.h.set(P.x, P.y, P.z, size(u, q.k), Math.sin(u.h) * v - wx, Math.cos(u.h) * v - wz);
    }
  });
});
