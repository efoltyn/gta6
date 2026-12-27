/* ============================================================
   city/riding.js: CBZ.riding, HOW A MOUNT ANSWERS YOU.

   A horse is not a fast man. It has half a ton to get going, turns on a circle
   that grows with its speed, and has only so much gallop in it. The stick (or
   W A S D) says which way; held, he trots off and settles into a canter; Shift
   lets him run while he has the wind; Ctrl walks him; let go and he comes back
   to a halt. Pulled right round at speed he slows first, then turns on his
   haunches. physics.js asks here for the velocity of whoever is ridden.

     riding.step(dt, animal, { mx, mz, len, run, walk }) -> { x, z, v } | null
     riding.wind() 0..1   riding.speed()   riding.numbers(animal)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), out = { x: 0, z: 0, v: 0 };
  let on = null, v = 0, h = 0, wind = 1, held = 0, spent = false;

  /* what this one can do: yours has its own numbers, a wild one its breed's, any other beast what it
     always did (city/wildlife_tame.js: so many times a man's run) */
  function numbers(a) {
    if (a._rideN && a._rideNt > (CBZ.now || 0)) return a._rideN; let n = null; const look = a._horse || (a.group && a.group.userData.beast && a.group.userData.beast.look), rec = CBZ.stable && a.stableId ? CBZ.stable.get(a.stableId) : null;
    if (rec) { const r = CBZ.stable.real(rec); n = { top: r.top, acc: r.accel, wind: r.wind }; } else if (look && look.breed && CBZ.horses && CBZ.horses.BREEDS[look.breed]) { const b = CBZ.horses.BREEDS[look.breed]; n = { top: b.top * .97, acc: b.accel, wind: b.wind }; }
    else { const m = (CBZ.player && CBZ.player._rideScale) || 2, kg = (a.species && a.species.kg) || 300; n = { top: 6.4 * m, acc: clamp(6 - kg / 700, 2, 6), wind: .7 }; }
    a._rideN = n; a._rideNt = (CBZ.now || 0) + 2000; return n;
  }
  function step(dt, a, c) {
    if (!a || !a.group || (CBZ.player && CBZ.player._swim)) return null; const N = numbers(a);
    if (on !== a) { on = a; v = 0; held = 0; wind = 1; spent = false; const k = CBZ.cityMountedHeading ? CBZ.cityMountedHeading() : null; h = typeof k === "number" ? k : -a.group.rotation.y; }
    const go = c.len > .05, want = go ? Math.atan2(c.mz, c.mx) : h, off = wrap(want - h), side = Math.abs(off);
    held = go ? held + dt : 0;
    // how fast he is asked to go
    let ask = 0; if (go) ask = c.walk || c.len < .45 ? 1.75 : c.run && !spent ? N.top : Math.min(N.top * .62, held < 1.6 ? 4.1 : 7.6);
    if (side > .9) ask = Math.min(ask, side > 2.2 ? .6 : 1.75 + (2.2 - side) * 3.4);                       // (he will not turn on a coin at a gallop)
    if (a._wade && CBZ.wade) { const w = CBZ.wade.speed(a, ask); if (w < ask) { ask = w; if (v > w) v = Math.max(w, v - (2 + (v - w) * 2.2) * dt); } }      // (the water has him by the legs)
    const a0 = v < 4 ? N.acc * .75 : N.acc * clamp(1.05 - v / (N.top * 1.05), .12, 1), dv = ask - v; v += clamp(dv, -(go ? 6.2 : 4.6) * dt, a0 * dt); if (!go && v < .25) v = 0;
    // round: tight at a walk, wide at a run; he leans, he does not skid
    const rate = v < 1 ? 1.9 : Math.min(2.3, 7.4 / v); h = wrap(h + clamp(off * 5, -rate, rate) * dt * (go ? 1 : 0));
    // his wind
    const hard = clamp((v - N.top * .58) / (N.top * .42), 0, 1); wind = clamp(wind - hard * hard * dt / (16 + 34 * N.wind) + (1 - hard) * dt / (v < 2 ? 14 : 26), 0, 1); if (wind <= .01) spent = true; else if (wind > .3) spent = false;
    if (CBZ.cityMountedHeading) CBZ.cityMountedHeading(h); a._rideTired = 1 - wind;
    out.v = v; out.x = Math.cos(h) * v; out.z = Math.sin(h) * v; return out;
  }
  // a wall stopped him: he is no longer going
  function met(vReal) { if (vReal < v - 1.5) v = Math.max(0, vReal); }
  CBZ.riding = { step: step, met: met, off: () => { on = null; v = 0; }, wind: () => (on ? wind : 1), speed: () => (on ? v : 0), numbers: numbers };
})();
