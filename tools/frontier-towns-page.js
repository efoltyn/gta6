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
                   AND WHAT ALREADY STANDS, none of it a town:
                   "house:sign" the White House as you pass it on the highway, "house:road"
                   turned towards it, "house:gate", "house:front" inside the gate, "house:air"
                   "capitol:sign", "capitol:road", "capitol:front", "capitol:air"
                   "fort:sign" where the military road leaves the highway, "fort:road",
                   "fort:gate", "fort:inside", "fort:air"
                   "key:street" the Esplanade, "key:end" the pier and the wheel, "key:row" the beach,
                   "key:night" along the front after dark, "key:nightsea" the pier and the wheel from the beach
                   "west:street" the lots on the Motor Mile, "west:scene" (and "west:end") the auction,
                   "west:row" the breakers, "west:road", "west:night"
                   "mesa:scene" the oil field from its gate, "mesa:street" the field from the highway,
                   "mesa:end" Company Street and the mesa, "mesa:row" the camp, "mesa:night" the flare
                   "marigold:scene" the apron, "marigold:end" the airliners, "marigold:row" down the
                   runway, "marigold:street" Flightline Road, "marigold:road", "marigold:night"
                   "pine:street" Lodge Road, "pine:end" and "pine:scene" the lift and the run, "pine:top" from
                   the top station, "pine:row" the chalets, "pine:road", "pine:night"
                   "timber:scene" the mill, "timber:street" Mill Street, "timber:end", "timber:row" the
                   cabins, "timber:road", "timber:night" the burner glowing
                   "cold:street" Barracks Street, "cold:row" the army houses, "cold:end" the surplus yard,
                   "cold:scene" the tank on its plinth, "cold:trail" the back way to the fort, "cold:night"
                   "red:end" the prison down its road, "red:yard" inside the wall, "red:bluff" from the
                   side, "red:street" Court Street, "red:row" the trailers, "red:road", "red:night" the
                   tower lights, "red:hole" five seconds after a bomb at the wall
                   "south:scene" the quay, "south:quay" the ship, "south:boxes" between the stacks,
                   "south:open" a box with its doors open, "south:end" the gate, "south:street" Dock Street,
                   "south:row" Rope Street, "south:road", "south:night"
                   "copper:..."    the same ones                                  */
