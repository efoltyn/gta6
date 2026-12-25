/* ============================================================
   city/getout.js — THE HOUSE IS ON FIRE: WHO IS IN IT GETS OUT, AND NOBODY GOES IN.

   A shop burned, and its keeper stood behind the counter till the smoke had him; a
   customer walked in at the door and waited to be served.

     SEEN     within a few seconds of the first flame, each in his own time: whoever
              has it before his eyes first. He turns to it, the first one shouts, the
              bell under the ceiling begins to ring (as long as there is current)
     OUT      round the counter, through the door, running, a sleeve over the mouth
              if there is smoke (systems/smokelungs.js)
     BEFORE   across the street they stop, turn round and look. After a while they
              go their ways; the keeper stays longest
   While it burns the place is one of those nobody walks into (city/law.js
   cityHappened), its counter is not manned again, and no errand leads there.
     CBZ.getOut = { on(lot), step(dt), list }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.getOut) return;
  const g = CBZ.game, HOT = new Map();                          // house -> { lot, way, men: Map(ped -> {...}), t }
  let acc = 0, seed = 311; const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; }, safe = (f, d) => { try { return f(); } catch (e) { return d; } };
  const SHOUT = ["Fire!", "Fire! Everybody out!", "It's burning! Out!"];
  const G = CBZ.getOut = { busy: false, list: HOT, on: (lot) => { const b = lot && lot.building; return !!b && HOT.has(b); }, step: step };
  function inside(b, p, m) { const a = b.frameYaw || 0, c = Math.cos(a), s = Math.sin(a), x = p.x - b.ox, z = p.z - b.oz; return Math.abs(c * x - s * z) < b.w / 2 + m && Math.abs(s * x + c * z) < b.d / 2 + m; }
  function begin(f) {
    const b = f.b, S = CBZ.structure, lot = S && S.lotAt ? S.lotAt(b.ox, b.oz, 1) : null; if (!lot || lot.building !== b || !CBZ.cityErrand) return null;
    G.busy = true; const w = safe(() => CBZ.cityErrand.wayIn(lot), null); G.busy = false; const h = { lot: lot, b: b, way: w, men: new Map(), t: 0, told: false, bell: 6, keep: 0, f: f }; HOT.set(b, h); return h;
  }
  function join(h, p) {
    const b = h.b, v = p.vendor === h.lot || b.vendor === p, d = Math.hypot(p.pos.x - h.f.sx, p.pos.z - h.f.sz);
    h.men.set(p, { ph: "see", t: 0, wait: 1.2 + Math.min(7, d * 0.22) + rnd() * 2.2, keeper: v, side: rnd() < 0.5 ? -1 : 1, far: 13 + rnd() * 9, stay: v ? 70 + rnd() * 40 : 14 + rnd() * 30 });
  }
  function hold(h, p, q) {                                     // he is nobody's keeper and nobody's customer now
    if (q.keeper) { if (h.b.vendor === p) h.b.vendor = null; p.vendor = null; p._shopMan = h.lot; } p.staffPost = null; if (p._propBed || p._propLie) return false; if (p.char) p.char.sitting = false; p._sitSpot = null; p.surrender = false; CBZ.cityErrand.hold(p); return true;
  }
  function man(h, p, q, dt) {
    const E = CBZ.cityErrand, w = h.way, at = (k, r) => Math.hypot(p.pos.x - k.x, p.pos.z - k.z) < r, next = (k) => { q.ph = k; q.t = 0; }; q.t += dt;
    if (p.dead || p.ko > 0 || p.ragdoll || p.restraint || !w) return true; if (q.ph !== "see" && !p.controlled) E.hold(p);
    switch (q.ph) {
      case "see": if (h.t < q.wait && !(CBZ.smokeLungs && CBZ.smokeLungs.slow(p) < 0.97)) return false; if (p._customer || p._thief && h.t < 12) { if (h.t < q.wait + 5) return false; }
        if (!hold(h, p, q)) return true; E.stand(p); p.fear = Math.max(p.fear || 0, 7); p.alarmed = Math.max(p.alarmed || 0, 6); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, h.f.sx, h.f.sz, 1.2);
        if (!h.told || (h.told < 2 && rnd() < 0.4)) { h.told = (h.told | 0) + 1; if (CBZ.citySay) safe(() => CBZ.citySay(p, SHOUT[Math.floor(rnd() * SHOUT.length)], "#ffd6b0", { secs: 2.2, force: true })); } next("turn"); break;
      case "turn": if (q.t > 0.7) next(inside(h.b, p.pos, 0.4) ? "floor" : "away"); break;
      case "floor": E.go(p, w.inside.x, w.inside.z, true); if (at(w.inside, 1.1) || !inside(h.b, p.pos, 0)) next("door"); else if (q.t > 25) { next("floor"); q.n = (q.n | 0) + 1; if (q.n > 2) return true; } break;
      case "door": E.through(p, w.out, 3.4, w); if (at(w.out, 0.8) || q.t > 5) { next("away"); q.to = { x: w.out.x - w.nx * q.far + -w.nz * q.side * (3 + rnd() * 9), z: w.out.z - w.nz * q.far + w.nx * q.side * (3 + rnd() * 9) }; } break;
      case "away": if (!q.to) { const dx = p.pos.x - h.b.ox, dz = p.pos.z - h.b.oz, l = Math.hypot(dx, dz) || 1; q.to = { x: p.pos.x + dx / l * 14, z: p.pos.z + dz / l * 14 }; } E.go(p, q.to.x, q.to.z, true); if (at(q.to, 1.3) || q.t > 9) { E.stand(p); next("look"); } break;
      case "look": E.stand(p); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, h.b.ox, h.b.oz, 0.6); p.fear = Math.max(3, (p.fear || 0) - dt * 0.2); if (q.t > q.stay) { E.free(p); return true; } break;
    }
    return false;
  }
  function step(dt) {
    const F = CBZ.roomFire && CBZ.roomFire.floors ? CBZ.roomFire.floors() : null; if (!g || g.mode !== "city" || !F || (!F.length && !HOT.size)) return; const P = CBZ.player && CBZ.player.pos; if (!P) return;
    for (const f of F) if (!f.out && f.t > 0.5 && Math.hypot(f.b.ox - P.x, f.b.oz - P.z) < 130 && !HOT.has(f.b)) begin(f);
    HOT.forEach((h, b) => {
      const burns = F.some((f) => f.b === b && !f.out) && !h.lot.demolished; h.t += dt; if (burns) h.cold = 0; else h.cold = (h.cold || 0) + dt;
      if ((h.keep -= dt) <= 0 && burns) { h.keep = 9; if (CBZ.cityHappened) CBZ.cityHappened(b.ox, b.oz, { r: Math.max(b.w, b.d) * 0.5 + 9, secs: 90, kind: "fire" }); }
      if (burns && h.t > 4.5 && (h.bell -= dt) <= 0) { h.bell = 2.45; if (!(CBZ.smokeBodies && CBZ.smokeBodies.powerless(b)) && h.t < 70 && CBZ.sfxAt) safe(() => CBZ.sfxAt("shopalarm", b.ox, b.oz, { volume: 0.5 })); }
      if (burns && (h.scan = (h.scan || 0) - dt) <= 0) { h.scan = 0.5; const y = b.gy || 0; for (const p of CBZ.cityPeds || []) if (p && !p.dead && p.pos && p.group && !p.inCar && !p.companion && !p._parked && !h.men.has(p) && Math.abs((p.pos.y || 0) - y) < 1.6 && Math.abs(p.pos.x - b.ox) < 40 && inside(b, p.pos, -0.1)) join(h, p); }
      h.men.forEach((q, p) => { if (safe(() => man(h, p, q, dt), true)) h.men.delete(p); });
      if (h.cold > 20 && !h.men.size) HOT.delete(b);
    });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(33.6, (dt) => { if ((acc += dt) > 0.1) { step(acc); acc = 0; } });
})();
