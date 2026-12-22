#!/usr/bin/env node
/* tools/painted-pane-check.mjs: A WINDOW A FACADE PAINTS CAN BE SEEN.

   Dormers, bays, turrets and gable lights are boxes in the glass colour, laid
   by the grammar where there is no opening in the wall. Every dormer in the
   game had its pane 2 cm inside its own front wall: a trim frame round a blank
   panel, for months. This builds every facade a few times and looks at each
   such pane from outside: the first thing met must be the pane. It also looks at
   every house number: hung 12 cm out whatever the wall wore, it was a sheet of
   paper in the air. Its plate must lie within 6 cm of what is behind it, with
   nothing over it.

     nice -n 10 node tools/painted-pane-check.mjs [--device phone] [--only style]
   Exit 1 when a pane or a number is behind something, or a number hangs free. */
import { loadGame } from "./lib/city-node.mjs";
const argv = process.argv.slice(2), arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d);
const G = loadGame({ device: arg("--device", "desktop") }), C = G.CBZ, T = G.THREE, say = G.print;
C.game.mode = "city"; C.game.state = "playing";
const all = C.facadeList().map((f) => f.id);
const STYLES = (arg("--only", null) ? [arg("--only")] : all).filter((s) => C.facadeDef(s));
const TOWER = /artdeco|gothic|hightech|intl|brutalist|postmodern|pencil|sunburst|faceted|megabrace|pyramid|ziggurat|commercial|brick$|stone/, ray = new T.Raycaster(), p = new T.Vector3(), n = new T.Vector3(), v = new T.Vector3();
let bad = 0, panes = 0; const rows = [], plates = [], number0 = C.facadeNumber; let nums = 0, loose = 0, numEg = "";
C.facadeNumber = function (g, x, y, z, n, text, h) { plates.push({ g, x, y, z, nx: n.x || 0, nz: n.z || 0, h: h || 0.18, w: String(text).length * (h || 0.18) * 0.65 }); return number0.apply(this, arguments); };
for (const st of STYLES) {
  let nP = 0, hid = 0, eg = "";
  for (let i = 0; i < 6; i++) {
    const R = new T.Group(); C.scene.add(R); C.city.arena = { root: R, lots: [], roads: [], groundHeightAt: () => 0 };
    // the boxes the grammar lays in the glass colour, as it lays them (the shell
    // grades the colour afterwards, and may cut a box round a real opening)
    const hex = new Set(), laid = [], def = C.facadeDef(st), build = def.build;
    def.build = function (ctx, L) {
      const g = L.glass, d0 = ctx.dbox, l0 = ctx.lbox; L.glass = function () { const h = g.apply(this, arguments); hex.add(h >>> 0); return h; };
      ctx.dbox = function (x, y, z, w, h, d, col) { if (hex.has(col >>> 0)) laid.push([x, y, z, w, h, d]); return d0.apply(this, arguments); };
      if (l0) ctx.lbox = function (x, y, z, w, h, d, col) { if (hex.has(col >>> 0)) laid.push([x, y, z, w, h, d]); return l0.apply(this, arguments); };
      try { return build.apply(this, arguments); } finally { L.glass = g; ctx.dbox = d0; ctx.lbox = l0; }
    };
    const big = TOWER.test(st), b = C.cityMakeBuilding(R, i * 53 + 7, i * 31, big ? 22 : 14, big ? 20 : 11, big ? 5 : /trailer/.test(st) ? 1 : 2, 0x9a8f7a, i % 4, st === "showroom" ? { showroom: true, retail: true, fh: 5, glassKind: "clear", dress: { style: st } } : /^(garage|mainstreet)$/.test(st) ? { retail: true, dress: { style: st } } : big ? { office: true, dress: { style: st } } : { home: true, stairs: false, dress: { style: st } });
    C.cityFlushPools(); def.build = build; R.updateMatrixWorld(true);      // (a facade may be dressed at the flush)
    for (const q of plates.splice(0)) if (b && q.g === b.group) {
      nums++; let gap = 9, over = ""; const solid = (k) => k.object.visible && k.object.name !== "house-numbers" && !(Array.isArray(k.object.material) ? k.object.material[0] : k.object.material).transparent;
      for (const [a, e] of [[-0.35, 0], [0.35, 0], [0, 0.3], [0, -0.3]]) {
        p.set(q.x + q.nz * a * q.w, q.y + e * q.h, q.z - q.nx * a * q.w); n.set(q.nx, 0, q.nz);
        ray.set(p.clone().addScaledVector(n, 0.001), n.clone().negate()); ray.far = 1; const back = ray.intersectObject(b.group, true).find(solid); gap = Math.min(gap, back ? back.distance : 9);
        ray.set(p.clone().addScaledVector(n, 0.6), n.clone().negate()); ray.far = 0.595; const f = ray.intersectObject(b.group, true).find(solid); if (f && 0.6 - f.distance < 0.3) over = ((0.6 - f.distance) * 100).toFixed(1) + " cm of something over it";
      }
      if (gap > 0.06 || over) { loose++; if (process.env.V) say("    number " + st + " " + i + ": " + (over || (gap * 100).toFixed(1) + " cm") + " " + [q.x - b.ox, q.y, q.z - b.oz].map((t) => t.toFixed(2)) + " way " + q.nx + "," + q.nz); numEg = numEg || st + " " + i + ": " + (over || (gap > 8 ? "nothing" : (gap * 100).toFixed(1) + " cm") + " behind it"); }
    }
    if (!b || !laid.length) { C.scene.remove(R); continue; }
    // one that a real window took the place of is not asked: glass stands there
    const real = (b.windows || []).map((w) => v.set(w.x, w.y, w.z).applyMatrix4(new T.Matrix4().copy(b.group.matrixWorld).invert()).clone());
    for (const q of laid) {
      const [x, y, z, w, h, d] = q, ax = w < d ? 0 : 2; if (Math.min(w, d) > 0.16 || Math.max(w, d) < 0.3 || h < 0.4) continue;          // (a pane: thin, and a window's size)
      if (real.some((r) => Math.abs(r.x - x) < 0.9 && Math.abs(r.z - z) < 0.9 && Math.abs(r.y - y) < 1.2)) continue;
      const sg = Math.sign(ax === 0 ? x : z) || 1; let seen = 0, gone = 0, by = "";
      for (const [a, e] of [[-0.25, -0.2], [0.25, -0.2], [-0.25, 0.25], [0.25, 0.25], [-0.1, -0.1]]) {
        p.set(ax === 0 ? x + sg * w / 2 : x + w * a, y + h * e, ax === 0 ? z + d * a : z + sg * d / 2); n.set(ax === 0 ? sg : 0, 0, ax === 2 ? sg : 0);
        p.applyMatrix4(b.group.matrixWorld); n.transformDirection(b.group.matrixWorld); ray.set(p.clone().addScaledVector(n, 2.5), n.clone().negate()); ray.far = 3.2;      // (from well out: a brand wall can stand half a metre proud)
        const k = ray.intersectObject(b.group, true).find((t) => t.object.visible), c = k && (Array.isArray(k.object.material) ? k.object.material[0] : k.object.material).color, lum = c ? c.r + c.g + c.b : 9;
        if (k && Math.abs(k.distance - 2.5) < 0.026 && lum < 0.16) seen++; else if (!k || k.distance > 2.526 || k.distance < 2.4) gone++;      // (not there: a real opening took its place; or a hood well out over it)
        else by = k ? "#" + c.getHexString() + " " + ((2.5 - k.distance) * 100).toFixed(1) + " cm in front" : "nothing there";
      }
      if (gone > 3) continue; nP++;
      if (seen < 2) { hid++; eg = eg || "at " + [x, y, z].map((t) => t.toFixed(1)).join(",") + " " + Math.max(w, d).toFixed(1) + " x " + h.toFixed(1) + " m: " + by; }
    }
    C.scene.remove(R);
  }
  panes += nP; if (hid) bad++; if (nP) rows.push((hid ? "FAIL  " : "ok    ") + st.padEnd(12) + nP + " painted panes, " + hid + " behind something" + (hid ? " (" + eg + ")" : ""));
}
for (const r of rows) say(r); say((loose ? "FAIL  " : "ok    ") + nums + " house numbers, " + loose + " not on their wall" + (numEg ? " (" + numEg + ")" : "")); if (loose) bad++; say((bad || !panes ? "FAIL  " : "ok    ") + panes + " painted panes in " + STYLES.length + " styles, " + bad + " at fault");
process.exit(bad || !panes ? 1 : 0);