(async () => {
  const C = window.CBZ, F = C.frontier, P = C.player, [who, from] = String(window.__ft || "iron:street").split(":"), PLACE = { house: ["The Executive Mansion", 770, -910, { sign: [690, -697, 800, -704], road: [770, -704, 770, -900], gate: [770, -768, 770, -860], front: [770, -838, 770, -930], air: [640, -640, 770, -920, 130] }],
    capitol: ["The Capitol", -640, -895, { sign: [-730, -697, -610, -704], road: [-640, -704, -640, -920], front: [-640, -840, -640, -940], air: [-780, -620, -640, -905, 130] }],
    fort: ["Fort Brandt", -3160, -2350, { sign: [-2400, -2275, -2424, -2340], road: [-2620, -2350, -2900, -2350], gate: [-2866, -2350, -2960, -2350], inside: [-2990, -2350, -3200, -2350], air: [-2780, -2080, -3170, -2350, 210] }] }[who],
    T = PLACE ? { name: PLACE[0], x: PLACE[1], z: PLACE[2] } : F.towns.find((t) => t.name.toLowerCase().includes(who)), L = T.layout, R = L ? L.rect : { minX: T.x - 60, maxX: T.x + 60, minZ: T.z - 60, maxZ: T.z + 60 };
  const step = async (s) => { if (window.__speed && __speed.step) __speed.step(Math.round(s * 60)); else await new Promise((r) => setTimeout(r, s * 1000)); };
  if (!window.__ftcam) { window.__ftcam = { on: null }; C.onAlways(9999, () => { const q = window.__ftcam.on; if (q && C.camera) { C.camera.position.set(...q.eye); C.camera.lookAt(...q.at); C.camera.updateMatrixWorld(true); } }); }
  if (C.cityHour) C.cityHour(/^night/.test(from) ? 22 : 11.5);
  window.__ftcam.on = null; if (P.maxHp) P.hp = P.maxHp; C.game.wanted = 0;
  const look = (x, z, pitch) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = pitch == null ? 0.08 : pitch; } if (C.playerChar && C.playerChar.group) C.playerChar.group.rotation.y = y; };
  const go = async (x, z, s) => { P.pos.set(x, C.cityGroundHeightAt ? C.cityGroundHeightAt(x, z) || 0 : 0, z); await step(s); P.pos.x = x; P.pos.z = z; };
  const cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2, main = L && L.lanes[0].pts, road = F.routes.find(([a, b, u, v]) => Math.max(Math.min(a, u) - T.x, T.x - Math.max(a, u), Math.min(b, v) - T.z, T.z - Math.max(b, v)) <= 0), alongX = road && road[1] === road[3];
  if (PLACE) {
    const q = PLACE[3][from]; if (!q) return JSON.stringify({ scene: window.__ft, error: "no such view: " + Object.keys(PLACE[3]).join(", ") });
    await go(q[0], q[1], 9); if (q[4]) window.__ftcam.on = { eye: [q[0], q[4], q[1]], at: [q[2], 0, q[3]] }; else look(q[2], q[3], from === "road" ? 0 : 0.03); await step(q[4] ? 2 : 0.8);
    // what is really there: how many shells stand on its ground, the nearest road, any board that names it
    let shells = 0, meshes = 0; const v = new THREE.Vector3(), half = who === "fort" ? 270 : 130;
    C.city.arena.root.traverse((o) => { if (o.userData && o.userData.bld) { o.getWorldPosition(v); if (Math.abs(v.x - T.x) < half && Math.abs(v.z - T.z) < half) shells++; } if (o.isMesh && o.visible) { o.getWorldPosition(v); if (Math.abs(v.x - T.x) < half && Math.abs(v.z - T.z) < half) meshes++; } });
    const road = Math.min(...F.routes.map(([a, b, u, w]) => Math.hypot(Math.max(Math.min(a, u) - T.x, 0, T.x - Math.max(a, u)), Math.max(Math.min(b, w) - T.z, 0, T.z - Math.max(b, w)))));
    const map = C.city.arena.regions.filter((g) => new RegExp(who === "house" ? "mansion|white house" : who, "i").test(g.name || "")).map((g) => g.name);
    return JSON.stringify({ scene: window.__ft, place: T.name, shells, meshes, middleToRoad: Math.round(road), onTheMap: map, people: C.cityPeds.filter((p) => !p.dead && Math.abs(p.pos.x - T.x) < half && Math.abs(p.pos.z - T.z) < half).length, wanted: C.game.wanted, at: [Math.round(P.pos.x), +P.pos.y.toFixed(1), Math.round(P.pos.z)], errors: window.__speed && __speed.errs });
  }
  const V = L && L.def.view && L.def.view[from];                                // a town may say where it is best seen from
  if (from === "hole") { const J = F.prisons[0], W = F.prisonPlan, x = J.x + 26, z = J.z + W.d; await go(x + 18, z + 22, 9); C.cityExplosion(x, z + 0.8, { radius: 6, power: 1, byPlayer: false }); await step(5); P.hp = P.maxHp || 100; look(x, z, 0.03); await step(0.4); }
  else if (from === "open") { const Q = F.ports[0], b = Q.B.find((b) => !b.level && !b.open && F.portCargo(T.id, b, Q.day) === "phones"), x = Q.x + b.x + b.door * 11, z = Q.z + b.z + 1.3; await go(x, z, 8); F.portOpen(Q, b, true); look(Q.x + b.x, Q.z + b.z, 0.05); await step(0.6); }
  // (nobody is made in plain sight: with the camera on their places a crowd never came. Look the other way until they are there)
  else if (V) { await go(T.x + V[0], T.z + V[1], 0.2); look(T.x + 2 * V[0] - V[2], T.z + 2 * V[1] - V[3], 0.04); await step(6.8); P.pos.x = T.x + V[0]; P.pos.z = T.z + V[1]; look(T.x + V[2], T.z + V[3], 0.04); await step(from === "scene" && L.def.auction ? 7 : 0.6); }
  else if (from === "air") { await go(cx, cz, 7); const s = Math.max(R.maxX - R.minX, R.maxZ - R.minZ); window.__ftcam.on = { eye: [cx - s * 0.62, 90 + s * 0.42, cz - s * 0.5], at: [cx + s * 0.04, 0, cz + s * 0.03] }; await step(2); }
  else if (from === "road") { const x = T.x - (alongX ? 105 : 6), z = T.z - (alongX ? 5 : 105); await go(x, z, 6); look(T.x + (alongX ? 40 : 0), T.z + (alongX ? 4 : 40)); await step(0.6); }
  else if (from === "pier") { const [px, pz, dx, dz, n] = L.def.piers[0]; await go(T.x + px + dx * 8, T.z + pz + dz * 8, 6); P.pos.y = 0.45; look(T.x + px + dx * n + dz * 14, T.z + pz + dz * n + dx * 14, 0.06); await step(0.8); }
  else if (from === "light" || from === "barn") { const q = L.def[from], a = from === "light" ? [-34, -56] : [34, 26]; await go(T.x + q.x + a[0], T.z + q.z + a[1], 6); look(T.x + q.x, T.z + q.z, from === "light" ? -0.06 : 0.04); await step(0.6); }
  else if (from === "row") { const s = L.lanes[1] && L.lanes[1].pts || main, n = s.length, i = Math.floor(n * 0.3), j = Math.min(n - 1, i + 10); await go(s[i][0], s[i][1], 6); look(s[j][0], s[j][1], 0.05); await step(0.6); }
  else { const n = main.length, i = from === "end" ? Math.floor(n * 0.8) : Math.floor(n * 0.16), j = from === "end" ? n - 1 : Math.min(n - 1, i + 14); await go(main[i][0], main[i][1], 6); const e = from === "end" && L.def.mine ? [T.x + L.def.mine.x, T.z + L.def.mine.z] : from === "end" && L.def.stack ? [T.x + L.def.stack.x, T.z + L.def.stack.z] : main[j]; look(e[0], e[1], 0.04); await step(0.6); }
  const near = C.city.arena.shopLots.filter((l) => l.cx > R.minX - 40 && l.cx < R.maxX + 40 && l.cz > R.minZ - 40 && l.cz < R.maxZ + 40);
  return JSON.stringify({ scene: window.__ft, town: T.name, size: [Math.round(R.maxX - R.minX), Math.round(R.maxZ - R.minZ)], shops: near.map((l) => l.kind + ":" + l.building.name + (l.building.vendor ? "" : " (nobody in)")), boarded: L && L.dead.length, people: C.cityPeds.filter((p) => !p.dead && p.pos.x > R.minX && p.pos.x < R.maxX && p.pos.z > R.minZ && p.pos.z < R.maxZ).length, at: [Math.round(P.pos.x), +P.pos.y.toFixed(1), Math.round(P.pos.z)], errors: window.__speed && __speed.errs });
})()
