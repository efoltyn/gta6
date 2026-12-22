/* tools/frontier-towns-page.js — FRONTIER'S DRAWN TOWNS, IN THE REAL PAGE.

   One expression that returns JSON (await it), for whoever has the browser:
   index.html?mode=city&frontier=1&seed=90210, after PLAY. Say which town (part
   of its name) and from where:

     window.__ft = "iron:air"      the whole town, from 190 m up beside it
                   "iron:street"   on its street a little way in, looking along it
                   "iron:end"      at the far end, looking at what stands there
                   "iron:road"     from the highway, as you drive up to it
                   "iron:row"      in the houses, off the main street
                   "iron:night"    the street again at ten at night
                   "cape:pier"     out on a harbour's first pier (cape), "cape:light" at its lighthouse
                   "orchard:barn"  the farm's yard
                   "river:street" Market Street, "river:end" the Bottoms, "river:row" Crown Hill,
                   "river:road" the old gate, "river:air", "river:night"
                   "salt:street" the crossing, "salt:end" Calle Real, "salt:row" the line
                   "key:street" the Esplanade, "key:end" the pier and the wheel, "key:row" the beach
                   "copper:..."    the same ones                                  */
(async () => {
  const C = window.CBZ, F = C.frontier, P = C.player, [who, from] = String(window.__ft || "iron:street").split(":"), T = F.towns.find((t) => t.name.toLowerCase().includes(who)), L = T.layout, R = L ? L.rect : { minX: T.x - 60, maxX: T.x + 60, minZ: T.z - 60, maxZ: T.z + 60 };
  const step = async (s) => { if (window.__speed && __speed.step) __speed.step(Math.round(s * 60)); else await new Promise((r) => setTimeout(r, s * 1000)); };
  if (!window.__ftcam) { window.__ftcam = { on: null }; C.onAlways(9999, () => { const q = window.__ftcam.on; if (q && C.camera) { C.camera.position.set(...q.eye); C.camera.lookAt(...q.at); C.camera.updateMatrixWorld(true); } }); }
  if (C.cityHour) C.cityHour(from === "night" ? 22 : 11.5);
  window.__ftcam.on = null; if (P.maxHp) P.hp = P.maxHp; C.game.wanted = 0;
  const look = (x, z, pitch) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = pitch == null ? 0.08 : pitch; } if (C.playerChar && C.playerChar.group) C.playerChar.group.rotation.y = y; };
  const go = async (x, z, s) => { P.pos.set(x, C.cityGroundHeightAt ? C.cityGroundHeightAt(x, z) || 0 : 0, z); await step(s); P.pos.x = x; P.pos.z = z; };
  const cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2, main = L && L.lanes[0].pts, road = F.routes.find(([a, b, u, v]) => Math.max(Math.min(a, u) - T.x, T.x - Math.max(a, u), Math.min(b, v) - T.z, T.z - Math.max(b, v)) <= 0), alongX = road && road[1] === road[3];
  const V = L && L.def.view && L.def.view[from];                                // a town may say where it is best seen from
  if (V) { await go(T.x + V[0], T.z + V[1], 7); look(T.x + V[2], T.z + V[3], 0.04); await step(0.6); }
  else if (from === "air") { await go(cx, cz, 7); const s = Math.max(R.maxX - R.minX, R.maxZ - R.minZ); window.__ftcam.on = { eye: [cx - s * 0.62, 90 + s * 0.42, cz - s * 0.5], at: [cx + s * 0.04, 0, cz + s * 0.03] }; await step(2); }
  else if (from === "road") { const x = T.x - (alongX ? 105 : 6), z = T.z - (alongX ? 5 : 105); await go(x, z, 6); look(T.x + (alongX ? 40 : 0), T.z + (alongX ? 4 : 40)); await step(0.6); }
  else if (from === "pier") { const [px, pz, dx, dz, n] = L.def.piers[0]; await go(T.x + px + dx * 8, T.z + pz + dz * 8, 6); P.pos.y = 0.45; look(T.x + px + dx * n + dz * 14, T.z + pz + dz * n + dx * 14, 0.06); await step(0.8); }
  else if (from === "light" || from === "barn") { const q = L.def[from], a = from === "light" ? [-34, -56] : [34, 26]; await go(T.x + q.x + a[0], T.z + q.z + a[1], 6); look(T.x + q.x, T.z + q.z, from === "light" ? -0.06 : 0.04); await step(0.6); }
  else if (from === "row") { const s = L.lanes[1] && L.lanes[1].pts || main, n = s.length, i = Math.floor(n * 0.3), j = Math.min(n - 1, i + 10); await go(s[i][0], s[i][1], 6); look(s[j][0], s[j][1], 0.05); await step(0.6); }
  else { const n = main.length, i = from === "end" ? Math.floor(n * 0.8) : Math.floor(n * 0.16), j = from === "end" ? n - 1 : Math.min(n - 1, i + 14); await go(main[i][0], main[i][1], 6); const e = from === "end" && L.def.mine ? [T.x + L.def.mine.x, T.z + L.def.mine.z] : from === "end" && L.def.stack ? [T.x + L.def.stack.x, T.z + L.def.stack.z] : main[j]; look(e[0], e[1], 0.04); await step(0.6); }
  const near = C.city.arena.shopLots.filter((l) => l.cx > R.minX - 40 && l.cx < R.maxX + 40 && l.cz > R.minZ - 40 && l.cz < R.maxZ + 40);
  return JSON.stringify({ scene: window.__ft, town: T.name, size: [Math.round(R.maxX - R.minX), Math.round(R.maxZ - R.minZ)], shops: near.map((l) => l.kind + ":" + l.building.name + (l.building.vendor ? "" : " (nobody in)")), boarded: L && L.dead.length, people: C.cityPeds.filter((p) => !p.dead && p.pos.x > R.minX && p.pos.x < R.maxX && p.pos.z > R.minZ && p.pos.z < R.maxZ).length, at: [Math.round(P.pos.x), +P.pos.y.toFixed(1), Math.round(P.pos.z)], errors: window.__speed && __speed.errs });
})()
