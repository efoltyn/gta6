/* ============================================================
   core/rectgrid.js — A GRID INDEX OVER RECTS, for the build's field scans.

   The world build asks "which regions / roads / surfaces touch this point"
   hundreds of thousands of times (the continent plate: 224k vertices, the
   river router: every 80 m cell), and each asker scanned the whole list.
   CBZ.rectGrid files each item under the cells its rect, grown by `pad`,
   touches; list(x, z) returns only that cell's items, IN ASCENDING INDEX
   ORDER, so a first-match or any/min scan over it answers exactly what the
   full scan did (as long as the query's reach is within `pad`: callers fall
   back to the full list past it).

     const G = CBZ.rectGrid(n, i => [minX, maxX, minZ, maxZ] | null, pad, cell?)
     for (const i of G.list(x, z)) ...
   A null rect (unbounded) is in every list.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  /* A MAP THAT IS FILLED ONCE AND THEN ONLY ASKED. Safari's Map grows in steps of four (4,096 entries are 256 KB,
     one more is 1 MB), and no way of copying it makes it tight. Number keys only: sorted in a typed array with the
     values beside them, 16 bytes an entry. Only get() and size are left. */
  CBZ.packMap = function (map) {
    const keys = Float64Array.from(map.keys()).sort(), vals = new Array(keys.length);
    for (let i = 0; i < keys.length; i++) vals[i] = map.get(keys[i]);
    return { size: keys.length, get: function (k) {
      let lo = 0, hi = keys.length - 1;
      while (lo <= hi) { const m = (lo + hi) >> 1, v = keys[m]; if (v < k) lo = m + 1; else if (v > k) hi = m - 1; else return vals[m]; }
    } };
  };
  CBZ.rectGrid = function (n, rectOf, pad, cell) {
    const C = cell || 256, map = new Map(), big = [];
    for (let i = 0; i < n; i++) {
      const r = rectOf(i);
      if (!r || !(r[1] >= r[0]) || !(r[3] >= r[2])) { big.push(i); continue; }
      const x0 = Math.floor((r[0] - pad) / C), x1 = Math.floor((r[1] + pad) / C);
      const z0 = Math.floor((r[2] - pad) / C), z1 = Math.floor((r[3] + pad) / C);
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > 400) { big.push(i); continue; }
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const k = cx * 100003 + cz; let l = map.get(k); if (!l) map.set(k, l = []); l.push(i);
      }
    }
    if (big.length) map.forEach(function (l, k) { const m = l.concat(big); m.sort(function (a, b) { return a - b; }); map.set(k, m); });
    const EMPTY = big.slice(), packed = CBZ.packMap(map);
    map.clear();
    return { pad: pad, n: n, list: function (x, z) { return packed.get(Math.floor(x / C) * 100003 + Math.floor(z / C)) || EMPTY; } };
  };
})();
