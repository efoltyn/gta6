#!/usr/bin/env node
/* tools/buried-check.mjs: DOES EVERY BUILDING STAND ON ITS GROUND?

   The Winter Cabin was put on a hillside at sea level, twelve metres under the
   snow: for sale, with a pin on the map and nothing to see. This raises the whole
   world in node (40 s, no browser) and names every building whose floor is under
   the ground round it, or more than a storey over it.

     node tools/buried-check.mjs          Gang City
     node tools/buried-check.mjs front    Frontier                               */
import { loadGame, bootCity } from "./lib/city-node.mjs";
const front = process.argv[2] === "front", G = loadGame({ device: "desktop", frontier: front, search: "" }), say = G.print || console.log, C = G.CBZ;
console.warn = console.error = () => {};
const r = bootCity(G, front ? {} : { spawn: { x: 0, z: -120 } }); if (r && r.then) await r;
const A = C.city.arena, seen = new Set(), high = (x, z) => A.groundHeightAt ? A.groundHeightAt(x, z) : C.cityGroundHeightAt(x, z);
let n = 0, bad = 0;
for (const l of A.lots.concat(((C.cityZillow && C.cityZillow.listings()) || []).map((q) => q.lot))) {
  const b = l && l.building; if (!b || !b.group || seen.has(l)) continue; seen.add(l); n++;
  b.group.updateWorldMatrix(true, false);
  const x = b.ox ?? l.cx, z = b.oz ?? l.cz, w = (b.w || 10) / 2, d = (b.d || 10) / 2; let mx = -Infinity, mn = Infinity;
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const h = high(x + i * w, z + j * d); if (isFinite(h)) { mx = Math.max(mx, h); mn = Math.min(mn, h); } }
  const floor = (b.floorTops && isFinite(b.floorTops[0]) ? +b.floorTops[0] : 0) + b.group.matrixWorld.elements[13];
  if (mx - floor > 0.5 || floor - mn > 2.5) { bad++; say(`${b.name || (b.shop && b.shop.name) || l.kind || "?"} at ${Math.round(x)}, ${Math.round(z)}: floor ${floor.toFixed(1)}, ground ${mn.toFixed(1)} to ${mx.toFixed(1)}`); }
}
say(`${n} buildings, ${bad} not on their ground`); process.exit(bad ? 1 : 0);
