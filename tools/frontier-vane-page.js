/* tools/frontier-vane-page.js: Vane Rock, in the real page. One expression that returns JSON (await it):
   index.html?mode=city&frontier=1&seed=90210, after PLAY. It steps the game itself.
     window.__vn = "road"    coming down the face of the cliff, the rock in the bay
                   "way"     at the head of the causeway, noon       "tide"   the same at a quarter past six, and
                   "under"   at nine in the evening
                   "house"   before the front door    "tower"  from the garden wall    "glass"  the glasshouse
                   "boat"    the boathouse            "top"    on the gallery of the light tower
                   "night"   from the head of the causeway at eleven
                   "light"   the same with the light mended    "lightroad" from the cliff road    "lightfar" from the end of
                   the highway, a kilometre off, "lightwest" from Westhaven, 1.6 km (both wait for the flare)         "lightup" at the foot of the tower
                   "in:<room>"  drawing, library, parlour, longtable, hall; upstairs hers, edmund, sheeted            */
(async () => {
  const C = window.CBZ, F = C.frontier, P = C.player, R = F.vane, what = String(window.__vn || "road"), L = F.vaneRoad(), r = L[Math.floor(L.length * 0.8)], T = R.built && R.built.tower;
  const step = async (s) => { for (let k = Math.round(s * 30); k > 0; k--) { C.stepSim(1 / 30); if (k % 30 === 0) await new Promise((q) => setTimeout(q, 0)); } };
  if (/^in:/.test(what)) {
    const type = what.slice(3), b = R.built.shells.house.building, p = b._house; let hit = null; for (const f of p.floors) for (const q of f.rooms) if (q.type === type && !hit) hit = { f, r: q }; if (!hit) return JSON.stringify({ error: "no room called " + type });
    const { f, r: q } = hit, e = p.F.P(q.d0 + (q.d1 - q.d0) * 0.12, q.t0 + (q.t1 - q.t0) * (type === "drawing" ? 0.9 : 0.12)), a = p.F.P(q.d0 + (q.d1 - q.d0) * 0.6, q.t0 + (q.t1 - q.t0) * (type === "drawing" ? 0.3 : 0.7));
    C.cityHour({ longtable: 8.4, parlour: 14, hers: 23 }[type] || 20.5);
    // out before the door first, looking the other way: nobody comes into a room one is looking at
    P.pos.set(b.ox + b.w / 2 + 5, 0.1, b.oz); if (C.bodyTeleported) C.bodyTeleported(P); C.cam.yaw = Math.PI / 2 + Math.PI; await step(9);
    if (C.setFPS) C.setFPS(true); P.pos.set(b.ox + e.x, f.y + 0.02, b.oz + e.z); P.vy = 0; if (C.bodyTeleported) C.bodyTeleported(P); C.cam.yaw = Math.atan2(a.x - e.x, a.z - e.z) + Math.PI; C.cam.pitch = 0.05; await step(2);
    return JSON.stringify({ scene: what, floor: f.k, people: C.cityPeds.filter((h) => h._vane && !h.dead).map((h) => h._vane + " " + [h.pos.x - b.ox, h.pos.y, h.pos.z - b.oz].map((v) => v.toFixed(1)).join(",")) });
  }
  const lit = /^light/.test(what); if (lit && R.D) { R.D.light = true; R.D.gone = null; }
  const V = { light: [234, -1, 0, -2], lightroad: [r.x - R.x, r.z - R.z, 0, 0], lightfar: [206, -1004, 0, 0], lightwest: [1204, -1014, 0, 0], lightup: [-26, 24, -50, 4], road: [r.x - R.x, r.z - R.z, 10, 0], way: [234, -1, 20, -3], tide: [234, -1, 20, -3], under: [234, -1, 20, -3], night: [234, -1, 0, -2], house: [47, 6, 13, -5], tower: [-10, 24, -50, 4], glass: [2, 21, 20, 32], boat: [50, -58, 27, -40], top: [-50, 4 + 2.4, 13, -6] }[what];
  if (!V) return JSON.stringify({ error: "road way tide under night house tower glass boat top" });
  if (C.setFPS) C.setFPS(what === "top"); C.cityHour({ tide: 18.25, under: 21, night: 23 }[what] || (lit ? 23 : 11.5)); C.game.wanted = 0; C.game.heat = 0;
  const put = (x, z) => { P.pos.set(R.x + x, what === "top" && T ? T.top + 0.05 : Math.max(0, F.height(R.x + x, R.z + z)) + 0.05, R.z + z); P.vy = 0; if (C.bodyTeleported) C.bodyTeleported(P); }, look = (x, z, p) => { const y = Math.atan2(R.x + x - P.pos.x, R.z + z - P.pos.z); C.cam.yaw = y + Math.PI; C.cam.pitch = p; if (C.playerChar) C.playerChar.group.rotation.y = y; };
  put(V[0], V[1]); look(2 * V[0] - V[2], 2 * V[1] - V[3], 0.05); await step(6); put(V[0], V[1]); look(V[2], V[3], what === "lightup" ? -0.3 : what === "tower" ? -0.12 : what === "road" ? 0.1 : 0.04); await step(1);
  if (/^light(far|west)$/.test(what)) for (let i = 0; i < 160 && !(R.built.light && R.built.light.m3.color.r > 1.2); i++) await step(1 / 15);
  return JSON.stringify({ light: R.built && R.built.light ? { on: R.built.light.G.visible, flare: +R.built.light.m3.color.r.toFixed(2) } : null, scene: what, at: [P.pos.x, P.pos.y, P.pos.z].map((v) => +v.toFixed(1)), built: !!R.built, causeway: R.built && R.built.way ? +R.built.way.g.position.y.toFixed(2) : null, hour: +C.cityHour().toFixed(2) });
})()
