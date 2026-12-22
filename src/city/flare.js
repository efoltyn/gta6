/* ============================================================
   city/flare.js — ONE BIG FIRE THAT LIGHTS THE COUNTRY ROUND IT.

   A gas flare on its stack, a burning tank: seen from two kilometres, the
   ground and everything on it orange for tens of metres, breathing slowly.
   The lamp list (core/lodlights.js, city/props.js) has one warm white and a
   sixteen-metre pool, and another real light in the scene would compile every
   lit shader again. So the nearest flame is a term in the light every surface
   already takes (core/renderer.js cbzFlame, CBZ.setFlameLight): true to where
   a face looks, on sand, steel and skin alike, at any distance.

     const f = CBZ.bigFlame({ x, y, z, r, c, ground });
         y the height of the fire, r how far along the ground it lights you (m),
         c its colour, ground the height it stands on (0). Called again for the
         same spot it is the same flame: a parcel may be raised and freed as
         often as it likes.
     f.k = 0..1     its strength now; leave it null and it breathes by itself
     f.off()        put out for good (the stack is down). Not when the parcel is
                    only freed: it is still seen from the next town.

   systems/nightsight.js is told, so a man standing in it can be seen, needs no
   phone in his hand, and your own eyes do not open for the dark there.
   Nothing of it shows by day. The flame itself is its builder's.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onAlways) return;
  const list = [], FAR = 2600, HZ = CBZ.isMobileDevice ? 4 : 8;
  function key(x, z) { return Math.round(x) + "," + Math.round(z); }
  function file() {                                             // the point of light it is from far off
    if (CBZ.lodLights && CBZ.lodLights.lights) CBZ.lodLights.lights("flares", list.map(function (f) { return { x: f.x, y: f.y, z: f.z, c: f.c, s: 6, g: 9, f: 90 }; }));
  }
  let world = null;
  function here() { const A = CBZ.city && CBZ.city.arena || null; if (A !== world) { if (world) { list.length = 0; } world = A; } }      // (a new world has its own fires)
  CBZ.bigFlame = function (o) {
    if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.z)) return null;
    here();
    const k = key(o.x, o.z); let f = list.find(function (q) { return q.key === k; });
    if (!f) {
      const c = o.c == null ? 0xff8a3c : o.c >>> 0;
      f = { key: k, x: o.x, y: Number.isFinite(o.y) ? o.y : 10, z: o.z, r: o.r > 0 ? o.r : 40, c: c, ground: o.ground || 0, k: null, now: 1, ph: Math.abs(o.x * 0.37 + o.z * 0.71) % 6.28,
        rgb: [16, 8, 0].map(function (s) { return Math.pow(((c >> s) & 255) / 255, 2.2); }),
        off: function () { const i = list.indexOf(f); if (i >= 0) { list.splice(i, 1); file(); } } };
      list.push(f); file();
    }
    return f;
  };
  // how brightly it lights a spot on the ground, 0..1 (systems/nightsight.js)
  CBZ.bigFlame.level = function (x, z, y) {
    let v = 0;
    for (let i = 0; i < list.length; i++) {
      const f = list[i], dx = x - f.x, dz = z - f.z, d2 = dx * dx + dz * dz; if (d2 > f.r * f.r || y != null && y > f.y + 4) continue;
      const t = 1 - Math.sqrt(d2) / f.r; v = Math.max(v, f.now * Math.min(0.95, t * (1.0 + 1.2 * t)));
    }
    return v;
  };
  CBZ.bigFlame.list = list;
  let t = 0, acc = 0, on = false;
  CBZ.onAlways(94.6, function (dt) {                            // (after core/gfx.js has written the eye)
    if (!list.length && !on) return;
    here();
    t += dt || 0; acc += dt || 0; if (acc < 1 / HZ) return; acc = 0;
    let best = null, bd = FAR; const C = CBZ.camera && CBZ.camera.position, night = CBZ.game && CBZ.game.mode === "city" ? Math.max(0, Math.min(1, CBZ.nightAmount || 0)) : 0;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      f.now = f.k == null ? 0.86 + 0.09 * Math.sin(t * 1.7 + f.ph) + 0.05 * Math.sin(t * 4.3 + f.ph * 2) : Math.max(0, Math.min(1, +f.k || 0));
      const d = C ? Math.hypot(f.x - C.x, f.z - C.z) : 0; if (d < bd) { bd = d; best = f; }
    }
    if (!CBZ.setFlameLight) return;
    const k = best ? best.now * night : 0; on = k > 0.01;
    if (!on) { CBZ.setFlameLight(0, 0, 0, 0, 0, 0, 0); return; }
    // the light is gone at r along the ground, so from the fire itself it reaches the long side of that triangle
    const R = Math.hypot(best.r, best.y - best.ground), G = 4.6 * k;
    CBZ.setFlameLight(best.x, best.y, best.z, R, best.rgb[0] * G, best.rgb[1] * G, best.rgb[2] * G);
  });
})();
